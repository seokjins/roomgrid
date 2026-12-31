import { useEffect, useMemo } from 'react';
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, type Source, type Texture } from 'three';
import { CPU_CANVAS, anisoNoise, fbm, fieldFromContext, grayCanvas, newCanvas, normalCanvas, type Field } from './relief';

/**
 * 외부 이미지 없이 캔버스에 직접 그리는 절차적 텍스처: 공용 도구와 가구·소품용 텍스처 (벽·바닥 마감재는 finishes.ts).
 * 재질은 색(Color) + 노멀(Normal) + 거칠기(Roughness) 3종 세트이며 한 장은 512px.
 * 캔버스는 키별로 한 번만 그리고 캐시하고, GPU 텍스처는 훅(useMemo)에서 만들고 언마운트 때 해제한다.
 */

/** 텍스처 한 장의 해상도 (px): 휴대폰에서도 부담 없는 크기 */
export const SIZE = 512;

export interface ReliefCanvases {
  normal: HTMLCanvasElement;
  rough: HTMLCanvasElement;
}

export interface TextureSpec {
  key: string;
  /** 색 맵 */
  canvas: HTMLCanvasElement;
  /** 텍스처 한 장이 덮는 실제 크기 (m) */
  tileW: number;
  tileH: number;
  /** 노멀·거칠기 맵: 3D 에서 실제로 쓸 때 한 번만 계산 (UI 견본만 볼 때는 만들지 않음) */
  relief?: () => ReliefCanvases;
  /** 멀어지면 잔무늬를 지울지: 실 간격이 화면 픽셀과 비슷해지는 거리에서 물결무늬(모아레)가 어른거리지 않게 */
  calm?: boolean;
}

export type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const canvasCache = new Map<string, HTMLCanvasElement>();
const specCache = new Map<string, TextureSpec>();

function cached(key: string, w: number, h: number, draw: Draw) {
  const hit = canvasCache.get(key);
  if (hit) return hit;
  const canvas = newCanvas(w, h);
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

export function makeSpec(key: string, size: [number, number], tile: [number, number], draw: Draw, relief?: () => ReliefCanvases, calm = false): TextureSpec {
  return spec(key, () => {
    let maps: ReliefCanvases | null = null;
    return {
      key,
      canvas: cached(key, size[0], size[1], draw),
      tileW: tile[0],
      tileH: tile[1],
      relief: relief && (() => (maps ??= relief())),
      calm,
    };
  });
}

/** 백그라운드에서 그려 온 세트를 넣어 둠. 다음에 찾을 때 다시 그리지 않음 */
export function keepSpec(s: TextureSpec) {
  canvasCache.set(s.key, s.canvas);
  specCache.set(s.key, s);
}

export const hasSpec = (key: string) => specCache.has(key);

/** 다시 쓰지 않을 그림을 버림 (화면에 쓰는 중이면 그 텍스처가 갖고 있는 것은 그대로) */
export function forgetTexture(key: string) {
  canvasCache.delete(key);
  specCache.delete(key);
}

/** 임시 캔버스에 그린 뒤 밝기(0~1)만 읽어 높이·거칠기 값으로 사용 */
export function fieldOf(w: number, h: number, draw: Draw): Field {
  const canvas = newCanvas(w, h);
  const ctx = canvas.getContext('2d', CPU_CANVAS);
  if (!ctx) return new Float32Array(w * h).fill(0.5);
  draw(ctx, w, h);
  return fieldFromContext(ctx, w, h);
}

/** 픽셀마다 밝기 배율(0~1.x)을 계산해 기본색에 곱해 칠함 */
export function paintTone(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, tone: (i: number, x: number, y: number) => number) {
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
export function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number, count: number, colors: string[], alpha: [number, number], size = 1) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha[0] + rand() * (alpha[1] - alpha[0]);
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.fillRect(rand() * w, rand() * h, size, size);
  }
  ctx.globalAlpha = 1;
}

/** 평직(plain weave) 높이: 가로·세로 실이 번갈아 위로 올라오는 둥근 실 단면 */
export function weaveField(size: number, cell: number, seed: number): Field {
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
export function drawWeave(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, seed: number, cell: number) {
  const f = weaveField(w, cell, seed);
  const mottled = fbm(w, 4, 3, seed + 5);
  paintTone(ctx, w, h, base, (i) => 0.84 + f[i] * 0.2 + (mottled[i] - 0.5) * 0.08);
  speckle(ctx, w, h, rng(seed), Math.round((w * h) / 24), ['#ffffff', shade(base, -0.4)], [0.03, 0.09]);
}

/** 패브릭 노멀·거칠기: 직조 범프 + (침구) 천이 흐르며 생기는 완만한 구김. 거칠기 0.9 이상으로 광택 제거 */
export function weaveRelief(key: string, seed: number, cell: number, bump: number, wrinkle = 0): ReliefCanvases {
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

/** 위아래로 이어지는 한 줄짜리 부드러운 노이즈 (0~1) */
function stripes(size: number, cells: number, seed: number): (y: number) => number {
  const rand = rng(seed);
  const at = Array.from({ length: cells }, rand);
  const line = Float32Array.from({ length: size }, (_, i) => {
    const g = (i / size) * cells;
    const k = Math.floor(g);
    const t = g - k;
    return at[k] + (at[(k + 1) % cells] - at[k]) * t * t * (3 - 2 * t);
  });
  return (y) => {
    const v = ((y % size) + size) % size;
    const k = Math.floor(v);
    return line[k] + (line[(k + 1) % size] - line[k]) * (v - k);
  };
}

/**
 * 무늬목의 결 (0 = 밝은 바탕, 1 = 짙은 결). 넓은 띠 · 나이테 · 가는 결을 한 방향으로 흘리고,
 * 군데군데 결이 산처럼 휘는 무늬결을 더함. 판을 이어 붙인 자리가 없어 넓은 상판에서도 끊기지 않음
 */
function veneerField(): Field {
  const f = new Float32Array(SIZE * SIZE);
  const [band, ring, fine] = [stripes(SIZE, 13, 4242), stripes(SIZE, 58, 4243), stripes(SIZE, 190, 4244)];
  const drift = anisoNoise(SIZE, 3, 5, 4245);
  const shake = anisoNoise(SIZE, 9, 16, 4246);
  const wear = anisoNoise(SIZE, 5, 70, 4247);
  /** 무늬결의 자리와 크기 (px) */
  const hills = [
    { x: 150, y: 128, w: 92, h: 60 },
    { x: 392, y: 372, w: 120, h: 74 },
  ];
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      let at = y + (drift[i] - 0.5) * 34 + (shake[i] - 0.5) * 6;
      for (const c of hills) {
        const dx = (x - c.x) / c.w;
        const dy = (y - c.y) / c.h;
        // 가운데로 갈수록 결을 바깥으로 밀어 냄
        at += Math.sign(dy) * c.h * 0.9 * Math.exp(-dx * dx - dy * dy * 1.6);
      }
      const r = ring(at);
      f[i] = Math.min(1, 0.36 * band(at) + 0.44 * r * r * 1.25 + 0.3 * fine(at) * (0.35 + wear[i] * 0.9));
    }
  }
  return f;
}

/** 물관: 결을 따라 짧게 끊어진 가는 점 */
function drawPores(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, alpha: [number, number]) {
  const rand = rng(4248);
  ctx.fillStyle = color;
  for (let i = 0; i < 2600; i++) {
    const [x, y, len] = [rand() * w, rand() * h, 3 + rand() * 13];
    ctx.globalAlpha = alpha[0] + rand() * (alpha[1] - alpha[0]);
    ctx.fillRect(x, y, len, 1);
    if (x + len > w) ctx.fillRect(x - w, y, len, 1);
  }
  ctx.globalAlpha = 1;
}

/** 가구용 원목 무늬목: 밝은 바탕에 결만 그려 재질 색으로 물들임. 짙은 결일수록 붉은 기를 아주 조금 남겨, 색을 입혀도 탁한 회색 줄이 되지 않게 */
function drawVeneer(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const f = veneerField();
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < f.length; i++) {
    const dark = 0.2 * (f[i] - 0.28);
    img.data[i * 4] = 238 * (1 - dark * 0.86);
    img.data[i * 4 + 1] = 238 * (1 - dark);
    img.data[i * 4 + 2] = 238 * (1 - dark * 1.16);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  drawPores(ctx, w, h, '#8a7766', [0.08, 0.26]);
}

/** 무늬목 노멀·거칠기: 결을 따라 아주 얕은 요철과 반광 차이 (거칠기 0.58~0.72) */
function veneerRelief(key: string): ReliefCanvases {
  const grain = veneerField();
  const height = fieldOf(SIZE, SIZE, drawVeneer);
  const sheen = fbm(SIZE, 4, 3, 61);
  const rough = new Float32Array(grain.length);
  for (let i = 0; i < rough.length; i++) rough[i] = Math.min(0.72, Math.max(0.58, 0.61 + grain[i] * 0.1 + (sheen[i] - 0.5) * 0.12));
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, height, 1.1, 2.2), rough: grayCanvas(`${key}-r`, SIZE, SIZE, rough) };
}

/* ---------- 천 ---------- */

/**
 * 린넨 평직의 높이 (0~1). 한 칸 = 실 한 가닥. 실마다 굵기가 다르고 군데군데 도톰한 마디가 있으며,
 * 실이 반듯하지 않고 조금씩 흔들려 가까이에서도 기계 무늬처럼 보이지 않음
 */
function linenField(cell: number, seed: number): Field {
  const f = new Float32Array(SIZE * SIZE);
  const threads = SIZE / cell;
  const weft = anisoNoise(SIZE, 11, threads, seed);
  const warp = anisoNoise(SIZE, threads, 11, seed + 1);
  const sway = fbm(SIZE, 7, 2, seed + 2);
  const sway2 = fbm(SIZE, 7, 2, seed + 3);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const u = (x + 0.5) / cell + (sway[i] - 0.5) * 1.5 + 4;
      const v = (y + 0.5) / cell + (sway2[i] - 0.5) * 1.5 + 4;
      const [iu, iv] = [Math.floor(u), Math.floor(v)];
      const [cu, cv] = [1 - Math.abs(u - iu - 0.5) * 1.7, 1 - Math.abs(v - iv - 0.5) * 1.7];
      const over = (iu + iv) % 2 === 0;
      const [across, along, thick] = over ? [cv, cu, weft[i]] : [cu, cv, warp[i]];
      f[i] = across * (0.55 + 0.45 * along) * (0.62 + thick * 0.76);
    }
  }
  return f;
}

/** 부클레의 높이 (0~1): 크기가 제각각인 동그란 실 고리가 빽빽이 맞붙은 표면 */
function boucleField(cells: number, seed: number): Field {
  const f = new Float32Array(SIZE * SIZE);
  const rand = rng(seed);
  const px = SIZE / cells;
  const dots = Array.from({ length: cells * cells }, (_, i) => ({ x: ((i % cells) + 0.5 + (rand() - 0.5) * 0.8) * px, y: (Math.floor(i / cells) + 0.5 + (rand() - 0.5) * 0.8) * px, r: px * (0.62 + rand() * 0.34), top: 0.72 + rand() * 0.28 }));
  const fuzz = fbm(SIZE, 128, 2, seed + 9);
  for (const d of dots) {
    // 고리 하나가 닿는 칸만 계산하고, 그림 밖으로 나간 부분은 반대편에 이어 그림
    for (let y = Math.floor(d.y - d.r); y <= d.y + d.r; y++) {
      for (let x = Math.floor(d.x - d.r); x <= d.x + d.r; x++) {
        const q = ((x + 0.5 - d.x) ** 2 + (y + 0.5 - d.y) ** 2) / (d.r * d.r);
        if (q >= 1) continue;
        const i = ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE);
        // 가운데가 살짝 패인 고리 모양
        f[i] = Math.max(f[i], d.top * Math.sqrt(1 - q) * (0.84 + 0.16 * Math.min(1, q * 4)));
      }
    }
  }
  for (let i = 0; i < f.length; i++) f[i] = Math.min(1, f[i] * (0.86 + fuzz[i] * 0.28));
  return f;
}

/** 천의 색: 실 사이 골은 살짝 어둡게 + 아주 옅은 얼룩 */
function drawCloth(ctx: CanvasRenderingContext2D, w: number, h: number, field: Field, deep: number, seed: number) {
  const mottled = fbm(w, 3, 3, seed + 5);
  paintTone(ctx, w, h, '#f4f4f4', (i) => 1 - deep + field[i] * deep * 1.15 + (mottled[i] - 0.5) * 0.05);
}

/** 천의 노멀·거칠기 (거칠기 0.90~0.96: 비닐 같은 광택이 없게) */
function clothRelief(key: string, field: Field, bump: number): ReliefCanvases {
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, field, bump, bump), rough: grayCanvas(`${key}-r`, SIZE, SIZE, field.map((v) => 0.96 - v * 0.06)) };
}

/** 면 침구: 짜임이 보이지 않을 만큼 고운 결 + 빨아 말린 천의 완만한 구김 */
const cottonLayers = (seed: number) => ({ grain: fbm(SIZE, 128, 2, seed), long: anisoNoise(SIZE, 6, 4, seed + 21), short: anisoNoise(SIZE, 4, 13, seed + 22), pinch: fbm(SIZE, 11, 2, seed + 23) });

function cottonRelief(key: string, seed: number): ReliefCanvases {
  const { grain, long, short, pinch } = cottonLayers(seed);
  const height = grain.map((v, i) => v * 0.55 + long[i] * 4.2 + short[i] * 2.4 + pinch[i] * 1.6);
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, height, 1, 1), rough: grayCanvas(`${key}-r`, SIZE, SIZE, grain.map((v) => 0.96 - v * 0.05)) };
}

/**
 * 도장·LPM 가구 겉면: 거의 흰 바탕에, 롤러로 칠한 듯한 아주 잔 오톨도톨함.
 * 거칠기가 한 값이면 플라스틱처럼 번들거리는 띠가 생기므로, 자리마다 조금씩 달라지는 거칠기 맵을 함께 만든다.
 */
const lacquerLayers = () => ({ grain: fbm(SIZE, 120, 2, 301), cloud: fbm(SIZE, 5, 3, 302) });

function lacquerRelief(key: string): ReliefCanvases {
  const { grain, cloud } = lacquerLayers();
  const rough = grain.map((v, i) => 0.92 + (v - 0.5) * 0.1 + (cloud[i] - 0.5) * 0.12);
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, grain, 0.42, 0.42), rough: grayCanvas(`${key}-r`, SIZE, SIZE, rough) };
}

/** 천장 도장·종이 벽지의 고운 엠보싱 */
const plasterLayers = () => ({ grain: fbm(SIZE, 64, 3, 311), wave: fbm(SIZE, 6, 3, 312) });

function plasterRelief(key: string): ReliefCanvases {
  const { grain, wave } = plasterLayers();
  const height = grain.map((v, i) => v * 0.8 + wave[i] * 0.6);
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, height, 1.1, 1.1), rough: grayCanvas(`${key}-r`, SIZE, SIZE, grain.map((v) => 0.98 - v * 0.1)) };
}

/** 헤어라인의 높이 (0~1): 한 방향으로 길게 흐르는 가는 선 두 겹 */
const hairlines = () => {
  const [long, short] = [anisoNoise(SIZE, 4, 256, 71), anisoNoise(SIZE, 11, 170, 72)];
  return long.map((v, i) => v * 0.6 + short[i] * 0.4);
};

/** 브러시드 메탈 노멀·거칠기 (거칠기 0.24~0.38) */
function brushedRelief(key: string): ReliefCanvases {
  const lines = hairlines();
  return { normal: normalCanvas(`${key}-n`, SIZE, SIZE, lines, 0.12, 0.24), rough: grayCanvas(`${key}-r`, SIZE, SIZE, lines.map((v) => 0.24 + v * 0.14)) };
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

/** 브러시드 메탈의 색: 헤어라인이 비치는 만큼만 아주 옅게 */
function drawBrushed(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const lines = hairlines();
  paintTone(ctx, w, h, '#e4e4e4', (i) => 0.965 + lines[i] * 0.07);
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

/** 직접 놓는 러그의 무채색 무늬 (재질 색을 곱해 씀). 크기를 조절할 때마다 새로 그리므로 캐시에 쌓지 않음 */
export function drawRugPattern(wCm: number, hCm: number, round: boolean): HTMLCanvasElement {
  const px = Math.min(3, SIZE / Math.max(wCm, hCm));
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.max(32, Math.round(wCm * px)));
  const h = (canvas.height = Math.max(32, Math.round(hCm * px)));
  const ctx = canvas.getContext('2d', CPU_CANVAS);
  if (!ctx) return canvas;
  if (!round) {
    drawRug(ctx, w, h, '#f4f4f4', '#a29d96', px);
    return canvas;
  }
  ctx.fillStyle = '#f4f4f4';
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, rng(31), Math.round((w * h) / 10), ['#ffffff', '#9e9e9e'], [0.04, 0.14]);
  ctx.strokeStyle = '#a29d96';
  for (const [inset, width, alpha] of [[7, 2.5, 0.85], [11, 0.9, 0.5]]) {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width * px;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - inset * px, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

/** 모서리가 둥근 사각형 경로 */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 노트북·모니터 화면: 새벽 능선 월페이퍼 위에 일정 앱 창 하나 (상표·로고 없음). 좌표는 1280×800 기준 */
/** 노을 진 능선 (노트북 바탕 화면 · 이동식 TV 화면) */
function drawRidges(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.scale(w / 1280, h / 800);
  const sky = ctx.createLinearGradient(0, 0, 0, 800);
  for (const [at, color] of [[0, '#48698f'], [0.42, '#8fb0c9'], [0.68, '#e9cdb1'], [1, '#f3dcc3']] as const) sky.addColorStop(at, color);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 800);
  const sun = ctx.createRadialGradient(930, 470, 0, 930, 470, 300);
  sun.addColorStop(0, 'rgba(255,240,214,0.95)');
  sun.addColorStop(0.14, 'rgba(255,232,198,0.5)');
  sun.addColorStop(1, 'rgba(255,226,190,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 1280, 800);
  // 멀수록 옅은 능선 네 겹
  for (const [y, amp, freq, phase, color] of [[520, 34, 0.0052, 0.4, '#a3b6c0'], [578, 42, 0.0041, 2.1, '#7d97a5'], [646, 38, 0.0049, 4.4, '#557382'], [716, 30, 0.0036, 1.2, '#33505e']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 800);
    for (let x = 0; x <= 1280; x += 8) ctx.lineTo(x, y - amp * Math.sin(x * freq + phase) - amp * 0.4 * Math.sin(x * freq * 2.7 + phase * 3));
    ctx.lineTo(1280, 800);
    ctx.fill();
  }
}

function drawScreen(ctx: CanvasRenderingContext2D, w: number, h: number) {
  drawRidges(ctx, w, h);

  const box = (x: number, y: number, bw: number, bh: number, r: number, color: string) => {
    roundRect(ctx, x, y, bw, bh, r);
    ctx.fillStyle = color;
    ctx.fill();
  };
  // 위쪽 메뉴 막대와 아래쪽 앱 선반
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(0, 0, 1280, 26);
  for (const [x, bw] of [[20, 14], [48, 62], [122, 40], [174, 46], [1130, 18], [1160, 18], [1194, 64]]) box(x, 9, bw, 8, 4, 'rgba(24,36,50,0.62)');
  box(452, 724, 376, 60, 18, 'rgba(255,255,255,0.34)');
  ['#4f7cac', '#7fa99b', '#e0a458', '#c8553d', '#ede6da', '#5b5f97', '#33415c'].forEach((c, i) => box(466 + i * 51, 734, 40, 40, 10, c));

  // 일정 앱 창: 옆 목록 + 달력 칸 + 할 일
  // 창 그림자는 겹쳐 그린 반투명 테두리로: shadowBlur 는 이 크기에서 0.4초 넘게 걸려 첫 화면이 늦어짐
  for (let g = 36; g > 0; g -= 4) box(150 - g, 106 - g, 800 + g * 2, 560 + g * 2, 14 + g, 'rgba(12,22,34,0.05)');
  box(150, 86, 800, 560, 14, '#fbfaf8');
  ctx.save();
  roundRect(ctx, 150, 86, 800, 560, 14);
  ctx.clip();
  ctx.fillStyle = '#efece6';
  ctx.fillRect(150, 86, 190, 560);
  ctx.restore();
  ['#e9695f', '#eebd4f', '#63c155'].forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(174 + i * 20, 108, 6, 0, Math.PI * 2);
    ctx.fill();
  });
  [0, 1, 2, 3, 4, 5].forEach((i) => {
    if (i === 1) box(164, 178, 162, 34, 8, '#dcd6ca');
    box(178, 150 + i * 40, 12, 12, 4, ['#4f7cac', '#c8553d', '#7fa99b', '#e0a458', '#5b5f97', '#9aa3ad'][i]);
    box(200, 152 + i * 40, [74, 96, 60, 84, 70, 52][i], 8, 4, 'rgba(60,56,50,0.55)');
  });
  box(372, 118, 188, 20, 6, '#2f3a45');
  box(372, 150, 124, 9, 4, 'rgba(47,58,69,0.35)');
  box(846, 118, 76, 28, 8, '#c8553d');
  box(864, 128, 40, 8, 4, 'rgba(255,255,255,0.92)');
  const events: [number, number, number, string][] = [[0, 0.1, 1.2, '#cfdceb'], [1, 1.3, 1.4, '#f1d6cd'], [2, 0.4, 0.9, '#d7e6df'], [2, 2.4, 1.1, '#f4e3c6'], [3, 1.1, 1.8, '#cfdceb'], [4, 0.2, 0.8, '#dcdbeb'], [4, 1.9, 1.5, '#d7e6df']];
  ctx.fillStyle = 'rgba(47,58,69,0.1)';
  for (let i = 0; i <= 5; i++) ctx.fillRect(372 + i * 110, 190, 1.5, 420);
  for (let i = 0; i <= 4; i++) ctx.fillRect(372, 220 + i * 97, 550, 1.5);
  for (let i = 0; i < 5; i++) box(410 + i * 110, 198, 34, 9, 4, 'rgba(47,58,69,0.42)');
  for (const [col, from, len, color] of events) {
    const [x, y] = [377 + col * 110, 224 + from * 97];
    box(x, y, 100, len * 97 - 6, 7, color);
    box(x + 10, y + 12, 58, 8, 4, 'rgba(47,58,69,0.6)');
    box(x + 10, y + 27, 36, 6, 3, 'rgba(47,58,69,0.32)');
  }
}

/** 스탠드 갓 발광: 안쪽 전구 높이가 가장 밝고 위아래로 갈수록 은은하게. 빛이 천을 지나며 드러나는 실 결을 살짝 */
function drawLampShade(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const across = stripes(w, 48, 91);
  const down = stripes(h, 40, 92);
  const drift = stripes(w, 5, 93);
  paintTone(ctx, w, h, '#ffffff', (_, x, y) => {
    const t = y / (h - 1);
    // 위 가장자리 0.42 → 전구 높이 1 → 아래 가장자리 0.66
    const glow = t < 0.56 ? 0.42 + 0.58 * Math.sin((t / 0.56) * (Math.PI / 2)) ** 1.6 : 1 - 0.34 * ((t - 0.56) / 0.44) ** 1.7;
    return glow * (0.9 + 0.06 * across(x) + 0.05 * down(y) + 0.04 * drift(x));
  });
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

/** 거울면: 위는 밝은 벽, 아래는 바닥이 비친 듯한 옅은 명암 + 비스듬한 빛줄기 */
function drawMirror(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, w * 0.25, h);
  g.addColorStop(0, '#f3f7f9');
  g.addColorStop(0.5, '#dde5e9');
  g.addColorStop(0.78, '#c3c9ca');
  g.addColorStop(1, '#b9ad9c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // 가운데를 지나는 빛줄기: 작은 화장대 거울에도 한 줄은 걸림
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.62);
  for (const [y, width, alpha] of [[-h * 0.24, h * 0.07, 0.4], [-h * 0.03, h * 0.045, 0.5], [h * 0.03, h * 0.014, 0.42], [h * 0.25, h * 0.06, 0.3]]) {
    const band = ctx.createLinearGradient(0, y - width / 2, 0, y + width / 2);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.22, `rgba(255,255,255,${alpha})`);
    band.addColorStop(0.78, `rgba(255,255,255,${alpha})`);
    band.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = band;
    ctx.fillRect(-h, y - width / 2, h * 2, width);
  }
}

/** 세탁기 유리문 안쪽: 깊숙이 보이는 스테인리스 드럼과 구멍, 날개 셋. 가운데 = 문의 가운데 */
function drawDrum(ctx: CanvasRenderingContext2D, w: number) {
  const c = w / 2;
  const disc = (r: number, stops: [number, string][], dy = 0) => {
    const g = ctx.createRadialGradient(c, c + dy, 0, c, c, r);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.fillStyle = '#06080a';
  ctx.fillRect(0, 0, w, w);
  // 드럼 옆면: 문 가까이는 그늘, 안으로 갈수록 희미하게 밝아짐
  disc(c * 0.9, [[0, '#3a4148'], [0.62, '#343a41'], [0.86, '#1b2026'], [1, '#090b0e']]);
  // 옆면의 물구멍: 안쪽으로 갈수록 촘촘하고 작게
  for (const [ring, n, size] of [[0.8, 30, 0.018], [0.71, 30, 0.0145], [0.635, 30, 0.012], [0.575, 30, 0.01]]) {
    for (let i = 0; i < n; i++) {
      const a = ((i + (ring * 100) % 2) / n) * Math.PI * 2;
      ctx.fillStyle = 'rgba(5,7,9,0.75)';
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * ring * c, c + Math.sin(a) * ring * c, size * c, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 옆면에서 튀어나온 날개 셋
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const g = ctx.createLinearGradient(c + Math.cos(a) * c * 0.5, c + Math.sin(a) * c * 0.5, c + Math.cos(a) * c * 0.86, c + Math.sin(a) * c * 0.86);
    g.addColorStop(0, '#59626b');
    g.addColorStop(1, '#14181c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.86, a - 0.11, a + 0.11);
    ctx.arc(c, c, c * 0.5, a + 0.09, a - 0.09, true);
    ctx.fill();
  }
  // 뒤판과 축
  disc(c * 0.52, [[0, '#525a63'], [0.7, '#444b53'], [0.94, '#2b3137'], [1, '#171b1f']]);
  disc(c * 0.12, [[0, '#7a838c'], [0.8, '#4a525a'], [1, '#262b30']]);
  // 위쪽은 문틀 그늘, 왼쪽 위에는 유리에 비친 옅은 빛
  const shade = ctx.createLinearGradient(0, 0, 0, w);
  shade.addColorStop(0, 'rgba(0,0,0,0.6)');
  shade.addColorStop(0.5, 'rgba(0,0,0,0.05)');
  shade.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, w);
}

/** 창 모양으로 은은하게 밝은 빛 (발광맵: 가운데 60% = 창, 바깥으로 갈수록 어두움). 커튼·롤스크린에 비친 햇빛 */
function drawPaneGlow(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.createImageData(w, h);
  const inPane = (t: number) => {
    const k = Math.min(1, Math.max(0, (Math.abs(t - 0.5) - 0.24) / 0.22));
    return 1 - k * k * (3 - 2 * k);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = 255 * (0.2 + 0.8 * inPane((x + 0.5) / w) * inPane((y + 0.5) / h));
      img.data.set([v, v, v, 255], (y * w + x) * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** 가운데가 진하고 가장자리로 사라지는 둥근 점 (알파맵: 액자 둘레 그림자) */
function drawSoftSpot(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  for (let i = 0; i <= 8; i++) {
    const v = Math.round(255 * (0.5 + 0.5 * Math.cos((Math.PI * i) / 8)));
    g.addColorStop(i / 8, `rgb(${v},${v},${v})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/* ---------- 욕실 타일 ---------- */

/** 줄눈 (px): 이 거리 안은 줄눈, 바깥은 타일. 모서리는 살짝 둥글게 */
const GROUT = { from: 0.55, to: 1.7, round: 3.2 };
const ramp = (v: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 타일 cols×rows 장이 놓인 한 장의 그림. 줄눈이 그림 가장자리에 걸쳐 있어 반복해도 이어짐 */
function tileSheet(w: number, h: number, cols: number, rows: number, seed: number) {
  const rand = rng(seed);
  const tones = Array.from({ length: cols * rows }, () => rand() - 0.5);
  const [tw, th] = [w / cols, h / rows];
  const edge = new Float32Array(w * h);
  const tone = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const [px, py] = [x + 0.5, y + 0.5];
      const [fx, fy] = [px % tw, py % th];
      edge[i] = Math.min(fx, tw - fx, fy, th - fy);
      tone[i] = tones[Math.floor(py / th) * cols + Math.floor(px / tw)];
    }
  }
  return { edge, tone };
}

/** 고른 색의 타일과 줄눈. spread = 장마다 다른 밝기, gloss = 타일의 거칠기 */
function tileTexture(key: string, size: [number, number], tile: [number, number], grid: [number, number], look: { color: string; grout: number; spread: number; gloss: number; seed: number }) {
  const [w, h] = size;
  const sheet = () => tileSheet(w, h, ...grid, look.seed);
  return makeSpec(
    key,
    size,
    tile,
    (ctx) => {
      const { edge, tone } = sheet();
      paintTone(ctx, w, h, look.color, (i) => look.grout + (1 + tone[i] * look.spread - look.grout) * ramp(edge[i], GROUT.from, GROUT.to));
    },
    () => {
      const { edge, tone } = sheet();
      return {
        normal: normalCanvas(`${key}-n`, w, h, edge.map((e) => ramp(e, 0, GROUT.round)), 0.55, 0.55),
        rough: grayCanvas(`${key}-r`, w, h, edge.map((e, i) => 0.92 + (look.gloss + tone[i] * 0.05 - 0.92) * ramp(e, GROUT.from, GROUT.to))),
      };
    },
  );
}

/** 욕실 벽: 60×30cm 흰 유광 타일 */
export const bathWallTexture = () => tileTexture('bath-wall', [SIZE, SIZE / 2], [1.2, 0.6], [2, 2], { color: '#f7f8f8', grout: 0.8, spread: 0.02, gloss: 0.3, seed: 41 });
/** 욕실 바닥: 30×30cm 밝은 회색 무광 타일 */
export const bathFloorTexture = () => tileTexture('bath-floor', [SIZE / 2, SIZE / 2], [0.6, 0.6], [2, 2], { color: '#d3d7da', grout: 0.82, spread: 0.035, gloss: 0.55, seed: 43 });

/* ---------- 공개 API ---------- */

export const veneerTexture = () => makeSpec('veneer', [SIZE, SIZE], [0.9, 0.9], drawVeneer, () => veneerRelief('veneer'));
/** 도장 가구(옷장·화장대·액자)의 반무광 겉면 */
export const lacquerTexture = () =>
  makeSpec(
    'lacquer',
    [SIZE, SIZE],
    [0.4, 0.4],
    (ctx, w, h) => {
      const { grain, cloud } = lacquerLayers();
      paintTone(ctx, w, h, '#ffffff', (i) => 0.972 + (grain[i] - 0.5) * 0.03 + (cloud[i] - 0.5) * 0.025);
    },
    () => lacquerRelief('lacquer'),
  );
/** 실내뷰 천장의 고운 엠보싱 벽지 */
export const plasterTexture = () =>
  makeSpec(
    'plaster',
    [SIZE, SIZE],
    [0.6, 0.6],
    (ctx, w, h) => {
      const { grain, wave } = plasterLayers();
      paintTone(ctx, w, h, '#ffffff', (i) => 0.975 + (grain[i] - 0.5) * 0.035 + (wave[i] - 0.5) * 0.02);
    },
    () => plasterRelief('plaster'),
  );
/** 의자·쿠션·헤드보드용 린넨 (실 간격 약 2.8mm) */
export const fabricTexture = () =>
  makeSpec('fabric', [SIZE, SIZE], [0.36, 0.36], (c, w, h) => drawCloth(c, w, h, linenField(4, 11), 0.2, 11), () => clothRelief('fabric', linenField(4, 11), 0.95), true);
/** 소파·빈백·스툴용 부클레 (고리 지름 약 6mm) */
export const boucleTexture = () =>
  makeSpec('boucle', [SIZE, SIZE], [0.42, 0.42], (c, w, h) => drawCloth(c, w, h, boucleField(80, 17), 0.24, 17), () => clothRelief('boucle', boucleField(80, 17), 1.5), true);
/** 이불·베개·매트리스용 면 */
export const beddingTexture = () =>
  makeSpec(
    'bedding',
    [SIZE, SIZE],
    [0.52, 0.52],
    (c, w, h) => {
      const { grain, pinch } = cottonLayers(23);
      paintTone(c, w, h, '#f8f8f8', (i) => 0.965 + (grain[i] - 0.5) * 0.05 + (pinch[i] - 0.5) * 0.035);
    },
    () => cottonRelief('bedding', 23),
  );
/** 러그용 굵은 직조: 색은 rugTexture 가 담당하고 노멀·거칠기만 사용 */
export const rugWeaveTexture = () =>
  makeSpec('rug-weave', [SIZE, SIZE], [0.56, 0.56], (c, w, h) => drawCloth(c, w, h, boucleField(72, 31), 0.2, 31), () => clothRelief('rug-weave', boucleField(72, 31), 1.7), true);
export const brushedTexture = () => makeSpec('brushed', [SIZE, SIZE], [0.6, 0.5], drawBrushed, () => brushedRelief('brushed'));
export const skyTexture = (night: boolean) => makeSpec(`sky-${night ? 'night' : 'day'}`, [SIZE, SIZE], [1, 1], night ? drawSkyNight : drawSkyDay);
export const screenTexture = () => makeSpec('screen', [1280, 800], [1, 1], drawScreen);
export const tvScreenTexture = () => makeSpec('tv-screen', [640, 400], [1, 1], drawRidges);
export const lampShadeTexture = () => makeSpec('lamp-shade', [128, 64], [1, 1], drawLampShade);
export const edgeFadeTexture = () => makeSpec('edge-fade', [8, 64], [1, 1], drawEdgeFade);
export const mirrorTexture = () => makeSpec('mirror', [256, SIZE], [1, 2], drawMirror);
export const drumTexture = () => makeSpec('drum', [256, 256], [0.4, 0.4], drawDrum);
export const softSpotTexture = () => makeSpec('soft-spot', [64, 64], [1, 1], drawSoftSpot);
export const paneGlowTexture = () => makeSpec('pane-glow', [64, 64], [1, 1], drawPaneGlow);
/** 러그 크기(cm)에 맞춰 테두리 두께가 일정하도록 캔버스 비율을 맞춤 */
export function rugTexture(wCm: number, hCm: number, base: string, band: string): TextureSpec {
  const pxPerCm = Math.min(3, SIZE / Math.max(wCm, hCm));
  const w = Math.max(32, Math.round(wCm * pxPerCm));
  const h = Math.max(32, Math.round(hCm * pxPerCm));
  return makeSpec(`rug-${w}x${h}-${base}-${band}`, [w, h], [1, 1], (c, cw, ch) => drawRug(c, cw, ch, base, band, pxPerCm));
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
function mipChain(canvas: HTMLCanvasElement, calm: boolean): HTMLCanvasElement[] {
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
  if (calm) {
    // 큰 얼룩과 굴곡만 남은 작은 축소본을 덧칠해 잔무늬를 지움
    const blurred = levels.find((l) => l.width <= CALM_FROM) ?? levels[levels.length - 1];
    CALM.forEach((amount, i) => {
      const level = levels[i + 1];
      const ctx = level && level.width > blurred.width && level.getContext('2d', CPU_CANVAS);
      if (!ctx) return;
      ctx.globalAlpha = amount;
      ctx.drawImage(blurred, 0, 0, level.width, level.height);
      ctx.globalAlpha = 1;
    });
  }
  return levels;
}

/** 절반 · 1/4 · 1/8 … 로 줄인 그림에서 잔무늬를 지우는 정도 */
const CALM = [0.45, 0.85, 1, 1];
/** 잔무늬를 지울 때 남기는 큰 굴곡의 해상도 (px) */
const CALM_FROM = 16;

/** 비스듬히 누운 면(마루·천장·침대)의 무늬를 멀리까지 또렷하게. 기기가 낼 수 있는 값이 더 작으면 three.js 가 거기에 맞춤 */
const ANISOTROPY = 16;

/** 캔버스 → Three.js 텍스처 (반복 설정 포함). 같은 캔버스를 쓰는 텍스처는 GPU 메모리를 함께 씀 */
export function canvasTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, rotation = 0, srgb = true, calm = false): CanvasTexture {
  const t = new CanvasTexture(canvas);
  const shared = uploads.get(canvas) ?? { source: t.source, mipmaps: mipChain(canvas, calm) };
  uploads.set(canvas, shared);
  t.source = shared.source;
  t.mipmaps = shared.mipmaps;
  t.generateMipmaps = false;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.rotation = rotation;
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = ANISOTROPY;
  return t;
}

export const createTexture = (s: TextureSpec, repeatX = 1, repeatY = 1, rotation = 0, srgb = true) =>
  canvasTexture(s.canvas, repeatX, repeatY, rotation, srgb, s.calm);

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
  return {
    map: canvasTexture(s.canvas, repeatX, repeatY, rotation, true, s.calm),
    normalMap: canvasTexture(relief.normal, repeatX, repeatY, rotation, false, s.calm),
    roughnessMap: canvasTexture(relief.rough, repeatX, repeatY, rotation, false, s.calm),
  };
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
