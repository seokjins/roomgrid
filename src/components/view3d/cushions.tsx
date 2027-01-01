import type { Material } from 'three';
import { useSharedGeometry } from './geometryPool';
import type { V3 } from './parts';
import { cordGeometry } from './pieces';
import { Skin, clamp01, ease, noise, ticks, type Vert } from './skin';

/** 솜이 든 부재: 네 귀가 얇게 집힌 베개·포인트 쿠션(Pillow)과, 가장자리에 파이핑을 두른 방석·등쿠션(Pad). 치수는 모두 m */

interface PlaceProps {
  position?: V3;
  rotation?: V3;
}

/* ---------- 베개 ---------- */

interface PillowShape {
  /** 가로 · 세로 · 가운데의 두께. 눕힌 상태이고 기대 놓으면 +z 쪽이 아래 */
  w: number;
  d: number;
  t: number;
  /** 둘레에 납작하게 남는 천의 폭 (호텔식 베갯잇). 0 이면 솔기가 바로 가장자리 */
  flange?: number;
  /** 옆선의 가운데가 안으로 당겨지는 비율: 네 귀가 뾰족하게 남음 */
  pinch?: number;
  /** 귀에서 퍼지는 주름의 깊이 */
  wrinkle?: number;
  /** 윗변 가운데를 손으로 눌러 둔 깊이 */
  chop?: number;
  /** 솜이 아래로 쏠린 정도 (0~1) */
  sag?: number;
  /** 두께 가운데 솔기 아래쪽이 차지하는 몫. 눕혀 둔 베개는 밑이 눌려 솔기가 바닥 가까이 내려옴 */
  below?: number;
  seed?: number;
}

/** 두 장의 천을 둘레에서 맞붙이고 솜을 채운 모양. 가운데가 볼록하고 네 귀로 갈수록 얇아짐 */
function pillow({ w, d, t, flange = 0, pinch = 0.07, wrinkle = 0.005, chop = 0, sag = 0.12, below = 0.5, seed = 0 }: PillowShape) {
  const [fu, fv] = [1 - (flange * 2) / w, 1 - (flange * 2) / d];
  // 가장자리로 갈수록 촘촘한 눈금. 얇아지는 곡선이 각져 보이지 않게
  const marks = (len: number, inner: number) => {
    const rise = ticks(-1, 1, 2 / Math.min(14, Math.max(10, Math.round(len / 0.042)))).map((v) => Math.sin((v * Math.PI) / 2) * inner);
    return inner < 1 ? [-1, ...rise, 1] : rise;
  };
  const [us, vs] = [marks(w, fu), marks(d, fv)];

  const at = (u: number, v: number, side: 1 | -1): Vert => {
    const [a, b] = [Math.abs(u), Math.abs(v)];
    const [iu, iv] = [Math.min(1, a / fu), Math.min(1, b / fv)];
    const full = Math.sqrt(Math.max(0, (1 - iu ** 2.6) * (1 - iv ** 2.6)));
    // 귀의 한가운데로 솟는 줄과 그 양옆의 골
    const [du, dv] = [1 - iu, 1 - iv];
    const far = Math.hypot(du, dv);
    const gather = Math.exp(-(((far - 0.4) / 0.26) ** 2)) * Math.cos(6 * (Math.atan2(dv, du) - Math.PI / 4));
    const press = chop * Math.exp(-((u / 0.3) ** 2)) * ease(0.1, -0.9, v);
    const puff = full * (1 + sag * v) * (1 - press * 2.2) * (1 + 0.1 * noise(u * 1.7 + seed, v * 1.7, seed + side));
    const rim = flange ? 0.003 * Math.sqrt(1 - Math.max(a, b) ** 12) : 0;
    const crease = wrinkle * (gather + 0.5 * noise(u * 3.4, v * 3.4 + seed, seed)) * clamp01(full * 3);
    const x = (w / 2) * u * (1 - pinch * (1 - b ** 2.2)) + (flange && a > fu ? 0.003 * noise(v * 4, seed) : 0);
    const z = (d / 2) * v * (1 - pinch * 1.15 * (1 - a ** 2.2)) + press;
    // 솔기를 따라 파인 그늘과 주름 골. 깔린 면은 짙게
    const shade = 0.34 * (1 - full) ** 3 * (Math.max(a, b) < 0.999 || !flange ? 1 : 0.2) + 0.2 * clamp01(-gather) * clamp01(full * 3) + (side < 0 ? 0.3 : 0);
    return [x, side * (rim + t * (side > 0 ? 1 - below : below) * puff + crease), z, x, side * z, shade];
  };
  const body = new Skin();
  for (const side of [1, -1] as const) body.grid(us.length - 1, vs.length - 1, (i, j) => at(us[i], vs[j], side), side < 0);
  const rim: V3[] = [
    ...us.slice(0, -1).map((u) => at(u, -1, 1)),
    ...vs.slice(0, -1).map((v) => at(1, v, 1)),
    ...us.slice(1).reverse().map((u) => at(u, 1, 1)),
    ...vs.slice(1).reverse().map((v) => at(-1, v, 1)),
  ].map(([x, , z]) => [x, 0, z]);
  return { body, rim };
}

/** 베개·포인트 쿠션. welt 를 주면 둘레에 파이핑을 두름 */
export function Pillow({ material, welt, position, rotation, ...shape }: PillowShape & PlaceProps & { material: Material; welt?: Material }) {
  const key = JSON.stringify(shape);
  const body = useSharedGeometry(`pillow|${key}`, () => pillow(shape).body.build(0.75));
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={body} material={material} castShadow receiveShadow />
      {welt && <PillowWelt id={key} shape={shape} material={welt} />}
    </group>
  );
}

function PillowWelt({ id, shape, material }: { id: string; shape: PillowShape; material: Material }) {
  const geometry = useSharedGeometry(`pillowwelt|${id}`, () => cordGeometry(pillow(shape).rim, 0.0034, true, 4));
  return <mesh geometry={geometry} material={material} receiveShadow />;
}

/* ---------- 방석·등쿠션 ---------- */

export interface PadShape {
  /** 가로 · 두께 · 세로. 볼록하게 솟는 높이(crown)를 뺀 크기. 눕힌 상태이고 앞 = +z */
  args: V3;
  /** 위에서 본 귀의 둥글기 (뒤 두 귀와 앞 두 귀가 다르면 [뒤, 앞]) · 윗면에서 옆면으로 넘어가는 둥글기 */
  corner?: number | readonly [back: number, front: number];
  edge?: number;
  /** 윗면 가운데가 솟은 높이 · 그 한가운데가 앉은 자국처럼 도로 눌린 깊이 */
  crown?: number;
  dent?: number;
  /** 옆면이 도톰하게 부푸는 폭. 가로·세로는 그대로 */
  plump?: number;
  /** 이웃과 맞닿은 변의 그늘 세기: 왼쪽 · 오른쪽 · 뒤 · 앞 · 밑 */
  near?: readonly [left: number, right: number, back: number, front: number, under: number];
  /** 윗면에 얹힌 쿠션이 드리우는 그늘: 가운데 x · z · 퍼지는 폭 x · z */
  rest?: readonly (readonly [x: number, z: number, rx: number, rz: number])[];
  /** 윗면을 나누는 간격 */
  cell?: number;
  seed?: number;
}

/**
 * 네 귀가 둥근 네모를 바둑판처럼 나눈 눈금. 둘레에 놓인 점이 그대로 옆면으로 이어지므로, 길쭉한 방석도 윗면의 볼록함이 고르게 나온다.
 * at(i, j) = 안쪽 점, loop = 둘레를 한 바퀴 도는 점과 바깥 방향. r = [뒤, 앞] 두 귀의 둥글기
 */
function tile(hw: number, hd: number, r: readonly [number, number], cell: number) {
  const [back, front] = r.map((v) => Math.max(0.001, Math.min(v, hw - 0.001, hd - 0.001)));
  const bend = (k: number) => (k < 0.008 ? k : k / 3);
  /** 가장자리 쪽이 촘촘한 눈금: 볼록한 면과 그늘이 매끄럽게 이어짐 */
  const marks = (half: number, a: number, b: number) => {
    const [from, span] = [a - half, half * 2 - a - b];
    const n = Math.max(Math.min(6, Math.round(span / 0.03)), Math.round(span / cell), 2);
    const inside = Array.from({ length: n - 1 }, (_, i) => (i + 1) / n).map((t) => from + span * (t - (0.7 * Math.sin(t * Math.PI * 2)) / (Math.PI * 2)));
    return [...ticks(-half, from, bend(a)), ...inside, ...ticks(half - b, half, bend(b))];
  };
  const wide = Math.max(back, front);
  const [xs, zs] = [marks(hw, wide, wide), marks(hd, back, front)];
  const over = (x: number, z: number) => {
    const k = z < 0 ? back : front;
    return [Math.max(0, Math.abs(x) - hw + k), Math.max(0, Math.abs(z) - hd + k), k] as const;
  };
  const at = (i: number, j: number): [x: number, z: number] => {
    const [x, z] = [xs[i], zs[j]];
    const [a, b, k] = over(x, z);
    if (!a || !b) return [x, z];
    // 네모난 귀를 둥글게 오므림
    const shrink = Math.max(a, b) / Math.hypot(a, b);
    return [Math.sign(x) * (hw - k + a * shrink), Math.sign(z) * (hd - k + b * shrink)];
  };
  const [n, m] = [xs.length - 1, zs.length - 1];
  const round: [number, number][] = [
    ...zs.map((_, j): [number, number] => [n, j]),
    ...xs.slice(1).map((_, i): [number, number] => [n - 1 - i, m]),
    ...zs.slice(1).map((_, j): [number, number] => [0, m - 1 - j]),
    ...xs.slice(1).map((_, i): [number, number] => [i + 1, 0]),
  ];
  const loop = round.map(([i, j]) => {
    const [x, z] = at(i, j);
    const [a, b] = over(x, z);
    const len = Math.hypot(a, b) || 1;
    return { x, z, nx: (Math.sign(x) * a) / len, nz: (Math.sign(z) * b) / len };
  });
  return { cols: n, rows: m, at, loop };
}

/** 속이 꽉 찬 방석: 볼록한 윗면 → 둥근 가장자리 → 살짝 부푼 옆면 → 평평한 밑면 */
export function pad({ args: [w, t, d], corner = 0.055, edge = 0.03, crown = 0.018, dent = 0, plump = 0.008, near = [0, 0, 0, 0, 0.4], rest = [], cell = 0.08, seed = 0 }: PadShape) {
  const e = Math.min(edge, t * 0.46);
  const [hw, hd] = [w / 2 - plump - e, d / 2 - plump - e];
  const { cols, rows, at, loop } = tile(hw, hd, typeof corner === 'number' ? [corner - e, corner - e] : [corner[0] - e, corner[1] - e], cell);
  // 볼록한 면은 옆면과 만나는 바깥 끝까지 이어져, 가장자리에서 꺾이지 않음
  const top = (x: number, z: number) => {
    const [a, b] = [Math.min(1, Math.abs(x) / (hw + e)), Math.min(1, Math.abs(z) / (hd + e))];
    const full = (1 - a ** 2) * (1 - b ** 2);
    // 솜이 고르지 않게 든 완만한 굴곡: 한가운데와 네 귀 쪽이 조금씩 다르게 솟음
    const rise = crown * full * (1 + 0.2 * noise(x * 6 + seed, z * 6, seed)) + 0.0035 * Math.sqrt(full) * noise(x * 9, z * 9 + seed, seed + 3);
    return rise - dent * Math.exp(-((x / hw / 0.52) ** 2) - ((z / hd - 0.06) / 0.52) ** 2);
  };
  const shadeAt = (x: number, y: number, z: number) => {
    const low = 1 - ease(-t / 2, t / 2, y);
    const touch = (weight: number, gap: number) => weight * Math.exp(-Math.max(0, gap) / 0.032) * (0.5 + 0.5 * low);
    const laid = rest.map(([rx, rz, sx, sz]) => 0.5 * Math.exp(-(((x - rx) / sx) ** 4) - ((z - rz) / sz) ** 2) * ease(0, t / 2, y));
    const open = [...laid, touch(near[0], x + w / 2), touch(near[1], w / 2 - x), touch(near[2], z + d / 2), touch(near[3], d / 2 - z), near[4] * (1 - ease(-t / 2, -t / 2 + Math.min(0.06, t * 0.5), y))];
    return 1 - open.reduce((left, v) => left * (1 - clamp01(v)), 1);
  };
  /** 둘레 한 점의 단면: 가장자리를 도는 각도(0 = 윗면, 90° = 옆면) */
  const rim = ({ x, z, nx, nz }: (typeof loop)[number], turn: number, up: 1 | -1, out = 0): V3 => {
    const r = e + out;
    const [px, pz] = [x + nx * r * Math.sin(turn), z + nz * r * Math.sin(turn)];
    return [px, up * (t / 2 - e + r * Math.cos(turn)) + (up > 0 ? top(px, pz) * Math.cos(turn) : 0), pz];
  };
  const quarter = Math.PI / 2;
  type Stop = (typeof loop)[number];
  /** 윗면·밑면의 무늬는 파이핑 자리(45도)까지 평평하게 펼쳐지고, 옆면의 무늬는 거기서 새로 시작함: 무늬가 갈라지는 줄이 파이핑 밑에 숨음 */
  const fold = (p: Stop, turn: number, up: 1 | -1): Vert => {
    const [x, y, z] = rim(p, turn, up);
    return [x, y, z, p.x + p.nx * e * turn, p.z + p.nz * e * turn, shadeAt(x, y, z)];
  };
  // 도톰한 옆면: 변의 가운데가 더 부풀고 귀에서는 덜 부풂
  const belly = ({ x, z, nx, nz }: Stop): V3 => {
    const r = e + plump * (1 - 0.6 * (Math.abs(nx) > Math.abs(nz) ? Math.abs(z) / hd : Math.abs(x) / hw) ** 3);
    return [x + nx * r, 0, z + nz * r];
  };
  const levels: ((p: Stop) => V3)[] = [(p) => rim(p, quarter / 2, 1), (p) => rim(p, quarter * 0.75, 1), (p) => rim(p, quarter, 1), belly, (p) => rim(p, quarter, -1), (p) => rim(p, quarter / 2, -1)];
  let around = 0;
  const walls = loop.map((p, i) => {
    if (i) around += Math.hypot(p.x - loop[i - 1].x, p.z - loop[i - 1].z) + e * Math.hypot(p.nx - loop[i - 1].nx, p.nz - loop[i - 1].nz);
    let down = 0;
    let last: V3 | null = null;
    return levels.map((level): Vert => {
      const [x, y, z] = level(p);
      if (last) down += Math.hypot(x - last[0], y - last[1], z - last[2]);
      last = [x, y, z];
      return [x, y, z, around, -down, shadeAt(x, y, z)];
    });
  });
  const body = new Skin()
    .grid(cols, rows, (i, j): Vert => {
      const [x, z] = at(i, j);
      const y = t / 2 + top(x, z);
      return [x, y, z, x, z, shadeAt(x, y, z)];
    })
    .grid(loop.length - 1, 2, (i, j) => fold(loop[i], (j * quarter) / 4, 1), true)
    .grid(loop.length - 1, levels.length - 1, (i, j) => walls[i][j], true)
    .grid(loop.length - 1, 1, (i, j) => fold(loop[i], ((1 - j) * quarter) / 2, -1), true)
    .grid(loop.length - 1, 1, (i, j): Vert => [loop[i].x * (1 - j), -t / 2, loop[i].z * (1 - j), loop[i].x * (1 - j), loop[i].z * (1 - j), near[4]], true);
  const seam = (up: 1 | -1) => loop.slice(0, -1).map((p) => rim(p, quarter / 2, up, 0.0008));
  return { body, seam };
}

/** 방석·등쿠션. welt = 가장자리 파이핑의 천, seams = 파이핑을 두를 면 (1 = 윗면, -1 = 밑면) */
export function Pad({ material, welt, seams = [1, -1], position, rotation, ...shape }: PadShape & PlaceProps & { material: Material; welt?: Material; seams?: readonly (1 | -1)[] }) {
  const key = JSON.stringify(shape);
  const body = useSharedGeometry(`pad|${key}`, () => pad(shape).body.build(0.3));
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={body} material={material} castShadow receiveShadow />
      {welt && seams.map((up) => <PadWelt key={up} id={key} shape={shape} up={up} material={welt} />)}
    </group>
  );
}

function PadWelt({ id, shape, up, material }: { id: string; shape: PadShape; up: 1 | -1; material: Material }) {
  const geometry = useSharedGeometry(`padwelt|${id}|${up}`, () => cordGeometry(pad(shape).seam(up), 0.0036, true, 4));
  return <mesh geometry={geometry} material={material} receiveShadow />;
}
