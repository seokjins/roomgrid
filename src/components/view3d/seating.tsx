import { Shape, type Material } from 'three';
import { plank } from './frames';
import { useSharedGeometry } from './geometryPool';
import type { V3 } from './parts';
import { cordGeometry } from './pieces';
import { Skin, between, clamp01, ease, lerp, ticks, type Vert } from './skin';

/** 천을 씌운 소파의 몸통: 바깥으로 기우는 팔걸이(SlopeArm)와, 팔걸이가 등받이로 이어지는 감싼 몸통(Barrel). 치수는 모두 m */

interface PartProps {
  position?: V3;
  rotation?: V3;
  material: Material;
  /** 파이핑의 천 */
  welt: Material;
}

/** 파이핑의 굵기 (반지름) */
const CORD = 0.0036;

/* ---------- 팔걸이 ---------- */

interface ArmShape {
  /** 밑면의 가로 · 앞쪽 높이 · 세로 */
  args: V3;
  /** 꼭대기가 바깥으로 나간 거리 (+ = 오른쪽) */
  lean: number;
  /** 뒤로 갈수록 높아지는 정도 */
  slope: number;
  /** 방석이 닿는 높이. 그 아래의 안쪽 면은 그늘 */
  seat: number;
}

/** 위로 갈수록 바깥으로 기우는 속 찬 팔걸이. 윗면은 둥글고, 앞면의 테두리를 따라 파이핑이 돎 */
function slopeArm({ args: [w, h, d], lean, slope, seat }: ArmShape) {
  const corner = Math.min(0.036, w * 0.36);
  const r = Math.min(0.046, w * 0.44, h / 2);
  // 높이마다의 단면: [높이, 안으로 들어온 거리]
  const rows: [number, number][] = [
    [0, 0.014],
    [0.005, 0.004],
    [0.018, 0],
    ...ticks(0.018, h - r, 0.11).slice(1, -1).map((y): [number, number] => [y, 0]),
    ...[0, 1, 2, 3].map((k): [number, number] => [h - r + Math.sin((k * Math.PI) / 8) * r, r - Math.cos((k * Math.PI) / 8) * r]),
    [h, r],
  ];
  const lift = (y: number, z: number) => y + slope * (y / h) * (0.5 - z / d);
  const long = Math.max(1, Math.round((d - corner * 2) / 0.17));
  /** 높이 y 에서 inset 만큼 안으로 들어온 네모 둘레: +x 변의 앞쪽 귀에서 시작해 한 바퀴 */
  const at = (y: number, inset: number) => {
    const k = y / h;
    const round = Math.max(0.002, corner - inset);
    const [cx, cz] = [w / 2 - 0.006 * k - inset - round, d / 2 - inset - round];
    const ring: { p: V3; n: readonly [number, number] }[] = [];
    for (let side = 0; side < 4; side++) {
      const [sx, sz] = [side === 1 || side === 2 ? -1 : 1, side < 2 ? 1 : -1];
      for (let j = 0; j <= 4; j++) {
        const a = ((side + j / 4) * Math.PI) / 2;
        ring.push({ p: [sx * cx + Math.cos(a) * round, 0, sz * cz + Math.sin(a) * round], n: [Math.cos(a), Math.sin(a)] });
      }
      // 다음 귀까지의 곧은 변은 긴 쪽만 나눔
      const last = ring[ring.length - 1];
      if (side % 2) for (let j = 1; j < long; j++) ring.push({ p: [last.p[0], 0, lerp(last.p[2], -last.p[2], j / long)], n: last.n });
    }
    ring.push(ring[0]);
    return ring.map(({ p: [x, , z], n }) => ({ p: [x + lean * k, lift(y, z), z] as V3, n }));
  };
  const rings = rows.map(([y, inset]) => at(y, inset));
  const n = rings[0].length - 1;
  let run = 0;
  const along = rings[2].map(({ p }, i) => (run += i ? Math.hypot(p[0] - rings[2][i - 1].p[0], p[2] - rings[2][i - 1].p[2]) : 0));
  // 방석을 보는 안쪽 면만 그늘지고, 바깥면과 앞면은 트여 있음
  const inward = (i: number) => Math.max(0, -rings[2][i].n[0] * Math.sign(lean));
  const body = new Skin()
    .grid(n, rows.length - 1, (i, j): Vert => {
      const { p } = rings[j][i];
      const turn = Math.max(0, j - rows.length + 5) * (Math.PI / 8);
      return [...p, along[i], turn ? h - r + turn * r : rows[j][0], 0.5 * (1 - ease(seat - 0.02, seat + 0.1, p[1])) * inward(i) + 0.25 * (1 - ease(0, 0.03, p[1]))];
    })
    // 꼭대기: 가운데의 마루 줄로 모이며 살짝 볼록
    .grid(n, 2, (i, j): Vert => {
      const { p } = rings[rings.length - 1][i];
      const [k, ridge] = [j / 2, d / 2 - w / 2];
      const [x, z] = [lerp(p[0], lean, k), lerp(p[2], between(p[2], -ridge, ridge), k)];
      return [x, lift(h, z) + (w / 2 - r) * 0.1 * (1 - (1 - k) ** 2), z, z, x];
    })
    // 밑면을 막아 몸통 속으로 햇빛이 새지 않게
    .grid(n, 1, (i, j): Vert => [rings[0][i].p[0] * (1 - j), 0, rings[0][i].p[2] * (1 - j), 0, 0, 0.5], true);
  // 파이핑: 둥근 모서리의 45도 자리
  const rim = at(h - r + Math.SQRT1_2 * r, r - Math.SQRT1_2 * r);
  const out = ({ p, n: [nx, nz] }: (typeof rim)[number]): V3 => [p[0] + nx * 0.0008, p[1] + 0.0008, p[2] + nz * 0.0008];
  const [right, left] = [1, -1].map((side) => rim.findIndex(({ n: [nx, nz] }) => nx * side > 0.6 && nz > 0.6));
  const post = (i: number) => rings.slice(1, -4).map((ring) => out(ring[i]));
  const seam: V3[] = [...post(right), ...rim.slice(right, left + 1).map(out), ...post(left).reverse()];
  return { body, seam };
}

/** 바깥으로 기운 팔걸이. 원점 = 밑면의 가운데 */
export function SlopeArm({ material, welt, position, rotation, ...shape }: ArmShape & PartProps) {
  const key = JSON.stringify(shape);
  const body = useSharedGeometry(`arm|${key}`, () => slopeArm(shape).body.build(0.3));
  const seam = useSharedGeometry(`armwelt|${key}`, () => cordGeometry(slopeArm(shape).seam, CORD, false, 4));
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={body} material={material} castShadow receiveShadow />
      <mesh geometry={seam} material={welt} receiveShadow />
    </group>
  );
}

/* ---------- 감싼 몸통 (1인용 소파) ---------- */

interface BarrelShape {
  w: number;
  d: number;
  /** 밑변 높이 · 팔걸이 윗면 · 등받이 윗면 · 방석 윗면 */
  y0: number;
  arm: number;
  top: number;
  seat: number;
  /** 두께 */
  t: number;
  /** 팔걸이와 등받이가 바깥으로 기운 정도 (tan) */
  lean: readonly [arm: number, back: number];
}

/** 위에서 본 U자 중심선과, 그 자리마다의 높이·기울기. s = 등받이 한가운데에서 오른쪽(+)으로 잰 거리 */
function barrelPath({ w, d, arm, top, t, lean }: BarrelShape) {
  const R = Math.min(w, d) * 0.36;
  // 앞끝에는 파이핑이 덧붙으므로 그 굵기만큼 안쪽에서 끝냄
  const [hw, back, front] = [w / 2 - t / 2, -d / 2 + t / 2, d / 2 - CORD - 0.001];
  const flat = Math.max(0, hw - R);
  const bend = (R * Math.PI) / 2;
  const at = (s: number) => {
    const [a, side] = [Math.abs(s), s < 0 ? -1 : 1];
    const turn = clamp01((a - flat) / bend) * (Math.PI / 2);
    const [x, z] = a <= flat ? [a, back] : a <= flat + bend ? [flat + Math.sin(turn) * R, back + R - Math.cos(turn) * R] : [hw, back + R + a - flat - bend];
    const rise = ease(d * 0.3, -d * 0.34, z);
    return { x: side * x, z, nx: side * Math.sin(turn), nz: -Math.cos(turn), high: lerp(arm, top, rise), tilt: lerp(lean[0], lean[1], rise) };
  };
  return { at, flat, bend, end: flat + bend + front - back - R };
}

/** 아래가 좁고 위로 갈수록 바깥으로 벌어지는 몸통. 팔걸이 앞끝은 둥글게 오므라들고, 뒤로 갈수록 등받이 높이까지 매끄럽게 올라감. 앞 = +z */
function barrel(shape: BarrelShape) {
  const { y0, seat, t } = shape;
  const { at, flat, bend, end } = barrelPath(shape);
  const cap = t * 0.62;
  const r = t / 2;
  const straight = end - cap - flat - bend;
  // 한쪽 끝에서 가운데까지의 자리와, 그 자리에서 단면이 오므라든 정도
  const half: [s: number, k: number][] = [
    ...[0, 0.08, 0.28, 0.6, 1].map((e): [number, number] => [end - e * cap, Math.sqrt(1 - (1 - e) ** 2)]),
    ...ticks(end - cap, flat + bend, 0.06, straight > 0.02 ? 2 : 1).slice(1).map((s): [number, number] => [s, 1]),
    ...ticks(flat + bend, flat, 0.05).slice(1).map((s): [number, number] => [s, 1]),
  ];
  const stops = [...half.map(([s, k]): [number, number] => [-s, k]), ...(flat > 0.01 ? [[0, 1] as [number, number]] : []), ...half.slice(0, flat > 0.001 ? undefined : -1).reverse()];
  const seam: V3[] = [];
  const arc = Math.PI / 6;
  const lines = stops.map(([s, k]) => {
    const { x, z, nx, nz, high, tilt } = at(s);
    const shoulder = high - (1 - k) * r - r;
    const wall = (y: number) => (y - high) * tilt;
    const [low, mid] = [lerp(y0, shoulder, 0.36), lerp(y0, shoulder, 0.68)];
    const dim = (y: number) => 0.6 * (1 - ease(seat - 0.03, seat + 0.13, y));
    // 단면 한 바퀴: 바깥 밑 → 바깥 면 → 둥근 윗변 → 안쪽 면 → 안쪽 밑 → 처음. [바깥쪽(+)·안쪽(-) 거리, 높이, 무늬 높이, 그늘]
    const ring: [number, number, number, number][] = [
      [r - 0.014, y0, y0 - 0.014, 0.3],
      [r - 0.004, y0 + 0.005, y0, 0.25],
      [r, y0 + 0.018, y0 + 0.018, 0.1],
      [r, low, low, 0],
      [r, mid, mid, 0],
      ...[0, 1, 2, 3, 4, 5, 6].map((i): [number, number, number, number] => [Math.cos(i * arc) * r, shoulder + Math.sin(i * arc) * r, shoulder + (i < 2 ? i : 6 - i) * arc * r, 0]),
      [-r, mid, mid, dim(mid)],
      [-r, low, low, dim(low)],
      [-r, y0, y0, 0.6],
      [r - 0.014, y0, y0 - t, 0.6],
    ];
    // 앞끝에서는 두께만 오므라들고, 벽이 기운 정도는 그대로
    const line = ring.map(([o, y, v, shade]) => ({ p: [x + nx * (wall(y) + o * k), y, z + nz * (wall(y) + o * k)] as V3, v, shade }));
    const [sx, sy, sz] = line[6].p;
    seam.push([sx + nx * 0.001 * k, sy + 0.0008, sz + nz * 0.001 * k + (1 - k) * 0.001]);
    return line;
  });
  /** 몸통을 따라 잰 길이 (from 번째 점이 지나는 길) */
  const length = (from: number) => {
    let run = 0;
    return lines.map((line, i) => (run += i ? Math.hypot(line[from].p[0] - lines[i - 1][from].p[0], line[from].p[2] - lines[i - 1][from].p[2]) : 0));
  };
  // 무늬는 바깥 면과 안쪽 면이 따로 펼쳐지고, 그 이음매는 파이핑 밑에 숨음
  const [outside, inside] = [length(4), length(12)];
  const body = new Skin()
    .grid(lines.length - 1, 6, (i, j): Vert => [...lines[i][j].p, outside[i], lines[i][j].v, lines[i][j].shade])
    .grid(lines.length - 1, 9, (i, j): Vert => {
      const { p, v, shade } = lines[i][j + 6];
      return [...p, inside[i], j ? v : v + arc * r * 4, shade];
    })
    // 밑을 막음. 앞은 좌방석 밑의 아랫단이 가림
    .grid(lines.length, 1, (i, j): Vert => {
      const [x, y, z] = lines[i % lines.length][14].p;
      return [x * (1 - j), y + 0.002, z * (1 - j), 0, 0, 0.6];
    }, true);
  // 파이핑은 앞끝의 세로선까지 이어져 밑에서 끝남
  const post = (line: (typeof lines)[number]) => [1, 3, 4].map((j): V3 => [line[j].p[0], line[j].p[1], line[j].p[2] + 0.001]);
  return { body, seam: [...post(lines[0]), ...seam, ...post(lines[lines.length - 1]).reverse()] };
}

/** 몸통 안쪽을 따라 휘어 붙은 등쿠션: lobes 갈래로 나뉘어 저마다 둥글게 부풂. span = 한가운데에서 잰 좌우 폭 */
function lobed({ lobes, span, thick, ...shape }: BarrelShape & { lobes: number; span: number; thick: number }) {
  const { seat, t } = shape;
  const { at } = barrelPath(shape);
  const cols = 8;
  const rows = [0, 0.02, 0.06, 0.13, 0.24, 0.4, 0.6, 0.8, 1];
  const round = (gap: number, k: number) => Math.sqrt(1 - (1 - clamp01(gap / k)) ** 2);
  const point = (c: number, i: number, row: number): { p: V3; shade: number } => {
    const k = (1 - Math.cos((i / cols) * Math.PI)) / 2;
    const s = -span + ((c + k) * span * 2) / lobes;
    const { x, z, nx, nz, high, tilt } = at(s);
    const across = Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2));
    // 갈래 사이의 골은 얕게 파이고, 양 끝은 몸통에 닿을 때까지 얇아짐
    const edge = (!c && k < 0.5) || (c === lobes - 1 && k > 0.5) ? -0.06 : 0.66;
    const top = high - 0.034 - 0.008 * (1 - across);
    const y = lerp(top, seat - 0.045, row);
    const waist = 0.02 * Math.exp(-(((y - seat - 0.11) / 0.1) ** 2));
    const lap = round(top - y, thick * 1.05);
    const o = -t / 2 + 0.002 + (y - high) * tilt - (thick + waist) * lerp(edge, 1, across ** 0.85) * lap;
    return { p: [x + nx * o, y, z + nz * o], shade: 0.5 * (1 - across) ** 2 + 0.3 * (1 - lap) + 0.6 * (1 - ease(seat - 0.01, seat + 0.09, y)) };
  };
  const body = new Skin();
  const apart = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let run = 0;
  for (let c = 0; c < lobes; c++) {
    const lines = ticks(0, cols, 1).map((i) => rows.map((row) => point(c, i, row)));
    const along = lines.map((line, i) => (run += i ? apart(line[5].p, lines[i - 1][5].p) : 0));
    // 세로 무늬는 밑에서부터 면을 따라 잰 길이
    const up = lines.map((line) => line.map((_, j) => line.slice(j + 1).reduce((sum, q, n) => sum + apart(q.p, line[j + n].p), 0)));
    body.grid(cols, rows.length - 1, (i, j): Vert => [...lines[i][j].p, along[i], up[i][j], lines[i][j].shade]);
  }
  // 파이핑: 갈래마다 볼록한 윗변을 넘어감
  const seam = Array.from({ length: lobes }, (_, c) => ticks(0, cols, 1).slice(c ? 1 : 0).map((i) => point(c, i, 0.04).p)).flat();
  return { body, seam };
}

/** 팔걸이와 등받이가 한 몸으로 이어진 둥근 몸통 + 그 안을 따라 휜 세 갈래 등쿠션 */
export function Barrel({ material, welt, lobes, span, thick, ...shape }: BarrelShape & { lobes: number; span: number; thick: number } & PartProps) {
  const key = JSON.stringify(shape);
  const rest = `${key}|${lobes}|${span}|${thick}`;
  const shell = useSharedGeometry(`barrel|${key}`, () => barrel(shape).body.build(0.2));
  const seam = useSharedGeometry(`barrelwelt|${key}`, () => cordGeometry(barrel(shape).seam, CORD, false, 4));
  const back = useSharedGeometry(`lobed|${rest}`, () => lobed({ ...shape, lobes, span, thick }).body.build(0.8));
  const line = useSharedGeometry(`lobedwelt|${rest}`, () => cordGeometry(lobed({ ...shape, lobes, span, thick }).seam, 0.003, false, 4));
  return (
    <>
      <mesh geometry={shell} material={material} castShadow receiveShadow />
      <mesh geometry={seam} material={welt} receiveShadow />
      <mesh geometry={back} material={material} castShadow receiveShadow />
      <mesh geometry={line} material={welt} receiveShadow />
    </>
  );
}

/** 몸통의 둥근 밑변을 따라 오린 두께 2cm 안팎의 나무 받침판. inset = 몸통보다 안으로 들인 거리, h = 두께. 윗면 = y0 */
export function BarrelPlinth({ shape, inset, h, material }: { shape: BarrelShape; inset: number; h: number; material: Material }) {
  const geometry = useSharedGeometry(`plinth|${JSON.stringify(shape)}|${inset}|${h}`, () => {
    const { at, end } = barrelPath(shape);
    const points = ticks(-end, end, 0.045).map((s): [number, number] => {
      const { x, z, nx, nz, high, tilt } = at(s);
      const o = shape.t / 2 + (shape.y0 - high) * tilt - inset;
      return [x + nx * o, -Math.min(shape.d / 2 - inset - 0.02, z + nz * o)];
    });
    const s = new Shape();
    points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    const g = plank(s, h, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(0, shape.y0 - h / 2, 0);
    return g;
  });
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

export type { BarrelShape };
