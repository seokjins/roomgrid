import type { FinishPreset, FloorPattern, WallPattern } from '../data/interiorCatalog';
import { CPU_CANVAS, anisoNoise, fbm, forgetRelief, grayCanvas, normalCanvas, type Field } from './relief';
import {
  SIZE,
  drawWeave,
  fieldOf,
  forgetTexture,
  makeSpec,
  paintTone,
  rng,
  seedOf,
  shade,
  speckle,
  weaveField,
  weaveRelief,
  woodGrain,
  type Draw,
  type ReliefCanvases,
  type TextureSpec,
} from './textures';

/**
 * 벽·바닥 마감재 18종의 절차적 PBR 텍스처 (512px 캔버스, 외부 이미지 없음). 원목 마루와 주요 벽 마감은 고화질에서 1024px 로 그린다.
 * 색 맵에는 흰 바탕에 명암과 무늬(나뭇결·줄눈·돌 칩…)만 그리고, 실제 색은 재질 색으로 곱한다.
 * 그래서 색을 바꿔도 텍스처를 다시 그리지 않고, 무늬·요철·광택이 그대로 남는다.
 */

interface Finish {
  /** 텍스처 한 장이 덮는 실제 크기 (m) */
  tile: [number, number];
  /** 요철 세기 (normalScale) */
  bump: number;
  /** 무늬를 돌려 까는 각도 (rad) */
  turn?: number;
  draw: Draw;
  relief: (key: string) => ReliefCanvases;
  /** 목록 미리보기에 담을 폭 (m) 과 무늬가 옅은 마감의 대비 배율 */
  view: number;
  contrast?: number;
  /** 입체 형상이 무늬를 대신하는 마감(템바보드·웨인스코팅)의 미리보기용 그림 */
  thumb?: { tile: [number, number]; draw: Draw };
}

type Rgb = [number, number, number];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** a→b 구간에서 0→1 로 부드럽게 */
const ramp = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const field = (at: (i: number, x: number, y: number) => number, size = SIZE): Field => {
  const f = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) f[i] = at(i, x, y);
  return f;
};

/** 픽셀마다 채널별 명암(0~1)을 계산해 칠함 */
function paintRgb(ctx: CanvasRenderingContext2D, w: number, h: number, at: (out: Rgb, i: number, x: number, y: number) => void) {
  const img = ctx.createImageData(w, h);
  const c: Rgb = [0, 0, 0];
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      at(c, i, x, y);
      for (let k = 0; k < 3; k++) img.data[i * 4 + k] = c[k] * 255;
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** 색 그림과 요철이 같은 층을 두 번 계산하지 않게 나눠 씀. 요철까지 만들고 나면 놓아 줌 */
function share<T>(make: () => T) {
  let kept: T | undefined;
  return {
    get: () => (kept ??= make()),
    take: () => {
      const v = kept ?? make();
      kept = undefined;
      return v;
    },
  };
}

const maps = (key: string, height: Field, rough: Field, kx: number, ky = kx, size = SIZE): ReliefCanvases => ({
  normal: normalCanvas(`${key}-n`, size, size, height, kx, ky),
  rough: grayCanvas(`${key}-r`, size, size, rough),
});

/* ---------- 원목 마루 ---------- */

/** 고화질 원목 마루의 해상도 (px). 아래 함수들의 size 는 512 또는 이 값, k = size / 512 */
export const FINE_SIZE = 1024;

/** 판재 한 장 (px). upright 면 세로로 놓여 x 방향 폭이 hgt, y 방향 길이가 len */
interface Board {
  x: number;
  y: number;
  len: number;
  hgt: number;
  upright: boolean;
  /** 판재별 명도 차이 (-0.5~0.5) */
  tone: number;
  /** 판재별 광택 차이 (0~1) */
  gloss: number;
  seed: number;
}

/** 마루 한 장이 덮는 크기 (m): 결 방향으로 길게 잡아 같은 무늬가 자주 반복되지 않게 */
const PLANK_TILE: [number, number] = [1.92, 0.96];

/** 나란히 깐 판재 배치: 색·높이·거칠기 맵이 같은 배치를 공유해 이음새와 결이 정확히 겹침 */
function plankLayout(seed: number, rows: number, size: number, wide = false): Board[] {
  const rand = rng(seed);
  const hgt = size / rows;
  const out: Board[] = [];
  for (let r = 0; r < rows; r++) {
    // 줄마다 시작점을 어긋나게, 판재들이 한 바퀴를 정확히 채우도록 (좌우 반복 시 이음새 없음)
    const few = rand() > 0.5;
    const cuts = wide ? (few ? [0] : [0, 0.42 + rand() * 0.16]) : few ? [0, 0.36 + rand() * 0.28] : [0, 0.28 + rand() * 0.1, 0.62 + rand() * 0.12];
    const start = rand() * size;
    cuts.forEach((c, i) => {
      const next = i + 1 < cuts.length ? cuts[i + 1] : 1;
      out.push({ x: (start + c * size) % size, y: r * hgt, len: (next - c) * size, hgt, upright: false, tone: rand() - 0.5, gloss: rand(), seed: rand() * 1e6 });
    });
  }
  return out;
}

/** 헤링본: 폭 9cm × 길이 45cm 판재가 계단처럼 맞물림. 45° 돌려 깔면 V 자 무늬가 됨 */
const HERRING = 10;
const HERRING_TILE = 0.9;
function herringLayout(seed: number, size: number): Board[] {
  const rand = rng(seed);
  const u = size / HERRING;
  const board = (x: number, y: number, upright: boolean): Board => ({
    x: ((x + HERRING) % HERRING) * u,
    y: y * u,
    len: 5 * u,
    hgt: u,
    upright,
    // 결 방향이 다른 두 줄은 빛을 다르게 받아 V 자가 또렷해 보임
    tone: (rand() - 0.5) * 0.9 + (upright ? -0.28 : 0.12),
    gloss: rand(),
    seed: rand() * 1e6,
  });
  return Array.from({ length: HERRING }, (_, i) => [board(i, i, false), board(i - 1, i, true)]).flat();
}

/** 판재마다 (0,0)-(len,hgt) 좌표로 그림. 경계에 걸친 판재는 반대편에도 그림 */
function eachBoard(ctx: CanvasRenderingContext2D, boards: Board[], size: number, draw: (b: Board) => void) {
  for (const b of boards) {
    const w = b.upright ? b.hgt : b.len;
    const h = b.upright ? b.len : b.hgt;
    for (const dx of b.x + w > size + 0.01 ? [0, -size] : [0]) {
      for (const dy of b.y + h > size + 0.01 ? [0, -size] : [0]) {
        ctx.save();
        ctx.translate(b.x + dx + (b.upright ? b.hgt : 0), b.y + dy);
        if (b.upright) ctx.rotate(Math.PI / 2);
        draw(b);
        ctx.restore();
      }
    }
  }
}

/** 판재 한 장의 결. 판재마다 결이 조금씩 기울고(±1.5°) 절반은 반대로 뒤집혀, 같은 무늬가 나란히 보이지 않음 */
function boardGrain(ctx: CanvasRenderingContext2D, b: Board, base: string, dark: string, k: number) {
  const rand = rng(b.seed + 7);
  const lean = (rand() - 0.5) * 0.052;
  const flip = rand() > 0.5 ? -1 : 1;
  const over = (Math.abs(lean) * b.len) / 2 + 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, b.len, b.hgt);
  ctx.clip();
  ctx.translate(b.len / 2, b.hgt / 2);
  ctx.scale(flip, 1);
  ctx.rotate(lean);
  woodGrain(ctx, -b.len / 2 - over, -b.hgt / 2 - over, b.len + over * 2, b.hgt + over * 2, base, dark, rng(b.seed), k);
  ctx.restore();
}

/** 판재별 바탕색 (흰 바탕 기준): 명도 차이에 더해 붉은 기가 도는 판과 차분한 판을 섞음 */
function boardTone(b: Board, light: number, spread: number) {
  const hue = (rng(b.seed + 19)() - 0.5) * 0.075;
  const v = light * (1 + b.tone * spread);
  return `rgb(${[1 + hue, 1, 1 - hue * 1.5].map((c) => Math.round(Math.min(255, 255 * v * c))).join()})`;
}

/** 이음새 줄 두께 (px): 판재의 긴 변 · 짧은 변 */
const seam = (k: number) => (k > 1 ? [2, 1.4] : [1.4, 1.2]);

/** 원목 마루: 판재별 색 차이 + 나뭇결 + 줄눈(이음새). dark = 결의 색 (흰 바탕 기준) */
function drawBoards(ctx: CanvasRenderingContext2D, boards: Board[], dark: string, seed: number, size: number, outline = false) {
  const k = size / SIZE;
  const [long, short] = seam(k);
  eachBoard(ctx, boards, size, (b) => {
    boardGrain(ctx, b, boardTone(b, 0.855, 0.24), dark, k);
    ctx.fillStyle = shade(dark, -0.35);
    // V 자 홈의 어깨: 이음새 양옆으로 옅게 번지는 그늘
    ctx.globalAlpha = 0.16;
    ctx.fillRect(0, long, b.len, long * 0.8);
    ctx.fillRect(0, b.hgt - long * 0.8, b.len, long * 0.8);
    ctx.fillRect(b.len - short * 2, 0, short, b.hgt);
    ctx.globalAlpha = 0.72;
    ctx.fillRect(b.len - short, 0, short, b.hgt);
    ctx.fillRect(0, 0, b.len, long);
    if (outline) {
      ctx.fillRect(0, 0, k, b.hgt);
      ctx.fillRect(0, b.hgt - k, b.len, k);
    }
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.1;
    ctx.fillRect(0, 0, k, b.hgt);
    ctx.fillRect(0, long * 1.8, b.len, 1);
    ctx.globalAlpha = 1;
  });
  speckle(ctx, size, size, rng(seed + 1), 5000 * k * k, [dark, '#ffffff'], [0.02, 0.06]);
}

/**
 * 마루 노멀·거칠기: 결은 얕게, 이음새는 V 자로 깊게. 이음새 홈은 거칠고(0.95 이상), 마루 면은 결을 따라 반무광으로 오르내리며
 * 판재마다 광택이 조금씩 달라, 창을 마주 보고 서면 창빛이 판재를 따라 훑고 지나간다. across = 짧은 변 쪽 픽셀 비율
 */
function boardRelief(key: string, boards: Board[], seed: number, size: number, roughness: number, across: number, slope: number): ReliefCanvases {
  const k = size / SIZE;
  const [long, short] = seam(k);
  const height = fieldOf(size, size, (ctx) =>
    eachBoard(ctx, boards, size, (b) => {
      boardGrain(ctx, b, shade('#c4c4c4', b.tone * 0.06), k > 1 ? '#808080' : '#6a6a6a', k);
      // 모따기: 이음새로 갈수록 세 단으로 낮아지는 경사 → 줄눈(깊은 홈)
      ctx.fillStyle = 'rgba(0,0,0,0.13)';
      for (const step of [2.6, 1.7, 0.8]) {
        const [y, x] = [step * k, step * k * across];
        ctx.fillRect(0, 0, b.len, long + y);
        ctx.fillRect(0, b.hgt - y * 0.7, b.len, y * 0.7);
        ctx.fillRect(b.len - short - x, 0, short + x, b.hgt);
        ctx.fillRect(0, 0, x * 0.7, b.hgt);
      }
      ctx.fillStyle = '#141414';
      ctx.fillRect(0, 0, b.len, long);
      ctx.fillRect(b.len - short, 0, short, b.hgt);
    }),
  );
  const smudge = fbm(size, 5, 3, seed + 9);
  const rough = fieldOf(size, size, (ctx) =>
    eachBoard(ctx, boards, size, (b) => {
      const g = Math.round(255 * clamp01(roughness - 0.08 + b.gloss * 0.16));
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(0, 0, b.len, b.hgt);
      ctx.fillStyle = '#f2f2f2';
      ctx.fillRect(0, 0, b.len, long * 1.6);
      ctx.fillRect(b.len - short * 1.6, 0, short * 1.6, b.hgt);
    }),
  );
  for (let i = 0; i < rough.length; i++) rough[i] += (smudge[i] - 0.5) * 0.12 + (0.74 - height[i]) * 0.42;
  return maps(key, height, rough, slope * across * k, slope * k, size);
}

/** 와이드 플랭크: 0.96m 에 4줄 → 판재 폭 24cm */
const WIDE_ROWS = 4;

/**
 * 넓은 원목 판재의 무늬결(0 = 밝은 결, 1 = 짙은 나이테)과 이음새까지의 거리(px).
 * 통나무를 세로로 켠 단면처럼, 판재마다 다른 중심선을 둘러싼 나이테가 산 모양(캐서드럴)으로 흐른다.
 */
function wideFigure(seed: number, size: number) {
  const k = size / SIZE;
  const boards = plankLayout(seed, WIDE_ROWS, size, true).map((b) => {
    const rand = rng(b.seed);
    return { ...b, v0: -0.05 + rand() * 0.34, u0: rand() * 1.9, stretch: 0.05 + rand() * 0.05, ring: 0.011 + rand() * 0.007, knot: rand() > 0.55 ? { u: 0.2 + rand() * 0.7, v: 0.05 + rand() * 0.14 } : null };
  });
  const warp = fbm(size, 4, 4, seed + 31);
  const pores = anisoNoise(size, 10, 256 * k, seed + 32);
  const [mx, my] = [PLANK_TILE[0] / size, PLANK_TILE[1] / size];
  const figure = new Float32Array(size * size);
  const tone = new Float32Array(size * size);
  const gloss = new Float32Array(size * size);
  const edge = new Float32Array(size * size);
  for (const b of boards) {
    for (let ly = 0; ly < b.hgt; ly++) {
      for (let lx = 0; lx < b.len; lx++) {
        const x = Math.floor(b.x + lx) % size;
        const i = (b.y + ly) * size + x;
        const u = lx * mx;
        const v = ly * my;
        const n = warp[i] - 0.5;
        let r = Math.hypot(v - b.v0 + n * 0.035, (u - b.u0) * b.stretch);
        let knot = 0;
        if (b.knot) {
          const d2 = ((u - b.knot.u) / 1.6) ** 2 + (v - b.knot.v) ** 2;
          knot = Math.exp(-d2 / 0.00006);
          r += 0.02 * Math.exp(-d2 / 0.0011);
        }
        const t = r / b.ring + n * 1.4;
        const f = t - Math.floor(t);
        figure[i] = Math.min(1, f * f * 0.62 * (f > 0.93 ? (1 - f) / 0.07 : 1) + pores[i] * 0.34 + knot * 0.9);
        tone[i] = b.tone;
        gloss[i] = b.gloss;
        // 가로 1px 이 세로 1px 의 두 배 길이라 세로 기준으로 맞춤 (512px 일 때의 픽셀 단위)
        edge[i] = Math.min(lx * 2, (b.len - lx) * 2, ly, b.hgt - ly) / k;
      }
    }
  }
  return { figure, tone, gloss, edge };
}

const WALNUT: Rgb = [0.496, 0.459, 0.393];

function drawWide(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const { figure, tone, gloss, edge } = wideFigure(seed, w);
  paintRgb(ctx, w, h, (c, i) => {
    const k = (0.88 + tone[i] * 0.22) * (0.42 + 0.58 * ramp(0, 2.2, edge[i]));
    // 판재마다 붉은 기가 조금씩 다름
    const hue = (gloss[i] - 0.5) * 0.05;
    for (let n = 0; n < 3; n++) c[n] = Math.min(1, k * (1 + (1 - n) * hue) * (1 + (WALNUT[n] - 1) * figure[i] * 0.72));
  });
  speckle(ctx, w, h, rng(seed + 1), (4000 * w * w) / (SIZE * SIZE), ['#6d6556', '#ffffff'], [0.02, 0.06]);
}

function wideRelief(key: string, seed: number, size: number): ReliefCanvases {
  const { figure, gloss, edge } = wideFigure(seed, size);
  const k = size / SIZE;
  return maps(
    key,
    field((i) => ramp(-1, 4, edge[i]) * 0.8 - figure[i] * (k > 1 ? 0.13 : 0.2), size),
    field((i) => (edge[i] < 1.6 ? 0.97 : 0.4 + gloss[i] * 0.14 + figure[i] * 0.24), size),
    1.3 * k,
    2.6 * k,
    size,
  );
}

/* ---------- 타일 · 석재 ---------- */

/** 600각 타일 두 장 × 두 장 */
const HALF = SIZE / 2;
const TILE_600: [number, number] = [1.2, 1.2];
/** 600각 격자 줄눈까지의 거리 (px) */
const jointGap = (x: number, y: number) => Math.min(x % HALF, HALF - (x % HALF), y % HALF, HALF - (y % HALF));

/** 포세린 타일: 600각 격자 줄눈 + 미세 석재 질감 */
function drawPorcelain(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const base = '#e0e0e0';
  const joint = '#b3b7ba';
  const rand = rng(seed);
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      ctx.fillStyle = shade(base, (rand() - 0.5) * 0.04);
      ctx.fillRect(tx * HALF, ty * HALF, HALF, HALF);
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
  drawJoints(ctx, w, h, joint, 2);
}

/** 600각 줄눈: 어두운 홈 + 양옆 밝은 모서리 (half = 줄눈 폭의 절반 px) */
function drawJoints(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, half: number) {
  for (const p of [0, HALF]) {
    ctx.fillStyle = color;
    ctx.fillRect(p - half, 0, half * 2, h);
    ctx.fillRect(0, p - half, w, half * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(p + half, 0, 1.5, h);
    ctx.fillRect(0, p + half, w, 1.5);
  }
  // 반복 경계(오른쪽·아래)의 반쪽 줄눈
  ctx.fillStyle = color;
  ctx.fillRect(w - half, 0, half, h);
  ctx.fillRect(0, h - half, w, half);
}

/** 타일 노멀·거칠기: 줄눈은 낮고 거칠게, 타일 면은 은은한 반광 */
function porcelainRelief(key: string, seed: number, roughness: number): ReliefCanvases {
  const wave = fbm(SIZE, 4, 3, seed + 3);
  const face = field((_, x, y) => clamp01((jointGap(x, y) - 1) / 2.5));
  return maps(
    key,
    field((i) => face[i] * 0.9 + wave[i] * 0.1),
    field((i) => (face[i] > 0.5 ? roughness + (wave[i] - 0.5) * 0.16 : 0.92)),
    1.6,
  );
}

/** 테라조 스톤 칩: 크기가 다른 다각형 조각 (서로 겹치지 않게 뿌림) */
function terrazzoChips(seed: number) {
  const rand = rng(seed);
  const chips: { x: number; y: number; r: number; color: number; pts: [number, number][] }[] = [];
  const near = (a: number, b: number) => {
    const d = Math.abs(a - b);
    return Math.min(d, SIZE - d);
  };
  for (const [count, min, max] of [[46, 7, 11], [230, 3.6, 6.6], [760, 1.4, 3]] as const) {
    for (let n = 0; n < count; n++) {
      const r = min + rand() * (max - min);
      const x = rand() * SIZE;
      const y = rand() * SIZE;
      const color = rand();
      const corners = 5 + Math.floor(rand() * 3);
      const turn = rand() * 7;
      const pts = Array.from({ length: corners }, (_, k): [number, number] => {
        const a = turn + ((k + rand() * 0.5) / corners) * Math.PI * 2;
        const q = r * (0.72 + rand() * 0.36);
        return [Math.cos(a) * q * 1.12, Math.sin(a) * q * 0.88];
      });
      if (jointGap(x, y) < 2) continue;
      if (chips.some((c) => near(c.x, x) + near(c.y, y) < (c.r + r) * 1.25 && Math.hypot(near(c.x, x), near(c.y, y)) < c.r + r + 0.8)) continue;
      chips.push({ x, y, r, color, pts });
    }
  }
  return chips;
}

const CHIP_COLORS = ['#ffffff', '#f7efe2', '#d9cbb8', '#b7b3ad', '#8f8c89', '#6f6c6b', '#cda58c', '#c3cac7'];

function drawChips(ctx: CanvasRenderingContext2D, seed: number, fill: (color: number) => string) {
  for (const c of terrazzoChips(seed)) {
    ctx.fillStyle = fill(c.color);
    for (const dx of c.x > SIZE - 14 ? [0, -SIZE] : c.x < 14 ? [0, SIZE] : [0]) {
      for (const dy of c.y > SIZE - 14 ? [0, -SIZE] : c.y < 14 ? [0, SIZE] : [0]) {
        ctx.beginPath();
        c.pts.forEach(([px, py], k) => (k ? ctx.lineTo(c.x + dx + px, c.y + dy + py) : ctx.moveTo(c.x + dx + px, c.y + dy + py)));
        ctx.fill();
      }
    }
  }
}

function drawTerrazzo(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const cloud = fbm(SIZE, 5, 3, seed + 2);
  paintTone(ctx, w, h, '#e6e4e0', (i) => 0.96 + (cloud[i] - 0.5) * 0.08);
  drawChips(ctx, seed, (c) => CHIP_COLORS[Math.floor(c * CHIP_COLORS.length)]);
  speckle(ctx, w, h, rng(seed + 4), 9000, ['#ffffff', '#8c8883', '#b9a48f'], [0.08, 0.3]);
  drawJoints(ctx, w, h, '#c4c1bb', 1.2);
}

function terrazzoRelief(key: string, seed: number): ReliefCanvases {
  const chips = fieldOf(SIZE, SIZE, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    drawChips(ctx, seed, () => '#ffffff');
  });
  const wave = fbm(SIZE, 4, 3, seed + 3);
  const face = field((_, x, y) => clamp01((jointGap(x, y) - 0.6) / 1.8));
  return maps(
    key,
    field((i) => face[i] * 0.7 + chips[i] * 0.05 + wave[i] * 0.08),
    field((i) => (face[i] > 0.5 ? 0.36 - chips[i] * 0.09 + (wave[i] - 0.5) * 0.14 : 0.9)),
    1.4,
  );
}

/** 넓은 흙손 자국: 겹쳐 지나간 완만한 호. 회색(0.5)을 기준으로 밝고 어두운 띠. 폭·반지름은 512px 기준 */
function trowelField(seed: number, count: number, width: [number, number], alpha: number, size = SIZE): Field {
  const k = size / SIZE;
  return fieldOf(size, size, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    const rand = rng(seed);
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = (50 + rand() * 150) * k;
      const from = rand() * Math.PI * 2;
      const to = from + 0.4 + rand() * 0.9;
      ctx.lineWidth = (width[0] + rand() * (width[1] - width[0])) * k;
      ctx.strokeStyle = rand() > 0.5 ? '#ffffff' : '#000000';
      ctx.globalAlpha = alpha * (0.4 + rand() * 0.6);
      // 경계를 넘는 자국은 반대편에서 이어지게
      const reach = r + 50 * k;
      for (const dx of [-w, 0, w]) {
        for (const dy of [-h, 0, h]) {
          if (x + dx < -reach || x + dx > w + reach || y + dy < -reach || y + dy > h + reach) continue;
          ctx.beginPath();
          ctx.arc(x + dx, y + dy, r, from, to);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  });
}

/** 마이크로시멘트: 이음새 없이 얇게 펴 바른 흙손 자국과 얼룩 */
const microcement = (seed: number) => ({
  strokes: trowelField(seed, 260, [10, 52], 0.085),
  cloud: fbm(SIZE, 3, 5, seed + 1),
  fine: fbm(SIZE, 70, 2, seed + 2),
});

function drawMicrocement(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const { strokes, cloud, fine } = microcement(seed);
  paintTone(ctx, w, h, '#f4f3f1', (i) => 0.86 + (strokes[i] - 0.5) * 0.24 + (cloud[i] - 0.5) * 0.24 + (fine[i] - 0.5) * 0.06);
}

function microcementRelief(key: string, seed: number): ReliefCanvases {
  const { strokes, cloud, fine } = microcement(seed);
  return maps(
    key,
    field((i) => strokes[i] * 0.55 + cloud[i] * 0.4 + fine[i] * 0.05),
    field((i) => 0.56 + (cloud[i] - 0.5) * 0.3 - (strokes[i] - 0.5) * 0.3),
    3,
  );
}

/** 비앙코 대리석: 원판에서 잘라 낸 것처럼 타일마다 위치·방향이 다른 회색 베인 */
function marbleVeins(seed: number) {
  const a = fbm(SIZE, 2, 6, seed);
  const b = fbm(SIZE, 3, 5, seed + 11);
  const c = fbm(SIZE, 6, 4, seed + 23);
  const cut = [
    [0, 0, 1],
    [190, 330, -1],
    [310, 100, 1],
    [70, 230, -1],
  ];
  const at = (f: Field, x: number, y: number) => f[(Math.round(y) & (SIZE - 1)) * SIZE + (Math.round(x) & (SIZE - 1))];
  const vein = new Float32Array(SIZE * SIZE);
  const warm = new Float32Array(SIZE * SIZE);
  const cloud = new Float32Array(SIZE * SIZE);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const [ox, oy, flip] = cut[(x >= HALF ? 1 : 0) + (y >= HALF ? 2 : 0)];
      const u = (flip > 0 ? x % HALF : HALF - 1 - (x % HALF)) + ox;
      const v = (y % HALF) + oy;
      const px = u + (at(b, u, v) - 0.5) * 130;
      const py = v + (at(c, u + 77, v) - 0.5) * 60;
      // 대각선 방향으로 흐르게 비틀어 읽음 (정수 배로 비틀어야 이어 붙여도 끊기지 않음)
      const n = Math.abs(at(a, px + py, py) - 0.5);
      const strength = 0.35 + 0.9 * at(c, u, v + 140);
      const thin = Math.abs(at(b, px - py + 60, py * 2) - 0.5);
      vein[i] = clamp01((ramp(0.032, 0, n) * 0.62 + ramp(0.13, 0, n) * 0.3) * strength + ramp(0.014, 0, thin) * 0.26);
      warm[i] = ramp(0.55, 0.68, at(b, u + 200, v + 90));
      cloud[i] = at(b, u + 30, v + 260);
    }
  }
  return { vein, warm, cloud };
}

function drawMarble(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const { vein, warm, cloud } = marbleVeins(seed);
  paintRgb(ctx, w, h, (c, i) => {
    const k = 0.965 + (cloud[i] - 0.5) * 0.08;
    const v = vein[i];
    const t = warm[i] * 0.5;
    c[0] = clamp01(k * (1 - v * (0.44 - t * 0.2)));
    c[1] = clamp01(k * (1 - v * (0.42 - t * 0.02)));
    c[2] = clamp01(k * (1 - v * (0.38 + t * 0.24)));
  });
  drawJoints(ctx, w, h, '#c9c9c8', 1);
}

function marbleRelief(key: string, seed: number): ReliefCanvases {
  const { vein, cloud } = marbleVeins(seed);
  const face = field((_, x, y) => clamp01((jointGap(x, y) - 0.4) / 1.6));
  return maps(
    key,
    field((i) => face[i] * 0.6 + cloud[i] * 0.06),
    field((i) => (face[i] > 0.5 ? 0.17 + vein[i] * 0.08 + (cloud[i] - 0.5) * 0.08 : 0.85)),
    1.4,
  );
}

/* ---------- 카펫 ---------- */

/** 우븐 카펫: 굵은 직조 + 50cm 타일 카펫의 옅은 이음선 */
function drawCarpet(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  drawWeave(ctx, w, h, '#ececec', seed, 8);
  speckle(ctx, w, h, rng(seed + 1), 9000, ['#c9c1b2', '#ffffff'], [0.05, 0.14], 1.5);
  ctx.fillStyle = 'rgba(60,54,46,0.16)';
  ctx.fillRect(0, 0, w, 1.5);
  ctx.fillRect(0, 0, 1.5, h);
}

/* ---------- 벽 ---------- */

/** 한국 실크 벽지 한 폭 (m). 이 간격마다 이음새가 생김 */
const SILK_M = 1.06;

/** 실크 벽지: 가는 실을 엮은 듯한 린넨 엠보싱 + 폭과 폭이 만나는 자리의 아주 옅은 이음새(seam 0~1) */
function silkLayers(seed: number, size: number) {
  const weave = weaveField(size, 4, seed);
  const slubX = anisoNoise(size, 28, 256, seed + 3);
  const slubY = anisoNoise(size, 256, 28, seed + 4);
  const k = size / SIZE;
  return {
    cloth: field((i) => weave[i] * 0.42 + slubX[i] * 0.29 + slubY[i] * 0.29, size),
    seam: field((_, x) => Math.exp(-((Math.min(x, size - x) / (0.7 * k)) ** 2)), size),
  };
}

/** 회벽 미장: 고운 석고 입자 + 넓게 번진 구름결 */
const PLASTER_M = 2;
const plasterField = (seed: number, size: number) => ({
  cloud: fbm(size, 3, 5, seed),
  sweep: trowelField(seed + 5, 150, [16, 60], 0.09, size),
  grit: fbm(size, size > SIZE ? 256 : 160, 2, seed + 2),
});

/** 라임워시: 이리저리 엇갈려 바른 넓은 붓자국. 붓털 자국까지 한 획씩 그려 방향과 농담이 살아 있음 */
const LIME_M = 2.4;
/** 붓 한 획의 그림 (밝은 획·어두운 획): 붓털마다 시작·끝과 진하기가 다름. 한 획씩 그리지 않고 도장처럼 찍어 빠르게 */
function brushStamps(rand: () => number): HTMLCanvasElement[] {
  return Array.from({ length: 10 }, (_, n) => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [128, 32];
    const ctx = c.getContext('2d', CPU_CANVAS)!;
    const v = n % 2 ? 255 : 0;
    for (let y = 0; y < 32; ) {
      const thick = 1 + rand() * 3;
      const [from, to] = [rand() * 0.16, 0.84 + rand() * 0.16];
      // 붓 가장자리는 옅게
      const strong = (0.3 + rand() * 0.7) * Math.min(1, 0.35 + Math.min(y, 31 - y) / 7);
      const g = ctx.createLinearGradient(0, 0, 128, 0);
      g.addColorStop(from, `rgba(${v},${v},${v},0)`);
      g.addColorStop(from + 0.14, `rgba(${v},${v},${v},${strong})`);
      g.addColorStop(to - 0.24, `rgba(${v},${v},${v},${strong * 0.7})`);
      g.addColorStop(to, `rgba(${v},${v},${v},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, y, 128, thick);
      y += thick;
    }
    return c;
  });
}
function brushField(seed: number, size: number): Field {
  const px = size / LIME_M;
  return fieldOf(size, size, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    const rand = rng(seed);
    const stamps = brushStamps(rand);
    for (let i = 0; i < 620; i++) {
      const [x, y] = [rand() * w, rand() * h];
      const len = (0.22 + rand() * 0.34) * px;
      const wide = (0.07 + rand() * 0.07) * px;
      // 위아래로 비스듬한 X 자 붓질
      const turn = (rand() > 0.5 ? 1 : -1) * (0.45 + rand() * 0.85);
      const stamp = stamps[Math.floor(rand() * stamps.length)];
      ctx.globalAlpha = 0.07 + rand() * 0.12;
      const reach = len / 2 + wide;
      for (const dx of [-w, 0, w]) {
        for (const dy of [-h, 0, h]) {
          if (x + dx < -reach || x + dx > w + reach || y + dy < -reach || y + dy > h + reach) continue;
          ctx.save();
          ctx.translate(x + dx, y + dy);
          ctx.rotate(turn);
          ctx.drawImage(stamp, -len / 2, -wide / 2, len, wide);
          ctx.restore();
        }
      }
    }
    ctx.globalAlpha = 1;
  });
}
const limeLayers = (seed: number, size: number) => ({ brush: brushField(seed, size), cloud: fbm(size, 3, 4, seed + 1), grit: fbm(size, 200, 2, seed + 2) });

/** 벽 마이크로시멘트: 겹쳐 민 흙손 자국 + 바늘구멍 같은 기공 */
const CEMENT_M = 2.4;
function cementLayers(seed: number, size: number) {
  const k = size / SIZE;
  const rand = rng(seed + 9);
  const pores = fieldOf(size, size, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 620; i++) {
      ctx.globalAlpha = 0.2 + rand() * 0.7;
      ctx.beginPath();
      ctx.arc(3 + rand() * (w - 6), 3 + rand() * (h - 6), (0.28 + rand() ** 5 * 0.55) * k, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
  return { pores, strokes: trowelField(seed, 300, [10, 46], 0.1, size), cloud: fbm(size, 3, 5, seed + 1), fine: fbm(size, 90, 2, seed + 2) };
}

/** 패브릭 벽지: 굵기가 고르지 않은 가로·세로 실의 엠보싱 */
const linenField = (seed: number) => {
  const a = anisoNoise(SIZE, 170, 10, seed);
  const b = anisoNoise(SIZE, 10, 170, seed + 3);
  return field((i) => a[i] * 0.5 + b[i] * 0.5);
};

/** 템바보드 루버의 나뭇결 (m). 반원 모양은 진짜 형상(WallRelief)이 만들고, 여기서는 세로로 흐르는 결만 그림 */
const LOUVER_TILE: [number, number] = [0.6, 1.2];
const louverLayers = (seed: number, size: number) => ({
  grain: anisoNoise(size, 128, 3, seed),
  fine: anisoNoise(size, 256, 10, seed + 1),
  figure: anisoNoise(size, 26, 2, seed + 2),
});

/** 목록 미리보기의 루버 */
const SLATS = 16;
const slatProfile = (x: number, w: number) => {
  const pitch = w / SLATS;
  const t = ((((x % pitch) + 0.5) / pitch) * 2 - 1) / 0.92;
  return Math.abs(t) >= 1 ? 0 : 0.18 + 0.82 * Math.sqrt(1 - t * t);
};
function drawLouverThumb(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const grain = anisoNoise(w, 128, 3, 17);
  paintTone(ctx, w, h, '#d8d8d8', (i, x) => (0.22 + 0.78 * Math.min(1, slatProfile(x, w) ** 0.8 * 1.12)) * (1.06 + (grain[i] - 0.5) * 0.22));
}

/** 목록 미리보기의 웨인스코팅 한 칸(폭 70cm)과 높이 1m. 실제 벽의 몰딩은 진짜 형상(WallRelief) */
const WAINSCOT: [number, number] = [0.7, 1];
/** 사각 몰딩 폭 (m) */
const MOLDING = 0.034;

/** 웨인스코팅 단면: 높이(0~1)와 구석 그늘(0~1) */
function wainscotAt(x: number, y: number): [number, number] {
  const u = ((x + 0.5) / SIZE) * WAINSCOT[0];
  const v = (1 - (y + 0.5) / SIZE) * WAINSCOT[1];
  // 허리 몰딩 (바닥에서 88~93cm). 그 위는 매끈한 벽
  if (v > 0.93) return [0.12, 0.5 * Math.exp(-((v - 0.93) / 0.006))];
  if (v > 0.88) return [0.35 + 0.65 * Math.sin(((v - 0.88) / 0.05) * Math.PI) ** 0.6, 0];
  const cap = 0.7 * Math.exp(-((0.88 - v) / 0.012));
  // 사각 프레임: 바깥 둥근 턱 + 안쪽 가는 턱
  const d = Math.min(u - 0.05, 0.65 - u, v - 0.17, 0.8 - v);
  const t = d / MOLDING;
  const corner = 0.75 * Math.exp(-((d / 0.0035) ** 2)) + 0.6 * Math.exp(-(((d - MOLDING) / 0.0035) ** 2));
  if (t <= 0 || t >= 1) return [t >= 1 ? 0.22 : 0.3, Math.max(cap, corner)];
  const bead = t < 0.62 ? 0.3 + 0.7 * Math.sin((t / 0.62) * Math.PI) ** 0.75 : 0.24 + 0.3 * Math.sin(((t - 0.62) / 0.38) * Math.PI);
  return [bead, Math.max(cap, corner * 0.8, 0.35 * Math.exp(-(((t - 0.62) / 0.07) ** 2)))];
}

const drawWainscot = (ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) => {
  const wave = fbm(SIZE, 8, 3, seed);
  paintTone(ctx, w, h, '#f6f5f2', (i, x, y) => {
    const [high, dark] = wainscotAt(x, y);
    return 0.93 + (high - 0.3) * 0.05 - dark * 0.3 + (wave[i] - 0.5) * 0.02;
  });
};

/** 벽돌처럼 줄마다 엇갈려 쌓은 조각: 조각 번호와 조각 모서리까지의 거리 (px) */
function runningBond(cols: number, rows: number, joint: number) {
  const bw = SIZE / cols;
  const bh = SIZE / rows;
  const id = new Uint16Array(SIZE * SIZE);
  const edge = new Float32Array(SIZE * SIZE);
  for (let y = 0, i = 0; y < SIZE; y++) {
    const r = Math.floor(y / bh);
    const ly = y + 0.5 - r * bh;
    for (let x = 0; x < SIZE; x++, i++) {
      const sx = (x + 0.5 + (r % 2) * bw * 0.5) % SIZE;
      const c = Math.floor(sx / bw);
      const lx = sx - c * bw;
      id[i] = r * cols + c;
      edge[i] = Math.min(lx, bw - lx, ly, bh - ly) - joint;
    }
  }
  return { id, edge };
}

/** 파벽돌: 21×6cm 벽돌 + 1cm 줄눈. 모서리는 깨진 듯 울퉁불퉁하고 표면은 거칠게 */
const BRICK_TILE: [number, number] = [0.88, 0.84];
function brickLayers(seed: number) {
  const { id, edge } = runningBond(4, 12, 3);
  const rand = rng(seed);
  const bricks = Array.from({ length: 48 }, () => ({ tone: rand() - 0.5, hue: rand() - 0.5, lift: rand() }));
  const chip = fbm(SIZE, 34, 3, seed + 1);
  const blotch = fbm(SIZE, 9, 4, seed + 2);
  const grit = fbm(SIZE, 120, 2, seed + 3);
  // 1 = 벽돌 면, 0 = 줄눈
  const face = field((i) => ramp(-1.2, 2.6, edge[i] + (chip[i] - 0.5) * 8));
  return { id, edge, bricks, chip, blotch, grit, face };
}

function drawBrick(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const { id, edge, bricks, blotch, grit, face } = brickLayers(seed);
  paintRgb(ctx, w, h, (c, i) => {
    const b = bricks[id[i]];
    const f = face[i];
    const brick = 0.8 + b.tone * 0.2 + (blotch[i] - 0.5) * 0.34 + (grit[i] - 0.5) * 0.16;
    // 줄눈은 벽돌보다 가라앉은 회색, 벽돌과 만나는 자리가 가장 어두움
    const mortar = 0.72 + (grit[i] - 0.5) * 0.2 - 0.2 * ramp(-3, 0.5, edge[i]);
    c[0] = clamp01(mortar + (brick * (1 + b.hue * 0.06) - mortar) * f);
    c[1] = clamp01(mortar * 1.03 + (brick * (1 - b.hue * 0.05) - mortar * 1.03) * f);
    c[2] = clamp01(mortar * 1.06 + (brick * (1 - b.hue * 0.09) - mortar * 1.06) * f);
  });
}

function brickRelief(key: string, seed: number): ReliefCanvases {
  const { id, bricks, chip, blotch, grit, face } = brickLayers(seed);
  return maps(
    key,
    field((i) => face[i] * (0.62 + bricks[id[i]].lift * 0.16 + (chip[i] - 0.5) * 0.3 + (blotch[i] - 0.5) * 0.22) + grit[i] * 0.12),
    field((i) => 0.96 - face[i] * (0.1 + (blotch[i] - 0.5) * 0.14)),
    3.2,
  );
}

/** 노출 콘크리트: 1.2m 거푸집 한 장에 타이홀 4개 */
const CONCRETE_M = 1.2;
const TIE_HOLES = [0.25, 0.75].flatMap((x) => [0.25, 0.75].map((y): [number, number] => [x * SIZE, y * SIZE]));
const TIE_R = 6.2;

function concreteLayers(seed: number) {
  const rand = rng(seed);
  const pits = fieldOf(SIZE, SIZE, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    // 기포 자국: 위아래로 고르게 흩어진 작은 구멍
    for (let i = 0; i < 230; i++) {
      ctx.globalAlpha = 0.25 + rand() * 0.6;
      ctx.beginPath();
      ctx.arc(4 + rand() * (w - 8), 4 + rand() * (h - 8), 0.5 + rand() ** 3 * 2, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
  return {
    pits,
    cloud: fbm(SIZE, 3, 5, seed + 1),
    streak: anisoNoise(SIZE, 34, 2, seed + 2),
    fine: fbm(SIZE, 90, 2, seed + 3),
    hole: field((_, x, y) => Math.min(...TIE_HOLES.map(([hx, hy]) => Math.hypot(x - hx, y - hy))) / TIE_R),
    joint: field((_, x, y) => Math.min(x, SIZE - x, y, SIZE - y)),
  };
}

function drawConcrete(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const { pits, cloud, streak, fine, hole, joint } = concreteLayers(seed);
  paintTone(ctx, w, h, '#f1f1ef', (i, _x, y) => {
    const surface = 0.86 + (cloud[i] - 0.5) * 0.3 + (streak[i] - 0.5) * 0.07 + (fine[i] - 0.5) * 0.08 - pits[i] * 0.22;
    // 타이홀: 안쪽은 짙고, 위쪽 가장자리일수록 그늘이 깊음
    const r = hole[i];
    const cone = r < 1 ? 0.34 + 0.2 * r + 0.12 * ((y % HALF) / HALF > 0.5 ? 1 : 0) : 1 - 0.12 * Math.exp(-((r - 1) / 0.22));
    return surface * cone * (1 - 0.24 * ramp(1.6, 0, joint[i]));
  });
}

function concreteRelief(key: string, seed: number): ReliefCanvases {
  const { pits, cloud, fine, hole, joint } = concreteLayers(seed);
  return maps(
    key,
    field((i) => cloud[i] * 0.4 + fine[i] * 0.08 - pits[i] * 0.3 - (hole[i] < 1.05 ? 1.1 * ramp(1.05, 0.5, hole[i]) : 0) - 0.4 * ramp(2, 0, joint[i])),
    field((i) => (hole[i] < 1 ? 0.95 : 0.74 + (cloud[i] - 0.5) * 0.28 + pits[i] * 0.15)),
    2.4,
  );
}

/** 서브웨이 타일: 20×10cm, 3mm 줄눈, 유약을 바른 둥근 모서리 */
const SUBWAY_M = 0.8;
function subwayLayers(seed: number) {
  const { id, edge } = runningBond(4, 8, 1.1);
  const rand = rng(seed);
  const tiles = Array.from({ length: 32 }, () => ({ tone: rand() - 0.5, tx: rand() - 0.5, ty: rand() - 0.5, gloss: rand() }));
  return { id, edge, tiles, glaze: fbm(SIZE, 14, 3, seed + 1) };
}

function drawSubway(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const { id, edge, tiles, glaze } = subwayLayers(seed);
  paintTone(ctx, w, h, '#fbfbfa', (i) => {
    const e = edge[i];
    if (e < 0) return 0.7;
    return 0.95 + tiles[id[i]].tone * 0.05 + (glaze[i] - 0.5) * 0.04 - 0.1 * Math.exp(-e / 1.4);
  });
}

function subwayRelief(key: string, seed: number): ReliefCanvases {
  const { id, edge, tiles, glaze } = subwayLayers(seed);
  return maps(
    key,
    // 타일마다 아주 조금씩 기울어 빛이 다르게 맺힘
    field((i, x, y) => {
      const t = tiles[id[i]];
      return ramp(-0.8, 4, edge[i]) * (0.8 + 0.0016 * (t.tx * (x % 128) + t.ty * (y % 64))) + (glaze[i] - 0.5) * 0.12;
    }),
    field((i) => (edge[i] < 0 ? 0.92 : 0.2 + tiles[id[i]].gloss * 0.1 + (glaze[i] - 0.5) * 0.08)),
    2.6,
  );
}

/* ---------- 목록 ---------- */

/** 난수 씨앗(seed)은 마감재 ID 에서 정해 새로고침해도 같은 무늬가 나옴 */
const FINISHES: Record<FloorPattern | WallPattern, (seed: number, size: number) => Finish> = {
  planks: (seed, size) => ({
    tile: PLANK_TILE,
    bump: 1,
    view: 1,
    draw: (ctx) => drawBoards(ctx, plankLayout(seed, 6, size), '#8f7a63', seed, size),
    // 결 방향(가로)은 텍스처가 2배로 늘어나 있으므로 폭과 기울기도 절반
    relief: (key) => boardRelief(key, plankLayout(seed, 6, size), seed, size, 0.56, 0.5, 2.2),
  }),
  herringbone: (seed, size) => ({
    tile: [HERRING_TILE, HERRING_TILE],
    turn: Math.PI / 4,
    bump: 1,
    view: 0.9,
    draw: (ctx) => drawBoards(ctx, herringLayout(seed, size), '#87705a', seed, size, true),
    relief: (key) => boardRelief(key, herringLayout(seed, size), seed, size, 0.52, 1, 2),
  }),
  widePlank: (seed, size) => ({
    tile: PLANK_TILE,
    bump: 1,
    view: 1.3,
    draw: (ctx, w, h) => drawWide(ctx, w, h, seed),
    relief: (key) => wideRelief(key, seed, size),
  }),
  porcelain: (seed) => ({
    tile: TILE_600,
    bump: 1,
    view: 1.5,
    draw: (ctx, w, h) => drawPorcelain(ctx, w, h, seed),
    relief: (key) => porcelainRelief(key, seed, 0.38),
  }),
  terrazzo: (seed) => ({
    tile: TILE_600,
    bump: 0.8,
    view: 0.62,
    draw: (ctx, w, h) => drawTerrazzo(ctx, w, h, seed),
    relief: (key) => terrazzoRelief(key, seed),
  }),
  microcement: (seed) => ({
    tile: [2, 2],
    bump: 0.5,
    view: 1.7,
    contrast: 1.2,
    draw: (ctx, w, h) => drawMicrocement(ctx, w, h, seed),
    relief: (key) => microcementRelief(key, seed),
  }),
  marble: (seed) => ({
    tile: TILE_600,
    bump: 0.6,
    view: 1.25,
    draw: (ctx, w, h) => drawMarble(ctx, w, h, seed),
    relief: (key) => marbleRelief(key, seed),
  }),
  carpet: (seed) => ({
    tile: [0.5, 0.5],
    bump: 1,
    view: 0.2,
    draw: (ctx, w, h) => drawCarpet(ctx, w, h, seed),
    relief: (key) => weaveRelief(key, seed, 8, 3.2),
  }),
  silk: (seed, size, once = share(() => silkLayers(seed, size))) => ({
    tile: [SILK_M, SILK_M],
    bump: 0.6,
    view: 0.12,
    contrast: 2,
    draw: (ctx, w, h) => {
      const { cloth, seam } = once.get();
      paintTone(ctx, w, h, '#ffffff', (i) => 0.945 + cloth[i] * 0.075 - seam[i] * 0.022);
    },
    relief: (key) => {
      const { cloth, seam } = once.take();
      return maps(key, field((i) => cloth[i] - seam[i] * 0.35, size), field((i) => 0.88 - cloth[i] * 0.1, size), 1.6, 1.6, size);
    },
  }),
  plaster: (seed, size, once = share(() => plasterField(seed, size))) => ({
    tile: [PLASTER_M, PLASTER_M],
    bump: 0.8,
    view: 0.9,
    contrast: 2.4,
    draw: (ctx, w, h) => {
      const { cloud, sweep, grit } = once.get();
      paintTone(ctx, w, h, '#ffffff', (i) => 0.93 + (cloud[i] - 0.5) * 0.15 + (sweep[i] - 0.5) * 0.1 + (grit[i] - 0.5) * 0.05);
    },
    relief: (key) => {
      const { cloud, sweep, grit } = once.take();
      const k = (3.4 * size) / SIZE;
      return maps(key, field((i) => cloud[i] * 0.55 + sweep[i] * 0.5 + grit[i] * 0.2, size), field((i) => 0.94 - grit[i] * 0.06 - cloud[i] * 0.03, size), k, k, size);
    },
  }),
  limewash: (seed, size, once = share(() => limeLayers(seed, size))) => ({
    tile: [LIME_M, LIME_M],
    bump: 0.8,
    view: 1.5,
    contrast: 1.4,
    draw: (ctx, w, h) => {
      const { brush, cloud, grit } = once.get();
      paintTone(ctx, w, h, '#ffffff', (i) => 0.87 + (brush[i] - 0.5) * 0.4 + (cloud[i] - 0.5) * 0.14 + (grit[i] - 0.5) * 0.035);
    },
    relief: (key) => {
      const { brush, grit } = once.take();
      const k = (3 * size) / SIZE;
      return maps(key, field((i) => brush[i] + grit[i] * 0.14, size), field((i) => 0.93 - (brush[i] - 0.5) * 0.16, size), k, k, size);
    },
  }),
  cement: (seed, size, once = share(() => cementLayers(seed, size))) => ({
    tile: [CEMENT_M, CEMENT_M],
    bump: 0.6,
    view: 1.6,
    contrast: 1.3,
    draw: (ctx, w, h) => {
      const { pores, strokes, cloud, fine } = once.get();
      paintTone(ctx, w, h, '#f5f4f2', (i) => 0.86 + (strokes[i] - 0.5) * 0.3 + (cloud[i] - 0.5) * 0.22 + (fine[i] - 0.5) * 0.05 - pores[i] * 0.2);
    },
    relief: (key) => {
      const { pores, strokes, cloud, fine } = once.take();
      const k = (3 * size) / SIZE;
      return maps(
        key,
        field((i) => strokes[i] * 0.6 + cloud[i] * 0.3 + fine[i] * 0.08 - pores[i] * 0.35, size),
        field((i) => 0.72 + (cloud[i] - 0.5) * 0.2 - (strokes[i] - 0.5) * 0.3 + pores[i] * 0.15, size),
        k,
        k,
        size,
      );
    },
  }),
  tambour: (seed, size, once = share(() => louverLayers(seed, size))) => ({
    tile: LOUVER_TILE,
    bump: 0.7,
    view: 0.4,
    draw: (ctx, w, h) => {
      const { grain, fine, figure } = once.get();
      paintRgb(ctx, w, h, (c, i) => {
        // 결이 짙은 자리는 붉은 기가 더 돎
        const dark = clamp01((grain[i] - 0.42) * 0.55 + (fine[i] - 0.5) * 0.3 + (figure[i] - 0.4) * 0.3);
        c[0] = 0.93 - dark * 0.36;
        c[1] = 0.93 - dark * 0.4;
        c[2] = 0.93 - dark * 0.43;
      });
    },
    relief: (key) => {
      const { grain, fine } = once.take();
      return maps(key, field((i) => grain[i] * 0.5 + fine[i] * 0.5, size), field((i) => 0.54 + (grain[i] - 0.5) * 0.22, size), 1.1, 0.6, size);
    },
    thumb: { tile: [0.48, 1.2], draw: drawLouverThumb },
  }),
  wainscot: (seed, size) => ({
    tile: [0.9, 0.9],
    bump: 0.5,
    view: 1.5,
    contrast: 1.3,
    draw: (ctx, w, h) => {
      const wave = fbm(size, 8, 3, seed);
      paintTone(ctx, w, h, '#ffffff', (i) => 0.965 + (wave[i] - 0.5) * 0.03);
    },
    relief: (key) => {
      // 붓과 롤러로 칠한 도장면의 옅은 요철
      const skin = fbm(size, 90, 2, seed + 1);
      return maps(key, skin, field((i) => 0.56 + (skin[i] - 0.5) * 0.14, size), 1, 1, size);
    },
    thumb: { tile: WAINSCOT, draw: (ctx, w, h) => drawWainscot(ctx, w, h, seed) },
  }),
  brick: (seed) => ({ tile: BRICK_TILE, bump: 1, view: 0.62, draw: (ctx, w, h) => drawBrick(ctx, w, h, seed), relief: (key) => brickRelief(key, seed) }),
  concrete: (seed) => ({
    tile: [CONCRETE_M, CONCRETE_M],
    bump: 0.8,
    view: 1.3,
    draw: (ctx, w, h) => drawConcrete(ctx, w, h, seed),
    relief: (key) => concreteRelief(key, seed),
  }),
  subway: (seed) => ({
    tile: [SUBWAY_M, SUBWAY_M],
    bump: 0.8,
    view: 0.62,
    draw: (ctx, w, h) => drawSubway(ctx, w, h, seed),
    relief: (key) => subwayRelief(key, seed),
  }),
  linen: (seed) => ({
    tile: [0.7, 0.7],
    bump: 0.6,
    view: 0.22,
    draw: (ctx, w, h) => {
      const f = linenField(seed);
      paintTone(ctx, w, h, '#ffffff', (i) => 0.86 + f[i] * 0.2);
    },
    relief: (key) => {
      const f = linenField(seed);
      return maps(key, f, f.map((v) => 0.98 - v * 0.12), 1.8);
    },
  }),
};

export interface FinishSpec extends TextureSpec {
  bump: number;
  turn: number;
  /** 색 맵의 평균 밝기 (선형 RGB). 고른 색을 이 값으로 나눠 곱하면 벽·바닥의 평균색이 고른 색과 같아짐 */
  mean: Rgb;
  view: number;
  contrast: number;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));

function meanOf(canvas: HTMLCanvasElement): Rgb {
  const data = canvas.getContext('2d', CPU_CANVAS)?.getImageData(0, 0, canvas.width, canvas.height).data;
  if (!data) return [1, 1, 1];
  const sum: Rgb = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < data.length; i += 28, n++) for (let k = 0; k < 3; k++) sum[k] += LINEAR[data[i + k]];
  return sum.map((v) => Math.max(0.05, v / n)) as Rgb;
}

const specs = new Map<string, FinishSpec>();

/** 가까이에서 결까지 보여 고화질에서 1024px 로 그리는 마감 */
const FINE = new Set<string>([
  ...(['planks', 'herringbone', 'widePlank'] satisfies FloorPattern[]),
  ...(['silk', 'plaster', 'limewash', 'tambour', 'wainscot', 'cement'] satisfies WallPattern[]),
]);

/** 1024px 그림은 한 벌에 수십 MB 라, 마감재를 여러 번 바꿔 봐도 최근에 쓴 것(벽 · 포인트월 · 바닥 + 여유 하나)만 갖고 있음 */
const KEEP_FINE = 4;
const recent: string[] = [];
function keepRecent(key: string) {
  const at = recent.indexOf(key);
  if (at >= 0) recent.splice(at, 1);
  recent.push(key);
  while (recent.length > KEEP_FINE) {
    const old = recent.shift()!;
    specs.delete(old);
    forgetTexture(old);
    forgetRelief(`${old}-n`, `${old}-r`);
  }
}

/** 마감재 텍스처. 한 번만 그려 두고 항상 같은 객체를 돌려줌. fine = 결이 보이는 마감을 두 배 해상도로 (고화질) */
export function finishSpec(p: FinishPreset, fine = false): FinishSpec {
  const size = fine && FINE.has(p.pattern) ? FINE_SIZE : SIZE;
  const key = size === SIZE ? p.id : `${p.id}@${size}`;
  if (size > SIZE) keepRecent(key);
  const hit = specs.get(key);
  if (hit) return hit;
  const { tile, bump, turn = 0, draw, relief, view, contrast = 1 } = FINISHES[p.pattern](seedOf(p.id), size);
  const base = makeSpec(key, [size, size], tile, draw, () => relief(key));
  const s: FinishSpec = { ...base, bump, turn, mean: meanOf(base.canvas), view, contrast };
  specs.set(key, s);
  return s;
}

/* ---------- 목록 미리보기 ---------- */

/** 미리보기 크기 (px, 2배 화면 기준) */
const THUMB_W = 192;
const THUMB_H = 96;
const thumbs = new Map<string, string>();

function thumbSpec(p: FinishPreset): FinishSpec {
  const s = finishSpec(p);
  const { thumb } = FINISHES[p.pattern](seedOf(p.id), SIZE);
  if (!thumb) return s;
  const base = makeSpec(`${p.id}-thumb`, [SIZE, SIZE], thumb.tile, thumb.draw);
  return { ...s, ...base, mean: meanOf(base.canvas) };
}

/** 무늬만 담은 흰 바탕 미리보기. 화면에서 배경색을 곱해(multiply) 고른 색을 바로 보여 줌 */
function drawThumb(p: FinishPreset): string {
  const s = thumbSpec(p);
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d', CPU_CANVAS);
  if (!ctx) return '';
  // 화면 크기에 가깝게 절반씩 줄인 뒤 그려 무늬가 깨지지 않게
  let src = s.canvas;
  let sx = (THUMB_W / s.view) * (s.tileW / SIZE);
  let sy = (THUMB_W / s.view) * (s.tileH / SIZE);
  while (Math.max(sx, sy) < 0.6) {
    const half = document.createElement('canvas');
    half.width = src.width / 2;
    half.height = src.height / 2;
    half.getContext('2d', CPU_CANVAS)?.drawImage(src, 0, 0, half.width, half.height);
    src = half;
    sx *= 2;
    sy *= 2;
  }
  const pattern = ctx.createPattern(src, 'repeat');
  if (!pattern) return '';
  const m = new DOMMatrix();
  if (s.turn) m.rotateSelf((-s.turn * 180) / Math.PI);
  m.scaleSelf(sx, sy);
  pattern.setTransform(m);
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, THUMB_W, THUMB_H);

  const img = ctx.getImageData(0, 0, THUMB_W, THUMB_H);
  for (let i = 0; i < img.data.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      const v = LINEAR[img.data[i + k]] / s.mean[k];
      img.data[i + k] = 255 * toSrgb(clamp01(0.86 * (1 + (v - 1) * s.contrast)));
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export const readyThumb = (id: string) => thumbs.get(id);

const queue: { preset: FinishPreset; done: () => void }[] = [];
let running = false;

const idle = (fn: () => void) => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout: 400 });
  else window.setTimeout(fn, 30);
};

function next() {
  const job = queue.shift();
  if (!job) {
    running = false;
    return;
  }
  if (!thumbs.has(job.preset.id)) thumbs.set(job.preset.id, drawThumb(job.preset));
  job.done();
  idle(next);
}

/** 미리보기를 한가할 때 하나씩 그림 (패널을 열 때 휴대폰이 멈칫하지 않게). 반환값을 부르면 취소 */
export function requestThumb(preset: FinishPreset, done: () => void): () => void {
  const job = { preset, done };
  queue.push(job);
  if (!running) {
    running = true;
    idle(next);
  }
  return () => {
    const i = queue.indexOf(job);
    if (i >= 0) queue.splice(i, 1);
  };
}
