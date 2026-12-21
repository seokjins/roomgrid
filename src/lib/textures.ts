import { useEffect, useMemo } from 'react';
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import type { FloorPreset, WallPreset } from '../data/interiorCatalog';

/**
 * 외부 이미지 없이 캔버스에 직접 그리는 절차적 텍스처.
 * 캔버스는 키별로 한 번만 그리고 캐시한다.
 */

export interface TextureSpec {
  key: string;
  canvas: HTMLCanvasElement;
  /** 텍스처 한 장이 덮는 실제 크기 (m) */
  tileW: number;
  tileH: number;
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
  const ctx = canvas.getContext('2d');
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

function makeSpec(key: string, size: [number, number], tile: [number, number], draw: Draw): TextureSpec {
  return spec(key, () => ({ key, canvas: cached(key, size[0], size[1], draw), tileW: tile[0], tileH: tile[1] }));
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

/** 원목 마루: 판재 + 줄눈(이음새) + 나뭇결 */
function drawPlanks(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, accent: string, seed: number) {
  const rand = rng(seed);
  const rows = 6; // 1m 에 약 16.7cm 폭 마루 6줄
  const rowH = h / rows;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    let x = -rand() * w * 0.6;
    while (x < w) {
      const len = w * (0.38 + rand() * 0.45);
      const tone = shade(base, (rand() - 0.5) * 0.18);
      const plankSeed = rand() * 1e6;
      // 가로로 반복되도록 좌우 경계에 걸친 판재는 반대편에도 그림
      for (const dx of [0, w, -w]) {
        if (x + dx > w || x + dx + len < 0) continue;
        woodGrain(ctx, x + dx, y, len, rowH, tone, accent, rng(plankSeed));
        // 판재 끝 이음새: 어두운 줄눈 + 밝은 모서리(면취)
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(x + dx + len - 2, y, 2, rowH);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.12;
        ctx.fillRect(x + dx + len, y, 1.5, rowH);
        ctx.globalAlpha = 1;
      }
      x += len;
    }
    // 줄 사이 이음새
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(0, y, w, 2.2);
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.1;
    ctx.fillRect(0, y + 2.2, w, 1.5);
    ctx.globalAlpha = 1;
  }
  speckle(ctx, w, h, rand, 9000, [accent, '#ffffff'], [0.02, 0.06]);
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

/** 직조 패브릭: 가로·세로 실이 교차하는 짜임 + 보풀 노이즈 */
function drawWeave(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, seed: number, cell = 4) {
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      const over = ((x / cell) + (y / cell)) % 2 === 0;
      const v = (rand() - 0.5) * 0.14;
      ctx.fillStyle = shade(base, over ? 0.07 + v : -0.07 + v);
      if (over) ctx.fillRect(x, y + 0.5, cell, cell - 1);
      else ctx.fillRect(x + 0.5, y, cell - 1, cell);
    }
  }
  speckle(ctx, w, h, rand, Math.round((w * h) / 18), ['#ffffff', shade(base, -0.4)], [0.03, 0.1]);
}

/** 바닥 전체 카펫 (아이보리 러그 프리셋) */
function drawCarpet(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, accent: string, seed: number) {
  drawWeave(ctx, w, h, base, seed, 3);
  const rand = rng(seed + 1);
  speckle(ctx, w, h, rand, 6000, [accent, shade(base, 0.3)], [0.05, 0.14], 1.5);
}

/** 템바보드: 둥근 세로 슬랫의 음영 */
function drawTambour(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, grain: string) {
  const count = 32; // 1m 에 32개 슬랫 (약 3cm)
  const pitch = w / count;
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const x = i * pitch;
    const g = ctx.createLinearGradient(x, 0, x + pitch, 0);
    g.addColorStop(0, shade(color, -0.32));
    g.addColorStop(0.18, shade(color, -0.05));
    g.addColorStop(0.45, shade(color, 0.14));
    g.addColorStop(0.8, shade(color, -0.08));
    g.addColorStop(1, shade(color, -0.4));
    ctx.fillStyle = g;
    ctx.fillRect(x + pitch * 0.06, 0, pitch * 0.88, h);
  }
  const rand = rng(99);
  for (let i = 0; i < 900; i++) {
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = grain;
    ctx.fillRect(rand() * w, rand() * h, 1, 2 + rand() * 6);
  }
  ctx.globalAlpha = 1;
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
  drawWeave(ctx, w, h, base, 31, 3);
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

/** 벽 모서리 쪽 바닥 그늘 (알파맵: 위쪽 흰색 = 진함 → 아래 검정 = 투명) */
function drawEdgeFade(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.3, '#5a5a5a');
  g.addColorStop(1, '#000000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/* ---------- 공개 API ---------- */

/** 프리셋별로 항상 같은 객체를 돌려줘 텍스처가 매 렌더마다 재생성되지 않게 함 */
export function floorTexture(p: FloorPreset): TextureSpec {
  const seed = seedOf(p.id);
  switch (p.pattern) {
    case 'planks':
      return makeSpec(p.id, [1024, 1024], [1, 1], (c, w, h) => drawPlanks(c, w, h, p.base, p.accent, seed));
    case 'tile':
      return makeSpec(p.id, [1024, 1024], [1.2, 1.2], (c, w, h) => drawTile(c, w, h, p.base, p.accent, seed));
    case 'carpet':
      return makeSpec(p.id, [512, 512], [0.6, 0.6], (c, w, h) => drawCarpet(c, w, h, p.base, p.accent, seed));
  }
}

export function accentWallTexture(p: WallPreset): TextureSpec | null {
  const accent = p.accent;
  if (accent?.pattern !== 'tambour') return null;
  const { color, grain = '#6b4a2f' } = accent;
  return makeSpec(p.id, [1024, 64], [1, 2.4], (c, w, h) => drawTambour(c, w, h, color, grain));
}

export const veneerTexture = () => makeSpec('veneer', [512, 512], [0.9, 0.9], drawVeneer);
export const fabricTexture = () => makeSpec('fabric', [256, 256], [0.12, 0.12], (c, w, h) => drawWeave(c, w, h, '#e6e6e6', 11));
export const brushedTexture = () => makeSpec('brushed', [512, 128], [0.3, 0.08], drawBrushed);
export const screenTexture = () => makeSpec('screen', [320, 200], [1, 1], drawScreen);
export const edgeFadeTexture = () => makeSpec('edge-fade', [8, 64], [1, 1], drawEdgeFade);
export const posterTexture = (variant: number) =>
  makeSpec(`poster-${variant % 3}`, [240, 300], [1, 1], (c, w, h) => drawPoster(c, w, h, variant));

/** 러그 크기(cm)에 맞춰 테두리 두께가 일정하도록 캔버스 비율을 맞춤 */
export function rugTexture(wCm: number, hCm: number, base: string, band: string): TextureSpec {
  const pxPerCm = 3;
  const w = Math.max(32, Math.round(Math.min(wCm, 400) * pxPerCm));
  const h = Math.max(32, Math.round(Math.min(hCm, 400) * pxPerCm));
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

/** 캔버스 → Three.js 텍스처 (반복 설정 포함) */
export function createTexture(s: TextureSpec, repeatX = 1, repeatY = 1, rotation = 0, srgb = true): CanvasTexture {
  const t = new CanvasTexture(s.canvas);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.rotation = rotation;
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * 면 크기에 맞춰 반복되는 Three.js 텍스처 (언마운트·변경 시 해제).
 * offsetX/Y(m): 문·창 구멍으로 나뉜 벽 조각끼리 무늬가 끊기지 않게 벽 시작점 기준 위치만큼 밀어 줌
 */
export function useTiledTexture(s: TextureSpec | null, widthM: number, heightM: number, offsetX = 0, offsetY = 0): Texture | null {
  const tex = useMemo(() => {
    if (!s) return null;
    const t = createTexture(s, widthM / s.tileW, heightM / s.tileH);
    t.offset.set(offsetX / s.tileW, offsetY / s.tileH);
    return t;
  }, [s, widthM, heightM, offsetX, offsetY]);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}
