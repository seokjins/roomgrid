import type { FinishPreset, FloorPattern, WallPattern } from '../data/interiorCatalog';
import { CPU_CANVAS, anisoNoise, fbm, forgetRelief, grayCanvas, newCanvas, normalCanvas, type Field } from './relief';
import {
  SIZE,
  drawWeave,
  fieldOf,
  forgetTexture,
  keepSpec,
  makeSpec,
  paintTone,
  rng,
  seedOf,
  speckle,
  weaveField,
  weaveRelief,
  type Draw,
  type ReliefCanvases,
  type TextureSpec,
} from './textures';

/**
 * 벽·바닥 마감재 19종의 절차적 PBR 텍스처 (512px 캔버스, 외부 이미지 없음). 주요 바닥재와 벽 마감은 고화질에서 1024px 로 그린다.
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

/** 바닥 표면의 반사 (MeshPhysicalMaterial). shine = 표면 반사 세기, coat = 얇은 코팅막. 과한 플라스틱 광택 대신 새틴·세미매트로 */
export interface FloorGloss {
  shine: number;
  coat: number;
  coatRoughness: number;
}
const bare = (shine: number): FloorGloss => ({ shine, coat: 0, coatRoughness: 0 });
export const FLOOR_GLOSS: Record<FloorPattern, FloorGloss> = {
  planks: bare(0.75),
  herringbone: bare(0.75),
  widePlank: bare(0.75),
  porcelain: { shine: 0.45, coat: 0.12, coatRoughness: 0.42 },
  vinyl: bare(0.55),
  terrazzo: bare(1),
  microcement: bare(0.65),
  marble: { shine: 0.6, coat: 0.2, coatRoughness: 0.26 },
  carpet: bare(0.3),
  deck: bare(0.45),
  grass: bare(0.18),
  slate: bare(0.6),
};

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

/** 고화질 마감의 해상도 (px). 아래 함수들의 size 는 512 또는 이 값, k = size / 512 */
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

/** 와이드 플랭크 한 장이 덮는 크기 (m): 결 방향으로 길게 잡아 같은 무늬가 자주 반복되지 않게. 0.96m 에 4줄 → 판재 폭 24cm */
const WIDE_TILE: [number, number] = [1.92, 0.96];
const WIDE_ROWS = 4;
function wideLayout(seed: number, size: number): Board[] {
  const rand = rng(seed);
  const hgt = size / WIDE_ROWS;
  const out: Board[] = [];
  for (let r = 0; r < WIDE_ROWS; r++) {
    // 줄마다 시작점을 어긋나게, 판재들이 한 바퀴를 정확히 채우도록 (좌우 반복 시 이음새 없음)
    const cuts = rand() > 0.5 ? [0] : [0, 0.42 + rand() * 0.16];
    const start = rand() * size;
    cuts.forEach((c, i) => {
      const next = i + 1 < cuts.length ? cuts[i + 1] : 1;
      out.push({ x: (start + c * size) % size, y: r * hgt, len: (next - c) * size, hgt, upright: false, tone: rand() - 0.5, gloss: rand(), seed: rand() * 1e6 });
    });
  }
  return out;
}

/** 광폭 강마루: 폭 15cm × 길이 120cm 판재를 줄마다 1/3 씩 어긋나게. 9줄 × 2장 = 서로 다른 판재 18장이 2.4 × 1.35m 를 덮음 */
const OAK_ROWS = 9;
const OAK_TILE: [number, number] = [2.4, 1.35];
function oakLayout(seed: number, size: number): Board[] {
  const rand = rng(seed);
  const at = (v: number) => Math.round(v * size);
  return Array.from({ length: OAK_ROWS * 2 }, (_, i) => {
    const row = i >> 1;
    const y = at(row / OAK_ROWS);
    return {
      x: at((((row % 3) / 3 + (i % 2)) / 2) % 1),
      y,
      len: size / 2,
      hgt: at((row + 1) / OAK_ROWS) - y,
      upright: false,
      tone: rand() - 0.5,
      gloss: rand(),
      seed: rand() * 1e6,
    };
  });
}

/** 헤링본: 폭 9cm × 길이 45cm 판재가 계단처럼 맞물림. 45° 돌려 깔면 V 자 무늬가 됨 */
const HERRING = 10;
const HERRING_TILE = 0.9;
function herringLayout(seed: number, size: number): Board[] {
  const rand = rng(seed);
  const at = (v: number) => Math.round((v * size) / HERRING);
  const board = (x: number, y: number, upright: boolean): Board => {
    const u = (x + HERRING) % HERRING;
    const [along, across] = upright ? [y, u] : [u, y];
    return {
      x: at(u),
      y: at(y),
      len: at(along + 5) - at(along),
      hgt: at(across + 1) - at(across),
      upright,
      // 결 방향이 다른 두 줄은 빛을 다르게 받아 V 자가 또렷해 보임
      tone: (rand() - 0.5) * 0.8 + (upright ? -0.22 : 0.14),
      gloss: rand(),
      seed: rand() * 1e6,
    };
  };
  return Array.from({ length: HERRING }, (_, i) => [board(i, i, false), board(i - 1, i, true)]).flat();
}

/** 판재 한 장의 무늬결 (단위 m): 나이테 중심(u0, v0), 결 방향으로 늘어난 정도, 나이테 간격, 옹이 자리 */
interface Grain {
  v0: number;
  u0: number;
  stretch: number;
  ring: number;
  knot: { u: number; v: number; r: number } | null;
}

const wideGrain = (rand: () => number): Grain => ({
  v0: -0.05 + rand() * 0.34,
  u0: rand() * 1.9,
  stretch: 0.05 + rand() * 0.05,
  ring: 0.011 + rand() * 0.007,
  knot: rand() > 0.55 ? { u: 0.2 + rand() * 0.7, v: 0.05 + rand() * 0.14, r: 1 } : null,
});

/** 좁은 판재: 산 모양 무늬결과 곧은결을 섞고, 몇 장에만 작은 옹이 */
const boardGrain = (len: number, hgt: number) => (rand: () => number): Grain => {
  const straight = rand() < 0.42;
  return {
    v0: straight ? (rand() > 0.5 ? -0.1 - rand() * 0.15 : hgt + 0.1 + rand() * 0.15) : hgt * (0.15 + rand() * 0.7),
    u0: rand() * len,
    stretch: straight ? 0.02 + rand() * 0.04 : 0.045 + rand() * 0.06,
    ring: 0.007 + rand() * 0.008,
    knot: rand() > 0.72 ? { u: len * (0.15 + rand() * 0.7), v: hgt * (0.25 + rand() * 0.5), r: 0.45 + rand() * 0.35 } : null,
  };
};

/**
 * 원목 판재의 무늬결(0 = 밝은 결, 1 = 짙은 나이테)과 이음새까지의 거리(mm).
 * 통나무를 세로로 켠 단면처럼, 판재마다 다른 중심선을 둘러싼 나이테가 산 모양(캐서드럴)이나 곧은결로 흐른다.
 * 색·노멀·거칠기 맵이 같은 값을 나눠 써서 결과 이음새가 정확히 겹친다.
 */
function woodFigure(seed: number, size: number, tile: [number, number], boards: Board[], grain: (rand: () => number) => Grain) {
  const warp = fbm(size, 4, 4, seed + 31);
  const pores = anisoNoise(size, 10, (256 * size) / SIZE, seed + 32);
  const [mx, my] = [tile[0] / size, tile[1] / size];
  const figure = new Float32Array(size * size);
  const edge = new Float32Array(size * size);
  const board = new Uint8Array(size * size);
  boards.forEach((b, n) => {
    const g = grain(rng(b.seed));
    const pick = rng(b.seed + 3);
    const rings = Float32Array.from({ length: 256 }, pick);
    const [mu, mv] = b.upright ? [my, mx] : [mx, my];
    for (let q = 0; q < b.hgt; q++) {
      for (let p = 0; p < b.len; p++) {
        const x = Math.floor(b.x + (b.upright ? q : p)) % size;
        const y = Math.floor(b.y + (b.upright ? p : q)) % size;
        const i = y * size + x;
        const u = p * mu;
        const v = q * mv;
        const wave = warp[i] - 0.5;
        let r = Math.hypot(v - g.v0 + wave * 0.035, (u - g.u0) * g.stretch);
        let knot = 0;
        if (g.knot) {
          const d2 = (((u - g.knot.u) / 1.6) ** 2 + (v - g.knot.v) ** 2) / g.knot.r ** 2;
          if (d2 < 0.012) {
            knot = Math.exp(-d2 / 0.00006);
            r += 0.02 * g.knot.r * Math.exp(-d2 / 0.0011);
          }
        }
        const t = r / g.ring + wave * 1.4;
        const n0 = Math.floor(t);
        const f = t - n0;
        // 나이테마다 진하기가 달라 빗살처럼 고르게 보이지 않게
        const bold = 0.3 + 0.7 * rings[n0 & 255];
        const pore = pores[b.upright ? x * size + y : i];
        figure[i] = Math.min(1, f * f * 0.66 * bold * (f > 0.86 ? (1 - f) / 0.14 : 1) + pore * 0.36 + knot * 0.8);
        edge[i] = Math.min(u, b.len * mu - u, v, b.hgt * mv - v) * 1000;
        board[i] = n;
      }
    }
  });
  return { figure, edge, board, boards };
}
type Wood = ReturnType<typeof woodFigure>;

const WALNUT: Rgb = [0.496, 0.459, 0.393];
const OAK: Rgb = [0.6, 0.5, 0.39];

/** 판재마다 명도·붉은 기·채도가 조금씩 다름. depth = 결의 진하기, gap = 이음새 그늘이 번지는 폭 (mm) */
function drawWood(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, { figure, edge, board, boards }: Wood, dark: Rgb, depth: number, spread: number, gap: [number, number]) {
  const tints = boards.map((b) => {
    const hue = (b.gloss - 0.5) * 0.05;
    const dull = (rng(b.seed + 19)() - 0.5) * spread * 0.22;
    return [1 + hue + dull, 1, 1 - hue - dull * 1.6].map((c) => c * (0.88 + b.tone * spread));
  });
  paintRgb(ctx, w, h, (c, i) => {
    const seam = 0.42 + 0.58 * ramp(gap[0], gap[1], edge[i]);
    const tint = tints[board[i]];
    for (let n = 0; n < 3; n++) c[n] = Math.min(1, tint[n] * seam * (1 + (dark[n] - 1) * figure[i] * depth));
  });
  speckle(ctx, w, h, rng(seed + 1), (4000 * w * w) / (SIZE * SIZE), ['#6d6556', '#ffffff'], [0.02, 0.06]);
}

/**
 * 좁은 판재 마루의 노멀·거칠기: 결은 얕게, 이음새는 V 자로 깊게.
 * 홈은 무광(0.92), 마루 면은 결을 따라 0.42~0.58 로 오르내리며 판재마다 조금씩 달라, 창빛이 판재를 타고 미끄러진다.
 */
function plankRelief(key: string, seed: number, size: number, { figure, edge, board, boards }: Wood, kx: number, ky: number): ReliefCanvases {
  const k = size / SIZE;
  const smudge = fbm(size, 5, 3, seed + 9);
  return maps(
    key,
    field((i) => ramp(-0.5, 5.5, edge[i]) * 0.8 - figure[i] * (k > 1 ? 0.11 : 0.16), size),
    field((i) => {
      if (edge[i] < 1.5) return 0.92;
      const b = boards[board[i]];
      return Math.min(0.58, Math.max(0.42, 0.42 + b.gloss * 0.06 + (b.upright ? 0.03 : 0) + figure[i] * 0.14 + (smudge[i] - 0.5) * 0.1));
    }, size),
    kx * k,
    ky * k,
    size,
  );
}

function wideRelief(key: string, size: number, { figure, edge, board, boards }: Wood): ReliefCanvases {
  const k = size / SIZE;
  return maps(
    key,
    field((i) => ramp(-1.9, 7.5, edge[i]) * 0.8 - figure[i] * (k > 1 ? 0.13 : 0.2), size),
    field((i) => (edge[i] < 3 ? 0.97 : 0.4 + boards[board[i]].gloss * 0.14 + figure[i] * 0.24), size),
    1.3 * k,
    2.6 * k,
    size,
  );
}

/** 매트 장판: 이음새 없이 이어지는 옅은 나무 무늬 시트. 잔 엠보싱이 빛을 흩어 광택이 거의 없음 */
const vinylLayers = (seed: number, size: number) => ({
  grain: anisoNoise(size, 3, 150, seed),
  band: anisoNoise(size, 2, 22, seed + 1),
  cloud: fbm(size, 3, 4, seed + 2),
  emboss: fbm(size, (120 * size) / SIZE, 2, seed + 3),
});
type Vinyl = ReturnType<typeof vinylLayers>;

function drawVinyl(ctx: CanvasRenderingContext2D, w: number, h: number, { grain, band, cloud, emboss }: Vinyl) {
  paintRgb(ctx, w, h, (c, i) => {
    const line = ramp(0.3, 1, grain[i]) * (0.3 + band[i] * 0.7);
    const v = 0.9 + (band[i] - 0.5) * 0.06 + (cloud[i] - 0.5) * 0.08 + (emboss[i] - 0.5) * 0.05;
    c[0] = Math.min(1, v * (1 - line * 0.07));
    c[1] = Math.min(1, v * (1 - line * 0.09));
    c[2] = Math.min(1, v * (1 - line * 0.12));
  });
}

const vinylRelief = (key: string, size: number, { grain, cloud, emboss }: Vinyl): ReliefCanvases =>
  maps(
    key,
    field((i) => emboss[i] * 0.5 + grain[i] * 0.12, size),
    field((i) => Math.min(0.78, Math.max(0.65, 0.715 + (cloud[i] - 0.5) * 0.16 + (emboss[i] - 0.5) * 0.12)), size),
    1.6,
    1.6,
    size,
  );

/* ---------- 타일 · 석재 ---------- */

/** 600각 타일 두 장 × 두 장 */
const HALF = SIZE / 2;
const TILE_600: [number, number] = [1.2, 1.2];
/** 600각 격자 줄눈까지의 거리 (px) */
const jointGap = (x: number, y: number) => Math.min(x % HALF, HALF - (x % HALF), y % HALF, HALF - (y % HALF));

/** 600각 포세린: 3×3장(1.8m)마다 원판의 다른 자리·다른 방향을 잘라 붙여 결이 반복돼 보이지 않게. 줄눈은 실제 2mm */
const PORCELAIN_N = 3;
const PORCELAIN_TILE: [number, number] = [0.6 * PORCELAIN_N, 0.6 * PORCELAIN_N];
const JOINT_MM = 2;

function porcelainLayers(seed: number, size: number) {
  const a = fbm(size, 2, 5, seed);
  const b = fbm(size, 4, 4, seed + 11);
  const cloud = fbm(size, 3, 3, seed + 23);
  const rand = rng(seed + 5);
  const cuts = Array.from({ length: PORCELAIN_N ** 2 }, () => ({
    ox: Math.floor(rand() * size),
    oy: Math.floor(rand() * size),
    fx: rand() > 0.5 ? 1 : -1,
    fy: rand() > 0.5 ? 1 : -1,
    swap: rand() > 0.5,
    tone: rand() - 0.5,
    gloss: rand() - 0.5,
  }));
  const mask = size - 1;
  const mm = PORCELAIN_TILE[0] * (1000 / size);
  /** 줄눈이 덮은 비율 (0~1). 한 픽셀보다 가는 줄도 제 굵기만큼만 어두워지게 */
  const joint = new Float32Array(size * size);
  const gap = new Float32Array(size * size);
  const vein = new Float32Array(size * size);
  const stone = new Float32Array(size * size);
  const tile = new Uint8Array(size * size);
  // 픽셀이 놓인 칸 번호와 가까운 줄눈까지의 거리(mm). 가로·세로가 같음
  const cell = Uint8Array.from({ length: size }, (_, x) => ((x + 0.5) * PORCELAIN_N) / size);
  const near = Float32Array.from({ length: size }, (_, x) => {
    const f = (((x + 0.5) * PORCELAIN_N) / size) % 1;
    return Math.min(f, 1 - f) * 600;
  });
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      const n = cell[y] * PORCELAIN_N + cell[x];
      const c = cuts[n];
      const [px, py] = c.swap ? [y, x] : [x, y];
      const j = ((py * c.fy + c.oy) & mask) * size + ((px * c.fx + c.ox) & mask);
      const d = Math.min(near[x], near[y]);
      gap[i] = d;
      joint[i] = clamp01((JOINT_MM / 2 + mm / 2 - d) / mm);
      const patch = ramp(0.42, 0.66, cloud[j]);
      vein[i] = Math.exp(-Math.abs(a[j] - 0.5) / 0.007) * (0.25 + 0.75 * patch) + 0.4 * Math.exp(-Math.abs(b[j] - 0.52) / 0.009) * (1 - patch);
      stone[i] = cloud[j] * 0.6 + b[j] * 0.4;
      tile[i] = n;
    }
  }
  return { joint, gap, vein, stone, tile, cuts, fine: fbm(size, (90 * size) / SIZE, 2, seed + 3) };
}
type Porcelain = ReturnType<typeof porcelainLayers>;

function drawPorcelain(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, { joint, gap, vein, stone, tile, cuts, fine }: Porcelain) {
  paintRgb(ctx, w, h, (c, i) => {
    const face = 0.9 + cuts[tile[i]].tone * 0.035 + (stone[i] - 0.5) * 0.16 + (fine[i] - 0.5) * 0.05 - vein[i] * 0.07;
    // 줄눈 옆 모서리는 살짝 굴려 그늘짐
    const v = (face * (0.96 + 0.04 * ramp(1, 5, gap[i]))) * (1 - joint[i]) + 0.56 * joint[i];
    c[0] = Math.min(1, v);
    c[1] = Math.min(1, v * (1 - vein[i] * 0.012));
    c[2] = Math.min(1, v * (1 - vein[i] * 0.015));
  });
  speckle(ctx, w, h, rng(seed + 1), (5000 * w * w) / (SIZE * SIZE), ['#ffffff', '#8d8a84'], [0.04, 0.12]);
}

const porcelainRelief = (key: string, size: number, { joint, gap, vein, stone, tile, cuts, fine }: Porcelain): ReliefCanvases =>
  maps(
    key,
    field((i) => ramp(0, 3.5, gap[i]) * 0.7 + stone[i] * 0.12 + fine[i] * 0.03 - joint[i] * 0.2, size),
    field((i) => {
      const face = Math.min(0.5, Math.max(0.35, 0.42 + cuts[tile[i]].gloss * 0.05 + (stone[i] - 0.5) * 0.18 + (fine[i] - 0.5) * 0.06 - vein[i] * 0.03));
      return face + (0.92 - face) * clamp01(joint[i] * 1.8);
    }, size),
    1.5,
    1.5,
    size,
  );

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

/* ---------- 베란다 바닥재 ---------- */

/** 조립식 데크타일: 30cm 정사각 판에 살 네 줄, 옆 판과 결 방향이 번갈아 놓임. 네 장 × 네 장이 1.2m 를 덮음 */
const DECK_N = 4;
const DECK_M = 0.3 * DECK_N;
const DECK_SLATS = 4;
/** 살 사이 · 판 사이 틈의 절반 (mm) */
const SLAT_GAP = 3;

function deckLayers(seed: number, size: number) {
  const rand = rng(seed);
  const boards = Array.from({ length: DECK_N * DECK_N * DECK_SLATS }, () => ({ tone: rand() - 0.5, shift: Math.floor(rand() * size) }));
  const grain = anisoNoise(size, 6, (200 * size) / SIZE, seed + 1);
  const band = anisoNoise(size, 3, 46, seed + 2);
  const wood = new Float32Array(size * size);
  const edge = new Float32Array(size * size);
  const board = new Uint8Array(size * size);
  const cell = size / DECK_N;
  const mm = (DECK_M * 1000) / size;
  const slat = cell / DECK_SLATS;
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      const [cx, cy] = [Math.floor(x / cell), Math.floor(y / cell)];
      // 결을 따라 u, 살을 가로질러 v
      const upright = (cx + cy) % 2 === 1;
      const [u, v] = upright ? [y, x] : [x, y];
      const [du, dv] = [(u % cell) + 0.5, (v % slat) + 0.5];
      const n = (cy * DECK_N + cx) * DECK_SLATS + Math.floor((v % cell) / slat);
      const at = v * size + ((u + boards[n].shift) % size);
      board[i] = n;
      wood[i] = grain[at] * 0.6 + band[at] * 0.4;
      edge[i] = Math.min(du, cell - du, dv, slat - dv) * mm;
    }
  }
  return { boards, wood, edge, board };
}
type Deck = ReturnType<typeof deckLayers>;

function drawDeck(ctx: CanvasRenderingContext2D, w: number, h: number, { boards, wood, edge, board }: Deck) {
  paintRgb(ctx, w, h, (c, i) => {
    const face = 0.88 + boards[board[i]].tone * 0.17;
    const dark = ramp(0.35, 0.8, wood[i]) * 0.26;
    // 살 사이로 보이는 어두운 받침
    const lit = 0.2 + 0.8 * ramp(SLAT_GAP - 1.2, SLAT_GAP + 1.8, edge[i]);
    c[0] = face * (1 - dark * 0.8) * lit;
    c[1] = face * (1 - dark) * lit;
    c[2] = face * (1 - dark * 1.2) * lit;
  });
}

const deckRelief = (key: string, size: number, { boards, wood, edge, board }: Deck): ReliefCanvases =>
  maps(
    key,
    field((i) => ramp(SLAT_GAP - 2, SLAT_GAP + 4, edge[i]) - wood[i] * 0.16, size),
    field((i) => (edge[i] < SLAT_GAP ? 0.96 : 0.58 + wood[i] * 0.2 + boards[board[i]].tone * 0.08), size),
    (2.4 * size) / SIZE,
    (2.4 * size) / SIZE,
    size,
  );

/** 인조잔디: 여러 방향으로 누운 가는 잎. 위에 얹힌 잎일수록 밝음 */
const GRASS_M = 0.4;
const GRASS_BLADES = 9000;
function blades(ctx: CanvasRenderingContext2D, seed: number, color: (depth: number, rand: () => number) => string) {
  const rand = rng(seed);
  ctx.lineCap = 'round';
  for (let i = 0; i < GRASS_BLADES; i++) {
    const [x, y] = [rand() * SIZE, rand() * SIZE];
    const a = rand() * Math.PI * 2;
    const len = 9 + rand() * 15;
    const [dx, dy] = [Math.cos(a) * len, Math.sin(a) * len];
    const bend = (rand() - 0.5) * 7;
    ctx.strokeStyle = color(i / GRASS_BLADES, rand);
    ctx.lineWidth = 1.5 + rand() * 1.3;
    // 가장자리를 넘는 잎은 반대편에도 그려 이음새가 없게
    for (const ox of x < 26 ? [0, SIZE] : x > SIZE - 26 ? [0, -SIZE] : [0]) {
      for (const oy of y < 26 ? [0, SIZE] : y > SIZE - 26 ? [0, -SIZE] : [0]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + dx / 2 - (dy / len) * bend, y + oy + dy / 2 + (dx / len) * bend, x + ox + dx, y + oy + dy);
        ctx.stroke();
      }
    }
  }
}

function drawGrass(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  ctx.fillStyle = '#4a5a44';
  ctx.fillRect(0, 0, w, h);
  blades(ctx, seed, (depth, rand) => {
    const v = 0.36 + depth * 0.4 + rand() * 0.2;
    // 몇 가닥은 마른 잎처럼 누런 빛
    const dry = rand() < 0.07 ? 0.16 : 0;
    return `rgb(${[v + dry, v * (0.98 + rand() * 0.04), v * 0.9 - dry].map((c) => Math.round(255 * clamp01(c))).join(',')})`;
  });
}

function grassRelief(key: string, seed: number): ReliefCanvases {
  const height = fieldOf(SIZE, SIZE, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    blades(ctx, seed, (depth) => {
      const v = Math.round(60 + depth * 190);
      return `rgb(${v},${v},${v})`;
    });
  });
  return maps(key, height, height.map((v) => 0.92 - v * 0.14), 1.7);
}

/** 다크 슬레이트 600각: 결대로 쪼갠 돌의 얕은 층과 밝은 회색 줄눈 */
function slateLayers(seed: number, size: number) {
  const k = SIZE / size;
  const flow = fbm(size, 3, 5, seed);
  const layer = anisoNoise(size, 4, 18, seed + 7);
  const fine = fbm(size, (100 * size) / SIZE, 2, seed + 3);
  const tones = Array.from({ length: 4 }, rng(seed + 5));
  // 층이 진 자리마다 살짝 턱이 지게
  const cleft = field((i) => {
    const t = (flow[i] * 0.7 + layer[i] * 0.3) * 6;
    const f = t - Math.floor(t);
    return (Math.floor(t) + ramp(0.7, 1, f)) / 6;
  }, size);
  const joint = field((_, x, y) => clamp01((1.3 - jointGap((x + 0.5) * k, (y + 0.5) * k)) * 1.4), size);
  const tone = field((_, x, y) => tones[(x * k < HALF ? 0 : 1) + (y * k < HALF ? 0 : 2)], size);
  return { cleft, fine, joint, tone };
}
type Slate = ReturnType<typeof slateLayers>;

function drawSlate(ctx: CanvasRenderingContext2D, w: number, h: number, { cleft, fine, joint, tone }: Slate) {
  paintRgb(ctx, w, h, (c, i) => {
    const v = 0.5 + (cleft[i] - 0.5) * 0.24 + (fine[i] - 0.5) * 0.12 + (tone[i] - 0.5) * 0.05;
    c[0] = v * 0.985 * (1 - joint[i]) + 0.86 * joint[i];
    c[1] = v * (1 - joint[i]) + 0.86 * joint[i];
    c[2] = v * 1.015 * (1 - joint[i]) + 0.85 * joint[i];
  });
}

const slateRelief = (key: string, size: number, { cleft, fine, joint }: Slate): ReliefCanvases =>
  maps(
    key,
    field((i) => cleft[i] * 1.5 + fine[i] * 0.08 - joint[i] * 0.5, size),
    field((i) => 0.52 + (fine[i] - 0.5) * 0.2 - (cleft[i] - 0.5) * 0.14 + joint[i] * 0.36, size),
    (2 * size) / SIZE,
    (2 * size) / SIZE,
    size,
  );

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

/** 마이크로시멘트: 이음새 없이 얇게 펴 바른 흙손 자국과 얼룩, 표면에 비치는 잔 골재 */
const microcement = (seed: number, size: number) => {
  const k = size / SIZE;
  return {
    strokes: trowelField(seed, 260, [10, 52], 0.085, size),
    cloud: fbm(size, 3, 5, seed + 1),
    fine: fbm(size, 70 * k, 2, seed + 2),
    /** 0.5 = 바탕, 밝고 어두운 모래알 (2~5mm) */
    grit: fieldOf(size, size, (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      const rand = rng(seed + 3);
      for (let i = 0; i < 5200; i++) {
        const r = (0.3 + rand() ** 3 * 0.75) * k;
        ctx.globalAlpha = 0.25 + rand() * 0.6;
        ctx.fillStyle = rand() > 0.45 ? '#000000' : '#ffffff';
        ctx.beginPath();
        ctx.ellipse(rand() * w, rand() * h, r * 1.2, r * 0.9, rand() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }),
  };
};
type Microcement = ReturnType<typeof microcement>;

function drawMicrocement(ctx: CanvasRenderingContext2D, w: number, h: number, { strokes, cloud, fine, grit }: Microcement) {
  paintTone(ctx, w, h, '#f4f3f1', (i) => 0.86 + (strokes[i] - 0.5) * 0.22 + (cloud[i] - 0.5) * 0.24 + (fine[i] - 0.5) * 0.05 + (grit[i] - 0.5) * 0.3);
}

const microcementRelief = (key: string, size: number, { strokes, cloud, fine, grit }: Microcement): ReliefCanvases =>
  maps(
    key,
    field((i) => strokes[i] * 0.55 + cloud[i] * 0.4 + fine[i] * 0.05, size),
    field((i) => Math.min(0.55, Math.max(0.4, 0.475 + (cloud[i] - 0.5) * 0.22 - (strokes[i] - 0.5) * 0.24 + Math.abs(grit[i] - 0.5) * 0.1)), size),
    (3 * size) / SIZE,
    (3 * size) / SIZE,
    size,
  );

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
    const c = newCanvas(128, 32);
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
  planks: (seed, size, once = share(() => woodFigure(seed, size, OAK_TILE, oakLayout(seed, size), boardGrain(1.2, 0.15)))) => ({
    tile: OAK_TILE,
    bump: 1,
    view: 1,
    draw: (ctx, w, h) => drawWood(ctx, w, h, seed, once.get(), OAK, 0.43, 0.13, [-1.2, 3]),
    // 가로 1px 이 세로보다 길어 기울기도 그만큼 줄임
    relief: (key) => plankRelief(key, seed, size, once.take(), 1.5, 2.6),
  }),
  herringbone: (seed, size, once = share(() => woodFigure(seed, size, [HERRING_TILE, HERRING_TILE], herringLayout(seed, size), boardGrain(0.45, 0.09)))) => ({
    tile: [HERRING_TILE, HERRING_TILE],
    turn: Math.PI / 4,
    bump: 1,
    view: 0.9,
    draw: (ctx, w, h) => drawWood(ctx, w, h, seed, once.get(), OAK, 0.5, 0.17, [-1, 2.4]),
    relief: (key) => plankRelief(key, seed, size, once.take(), 2, 2),
  }),
  widePlank: (seed, size, once = share(() => woodFigure(seed, size, WIDE_TILE, wideLayout(seed, size), wideGrain))) => ({
    tile: WIDE_TILE,
    bump: 1,
    view: 1.3,
    draw: (ctx, w, h) => drawWood(ctx, w, h, seed, once.get(), WALNUT, 0.72, 0.22, [0, 4.1]),
    relief: (key) => wideRelief(key, size, once.take()),
  }),
  porcelain: (seed, size, once = share(() => porcelainLayers(seed, size))) => ({
    tile: PORCELAIN_TILE,
    bump: 1,
    view: 1.5,
    contrast: 1.3,
    draw: (ctx, w, h) => drawPorcelain(ctx, w, h, seed, once.get()),
    relief: (key) => porcelainRelief(key, size, once.take()),
  }),
  vinyl: (seed, size, once = share(() => vinylLayers(seed, size))) => ({
    tile: [1.8, 1.8],
    bump: 0.5,
    view: 0.9,
    contrast: 1.3,
    draw: (ctx, w, h) => drawVinyl(ctx, w, h, once.get()),
    relief: (key) => vinylRelief(key, size, once.take()),
  }),
  terrazzo: (seed) => ({
    tile: TILE_600,
    bump: 0.8,
    view: 0.62,
    draw: (ctx, w, h) => drawTerrazzo(ctx, w, h, seed),
    relief: (key) => terrazzoRelief(key, seed),
  }),
  microcement: (seed, size, once = share(() => microcement(seed, size))) => ({
    tile: [2, 2],
    bump: 0.5,
    view: 1.7,
    contrast: 1.2,
    draw: (ctx, w, h) => drawMicrocement(ctx, w, h, once.get()),
    relief: (key) => microcementRelief(key, size, once.take()),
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
  deck: (seed, size, once = share(() => deckLayers(seed, size))) => ({
    tile: [DECK_M, DECK_M],
    bump: 1,
    view: 0.9,
    draw: (ctx, w, h) => drawDeck(ctx, w, h, once.get()),
    relief: (key) => deckRelief(key, size, once.take()),
  }),
  grass: (seed) => ({
    tile: [GRASS_M, GRASS_M],
    bump: 1,
    view: 0.4,
    draw: (ctx, w, h) => drawGrass(ctx, w, h, seed),
    relief: (key) => grassRelief(key, seed),
  }),
  slate: (seed, size, once = share(() => slateLayers(seed, size))) => ({
    tile: TILE_600,
    bump: 0.8,
    view: 1.2,
    draw: (ctx, w, h) => drawSlate(ctx, w, h, once.get()),
    relief: (key) => slateRelief(key, size, once.take()),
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
  ...(['planks', 'herringbone', 'widePlank', 'porcelain', 'vinyl', 'microcement', 'deck', 'slate'] satisfies FloorPattern[]),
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

/** 고화질 그림을 찾는 이름. 고화질이 따로 없는 마감이면 null */
export const fineKey = (p: FinishPreset) => (FINE.has(p.pattern) ? `${p.id}@${FINE_SIZE}` : null);

/** 이미 그려 둔 고화질 그림 */
export function readyFine(p: FinishPreset): FinishSpec | undefined {
  const key = fineKey(p);
  const hit = key ? specs.get(key) : undefined;
  if (key && hit) keepRecent(key);
  return hit;
}

/** 백그라운드에서 그려 온 고화질 그림을 넣어 둠 */
export function keepFine(s: FinishSpec) {
  keepSpec(s);
  specs.set(s.key, s);
  keepRecent(s.key);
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
