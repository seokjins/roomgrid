/**
 * 노멀·거칠기 맵 계산용 도구 (외부 이미지 없이 값(Field)으로 계산 → 캔버스에 기록).
 * Field: 가로×세로 픽셀의 실수 배열. 8비트 캔버스보다 매끈해 노멀 맵에 계단이 생기지 않는다.
 */

export type Field = Float32Array;

/** 정수 격자점의 고정 난수 (0~1) */
function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(Math.floor(seed) + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** 상하좌우로 이어지는 값 노이즈. 가로·세로 칸 수를 다르게 주면 한 방향으로 흐르는 결이 됨 */
export function anisoNoise(size: number, cellsX: number, cellsY: number, seed: number): Field {
  // 격자 난수와 가로 보간 계수를 미리 구해 픽셀 루프에서는 곱셈만 하도록 (휴대폰 첫 로딩 시간 단축)
  const grid = new Float32Array(cellsX * cellsY);
  for (let y = 0, i = 0; y < cellsY; y++) for (let x = 0; x < cellsX; x++, i++) grid[i] = hash(x, y, seed);
  const col0 = new Uint16Array(size);
  const col1 = new Uint16Array(size);
  const mixX = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const gx = (x / size) * cellsX;
    const x0 = Math.floor(gx);
    col0[x] = x0;
    col1[x] = (x0 + 1) % cellsX;
    mixX[x] = smooth(gx - x0);
  }
  const f = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) {
    const gy = (y / size) * cellsY;
    const y0 = Math.floor(gy);
    const ty = smooth(gy - y0);
    const r0 = y0 * cellsX;
    const r1 = ((y0 + 1) % cellsY) * cellsX;
    for (let x = 0; x < size; x++, i++) {
      const a = col0[x];
      const b = col1[x];
      const tx = mixX[x];
      const top = grid[r0 + a] + (grid[r0 + b] - grid[r0 + a]) * tx;
      const bottom = grid[r1 + a] + (grid[r1 + b] - grid[r1 + a]) * tx;
      f[i] = top + (bottom - top) * ty;
    }
  }
  return f;
}

/** 큰 굴곡에 점점 잔 굴곡을 더한 노이즈 (0~1) */
export function fbm(size: number, cells: number, octaves: number, seed: number): Field {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const c = cells * 2 ** o;
    const layer = anisoNoise(size, c, c, seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** 캔버스 밝기 → 0~1 값 */
export function fieldFromContext(ctx: CanvasRenderingContext2D, w: number, h: number): Field {
  const { data } = ctx.getImageData(0, 0, w, h);
  const f = new Float32Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = data[i * 4] / 255;
  return f;
}

/** 텍스처용 캔버스는 CPU 메모리에 둠: 픽셀을 읽거나 WebGL 로 올릴 때 GPU 를 거치지 않아 결과가 항상 같음 */
export const CPU_CANVAS: CanvasRenderingContext2DSettings = { willReadFrequently: true };

/** 빈 캔버스. 백그라운드 스레드(finishWorker)에는 문서가 없으므로 같은 기능의 OffscreenCanvas 로 */
export function newCanvas(w: number, h: number): HTMLCanvasElement {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h) as unknown as HTMLCanvasElement;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

const cache = new Map<string, HTMLCanvasElement>();

/** 다시 쓰지 않을 맵을 버림 */
export const forgetRelief = (...keys: string[]) => keys.forEach((k) => cache.delete(k));

function write(key: string, w: number, h: number, fill: (px: Uint8ClampedArray) => void): HTMLCanvasElement {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = newCanvas(w, h);
  const ctx = canvas.getContext('2d', CPU_CANVAS);
  if (ctx) {
    const img = ctx.createImageData(w, h);
    fill(img.data);
    ctx.putImageData(img, 0, 0);
  }
  cache.set(key, canvas);
  return canvas;
}

/** 높이 → 탄젠트 공간 노멀 맵. 가장자리는 반대편과 이어 계산해 반복해도 이음새가 없음 */
export function normalCanvas(key: string, w: number, h: number, height: Field, strengthX: number, strengthY: number): HTMLCanvasElement {
  return write(key, w, h, (px) => {
    for (let y = 0, i = 0; y < h; y++) {
      const row = y * w;
      const up = (y === 0 ? h - 1 : y - 1) * w;
      const down = (y === h - 1 ? 0 : y + 1) * w;
      for (let x = 0; x < w; x++, i++) {
        const dx = (height[row + (x === w - 1 ? 0 : x + 1)] - height[row + (x === 0 ? w - 1 : x - 1)]) * strengthX;
        // 캔버스는 아래로, 텍스처 v 는 위로 증가하므로 부호가 반대
        const dy = (height[down + x] - height[up + x]) * strengthY;
        const k = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
        const o = i * 4;
        px[o] = 127.5 - dx * k;
        px[o + 1] = 127.5 + dy * k;
        px[o + 2] = 127.5 + k;
        px[o + 3] = 255;
      }
    }
  });
}

/** 0~1 값 → 회색 캔버스 (거칠기 맵) */
export function grayCanvas(key: string, w: number, h: number, field: Field): HTMLCanvasElement {
  return write(key, w, h, (px) => {
    for (let i = 0; i < w * h; i++) {
      const v = Math.min(1, Math.max(0, field[i])) * 255;
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v;
      px[i * 4 + 3] = 255;
    }
  });
}
