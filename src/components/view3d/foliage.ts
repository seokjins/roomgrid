import { Euler, Quaternion, Vector3, type BufferGeometry } from 'three';
import { rng } from '../../lib/textures';
import type { PlantStyle } from '../../types/layout';
import type { V3 } from './parts';
import { Skin, clamp01, ease, lerp } from './skin';

/**
 * 화분의 식물: 흙에서 갈라져 나온 줄기, 줄기에서 휘어 나온 잎자루, 크기와 각도가 저마다 다른 잎을 차례로 키운다. 단위 m, 원점 = 흙 위의 가운데.
 * 안쪽과 밑에 깔린 잎일수록 그늘을 적어 두어(shaderTuning 6번) 잎이 앞뒤로 겹친 깊이가 보인다.
 */

/** 길이를 나눈 눈금: 자리(0 = 잎자루, 1 = 끝) · 왼쪽과 오른쪽 가장자리가 파인 깊이 · 곁잎맥 사이가 부푼 정도 */
type Row = readonly [t: number, left: number, right: number, puff: number];

/** 잎 한 장의 생김새 */
interface LeafShape {
  /** 잎 폭의 분포 */
  outline: (t: number) => number;
  /** 가운데 잎맥을 따라 접힌 정도 · 가장자리의 물결 · 곁잎맥 사이가 부푼 높이 */
  fold: number;
  wave: number;
  puff: number;
  /** 밑동이 잎자루 뒤로 돌아 나온 길이(심장 모양) · 곁잎맥이 끝 쪽으로 쓸린 길이 */
  heart: number;
  sweep: number;
  cols: number;
  /** 가운데 잎맥의 굵기와 마디 수 */
  rib: number;
  ribs: number;
  /** 눈금은 몇 벌을 두고 돌려 써서 갈라진 자리가 잎마다 다름 */
  rows: readonly (readonly Row[])[];
}

const plain = (n: number): readonly Row[] => Array.from({ length: n + 1 }, (_, j) => [j / n, 0, 0, 0]);

/** 몬스테라: 곁잎맥 사이마다 잎맥 가까이까지 깊고 좁게 갈라짐. at = 갈라진 자리 */
const slits = (at: readonly number[], depth: number): readonly Row[] => [
  [0, 0, 0, 0],
  [at[0] * 0.5, 0, 0, 0.6],
  ...at.flatMap((t, i): Row[] => {
    const cut = depth * (1 - 0.16 * Math.abs(i - 1.5));
    const next = at[i + 1] ?? 0.96;
    return [[t - 0.026, 0.1, 0.1, 0], [t, cut, cut, -0.5], [t + 0.026, 0.1, 0.1, 0], [(t + next) / 2, 0, 0, 1]];
  }),
  [0.93, 0, 0, 0.3],
  [1, 0, 0, 0],
];

/** 여인초: 바람에 찢긴 듯 한쪽씩 어긋나게 갈라진 자리 [자리, 깊이, 방향] */
const torn = (...at: readonly (readonly [t: number, cut: number, side: -1 | 1])[]): readonly Row[] =>
  [...plain(12), ...at.flatMap(([t, cut, side]): Row[] => [[t - 0.014, 0, 0, 0], [t, side < 0 ? cut : 0, side > 0 ? cut : 0, 0], [t + 0.014, 0, 0, 0]])].sort((a, b) => a[0] - b[0]).filter(([t], i, all) => !i || t - all[i - 1][0] > 0.006);

const LEAF: Record<PlantStyle, LeafShape> = {
  mini: { outline: (t) => (t < 0.28 ? lerp(0.74, 1, Math.sin((t / 0.28) * (Math.PI / 2))) : Math.cos(((t - 0.28) / 0.72) * (Math.PI / 2)) ** 0.82), fold: 0.2, wave: 0.016, puff: 0, heart: 0.2, sweep: 0, cols: 4, rib: 0.012, ribs: 3, rows: [plain(7)] },
  medium: {
    outline: (t) => (t < 0.34 ? lerp(0.66, 1, Math.sin((t / 0.34) * (Math.PI / 2))) : Math.cos(((t - 0.34) / 0.66) * (Math.PI / 2)) ** 0.62),
    fold: 0.13, wave: 0.01, puff: 0.022, heart: 0.24, sweep: 0.1, cols: 4, rib: 0.013, ribs: 4,
    rows: [slits([0.2, 0.36, 0.52, 0.68], 0.72), slits([0.25, 0.43, 0.61, 0.77], 0.68), slits([0.16, 0.31, 0.47, 0.64], 0.76)],
  },
  large: {
    outline: (t) => Math.sin(Math.PI * t ** 0.82) ** 0.56,
    fold: 0.24, wave: 0.016, puff: 0, heart: 0.03, sweep: 0.05, cols: 4, rib: 0.014, ribs: 5,
    rows: [torn([0.37, 0.78, 1], [0.62, 0.7, -1]), plain(13), torn([0.3, 0.6, -1], [0.54, 0.82, -1], [0.7, 0.6, 1]), torn([0.47, 0.8, 1])],
  },
};

interface Blade {
  at: V3;
  /** 방향: 방위각, 위로 든 각도, 잎맥을 축으로 비튼 각도 */
  yaw: number;
  raise: number;
  roll: number;
  len: number;
  width: number;
  /** 끝으로 갈수록 아래로 처지는 각도 */
  droop: number;
  /** 셋 중 어느 초록 */
  tone: number;
  /** 안쪽에 깔린 그늘 */
  dim: number;
  /** 몇 번째 눈금을 쓰는지 */
  cut?: number;
}

interface Stalk {
  path: V3[];
  r0: number;
  r1: number;
}

interface Growth {
  style: PlantStyle;
  stalks: Stalk[];
  blades: Blade[];
  /** 지름과 높이에 꼭 맞춘 배율 */
  fit: readonly [side: number, up: number];
}

const GOLDEN = 2.39996;
const polar = (a: number, out: number, y: number): V3 => [Math.sin(a) * out, y, Math.cos(a) * out];
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** 두 끝과 당기는 점으로 정한 부드러운 곡선의 한 자리 */
const arc = (a: V3, pull: V3, b: V3) => (t: number) => mix(mix(a, pull, t), mix(pull, b, t), t);
const along = (curve: (t: number) => V3, n: number) => Array.from({ length: n + 1 }, (_, i) => curve(i / n));

const rowsOf = ({ rows }: LeafShape, { cut = 0 }: Blade) => rows[cut % rows.length];

/** 원점에서 +z 로 뻗으며 끝이 아래로 휘는 잎의 가운데 선 */
function spine({ len, droop }: Blade, rows: readonly Row[]) {
  let [y, z, last] = [0, 0, 0];
  return rows.map(([t]) => {
    const pitch = -droop * t ** 1.4;
    y += Math.sin(pitch) * len * (t - last);
    z += Math.cos(pitch) * len * (t - last);
    last = t;
    return { y, z, pitch };
  });
}

const turnOf = ({ raise, yaw, roll }: Blade) => new Quaternion().setFromEuler(new Euler(-raise, yaw, roll, 'YXZ'));

/** 잎 한 장의 꼭짓점을 구하는 식 */
function leaf(b: Blade, shape: LeafShape) {
  const { fold, wave, puff, heart, sweep, cols } = shape;
  const rows = rowsOf(shape, b);
  const line = spine(b, rows);
  const turn = turnOf(b);
  const v = new Vector3();
  return (i: number, j: number) => {
    const [t, left, right, swell] = rows[j];
    const s = (i / cols) * 2 - 1;
    const a = Math.abs(s);
    const cut = s < 0 ? left : right;
    const x = s * (b.width / 2) * shape.outline(t) * (1 - cut);
    const up = Math.abs(x) * fold + b.len * (wave * Math.sin(t * 8 + (s > 0 ? 0.4 : 2)) * a * a + puff * swell * a * (1.35 - a));
    const { y, z, pitch } = line[j];
    // 밑동은 뒤로 돌아 나오고, 가운데부터는 끝 쪽으로 쓸림
    const shift = b.len * (1 - cut) * a ** 1.5 * (sweep * ease(0.15, 0.6, t) * (1 - t) * 2 - heart * (1 - t) ** 2.4);
    v.set(x, y + up * Math.cos(pitch), z - up * Math.sin(pitch) + shift).applyQuaternion(turn);
    const dim = b.dim + 0.3 * (1 - ease(0, 0.4, t)) * (1 - a * 0.6) + 0.14 * (1 - a) ** 3 - 0.06 * swell * a;
    return [b.at[0] + v.x, b.at[1] + v.y, b.at[2] + v.z, x, t * b.len, dim] as const;
  };
}

/** 미니: 흙에서 여러 갈래로 뻗은 덩굴. 가운데 줄기는 곧게 서고 바깥 줄기는 포트 밖으로 늘어지며, 마디마다 하트 모양 잎이 어긋나게 달림 */
function vines(r: number, tall: number, potR: number, rand: () => number) {
  const stalks: Stalk[] = [];
  const blades: Blade[] = [];
  const size = Math.min(0.13, Math.min(r, tall * 0.55) * 0.56);
  const n = Math.round(Math.min(15, Math.max(9, 10 * Math.sqrt(r / 0.125))));
  for (let i = 0; i < n; i++) {
    const k = (i + 0.3) / n;
    const a = i * GOLDEN + rand() * 0.5;
    const top = tall * lerp(0.9, 0.24, k ** 1.15) * (0.92 + rand() * 0.16);
    const out = r * lerp(0.16, 0.86, k ** 0.85);
    const root = polar(a, potR * (0.08 + 0.5 * k), -0.012);
    const curve = arc(root, polar(a - 0.3, out * 0.42, top * lerp(0.95, 1.45, k)), polar(a + (rand() - 0.5) * 0.5, out, top));
    stalks.push({ path: along(curve, 7), r0: size * 0.045, r1: size * 0.026 });
    for (const [m, u] of [0.3, 0.5, 0.68, 0.85, 1].entries()) {
      const node = curve(u);
      const last = u === 1;
      const yaw = a + (last ? (rand() - 0.5) * 0.5 : (m % 2 ? 1 : -1) * (0.55 + rand() * 0.55));
      const len = size * (last ? 0.72 : 1.1 - 0.09 * m) * (0.84 + rand() * 0.3);
      const reach = last ? 0.16 : 0.42;
      const at: V3 = [node[0] + Math.sin(yaw) * size * reach, node[1] + size * reach * 0.7, node[2] + Math.cos(yaw) * size * reach];
      stalks.push({ path: along(arc(node, [node[0] + Math.sin(yaw) * size * reach * 0.3, at[1], node[2] + Math.cos(yaw) * size * reach * 0.3], at), 2), r0: size * 0.02, r1: size * 0.014 });
      blades.push({ at, yaw, raise: lerp(0.42, -0.62, k) + (rand() - 0.5) * 0.5, roll: (rand() - 0.5) * 0.9, len, width: len * 0.86, droop: 0.5 + rand() * 0.5, tone: last ? 2 : (i + m) % 2, dim: 0.4 * (1 - u) + 0.14 * (1 - k) * (1 - m / 4) });
    }
  }
  return { stalks, blades };
}

/** 중형 몬스테라: 굽은 원줄기 셋에서 잎자루가 층층이 휘어 나오고, 깊게 갈라진 잎이 앞면을 바깥으로 보이며 늘어짐 */
function monstera(r: number, tall: number, potR: number, rand: () => number) {
  const stalks: Stalk[] = [];
  const blades: Blade[] = [];
  const size = Math.min(0.38, Math.max(0.09, r * 1.28), tall * 0.44);
  const canes = [0.66, 0.5, 0.36].map((top, c) => {
    const a = c * 2.1 + 2.15;
    const curve = arc(polar(a, potR * 0.3, -0.012), polar(a - 0.5, potR * 0.62, tall * top * 0.55), polar(a + 1.1, r * 0.2, tall * top));
    stalks.push({ path: along(curve, 9), r0: size * 0.046, r1: size * 0.03 });
    return { curve, top: tall * top };
  });
  const n = Math.round(Math.min(18, Math.max(11, 8 + (tall / size) * 1.35)));
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    // 가장 낮은 첫 잎은 옆으로 뻗어, 앞에서 볼 때 포트를 가리지 않음
    const a = i * GOLDEN + 2 + (rand() - 0.5) * 0.4;
    const y = tall * (0.2 + 0.7 * k ** 0.95) + size * 0.1 * rand();
    const at = polar(a, r * lerp(0.6, 0.14, k ** 1.7) * (0.84 + rand() * 0.3), y);
    const cane = canes[i % 3];
    const node = cane.curve(clamp01((y - size * 0.75) / cane.top));
    stalks.push({ path: along(arc(node, [lerp(node[0], at[0], 0.28), y + size * 0.12, lerp(node[2], at[2], 0.28)], at), 7), r0: size * 0.024, r1: size * 0.014 });
    const len = size * lerp(1.06, 0.72, k) * (0.84 + rand() * 0.28);
    blades.push({ at, yaw: a + (rand() - 0.5) * 0.5, raise: lerp(-0.78, 0.1, k ** 1.6) + (rand() - 0.5) * 0.34, roll: (rand() - 0.5) * 0.7, len, width: len * 1.06, droop: 0.34 + rand() * 0.4, tone: k > 0.86 ? 2 : i % 2, dim: 0.3 * (1 - k) * (0.5 + 0.5 * rand()), cut: i });
  }
  return { stalks, blades };
}

/** 대형 여인초: 밑동에서 갈라져 선 긴 잎자루가 그대로 노 모양의 큰 잎으로 이어져 바깥으로 활처럼 휨. 바깥 잎일수록 낮고 끝이 더 처짐 */
function paddles(r: number, tall: number, potR: number, rand: () => number) {
  const stalks: Stalk[] = [];
  const blades: Blade[] = [];
  const size = Math.min(0.62, tall * 0.4, r * 1.45 + 0.12);
  const n = Math.round(Math.min(17, Math.max(10, 8 + r * 20)));
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    const a = i * GOLDEN + rand() * 0.4;
    const spear = i === n - 1;
    const y = tall * lerp(0.17, 0.62, k ** 0.86) * (0.94 + rand() * 0.12);
    const at = polar(a, r * lerp(0.46, 0.06, k ** 0.8) * (0.85 + rand() * 0.3), y);
    const root = polar(a, potR * 0.36 * (1 - k * 0.6), -0.012);
    stalks.push({ path: along(arc(root, polar(a + 0.25, Math.hypot(at[0], at[2]) * 0.3, y * 0.66), at), 9), r0: size * 0.024, r1: size * 0.0125 });
    const len = size * (spear ? 0.86 : lerp(0.78, 1.04, Math.sin(k * Math.PI * 0.75)) * (0.9 + rand() * 0.16));
    // 한가운데의 새순은 아직 덜 펴져 좁고 곧음
    blades.push({ at, yaw: a + (rand() - 0.5) * 0.3, raise: spear ? 1.44 : lerp(0.74, 1.3, k) + (rand() - 0.5) * 0.14, roll: spear ? 0.4 : (rand() - 0.5) * 1.1, len, width: len * (spear ? 0.2 : 0.46 + rand() * 0.08), droop: spear ? 0.2 : lerp(1.75, 1, k) + (rand() - 0.5) * 0.3, tone: k > 0.84 ? 2 : i % 2, dim: 0.2 * (1 - k), cut: spear ? 1 : i });
  }
  return { stalks, blades };
}

const KINDS = { mini: vines, medium: monstera, large: paddles };

/** 지름(r)과 흙 위의 높이(tall)에 맞춰 키움. side = 잎 끝이 닿아도 되는 반지름 */
export function grow(style: PlantStyle, r: number, tall: number, potR: number, side: number): Growth {
  const { stalks, blades } = KINDS[style](r, tall, potR, rng(style.length * 97 + 11));
  let [far, top] = [0.01, 0.01];
  for (const b of blades) {
    const at = leaf(b, LEAF[style]);
    for (let j = 0; j < rowsOf(LEAF[style], b).length; j++) {
      for (let i = 0; i <= LEAF[style].cols; i++) {
        const [x, y, z] = at(i, j);
        far = Math.max(far, Math.hypot(x, z));
        top = Math.max(top, y);
      }
    }
  }
  return { style, stalks, blades, fit: [side / far, tall / top] };
}

/** 흙 아래로는 늘이지 않음 */
const stretch = ([side, up]: Growth['fit']) => (x: number, y: number, z: number) => [x * side, y * up, z * side] as const;

/** 한 가지 초록의 잎을 모두 */
export function bladesOf({ style, blades, fit }: Growth, tone: number): BufferGeometry {
  const shape = LEAF[style];
  const skin = new Skin();
  for (const b of blades) if (b.tone === tone) skin.grid(shape.cols, rowsOf(shape, b).length - 1, leaf(b, shape));
  return skin.bend(stretch(fit)).build(0.3);
}

/** 길을 따라 가늘어지는 관. 흙에 묻힌 밑동은 어두움 */
function tube(skin: Skin, path: readonly V3[], r0: number, r1: number, sides: number, dim: number) {
  const p = path.map((v) => new Vector3(...v));
  const n = p.length - 1;
  const side = new Vector3();
  const up = new Vector3();
  const frames = p.map((c, i) => {
    const dir = p[Math.min(n, i + 1)].clone().sub(p[Math.max(0, i - 1)]).normalize();
    side.crossVectors(i ? up : Math.abs(dir.z) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1), dir).normalize();
    up.crossVectors(dir, side);
    return { c, side: side.clone(), up: up.clone(), r: lerp(r0, r1, i / n) };
  });
  skin.grid(
    sides,
    n,
    (i, j) => {
      const { c, side: u, up: v, r } = frames[j];
      const a = (i / sides) * Math.PI * 2;
      const [k, m] = [Math.cos(a) * r, Math.sin(a) * r];
      return [c.x + u.x * k + v.x * m, c.y + u.y * k + v.y * m, c.z + u.z * k + v.z * m, i * 0.01, j * 0.03, dim + 0.55 * (1 - ease(0, 0.05, c.y))];
    },
    true,
  );
}

/** 줄기와 잎자루, 그리고 잎 가운데의 도톰한 잎맥 */
export function stalksOf({ style, stalks, blades, fit }: Growth): BufferGeometry {
  const skin = new Skin();
  for (const { path, r0, r1 } of stalks) tube(skin, path, r0, r1, path.length > 4 ? 5 : 3, 0.1);
  const shape = LEAF[style];
  for (const b of blades) {
    const turn = turnOf(b);
    const line = spine(b, rowsOf(shape, b));
    const last = line.length - 1;
    const at = Array.from({ length: shape.ribs + 1 }, (_, i): V3 => {
      const { y, z } = line[Math.round((i / shape.ribs) * 0.94 * last)];
      const v = new Vector3(0, y + b.len * 0.002, z).applyQuaternion(turn);
      return [b.at[0] + v.x, b.at[1] + v.y, b.at[2] + v.z];
    });
    tube(skin, at, b.len * shape.rib, b.len * 0.003, 3, b.dim * 0.6);
  }
  return skin.bend(stretch(fit)).build(0.2);
}
