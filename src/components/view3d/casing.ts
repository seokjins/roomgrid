import { LatheGeometry, Vector2, type BufferGeometry } from 'three';
import type { V3 } from './parts';
import { Skin, clamp01, lerp, smooth } from './skin';
import { shaded, type Pt } from './sweep';

/**
 * 가전의 겉몸을 짜는 도구: 귀가 둥근 외함, 둥근 구멍이 뚫린 앞면, 앞모서리가 감기는 문짝, 돌려 깎은 부품. 단위 m.
 * 좌표는 가구와 같음 (가운데 바닥이 원점, 앞 = +z). 틈과 구석의 그늘은 꼭짓점에 적어 둔다 (shaderTuning 6번).
 */

type Shade = (x: number, y: number, z: number) => number;

interface CasingOptions {
  w: number;
  /** 뒤 · 앞 */
  z: readonly [back: number, front: number];
  y: readonly [bottom: number, top: number];
  /** 앞쪽 귀 · 뒤쪽 귀의 반지름 */
  r: number;
  rear?: number;
  /** 윗모서리와 아랫모서리를 굴린 반지름 */
  crown?: number;
  sole?: number;
  /** 앞면을 비워 두는 구간 (문이 들어갈 앞면은 따로 짬) */
  open?: readonly [from: number, to: number];
  /** 그늘이 바뀌는 높이들 · 옆면에서 그늘이 바뀌는 깊이 (앞에서부터) */
  rows?: readonly number[];
  cut?: number;
  shade?: Shade;
  /** 둥근 귀 하나를 나눈 수 */
  seg?: number;
}

/** 위에서 본 외곽. 앞면의 오른쪽 끝에서 시작해 오른쪽 → 뒤 → 왼쪽으로 한 바퀴 (마지막 점에서 첫 점으로 돌아오는 칸이 앞면) */
function plan(w: number, [back, front]: readonly [number, number], r: number, rear: number, seg: number, cut?: number): Pt[] {
  const h = w / 2;
  const arc = (cx: number, cz: number, k: number, from: number): Pt[] =>
    Array.from({ length: seg + 1 }, (_, i) => {
      const a = from - ((i / seg) * Math.PI) / 2;
      return [cx + Math.cos(a) * k, cz + Math.sin(a) * k];
    });
  const side = (x: number): Pt[] => (cut ? [[x, front - Math.max(cut, r + 0.001)]] : []);
  return [...arc(h - r, front - r, r, Math.PI / 2), ...side(h), ...arc(h - rear, back + rear, rear, 0), ...arc(-h + rear, back + rear, rear, -Math.PI / 2), ...side(-h), ...arc(-h + r, front - r, r, Math.PI)];
}

/** 귀가 둥근 외함. 위와 아래는 평평하게 막힘 */
export function casing({ w, z, y: [y0, y1], r, rear = 0.006, crown = 0.01, sole = 0.003, open, rows: extra = [], cut, shade = () => 0, seg = 4 }: CasingOptions): BufferGeometry {
  const turn = (k: number, n: number, edge: number, up: boolean) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = ((up ? i : n - i) / n) * (Math.PI / 2);
      return { in: edge * (1 - Math.cos(a)), y: k + (up ? 1 : -1) * edge * Math.sin(a) };
    });
  const wall = [...extra, ...(open ?? [])].filter((v) => v > y0 + sole + 1e-5 && v < y1 - crown - 1e-5).sort((a, b) => a - b);
  const rows = [...turn(y0 + sole, 2, sole, false), ...wall.map((v) => ({ in: 0, y: v })), ...turn(y1 - crown, 3, crown, true)];
  const loops = rows.map(({ in: k }) => plan(w - k * 2, [z[0] + k, z[1] - k], Math.max(0.001, r - k), Math.max(0.001, rear - k), seg, cut && cut - k));
  const n = loops[0].length;
  // 무늬 좌표: 앞면은 가로 자리 그대로, 나머지는 앞면의 오른쪽 끝에서부터 걸은 길이
  const along = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(loops[2][i][0] - loops[2][i - 1][0], loops[2][i][1] - loops[2][i - 1][1]));
  const skin = new Skin();
  for (let i = 0; i < n; i++) {
    const front = i === n - 1;
    for (let j = 1; j < rows.length; j++) {
      if (front && open && rows[j - 1].y >= open[0] - 1e-5 && rows[j].y <= open[1] + 1e-5) continue;
      skin.grid(
        1,
        1,
        (a, b) => {
          const [x, pz] = loops[j - 1 + b][(i + a) % n];
          const { y } = rows[j - 1 + b];
          return [x, y, pz, front ? x : along[i + a], y, shade(x, y, pz)];
        },
        true,
      );
    }
  }
  const mid = (z[0] + z[1]) / 2;
  for (const [j, flip] of [[0, false], [rows.length - 1, true]] as const) {
    const { y } = rows[j];
    for (let i = 0; i < n; i++) {
      skin.grid(
        1,
        1,
        (a, b) => {
          const [x, pz]: Pt = b ? [0, mid] : loops[j][(i + a) % n];
          return [x, y, pz, x, pz, b ? 0 : shade(x, y, pz)];
        },
        flip,
      );
    }
  }
  return skin.build(0.6, false);
}

/** 이음선(3mm)의 절반 폭 · 그 둘레로 그늘이 번지는 폭. 번지는 그늘 덕분에 멀리서도 선이 끊기지 않고 가는 골로 읽힘 */
const LINE = 0.0015;
const BLUR = 0.005;
/** 이음선 하나를 긋는 데 필요한 눈금 (가까운 그늘의 바깥 끝까지) */
export const seamTicks = (at: number) => [at - LINE - BLUR, at - LINE - 1e-5, at - LINE, at + LINE, at + LINE + 1e-5, at + LINE + BLUR];
/** 이음선에서 v 만큼 떨어진 자리의 그늘 */
export const seamShade = (v: number) => (Math.abs(v) <= LINE + 5e-6 ? 0.94 : 0.5 * clamp01(1 - (Math.abs(v) - LINE) / BLUR));

/** 칸칸이 나눈 평평한 앞면 (앞 = +z). dark = 자리마다의 그늘, 음수면 그 칸은 비워 둠. 칸마다 안쪽에서 읽으므로 눈금을 경계로 뚝 끊기는 그늘도 또렷함 */
export function plate(xs: readonly number[], ys: readonly number[], z: number, dark: (x: number, y: number) => number): BufferGeometry {
  const line = (list: readonly number[]) => [...list].sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1] > 1e-6);
  const [cols, rows] = [line(xs), line(ys)];
  const skin = new Skin();
  for (let j = 1; j < rows.length; j++) {
    for (let i = 1; i < cols.length; i++) {
      const [x, y] = [[cols[i - 1], cols[i]], [rows[j - 1], rows[j]]];
      if (dark((x[0] + x[1]) / 2, (y[0] + y[1]) / 2) < 0) continue;
      skin.grid(1, 1, (a, b) => [x[a], y[b], z, x[a], y[b], dark(lerp(x[a], x[1 - a], 0.001), lerp(y[b], y[1 - b], 0.001))], true);
    }
  }
  return skin.build(0.6, false);
}

/** 네모난 앞면에 둥근 구멍을 낸 판 (앞 = +z). 구멍 둘레는 문이 드리운 그늘. halo = 그늘이 번지는 폭 */
export function faceWithHole({ x: [x0, x1], y: [y0, y1], z, at: [cx, cy], r, halo = 0.03, dark = 0.4, seg = 40 }: { x: Pt; y: Pt; z: number; at: Pt; r: number; halo?: number; dark?: number; seg?: number }): BufferGeometry {
  // 둘레를 도는 각도. 네 귀가 정확히 들어가게 끼워 넣음
  const corners = ([[x1, y1], [x0, y1], [x0, y0], [x1, y0]] as const).map(([x, y]) => (Math.atan2(y - cy, x - cx) + Math.PI * 2) % (Math.PI * 2));
  const turns = [...Array.from({ length: seg }, (_, i) => (i / seg) * Math.PI * 2).filter((a) => corners.every((c) => Math.abs(a - c) > 0.03)), ...corners].sort((a, b) => a - b);
  const rim = (a: number): Pt => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = Math.min(c > 1e-6 ? (x1 - cx) / c : c < -1e-6 ? (x0 - cx) / c : Infinity, s > 1e-6 ? (y1 - cy) / s : s < -1e-6 ? (y0 - cy) / s : Infinity);
    return [cx + c * k, cy + s * k];
  };
  return new Skin()
    .grid(turns.length, 3, (i, j) => {
      const a = turns[i % turns.length];
      const far = rim(a);
      const near = Math.min(r + halo, Math.hypot(far[0] - cx, far[1] - cy) - 0.001);
      // 마지막 줄은 이웃한 판의 뒤로 살짝 밀어 넣는 깃: 눈금이 어긋난 이음매에 바늘구멍 같은 점이 비치지 않음
      const [x, y] = j > 1 ? [far[0] + Math.cos(a) * 0.0016 * (j - 2), far[1] + Math.sin(a) * 0.0016 * (j - 2)] : [cx + Math.cos(a) * (j ? near : r), cy + Math.sin(a) * (j ? near : r)];
      return [x, y, j > 2 ? z - 0.0002 : z, x, y, j ? 0 : dark];
    })
    .build(0.6, false);
}

/** 문짝의 세로 단면 한 점: 높이 · 앞면에서 물러난 깊이 · 그늘 */
export type Cut = readonly [y: number, sink: number, shade?: number];

/** 끝을 둥글게 굴린 문짝의 윗변 · 아랫변. from = 모서리의 높이, up = 윗변이면 true, t = 문 두께 */
export const roundEdge = (at: number, up: boolean, r: number, t: number, dark = 0.5): Cut[] => {
  const s = up ? -1 : 1;
  const turn = [0, 0.3, 0.62, 1].map((k): Cut => {
    const a = (k * Math.PI) / 2;
    return [at + s * r * (1 - Math.sin(a)), r * (1 - Math.cos(a)), dark * 0.3 * k ** 2];
  });
  const list: Cut[] = [...turn, [at, t * 0.5, dark], [at, t, 1]];
  return up ? list : list.reverse();
};

/**
 * 양옆이 둥글게 감기는 문짝 (냉장고 · 가전의 앞판). 위아래의 모양은 cuts(아래에서 위로)가 정하고, 양옆은 반지름 r 로 감음.
 * 두 모양이 만나는 귀는 더 깊이 들어간 쪽을 따라 자연스럽게 이어짐. r = 왼쪽 · 오른쪽 모서리의 반지름, side = 양옆 면의 그늘.
 * warp = 자리마다 높이를 옮기는 양 (손끼움 자리를 오목하게 팔 때). 그 자리의 세로 눈금은 xs 로 줌
 */
export function wrapDoor({ x: [x0, x1], face, t, r, cuts, side = [0.3, 0.3], xs = [], warp }: { x: Pt; face: number; t: number; r: Pt; cuts: readonly Cut[]; side?: Pt; xs?: readonly number[]; warp?: (x: number, y: number) => number }): BufferGeometry {
  // 뒤끝(본체와의 틈)에서 둥근 모서리를 지나 앞면까지: [안으로, 뒤로, 그늘]
  const edge = (k: number, dark: number) =>
    [[0, t, 1], [0, t - 0.01, dark], ...[1, 0.75, 0.5, 0.25, 0].map((v) => [k * (1 - Math.sin((v * Math.PI) / 2)), k * (1 - Math.cos((v * Math.PI) / 2)), dark * v * v])] as [number, number, number][];
  const [left, right] = [edge(r[0], side[0]), edge(r[1], side[1]).reverse()];
  const mid = xs.filter((x) => x > x0 + r[0] + 1e-4 && x < x1 - r[1] - 1e-4).map((x) => [x, 0, 0, 0] as const);
  const cols = [...left.map(([x, drop, s]) => [x0 + x, drop, s, -drop] as const), ...mid, ...right.map(([x, drop, s]) => [x1 - x, drop, s, drop] as const)];
  return new Skin()
    .grid(
      cols.length - 1,
      cuts.length - 1,
      (i, j) => {
        const [x, drop, dim, wrap] = cols[i];
        const [y, sink, low = 0] = cuts[j];
        return [x, y, face - Math.min(t, Math.max(drop, sink)), x + wrap, y - sink, Math.max(dim, low)];
      },
      true,
    )
    .bend((x, y, z) => [x, y + (warp?.(x, y) ?? 0), z])
    .build(0.72, false);
}

/** 돌려 깎은 부품의 단면 한 점: 반지름 · 높이 · 그늘 */
export type Groove = readonly [r: number, y: number, shade?: number];

/** 축(+y)을 중심으로 돌려 깎은 부품. 그늘을 점마다 적을 수 있고, 금속의 결은 높이를 따라 흐름. 아래로 내려가는 점을 주면 안쪽 면이 됨 */
export function spun(line: readonly Groove[], seg = 24, crease = 0.7): BufferGeometry {
  const g = new LatheGeometry(line.map(([r, y]) => new Vector2(Math.max(0, r), y)), seg);
  const { position: p, uv } = g.attributes;
  const run = line.map(() => 0);
  line.forEach(([r, y], j) => j && (run[j] = run[j - 1] + Math.hypot(r - line[j - 1][0], y - line[j - 1][1])));
  const wide = Math.max(...line.map(([r]) => r));
  const dim = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const j = i % line.length;
    dim[i] = clamp01(line[j][2] ?? 0);
    uv.setXY(i, uv.getX(i) * Math.PI * 2 * wide, run[j]);
  }
  let k = 0;
  return shaded(smooth(g, crease), () => dim[k++]);
}

/** 몇 개의 점을 부드러운 곡선으로 잇고 n 칸으로 나눔 (갓 · 도자기의 단면) */
export function flow(points: readonly Pt[], n: number): Pt[] {
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))];
  return Array.from({ length: n + 1 }, (_, k): Pt => {
    const t = (k / n) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(t));
    const u = t - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const mix = (v: 0 | 1) => 0.5 * (2 * b[v] + (c[v] - a[v]) * u + (2 * a[v] - 5 * b[v] + 4 * c[v] - d[v]) * u * u + (3 * b[v] - a[v] - 3 * c[v] + d[v]) * u ** 3);
    return [Number(mix(0).toFixed(5)), Number(mix(1).toFixed(5))];
  });
}

/** 옆에서 본 단면을 길이 방향(x)으로 이은 통. 단면은 앞면에서 아래로 내려가는 차례 (위 → 앞 → 아래 → 뒤). 점마다 그늘을 적어 홈과 송풍구를 함께 팖 */
export function extrudeX(slices: readonly { x: number; line: readonly Cut[] }[], crease = 0.6): BufferGeometry {
  const skin = new Skin();
  const n = slices[0].line.length;
  const reach = slices[0].line.map(() => 0);
  slices[0].line.forEach(([y, z], i, all) => i && (reach[i] = reach[i - 1] + Math.hypot(y - all[i - 1][0], z - all[i - 1][1])));
  skin.grid(slices.length - 1, n, (i, j) => {
    const { x, line } = slices[i];
    const [y, z, dim] = line[j % n];
    return [x, y, z, x, j === n ? reach[n - 1] + 0.01 : reach[j], dim];
  });
  for (const [s, flip] of [[slices[0], false], [slices[slices.length - 1], true]] as const) {
    const mid: V3 = [s.x, s.line.reduce((a, [y]) => a + y, 0) / n, s.line.reduce((a, [, z]) => a + z, 0) / n];
    skin.grid(n, 1, (i, j) => {
      const [y, z, dim = 0] = s.line[i % n];
      return j ? [...mid, mid[2], mid[1], 0] : [s.x, y, z, z, y, lerp(dim, 0, 0.3)];
    }, flip);
  }
  return skin.build(crease, false);
}
