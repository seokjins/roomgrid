import { Curve, ExtrudeGeometry, LatheGeometry, Path, Shape, TubeGeometry, Vector2, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useSharedGeometry } from './geometryPool';
import { frameMat, gapMat, plasticMat } from './materials';
import type { V3 } from './parts';
import { roundedRect } from './pieces';
import { clamp01, ease, lerp, smooth } from './skin';
import { roundedBoxGeometry } from './soft';
import { loft, shaded, type Pt } from './sweep';

/**
 * 의자·테이블의 골조: 벌어진 나무 다리, 끝이 가는 각관 다리, 보강대, 상판 밑의 보강틀, 바닥 캡.
 * 상판이나 좌판과 만나는 위쪽으로 갈수록 그늘을 적어 두어, 후처리 없이도 접합부가 묵직하게 붙어 보인다. 단위 m.
 */

interface PartProps {
  /** 모양을 정하는 값을 모두 넣은 이름. 같은 이름끼리 형상을 나눠 씀 */
  id: string;
  make: () => BufferGeometry;
  material: Material;
  position?: V3;
  rotation?: V3;
}

/** 식으로 만든 부재 하나 */
export function Part({ id, make, ...mesh }: PartProps) {
  const geometry = useSharedGeometry(id, make);
  return <mesh geometry={geometry} castShadow receiveShadow {...mesh} />;
}

/** 발끝의 캡·고리와 발받침에 쓰는 황동 */
export const capMat = () => frameMat('#b08d57');

const DEG = Math.PI / 180;
/** 다리가 바깥으로 벌어지는 각도 (5~7도 사이) */
export const SPLAY = 6.2 * DEG;

interface LegProps {
  /** 다리 길이 · 위쪽 반지름 · 발끝 반지름 */
  h: number;
  r: number;
  foot?: number;
  /** 바닥에서 바깥으로 나간 거리 */
  out: readonly [x: number, z: number];
  x: number;
  z: number;
  material: Material;
  /** 발끝을 감싼 황동 캡의 높이 */
  cap?: number;
  /** 위쪽 접합부의 그늘이 내려오는 길이와 그 세기 */
  dusk?: number;
  dark?: number;
}

/** 벌어진 둥근 다리의 한 구간(Lathe). ys = 만들 높이들, grow = 겉에 씌우는 캡이면 그 두께. 단면은 늘 바닥과 나란함 */
function splayed({ h, r, foot = r * 0.62, out }: Pick<LegProps, 'h' | 'r' | 'foot' | 'out'>, ys: readonly number[], grow = 0): BufferGeometry {
  const at = (y: number) => foot + (r - foot) * (y / h) ** 0.85;
  const line = ys.map((y) => new Vector2(at(y) + grow, y));
  // 캡의 아래위 가장자리는 살짝 오므려 다리에 붙임
  if (grow) line.splice(0, line.length, new Vector2(at(ys[0]) - 0.0012, ys[0]), ...ys.map((y, i) => new Vector2(at(y) + grow, y + (i ? 0 : 0.0016))), new Vector2(at(ys[ys.length - 1]) - 0.0004, ys[ys.length - 1] + 0.001));
  const g = new LatheGeometry(line, 14);
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const [y, k] = [p.getY(i), 1 - p.getY(i) / h];
    uv.setXY(i, uv.getX(i) * Math.PI * 2 * r, y);
    p.setX(i, p.getX(i) + out[0] * k);
    p.setZ(i, p.getZ(i) + out[1] * k);
  }
  return smooth(g, 0.6);
}

/** 벌어진 둥근 나무 다리 + 발끝의 황동 캡. 원점 = 다리 위쪽의 가운데에서 바닥으로 내린 자리 */
export function Leg({ x, z, material, cap = 0.026, dusk = 0.09, dark = 0.62, ...shape }: LegProps) {
  const { h, r, foot = r * 0.62, out } = shape;
  const key = `${h}|${r}|${foot}|${out.join()}|${cap}`;
  return (
    <group position={[x, 0, z]}>
      <Part id={`leg|${key}|${dusk}|${dark}`} make={() => shaded(splayed(shape, [cap, lerp(cap, h, 0.4), h - dusk, h]), (_, y) => dark * ease(h - dusk, h, y))} material={material} />
      <Part id={`legcap|${key}`} make={() => splayed(shape, [0.0035, cap], 0.0008)} material={capMat()} />
      <Part id={`legpad|${foot}`} make={() => pad(foot * 0.86, 0.004)} position={[out[0], 0, out[1]]} material={plasticMat('#1b1e22', 0.8)} />
    </group>
  );
}

/** 바닥에 닿는 얇은 둥근 원판 (고무 · 쇠 고리) */
const pad = (r: number, h: number) => smooth(new LatheGeometry([new Vector2(r, 0), new Vector2(r, h), new Vector2(0, h)], 12), 0.6);

/** 끝이 가는 각관 다리. 원점 = 바닥, 위쪽 폭 wide 에서 아래쪽 폭 thin 으로. lift = 바닥 캡의 높이 */
export function Post({ h, wide = 0.026, thin = 0.02, lift = 0.012, x, z, material, dusk = 0.1 }: { h: number; wide?: number; thin?: number; lift?: number; x: number; z: number; material: Material; dusk?: number }) {
  return (
    <group position={[x, 0, z]}>
      <Part
        id={`post|${h}|${wide}|${thin}|${lift}|${dusk}`}
        make={() =>
          loft(
            [lift, h - dusk, h].map((y) => {
              const k = thin + ((wide - thin) * (y - lift)) / (h - lift);
              return roundedRect(k, k, 0.004, 1).map(([px, pz]): V3 => [px, y, pz]);
            }),
            { metal: true, crease: 0.8, shade: ([, y]) => 0.6 * ease(h - dusk, h, y) },
          )
        }
        material={material}
      />
      <Foot r={thin * 0.62} h={lift} />
    </group>
  );
}

/** 철제 틀의 높이 조절 발: 바닥의 검은 고무 + 위의 황동 고리 */
export function Foot({ r, h, x = 0, z = 0 }: { r: number; h: number; x?: number; z?: number }) {
  return (
    <group position={[x, 0, z]}>
      <Part id={`footpad|${r}|${h}`} make={() => pad(r * 1.12, h * 0.52)} material={plasticMat('#1b1e22', 0.8)} />
      <Part id={`footring|${r}|${h}`} make={() => pad(r * 0.86, h * 0.56)} position={[0, h * 0.5, 0]} material={capMat()} />
    </group>
  );
}

/** 가운데가 도톰하고 양 끝이 가는 둥근 보강대. 끝은 다리 속에 묻힘 */
export function Stretcher({ from, to, r, material }: { from: V3; to: V3; r: number; material: Material }) {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Number(Math.hypot(dx, dy, dz).toFixed(5));
  const flat = Math.hypot(dx, dz);
  return (
    <group position={from} rotation={[0, Math.atan2(dx, dz), 0]}>
      <Part
        id={`stretcher|${len}|${r}`}
        make={() => {
          const g = new LatheGeometry([0, 0.3, 0.7, 1].map((t, i) => new Vector2(r * (i % 3 ? 1 : 0.74), t * len)), 10);
          const { uv } = g.attributes;
          for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * r, uv.getY(i) * len);
          return shaded(smooth(g, 0.5), (_, y) => 0.4 * (1 - ease(0, 0.03, Math.min(y, len - y))));
        }}
        rotation={[Math.atan2(flat, dy), 0, 0]}
        material={material}
      />
    </group>
  );
}

/** 점을 차례로 잇는 길. 길이가 아니라 점의 순서로 나눠, 파이프의 마디가 굽은 자리에만 촘촘하고 곧은 자리에는 하나씩만 생김 */
class Dots extends Curve<Vector3> {
  constructor(private readonly dots: Vector3[]) {
    super();
  }
  override getPoint(t: number, target = new Vector3()) {
    const at = t * (this.dots.length - 1);
    const i = Math.min(this.dots.length - 2, Math.floor(at));
    return target.lerpVectors(this.dots[i], this.dots[i + 1], at - i);
  }
  override getPointAt(t: number, target?: Vector3) {
    return this.getPoint(t, target);
  }
  override getTangentAt(t: number, target?: Vector3) {
    return this.getTangent(t, target);
  }
}

/** 꺾이는 점마다 반지름 bend 의 호로 둥글린 길 */
function bent(path: readonly V3[], bend: number, seg: number): Vector3[] {
  const p = path.map((v) => new Vector3(...v));
  return p.flatMap((at, i) => {
    if (!i || i === p.length - 1) return [at];
    const [u, v] = [p[i - 1].clone().sub(at), p[i + 1].clone().sub(at)];
    const room = Math.min(u.length(), v.length()) * 0.49;
    const half = u.angleTo(v) / 2;
    const reach = Math.min(bend / Math.tan(half), room);
    if (half > 1.54) return [at];
    u.setLength(reach);
    v.setLength(reach);
    const c = u.clone().add(v).setLength((reach * Math.tan(half)) / Math.sin(half));
    const [from, to] = [u.sub(c), v.sub(c)];
    const sweep = from.angleTo(to);
    return Array.from({ length: seg + 1 }, (_, k) => {
      const t = k / seg;
      return from.clone().multiplyScalar(Math.sin((1 - t) * sweep) / Math.sin(sweep)).addScaledVector(to, Math.sin(t * sweep) / Math.sin(sweep)).add(c).add(at);
    });
  });
}

/** 곧은 관을 몇 군데에서 둥글게 구부린 쇠 파이프 (팔걸이·발받침). path = 꺾이는 점, bend = 굽은 반지름 */
export function BentTube({ path, bend, r, seg = 6, round = 10, material }: { path: readonly V3[]; bend: number; r: number; seg?: number; round?: number; material: Material }) {
  return (
    <Part
      id={`benttube|${path.flat().join()}|${bend}|${r}|${seg}|${round}`}
      make={() => {
        const dots = bent(path, bend, seg);
        const g = new TubeGeometry(new Dots(dots), dots.length - 1, r, round, false);
        // 금속의 결이 관을 따라 흐르게: 무늬 좌표 = [둘레, 길이]
        const { uv } = g.attributes;
        const along = dots.map(() => 0);
        dots.forEach((v, i) => i && (along[i] = along[i - 1] + v.distanceTo(dots[i - 1])));
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * Math.PI * 2 * r, along[Math.round(uv.getX(i) * (dots.length - 1))]);
        return g;
      }}
      material={material}
    />
  );
}

/** 상판과 보강틀 사이의 어두운 틈 (m) */
export const GAP = 0.005;

/**
 * 그 틈을 메우는 검은 띠. 원점 = 상판의 밑면. 아래로 drop 만큼 더 내려와 보강틀의 깎인 윗모서리까지 덮음:
 * 금속의 얇은 모서리가 하늘을 비스듬히 비추면 그늘져야 할 자리에 흰 줄이 생기기 때문
 */
export const shadowGap = (w: number, d: number, drop: number) => roundedBoxGeometry(w, GAP + drop + 0.001, d, 0.0004).translate(0, (0.001 - GAP - drop) / 2, 0);

/** 상판 밑의 보강틀 한 줄: 상판 쪽 윗변일수록 그늘이 짙고, 상판과는 가는 그늘 틈을 두고 만남. y = 상판의 밑면, metal = 금속이면 결을 길이 방향으로 */
export function Rail({ len, h, t, along, at: [x, z], y, metal = false, material }: { len: number; h: number; t: number; along: 'x' | 'z'; at: readonly [number, number]; y: number; metal?: boolean; material: Material }) {
  const turn: V3 | undefined = along === 'z' ? [0, Math.PI / 2, 0] : undefined;
  return (
    <group position={[x, y, z]} rotation={turn}>
      <Part
        id={`apron|${len}|${h}|${t}|${metal}`}
        make={() => {
          const g = roundedBoxGeometry(len, h, t, 0.002);
          const { uv } = g.attributes;
          if (metal) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
          return shaded(g, (_, py) => 0.72 * clamp01(py / h + 0.5) ** 1.5);
        }}
        position={[0, -GAP - h / 2, 0]}
        material={material}
      />
      <Part id={`gap|${len}|${t}`} make={() => shadowGap(len, t + 0.0004, 0.0022)} material={gapMat()} />
    </group>
  );
}

/**
 * 외곽(points)을 t 두께로 밀어 낸 눕힌 판. 모서리를 3단으로 굴리고, 밑면은 그늘지게.
 * 원점 = 판 두께의 한가운데, 위 = +y. grain = 나뭇결이 흐르는 방향, tuck = 밑면의 모서리를 안으로 더 깎아 판이 얇아 보이게 하는 폭
 */
export function boardGeometry(points: readonly Pt[], t: number, { hole, grain = 'x', bevel = 0.004, tuck }: { hole?: readonly Pt[]; grain?: 'x' | 'z'; bevel?: number; tuck?: (x: number, z: number) => Pt } = {}): BufferGeometry {
  const line = (list: readonly Pt[]) => list.map(([x, z]) => new Vector2(x, -z));
  const shape = new Shape(line(points));
  if (hole) shape.holes.push(new Path(line(hole)));
  const g = new ExtrudeGeometry(shape, { depth: t - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 1 });
  g.translate(0, 0, bevel - t / 2);
  g.rotateX(-Math.PI / 2);
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // 결은 윗면에서 옆면으로 꺾여 내려가며 이어짐
    if (grain === 'x') uv.setXY(i, x, y - z);
    else uv.setXY(i, z, y - x);
    if (!tuck) continue;
    const [dx, dz] = tuck(x, z);
    const k = ease(0, -t / 2, y);
    p.setX(i, x - dx * k);
    p.setZ(i, z - dz * k);
  }
  g.clearGroups();
  const whole = mergeVertices(smooth(g, 0.55), 1e-5);
  g.dispose();
  return shaded(whole, (_, y) => (y < 0.0005 - t / 2 ? 0.6 : 0.24 * clamp01(0.4 - y / t)));
}
