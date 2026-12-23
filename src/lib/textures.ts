import { useEffect, useMemo } from 'react';
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Source, type Texture } from 'three';
import type { FloorPreset, WallPreset } from '../data/interiorCatalog';
import { CPU_CANVAS, anisoNoise, fbm, fieldFromContext, grayCanvas, normalCanvas, type Field } from './relief';

/**
 * 외부 이미지 없이 캔버스에 직접 그리는 절차적 텍스처.
 * 마감재는 색(Color) + 노멀(Normal) + 거칠기(Roughness) 3종 세트이며 한 장은 512px.
 * 캔버스는 키별로 한 번만 그리고 캐시하고, GPU 텍스처는 훅(useMemo)에서 만들고 언마운트 때 해제한다.
 */

/** 텍스처 한 장의 해상도 (px): 휴대폰에서도 부담 없는 크기 */
const SIZE = 512;

export interface ReliefCanvases {
  normal: HTMLCanvasElement;
  rough: HTMLCanvasElement;
}

export interface TextureSpec {
  key: string;
  /** 색 맵 (UI 견본에도 그대로 사용) */
  canvas: HTMLCanvasElement;
  /** 텍스처 한 장이 덮는 실제 크기 (m) */
  tileW: number;
  tileH: number;
  /** 노멀·거칠기 맵: 3D 에서 실제로 쓸 때 한 번만 계산 (UI 견본만 볼 때는 만들지 않음) */
  relief?: () => ReliefCanvases;
}

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const canvasCache = new Map<string, HTMLCanvasElement>();
const urlCache = new Map<string, string>();
const specCache = new Map<string, TextureSpec>();

function cached(key: string, w: number, h: number, draw: Draw) {
  const hit = canvasCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', CPU_CANVAS);
  if (ctx) draw(ctx, w, h);
  canvasCache.set(key, canvas);
  return canvas;
}

function spec(key: string, make: () => TextureSpec): TextureSpec {
  const hit = specCache.get(key);
  if (hit) return hit;
  const s = make();
  specCache.set(key, s);
  return s;
}

function makeSpec(key: string, size: [number, number], tile: [number, number], draw: Draw, relief?: () => ReliefCanvases): TextureSpec {
  return spec(key, () => {
    let maps: ReliefCanvases | null = null;
    return {
      key,
      canvas: cached(key, size[0], size[1], draw),
      tileW: tile[0],
      tileH: tile[1],
      relief: relief && (() => (maps ??= relief())),
    };
  });
}

/** 임시 캔버스에 그린 뒤 밝기(0~1)만 읽어 높이·거칠기 값으로 사용 */
function fieldOf(w: number, h: number, draw: Draw): Field {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', CPU_CANVAS);
  if (!ctx) return new Float32Array(w * h).fill(0.5);
  draw(ctx, w, h);
  return fieldFromContext(ctx, w, h);
}

/** 픽셀마다 밝기 배율(0~1.x)을 계산해 기본색에 곱해 칠함 */
function paintTone(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, tone: (i: number, x: number, y: number) => number) {
  const n = parseInt(base.slice(1), 16);
  const rgb = [n >> 16, (n >> 8) & 255, n & 255];
  const img = ctx.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const t = tone(i, x, y);
      for (let c = 0; c < 3; c++) img.data[i * 4 + c] = Math.min(255, rgb[c] * t);
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** 시드 고정 난수: 새로고침해도 같은 무늬 */
export function rng(seed: number) {
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export const seedOf = (text: string) => [...text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7);

/** hex 색을 밝게(+)/어둡게(-) */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(Math.min(255, Math.max(0, amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** 미세한 점 노이즈 (재질 표면 질감) */
function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number, count: number, colors: string[], alpha: [number, number], size = 1) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha[0] + rand() * (alpha[1] - alpha[0]);
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.fillRect(rand() * w, rand() * h, size, size);
  }
  ctx.globalAlpha = 1;
}

/** 판재 한 장의 나뭇결: 길게 흐르는 결 + 가끔 무늬결(캐서드럴) + 옹이 */
function woodGrain(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, hgt: number, base: string, dark: string, rand: () => number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, len, hgt);
  ctx.clip();
  ctx.fillStyle = base;
  ctx.fillRect(x, y, len, hgt);

  // 판재 안에서도 미세한 명암 흐름
  const g = ctx.createLinearGradient(x, y, x + len, y + hgt);
  g.addColorStop(0, 'rgba(255,255,255,0.05)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.04)');
  g.addColorStop(1, 'rgba(255,255,255,0.03)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, len, hgt);

  // 곧은 결
  const lines = Math.round(hgt / 2.2);
  for (let i = 0; i < lines; i++) {
    const gy = y + rand() * hgt;
    const amp = 0.6 + rand() * 1.6;
    const freq = 0.004 + rand() * 0.01;
    const ph = rand() * 10;
    ctx.globalAlpha = 0.04 + rand() * 0.1;
    ctx.strokeStyle = rand() > 0.25 ? dark : '#ffffff';
    ctx.lineWidth = 0.5 + rand() * 1.4;
    ctx.beginPath();
    for (let sx = 0; sx <= len; sx += 8) {
      const yy = gy + Math.sin(sx * freq + ph) * amp;
      if (sx === 0) ctx.moveTo(x + sx, yy);
      else ctx.lineTo(x + sx, yy);
    }
    ctx.stroke();
  }

  // 무늬결: 판재 가운데 포물선 모양
  if (rand() > 0.45) {
    const cx = x + len * (0.25 + rand() * 0.5);
    const cy = y + hgt * (0.35 + rand() * 0.3);
    const rings = 5 + Math.floor(rand() * 5);
    ctx.strokeStyle = dark;
    for (let r = 0; r < rings; r++) {
      ctx.globalAlpha = 0.06 + rand() * 0.06;
      ctx.lineWidth = 0.8 + rand();
      const rx = len * (0.08 + r * 0.035);
      const ry = hgt * (0.12 + r * 0.06);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 옹이
  if (rand() > 0.82) {
    const kx = x + len * (0.15 + rand() * 0.7);
    const ky = y + hgt * (0.3 + rand() * 0.4);
    const kr = 2 + rand() * 4;
    const kg = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr * 2.5);
    kg.addColorStop(0, dark);
    kg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = kg;
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 2.5, kr * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** 마루 한 장이 덮는 크기 (m): 결 방향으로 길게 잡아 같은 무늬가 자주 반복되지 않게 */
const PLANK_TILE: [number, number] = [1.92, 0.96];
/** 0.96m 에 6줄 → 판재 폭 16cm */
const PLANK_ROWS = 6;

interface Plank {
  x: number;
  y: number;
  len: number;
  /** 판재별 명도 차이 (-0.5~0.5) */
  tone: number;
  /** 판재별 광택 차이 (0~1) */
  gloss: number;
  seed: number;
}

/** 판재 배치: 색·높이·거칠기 맵이 같은 배치를 공유해 이음새와 결이 정확히 겹침 */
function plankLayout(w: number, h: number, seed: number): Plank[] {
  const rand = rng(seed);
  const rowH = h / PLANK_ROWS;
  const out: Plank[] = [];
  for (let r = 0; r < PLANK_ROWS; r++) {
    // 줄마다 시작점을 어긋나게, 두세 장이 한 바퀴(w)를 정확히 채우도록 (좌우 반복 시 이음새 없음)
    const cuts = rand() > 0.5 ? [0, 0.36 + rand() * 0.28] : [0, 0.28 + rand() * 0.1, 0.62 + rand() * 0.12];
    const start = rand() * w;
    cuts.forEach((c, i) => {
      const next = i + 1 < cuts.length ? cuts[i + 1] : 1;
      out.push({ x: (start + c * w) % w, y: r * rowH, len: (next - c) * w, tone: rand() - 0.5, gloss: rand(), seed: rand() * 1e6 });
    });
  }
  return out;
}

/** 좌우 경계에 걸친 판재는 반대편에도 그림 */
function eachPlank(planks: Plank[], w: number, draw: (p: Plank, x: number) => void) {
  for (const p of planks) {
    draw(p, p.x);
    if (p.x + p.len > w) draw(p, p.x - w);
  }
}

/** 원목 마루 색: 판재별 명도 차이 + 나뭇결 + 줄눈(이음새) */
function drawPlanks(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, accent: string, seed: number) {
  const rowH = h / PLANK_ROWS;
  eachPlank(plankLayout(w, h, seed), w, (p, x) => {
    woodGrain(ctx, x, p.y, p.len, rowH, shade(base, p.tone * 0.2), accent, rng(p.seed));
    ctx.fillStyle = shade(accent, -0.35);
    ctx.globalAlpha = 0.7;
    ctx.fillRect(x + p.len - 1.2, p.y, 1.2, rowH);
    ctx.fillRect(x, p.y, p.len, 1.4);
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.1;
    ctx.fillRect(x, p.y, 1, rowH);
    ctx.fillRect(x, p.y + 1.4, p.len, 1);
    ctx.globalAlpha = 1;
  });
  speckle(ctx, w, h, rng(seed + 1), 5000, [accent, '#ffffff'], [0.02, 0.06]);
}

/** 원목 마루 노멀·거칠기: 결은 얕게, 줄눈은 깊게, 광택은 판재마다 조금씩 다르게 */
function plankRelief(key: string, seed: number, roughness: number): ReliefCanvases {
  const height = fieldOf(SIZE, SIZE, (ctx, w, h) => {
    const rowH = h / PLANK_ROWS;
    eachPlank(plankLayout(w, h, seed), w, (p, x) => {
      woodGrain(ctx, x, p.y, p.len, rowH, shade('#c4c4c4', p.tone * 0.06), '#6a6a6a', rng(p.seed));
      // 모서리 면취(완만한 경사) → 줄눈(깊은 홈)
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, p.y, p.len, 3);
      ctx.fillRect(x, p.y + rowH - 1.5, p.len, 1.5);
      ctx.fillRect(x + p.len - 2, p.y, 3, rowH);
      ctx.fillStyle = '#141414';
      ctx.fillRect(x, p.y, p.len, 1.4);
      ctx.fillRect(x + p.len - 1.2, p.y, 1.2, rowH);
    });
  });
  const smudge = fbm(SIZE, 5, 3, seed + 9);
  const rough = fieldOf(SIZE, SIZE, (ctx, w, h) => {
    const rowH = h / PLANK_ROWS;
    eachPlank(plankLayout(w, h, seed), w, (p, x) => {
      const g = Math.round(255 * Math.min(0.95, Math.max(0.2, roughness - 0.1 + p.gloss * 0.2)));
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(x, p.y, p.len, rowH);
      ctx.fillStyle = '#f2f2f2';
      ctx.fillRect(x, p.y, p.len, 1.4);
      ctx.fillRect(x + p.len - 1.2, p.y, 1.2, rowH);
    });
  });
  for (let i = 0; i < rough.length; i++) rough[i] += (smudge[i] - 0.5) * 0.12 + (0.72 - height[i]) * 0.25;
  // 결 방향(가로)은 텍스처가 2배로 늘어나 있으므로 기울기도 절반
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, height, 1.1, 2.2), rough: grayCanvas(`${key}-r`, SIZE, SIZE, rough) };
}

/** 포세린 타일: 600각 격자 줄눈 + 미세 석재 질감 */
function drawTile(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, accent: string, seed: number) {
  const rand = rng(seed);
  const half = w / 2;
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      ctx.fillStyle = shade(base, (rand() - 0.5) * 0.04);
      ctx.fillRect(tx * half, ty * half, half, half);
    }
  }
  // 은은한 구름 무늬
  for (let i = 0; i < 380; i++) {
    const r = 6 + rand() * 30;
    const x = rand() * w;
    const y = rand() * h;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = rand() > 0.5 ? '255,255,255' : '120,124,130';
    g.addColorStop(0, `rgba(${c},0.07)`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(ctx, w, h, rand, 14000, ['#ffffff', shade(base, -0.25)], [0.04, 0.12]);
  // 줄눈: 어두운 홈 + 양옆 밝은 모서리
  for (const p of [0, half]) {
    ctx.fillStyle = accent;
    ctx.fillRect(p - 2, 0, 4, h);
    ctx.fillRect(0, p - 2, w, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(p + 2, 0, 1.5, h);
    ctx.fillRect(0, p + 2, w, 1.5);
  }
  // 반복 경계(오른쪽·아래)의 반쪽 줄눈
  ctx.fillStyle = accent;
  ctx.fillRect(w - 2, 0, 2, h);
  ctx.fillRect(0, h - 2, w, 2);
}

/** 타일 노멀·거칠기: 줄눈은 낮고 거칠게, 타일 면은 은은한 반광 */
function tileRelief(key: string, seed: number, roughness: number): ReliefCanvases {
  const half = SIZE / 2;
  const wave = fbm(SIZE, 4, 3, seed + 3);
  const height = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const edge = Math.min(x % half, half - (x % half), y % half, half - (y % half));
      const k = Math.min(1, Math.max(0, (edge - 1) / 2.5));
      height[i] = k * 0.9 + wave[i] * 0.1;
      rough[i] = k > 0.5 ? roughness + (wave[i] - 0.5) * 0.16 : 0.92;
    }
  }
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, height, 1.6, 1.6), rough: grayCanvas(`${key}-r`, SIZE, SIZE, rough) };
}

/** 평직(plain weave) 높이: 가로·세로 실이 번갈아 위로 올라오는 둥근 실 단면 */
function weaveField(size: number, cell: number, seed: number): Field {
  const f = new Float32Array(size * size);
  const slub = anisoNoise(size, 6, 48, seed);
  const slub2 = anisoNoise(size, 48, 6, seed + 1);
  // 실 한 가닥의 둥근 단면
  const round = Float32Array.from({ length: cell }, (_, i) => Math.cos(((i + 0.5) / cell - 0.5) * Math.PI));
  for (let y = 0, i = 0; y < size; y++) {
    const iy = Math.floor(y / cell);
    const cy = round[y % cell];
    for (let x = 0; x < size; x++, i++) {
      const cx = round[x % cell];
      const over = (Math.floor(x / cell) + iy) % 2 === 0;
      const across = over ? cx : cy;
      const along = over ? cy : cx;
      const thick = over ? slub2[i] : slub[i];
      f[i] = across * (0.45 + 0.4 * along) * (0.75 + thick * 0.5);
    }
  }
  return f;
}

/** 직조 색: 실 사이 골은 살짝 어둡게 + 보풀 */
function drawWeave(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, seed: number, cell: number) {
  const f = weaveField(w, cell, seed);
  const mottled = fbm(w, 4, 3, seed + 5);
  paintTone(ctx, w, h, base, (i) => 0.84 + f[i] * 0.2 + (mottled[i] - 0.5) * 0.08);
  speckle(ctx, w, h, rng(seed), Math.round((w * h) / 24), ['#ffffff', shade(base, -0.4)], [0.03, 0.09]);
}

/** 패브릭 노멀·거칠기: 직조 범프 + (침구) 천이 흐르며 생기는 완만한 구김. 거칠기 0.9 이상으로 광택 제거 */
function weaveRelief(key: string, seed: number, cell: number, bump: number, wrinkle = 0): ReliefCanvases {
  const f = weaveField(SIZE, cell, seed);
  const height = new Float32Array(f.length);
  const rough = new Float32Array(f.length);
  const soft = wrinkle > 0 ? anisoNoise(SIZE, 5, 3, seed + 21) : null;
  const soft2 = wrinkle > 0 ? anisoNoise(SIZE, 3, 9, seed + 22) : null;
  for (let i = 0; i < f.length; i++) {
    height[i] = f[i] * bump + (soft && soft2 ? (soft[i] * 0.65 + soft2[i] * 0.35) * wrinkle : 0);
    rough[i] = 0.99 - f[i] * 0.07;
  }
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, height, 1, 1), rough: grayCanvas(`${key}-r`, SIZE, SIZE, rough) };
}

/** 바닥 전체 카펫 (아이보리 러그 프리셋) */
function drawCarpet(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, accent: string, seed: number) {
  drawWeave(ctx, w, h, base, seed, 8);
  speckle(ctx, w, h, rng(seed + 1), 9000, [accent, shade(base, 0.3)], [0.05, 0.14], 1.5);
}

/** 도장·회벽: 흙손 자국의 완만한 굴곡 + 롤러 도장의 잔 요철 */
const plasterField = (seed: number) => {
  const trowel = fbm(SIZE, 5, 3, seed);
  const grit = fbm(SIZE, 90, 2, seed + 7);
  const f = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < f.length; i++) f[i] = trowel[i] * 0.8 + grit[i] * 0.2;
  return f;
};

/** 패브릭 벽지: 굵기가 고르지 않은 가로·세로 실의 엠보싱 */
const linenField = (seed: number) => {
  const a = anisoNoise(SIZE, 170, 10, seed);
  const b = anisoNoise(SIZE, 10, 170, seed + 3);
  const f = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < f.length; i++) f[i] = a[i] * 0.5 + b[i] * 0.5;
  return f;
};

/** 템바보드: 폭 3cm 반원 슬랫. -1~1 로 정규화한 슬랫 안 위치에서 높이(0~1) */
const SLATS = 16;
const slatProfile = (x: number) => {
  const pitch = SIZE / SLATS;
  const t = ((((x % pitch) + 0.5) / pitch) * 2 - 1) / 0.92;
  return Math.abs(t) >= 1 ? 0 : 0.18 + 0.82 * Math.sqrt(1 - t * t);
};

/** 템바보드 색: 슬랫별 나무색 차이 + 세로 결 + 슬랫 사이 골의 깊은 그늘(AO) */
function drawTambour(ctx: CanvasRenderingContext2D, w: number, h: number, color: string) {
  const rand = rng(99);
  const tones = Array.from({ length: SLATS }, () => (rand() - 0.5) * 0.16);
  const grain = anisoNoise(w, 128, 3, 17);
  const fine = anisoNoise(w, 250, 8, 18);
  paintTone(ctx, w, h, color, (i, x) => {
    const p = slatProfile(x);
    const ao = 0.22 + 0.78 * Math.min(1, Math.pow(p, 0.8) * 1.12);
    return ao * (1.06 + tones[Math.floor((x / w) * SLATS)] + (grain[i] - 0.5) * 0.22 + (fine[i] - 0.5) * 0.16);
  });
}

function tambourRelief(key: string): ReliefCanvases {
  const grain = anisoNoise(SIZE, 128, 3, 17);
  const height = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const p = slatProfile(x);
      height[i] = p + grain[i] * 0.03;
      rough[i] = p < 0.3 ? 0.95 : 0.5 + (grain[i] - 0.5) * 0.25;
    }
  }
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, height, 9, 1), rough: grayCanvas(`${key}-r`, SIZE, SIZE, rough) };
}

/** 가구용 원목 무늬목 (흰 바탕에 결만 그려 재질 색으로 물들임) */
function drawVeneer(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rand = rng(4242);
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    woodGrain(ctx, 0, (r * h) / rows, w, h / rows + 1, shade('#ececec', (rand() - 0.5) * 0.06), '#8d8d8d', rand);
  }
  speckle(ctx, w, h, rand, 4000, ['#9a9a9a', '#ffffff'], [0.03, 0.08]);
}

/** 무늬목 노멀·거칠기: 결을 따라 아주 얕은 요철과 반광 차이 */
function veneerRelief(key: string): ReliefCanvases {
  const height = fieldOf(SIZE, SIZE, drawVeneer);
  const sheen = fbm(SIZE, 4, 3, 61);
  const rough = new Float32Array(height.length);
  for (let i = 0; i < rough.length; i++) rough[i] = 0.5 + (0.92 - height[i]) * 0.5 + (sheen[i] - 0.5) * 0.14;
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, height, 1.4, 1.4), rough: grayCanvas(`${key}-r`, SIZE, SIZE, rough) };
}

/** 브러시드 메탈 노멀·거칠기: 한 방향 헤어라인 */
function brushedRelief(key: string): ReliefCanvases {
  const lines = anisoNoise(SIZE, 5, 220, 71);
  const rough = new Float32Array(lines.length);
  for (let i = 0; i < rough.length; i++) rough[i] = 0.24 + lines[i] * 0.2;
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, lines, 0.25, 0.25), rough: grayCanvas(`${key}-r`, SIZE, SIZE, rough) };
}

/** 창밖 낮 하늘: 옅은 그라데이션 + 구름 + 먼 건물 (시간대 색은 재질에서 곱함) */
function drawSkyDay(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#c9def5');
  g.addColorStop(0.6, '#eef5fc');
  g.addColorStop(1, '#ffffff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rand = rng(515);
  for (let i = 0; i < 46; i++) {
    const cx = rand() * w;
    const cy = h * (0.14 + rand() * 0.34);
    const r = 14 + rand() * 40;
    const c = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    c.addColorStop(0, 'rgba(255,255,255,0.34)');
    c.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = c;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  for (const [layer, tone] of [[0.62, '#d3dde8'], [0.72, '#bccad8']] as const) {
    ctx.fillStyle = tone;
    for (let x = -10; x < w; ) {
      const bw = 26 + rand() * 46;
      ctx.fillRect(x, h * (layer - rand() * 0.12), bw, h);
      x += bw + rand() * 10;
    }
  }
}

/** 창밖 야경: 딥 네이비 하늘 + 달무리 + 건물 실루엣과 드문드문 켜진 창 */
function drawSkyNight(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#070d20');
  g.addColorStop(0.65, '#122047');
  g.addColorStop(1, '#2c3f78');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rand = rng(908);
  ctx.fillStyle = '#dfe8ff';
  for (let i = 0; i < 70; i++) {
    ctx.globalAlpha = 0.2 + rand() * 0.5;
    ctx.fillRect(rand() * w, rand() * h * 0.5, 1.3, 1.3);
  }
  ctx.globalAlpha = 1;
  const moon = ctx.createRadialGradient(w * 0.7, h * 0.36, 5, w * 0.7, h * 0.36, 46);
  moon.addColorStop(0, 'rgba(232,238,255,0.95)');
  moon.addColorStop(0.16, 'rgba(210,222,255,0.35)');
  moon.addColorStop(1, 'rgba(160,180,240,0)');
  ctx.fillStyle = moon;
  ctx.fillRect(0, 0, w, h);
  for (const [layer, tone] of [[0.6, '#0c1530'], [0.71, '#050a1a']] as const) {
    for (let x = -10; x < w; ) {
      const bw = 34 + rand() * 44;
      const top = h * (layer - rand() * 0.16);
      ctx.fillStyle = tone;
      ctx.fillRect(x, top, bw, h);
      for (let wy = top + 8; wy < h - 6; wy += 13) {
        for (let wx = x + 6; wx < x + bw - 8; wx += 11) {
          if (rand() > 0.24) continue;
          ctx.fillStyle = rand() > 0.25 ? '#ffc98a' : '#cfe0ff';
          ctx.globalAlpha = 0.35 + rand() * 0.6;
          ctx.fillRect(wx, wy, 5, 6);
        }
      }
      ctx.globalAlpha = 1;
      x += bw + rand() * 8;
    }
  }
}

/** 브러시드 메탈: 가는 헤어라인 */
function drawBrushed(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rand = rng(777);
  ctx.fillStyle = '#d9d9d9';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 1600; i++) {
    const y = rand() * h;
    ctx.globalAlpha = 0.05 + rand() * 0.12;
    ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#9c9c9c';
    ctx.fillRect(rand() * w - w * 0.3, y, w * (0.2 + rand() * 0.8), 0.6 + rand() * 0.8);
  }
  ctx.globalAlpha = 1;
}

/** 러그: 직조 바탕 + 테두리 띠 */
function drawRug(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, band: string, pxPerCm: number) {
  // 바탕은 단색 + 얼룩만 (짜임 요철은 별도 노멀 맵이 담당)
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, rng(31), Math.round((w * h) / 10), ['#ffffff', shade(base, -0.35)], [0.04, 0.14]);
  const inset = 7 * pxPerCm;
  const bw = 2.5 * pxPerCm;
  ctx.strokeStyle = band;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = bw;
  ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = bw * 0.35;
  ctx.strokeRect(inset + bw * 1.6, inset + bw * 1.6, w - (inset + bw * 1.6) * 2, h - (inset + bw * 1.6) * 2);
  ctx.globalAlpha = 1;
  // 가장자리 술 장식 느낌의 짧은 선
  ctx.strokeStyle = shade(base, -0.2);
  ctx.lineWidth = 1;
  for (let x = 2; x < w; x += 4) {
    for (const y of [0, h - 3]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 3);
      ctx.stroke();
    }
  }
}

/** 미니멀 포스터 아트 (기하 도형) */
function drawPoster(ctx: CanvasRenderingContext2D, w: number, h: number, variant: number) {
  const palettes = [
    ['#f3ede3', '#d9825b', '#2f4858', '#e3b55c'],
    ['#eef0eb', '#7a8b6f', '#c9a27a', '#36454f'],
    ['#f6efe6', '#b5654a', '#e8c39e', '#3d405b'],
  ];
  const [bg, a, b, c] = palettes[variant % palettes.length];
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (variant % 3 === 0) {
    // 해와 언덕
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(w * 0.62, h * 0.36, w * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = a;
    ctx.beginPath();
    ctx.ellipse(w * 0.3, h * 0.82, w * 0.55, h * 0.3, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = b;
    ctx.beginPath();
    ctx.ellipse(w * 0.85, h * 0.9, w * 0.5, h * 0.25, 0, Math.PI, 0);
    ctx.fill();
  } else if (variant % 3 === 1) {
    // 아치
    ctx.fillStyle = a;
    ctx.beginPath();
    ctx.moveTo(w * 0.2, h * 0.85);
    ctx.lineTo(w * 0.2, h * 0.45);
    ctx.arc(w * 0.5, h * 0.45, w * 0.3, Math.PI, 0);
    ctx.lineTo(w * 0.8, h * 0.85);
    ctx.fill();
    ctx.fillStyle = b;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.45, w * 0.13, Math.PI, 0);
    ctx.lineTo(w * 0.63, h * 0.85);
    ctx.lineTo(w * 0.37, h * 0.85);
    ctx.fill();
    ctx.fillStyle = c;
    ctx.fillRect(w * 0.12, h * 0.85, w * 0.76, h * 0.012);
  } else {
    // 겹친 원
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = a;
    ctx.beginPath();
    ctx.arc(w * 0.42, h * 0.42, w * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = b;
    ctx.beginPath();
    ctx.arc(w * 0.58, h * 0.58, w * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = c;
    ctx.fillRect(w * 0.18, h * 0.86, w * 0.3, h * 0.01);
  }
  const rand = rng(variant + 5);
  speckle(ctx, w, h, rand, 2500, ['#000000', '#ffffff'], [0.02, 0.05]);
}

/** 노트북 화면: 은은한 바탕화면 + 창 */
function drawScreen(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#7aa7d8');
  g.addColorStop(0.55, '#a9c3e8');
  g.addColorStop(1, '#f1c9a5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(w * 0.12, h * 0.16, w * 0.56, h * 0.62);
  ctx.fillStyle = 'rgba(99,102,241,0.85)';
  ctx.fillRect(w * 0.12, h * 0.16, w * 0.56, h * 0.07);
  ctx.fillStyle = 'rgba(100,116,139,0.5)';
  for (let i = 0; i < 6; i++) ctx.fillRect(w * 0.16, h * (0.3 + i * 0.07), w * (0.25 + ((i * 37) % 20) / 100), h * 0.025);
  ctx.fillStyle = 'rgba(15,23,42,0.35)';
  ctx.fillRect(0, h * 0.93, w, h * 0.07);
}

/** 스탠드 갓 발광: 전구가 있는 아래쪽이 가장 밝고 위로 갈수록 은은하게 */
function drawLampShade(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#7a7a7a');
  g.addColorStop(0.6, '#ffffff');
  g.addColorStop(1, '#a8a8a8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** 벽 모서리 쪽 바닥 그늘 (알파맵: 위쪽 흰색 = 진함 → 아래 검정 = 투명) */
function drawEdgeFade(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.08, '#a8a8a8');
  g.addColorStop(0.3, '#4c4c4c');
  g.addColorStop(0.65, '#151515');
  g.addColorStop(1, '#000000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/* ---------- 공개 API ---------- */

/** 프리셋별로 항상 같은 객체를 돌려줘 텍스처가 매 렌더마다 재생성되지 않게 함 */
export function floorTexture(p: FloorPreset): TextureSpec {
  const seed = seedOf(p.id);
  const size: [number, number] = [SIZE, SIZE];
  switch (p.pattern) {
    case 'planks':
      return makeSpec(p.id, size, PLANK_TILE, (c, w, h) => drawPlanks(c, w, h, p.base, p.accent, seed), () => plankRelief(p.id, seed, p.roughness));
    case 'tile':
      return makeSpec(p.id, size, [1.2, 1.2], (c, w, h) => drawTile(c, w, h, p.base, p.accent, seed), () => tileRelief(p.id, seed, p.roughness));
    case 'carpet':
      return makeSpec(p.id, size, [0.5, 0.5], (c, w, h) => drawCarpet(c, w, h, p.base, p.accent, seed), () => weaveRelief(p.id, seed, 8, 3.2));
  }
}

/** 포인트월 전용 무늬 (템바보드). 단색 포인트월은 null → 벽 공통 마감을 색만 바꿔 사용 */
export function accentWallTexture(p: WallPreset): TextureSpec | null {
  const accent = p.accent;
  if (accent?.pattern !== 'tambour') return null;
  return makeSpec(p.id, [SIZE, SIZE], [0.48, 1.2], (c, w, h) => drawTambour(c, w, h, accent.color), () => tambourRelief(p.id));
}

/** 벽 공통 마감 (흰 바탕 → 재질 색으로 물들임): 도장 회벽 / 패브릭 벽지 */
export function wallTexture(finish: WallPreset['finish'] = 'plaster'): TextureSpec {
  const linen = finish === 'linen';
  const field = () => (linen ? linenField(37) : plasterField(53));
  return makeSpec(
    `wall-${finish}`,
    [SIZE, SIZE],
    linen ? [0.7, 0.7] : [1.3, 1.3],
    (c, w, h) => {
      const f = field();
      paintTone(c, w, h, '#ffffff', (i) => (linen ? 0.88 + f[i] * 0.2 : 0.95 + f[i] * 0.08));
    },
    () => {
      const f = field();
      const rough = f.map((v) => 0.98 - v * (linen ? 0.12 : 0.16));
      const k = linen ? 1.6 : 1.9;
      return { normal: normalCanvas(`wall-${finish}-n`, SIZE, SIZE, f, k, k), rough: grayCanvas(`wall-${finish}-r`, SIZE, SIZE, rough) };
    },
  );
}

export const veneerTexture = () => makeSpec('veneer', [SIZE, SIZE], [0.9, 0.9], drawVeneer, () => veneerRelief('veneer'));
/** 의자·쿠션·헤드보드용 촘촘한 직조 (실 간격 약 3mm) */
export const fabricTexture = () =>
  makeSpec('fabric', [SIZE, SIZE], [0.2, 0.2], (c, w, h) => drawWeave(c, w, h, '#f0f0f0', 11, 8), () => weaveRelief('fabric', 11, 8, 2.2));
/** 이불·베개·매트리스용 면 직조 + 완만한 구김 */
export const beddingTexture = () =>
  makeSpec('bedding', [SIZE, SIZE], [0.36, 0.36], (c, w, h) => drawWeave(c, w, h, '#f6f6f6', 23, 8), () => weaveRelief('bedding', 23, 8, 1, 5));
/** 러그용 굵은 직조: 색은 rugTexture 가 담당하고 노멀·거칠기만 사용 */
export const rugWeaveTexture = () =>
  makeSpec('rug-weave', [SIZE, SIZE], [0.4, 0.4], (c, w, h) => drawWeave(c, w, h, '#f0f0f0', 31, 8), () => weaveRelief('rug-weave', 31, 8, 3.4));
export const brushedTexture = () => makeSpec('brushed', [SIZE, 128], [0.3, 0.08], drawBrushed, () => brushedRelief('brushed'));
export const skyTexture = (night: boolean) => makeSpec(`sky-${night ? 'night' : 'day'}`, [SIZE, SIZE], [1, 1], night ? drawSkyNight : drawSkyDay);
export const screenTexture = () => makeSpec('screen', [320, 200], [1, 1], drawScreen);
export const lampShadeTexture = () => makeSpec('lamp-shade', [8, 64], [1, 1], drawLampShade);
export const edgeFadeTexture = () => makeSpec('edge-fade', [8, 64], [1, 1], drawEdgeFade);
export const posterTexture = (variant: number) =>
  makeSpec(`poster-${variant % 3}`, [240, 300], [1, 1], (c, w, h) => drawPoster(c, w, h, variant));

/** 러그 크기(cm)에 맞춰 테두리 두께가 일정하도록 캔버스 비율을 맞춤 */
export function rugTexture(wCm: number, hCm: number, base: string, band: string): TextureSpec {
  const pxPerCm = Math.min(3, SIZE / Math.max(wCm, hCm));
  const w = Math.max(32, Math.round(wCm * pxPerCm));
  const h = Math.max(32, Math.round(hCm * pxPerCm));
  return makeSpec(`rug-${w}x${h}-${base}-${band}`, [w, h], [1, 1], (c, cw, ch) => drawRug(c, cw, ch, base, band, pxPerCm));
}

/** UI 스와치용 data URL (캔버스 그대로 재사용) */
export function textureDataUrl(s: TextureSpec): string {
  const hit = urlCache.get(s.key);
  if (hit) return hit;
  const url = s.canvas.toDataURL('image/png');
  urlCache.set(s.key, url);
  return url;
}

interface Upload {
  source: Source;
  mipmaps: HTMLCanvasElement[];
}
const uploads = new WeakMap<HTMLCanvasElement, Upload>();

/** 가장 작은 축소본의 긴 변 (px). 방 전체가 40px 로 보일 만큼 멀어져야 쓰는 크기라 더 줄이지 않음 */
const MIN_MIP = 8;

/**
 * 멀리서 볼 때 쓰는 축소본(밉맵)을 절반씩 줄여 가며 직접 만듦.
 * GPU 에 맡기면(generateMipmap) 브라우저를 켠 뒤 첫 호출이 오류 없이 빈 그림을 남기는 경우가 있어
 * (인텔 HD 620 에서 22번 중 2번) 멀리 있는 원목 가구가 새까맣게 보이고 4컷 시트에도 그대로 찍혔다.
 */
function mipChain(canvas: HTMLCanvasElement): HTMLCanvasElement[] {
  const levels = [canvas];
  let { width: w, height: h } = canvas;
  while (Math.max(w, h) > MIN_MIP) {
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
    const half = document.createElement('canvas');
    half.width = w;
    half.height = h;
    half.getContext('2d', CPU_CANVAS)?.drawImage(levels[levels.length - 1], 0, 0, w, h);
    levels.push(half);
  }
  return levels;
}

/** 캔버스 → Three.js 텍스처 (반복 설정 포함). 같은 캔버스를 쓰는 텍스처는 GPU 메모리를 함께 씀 */
export function canvasTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, rotation = 0, srgb = true): CanvasTexture {
  const t = new CanvasTexture(canvas);
  const shared = uploads.get(canvas) ?? { source: t.source, mipmaps: mipChain(canvas) };
  uploads.set(canvas, shared);
  t.source = shared.source;
  t.mipmaps = shared.mipmaps;
  t.generateMipmaps = false;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.rotation = rotation;
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const createTexture = (s: TextureSpec, repeatX = 1, repeatY = 1, rotation = 0, srgb = true) =>
  canvasTexture(s.canvas, repeatX, repeatY, rotation, srgb);

/** MeshStandardMaterial 에 그대로 펼쳐 넣는 3종 세트 */
export interface PbrMaps {
  map: Texture;
  normalMap: Texture;
  roughnessMap: Texture;
}

/** 색 + 노멀 + 거칠기 텍스처. 기본 반복은 "UV 1 = 1m" 인 형상 기준 (1 / 타일 크기) */
export function createPbrMaps(s: TextureSpec, repeatX = 1 / s.tileW, repeatY = 1 / s.tileH, rotation = 0): PbrMaps {
  const relief = s.relief?.();
  if (!relief) throw new Error(`relief map missing: ${s.key}`);
  const maps = {
    map: canvasTexture(s.canvas, repeatX, repeatY, rotation),
    normalMap: canvasTexture(relief.normal, repeatX, repeatY, rotation, false),
    roughnessMap: canvasTexture(relief.rough, repeatX, repeatY, rotation, false),
  };
  // 비스듬한 면의 선명도는 색 맵이 좌우하므로, 요철·광택 맵은 표본 수를 줄여 GPU 부담을 던다
  maps.normalMap.anisotropy = maps.roughnessMap.anisotropy = 2;
  return maps;
}

export const disposePbrMaps = (m: PbrMaps) => {
  m.map.dispose();
  m.normalMap.dispose();
  m.roughnessMap.dispose();
};

/** 마감재가 바뀔 때만 다시 만들고, 바뀌거나 언마운트되면 GPU 메모리에서 해제 */
export function usePbrMaps(s: TextureSpec): PbrMaps {
  const maps = useMemo(() => createPbrMaps(s), [s]);
  useEffect(() => () => disposePbrMaps(maps), [maps]);
  return maps;
}
