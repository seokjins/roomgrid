import { BufferGeometry, Float32BufferAttribute } from 'three';

/**
 * 곡면 가구(침구·쿠션·소파·빈백)의 형상을 짜는 도구. 단위 m.
 * 꼭짓점마다 위치·무늬 좌표(m)와 함께 틈새 그늘(shade, 0 = 트임 ~ 1 = 막힘)을 적어 두면, 후처리 없이도 쿠션 사이와 주름 골이 깊어 보인다 (shaderTuning 6번).
 */

/** 꼭짓점 하나: x · y · z · 무늬 u · 무늬 v · 틈새 그늘 */
export type Vert = readonly [x: number, y: number, z: number, u: number, v: number, shade?: number];

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const between = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** a 에서 b 로 가는 동안 0 → 1 로 부드럽게 */
export const ease = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** a 부터 b 까지 간격이 cell 안팎이 되게 고르게 나눈 눈금 (양 끝 포함) */
export function ticks(a: number, b: number, cell: number, least = 1): number[] {
  const n = Math.max(least, Math.round(Math.abs(b - a) / cell));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
}

/** 이어 붙일 때 겹치는 눈금은 하나만 남김 */
export const chain = (...parts: number[][]) => parts.flat().filter((v, i, all) => !i || Math.abs(v - all[i - 1]) > 1e-6);

/** 면을 모아 한 형상으로 만듦 */
export class Skin {
  private position: number[] = [];
  private uv: number[] = [];
  private shade: number[] = [];
  private index: number[] = [];

  /** 가로 cols 칸 × 세로 rows 칸 격자. 위에서 볼 때 i = 오른쪽(+x), j = 앞(+z)이면 윗면이 보임. flip = 반대쪽이 보이게 */
  grid(cols: number, rows: number, at: (i: number, j: number) => Vert, flip = false): this {
    const base = this.position.length / 3;
    const row = cols + 1;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const [x, y, z, u, v, shade = 0] = at(i, j);
        this.position.push(x, y, z);
        this.uv.push(u, v);
        this.shade.push(clamp01(shade));
        if (!i || !j) continue;
        const d = base + j * row + i;
        const [a, b, c] = [d - row - 1, d - 1, d - row];
        if (flip) this.index.push(a, d, b, a, c, d);
        else this.index.push(a, b, d, a, d, c);
      }
    }
    return this;
  }

  /** 다 짠 꼭짓점을 마지막으로 옮김 (앞이 말린 좌판, 허리가 나온 등받이). 음영은 옮긴 뒤의 모양에서 구함 */
  bend(at: (x: number, y: number, z: number) => readonly [number, number, number]): this {
    const p = this.position;
    for (let i = 0; i < p.length; i += 3) [p[i], p[i + 1], p[i + 2]] = at(p[i], p[i + 1], p[i + 2]);
    return this;
  }

  /** crease = 같은 자리의 꼭짓점끼리 음영을 이어 주는 각도의 cos. 이보다 많이 꺾인 곳은 모서리로 남김. round = false 는 넓은 면이 평평하게 남는 판재 */
  build(crease = 0.5, round = true): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('shade', new Float32BufferAttribute(this.shade, 1));
    g.setIndex(this.index);
    return smooth(g, crease, round);
  }
}

/**
 * 둘레 면들의 방향을 모아 법선을 구하고, 자리가 같은 꼭짓점(무늬가 갈라지는 이음매)끼리 이어 줌.
 * 판재(round = false)는 면적에 비례해 모아 넓은 면이 모서리 옆까지 평평하게 남고,
 * 곡면(round = true)은 변의 길이로 나눠 모아 칸의 크기가 들쭉날쭉해도 둥근 음영이 끊기지 않는다.
 */
export function smooth(g: BufferGeometry, crease = 0.5, round = false): BufferGeometry {
  g.deleteAttribute('normal');
  const { position: p } = g.attributes;
  const corners = g.index?.count ?? p.count;
  const id = (i: number) => g.index?.getX(i) ?? i;
  const n = new Float32Array(p.count * 3);
  for (let i = 0; i < corners; i += 3) {
    const [a, b, c] = [id(i), id(i + 1), id(i + 2)];
    const [ux, uy, uz] = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
    const [vx, vy, vz] = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const [ab, ac, bc] = [ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (vx - ux) ** 2 + (vy - uy) ** 2 + (vz - uz) ** 2];
    if (round && Math.min(ab, ac, bc) < 1e-12) continue;
    for (const [k, span] of [[a, ab * ac], [b, ab * bc], [c, ac * bc]]) {
      const weight = round ? 1 / span : 1;
      n[k * 3] += nx * weight;
      n[k * 3 + 1] += ny * weight;
      n[k * 3 + 2] += nz * weight;
    }
  }
  const twins = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    const list = twins.get(key);
    if (list) list.push(i);
    else twins.set(key, [i]);
  }
  const out = new Float32Array(p.count * 3);
  const size = (k: number) => Math.hypot(n[k * 3], n[k * 3 + 1], n[k * 3 + 2]);
  for (const list of twins.values()) {
    for (const i of list) {
      let [x, y, z] = [0, 0, 0];
      const mine = size(i);
      for (const k of list) {
        const dot = n[i * 3] * n[k * 3] + n[i * 3 + 1] * n[k * 3 + 1] + n[i * 3 + 2] * n[k * 3 + 2];
        // 넓이가 0 인 면(한 점으로 모인 끝)은 이웃의 방향을 따름
        if (k !== i && mine > 1e-12 && dot < crease * mine * size(k)) continue;
        x += n[k * 3];
        y += n[k * 3 + 1];
        z += n[k * 3 + 2];
      }
      const len = Math.hypot(x, y, z) || 1;
      out.set([x / len, y / len, z / len], i * 3);
    }
  }
  g.setAttribute('normal', new Float32BufferAttribute(out, 3));
  g.computeBoundingSphere();
  return g;
}

/** 값이 늘 같은 난수 (가구를 다시 그려도 주름이 그대로이게) */
export function dice(seed: number): () => number {
  let s = Math.imul(Math.floor(seed * 1000) + 1, 2654435761);
  return () => {
    s = Math.imul(s ^ (s >>> 15), 1 | s);
    s = (s + Math.imul(s ^ (s >>> 7), 61 | s)) ^ s;
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x: number, y: number, s: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

/** 완만하게 오르내리는 잡음 (-1 ~ 1). 1 마다 한 번꼴로 봉우리가 바뀜 */
export function noise(x: number, y: number, seed = 0): number {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const [fx, fy] = [soft(x - ix), soft(y - iy)];
  const a = lerp(hash(ix, iy, seed), hash(ix + 1, iy, seed), fx);
  const b = lerp(hash(ix, iy + 1, seed), hash(ix + 1, iy + 1, seed), fx);
  return lerp(a, b, fy) * 2 - 1;
}
