import { ExtrudeGeometry, LatheGeometry, Path, Shape, Vector2, type BufferGeometry, type Material } from 'three';
import { BAR_TABLE_H, FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { cornerDeskParts } from '../../lib/furnitureSize';
import { M } from './coords';
import { CORNERS } from './joinery';
import { BentTube, Foot, GAP, Leg, Part, Post, Rail, SPLAY, boardGeometry, capMat, shadowGap } from './legs';
import { flow, spun, type Groove } from './casing';
import { boardMat, frameMat, gapMat, plasticMat, steelMat, woodMat } from './materials';
import type { V3 } from './parts';
import { WIDE, roundedRect } from './pieces';
import { between, clamp01, ease, smooth } from './skin';
import { fillet, oval, shaded, type Pt } from './sweep';

/**
 * 책상·ㄱ자 책상·식탁·바 테이블·원형 테이블·좌식 테이블 (좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점, 앞 = +z). 단위 m.
 * 상판의 윗면은 늘 정확히 y = h 이고 그 위에는 아무것도 두지 않는다. 책상 스탠드가 그 높이에 얹히기 때문(footprints 의 restHeight).
 * 상판은 2.2cm 로 얇게, 그 밑에는 안으로 들어간 보강틀과 가는 그늘 틈을 두어 얇아도 떠 보이지 않게 한다.
 */

interface Props {
  w: number;
  d: number;
  h: number;
  tint?: string;
}

/** 상판 두께 */
const TOP = 0.022;

interface TopProps {
  id: string;
  make: () => BufferGeometry;
  h: number;
  material: Material;
}

/** 상판 한 장. 윗면이 정확히 h 에 놓임 */
const Top = ({ h, ...board }: TopProps) => <Part {...board} position={[0, h - TOP / 2, 0]} />;

/* ---------- 책상 ---------- */

/** 전선 구멍의 반지름과 자리 (뒤쪽 오른편. 새 스탠드가 먼저 놓이는 왼쪽 뒤 구석은 비워 둠) */
const HOLE = 0.024;
const holeAt = (w: number, d: number): Pt => [w / 2 - Math.min(0.15, w * 0.16), -d / 2 + 0.072];

/** 구멍에 끼운 검은 컵(그로밋): 상판 높이를 넘지 않는 얇은 테두리와 그늘진 속. 원점 = 상판의 윗면 */
const grommet = () =>
  shaded(
    smooth(new LatheGeometry([[0, -0.0205], [HOLE, -0.0205], [HOLE, -0.0026], [HOLE - 0.0012, -0.0008], [HOLE - 0.0046, -0.0008], [HOLE - 0.0062, -0.0024], [HOLE - 0.0062, -0.016], [0, -0.016]].map((p) => new Vector2(...p)), 16), 0.9),
    (x, y, z) => (Math.hypot(x, z) < HOLE - 0.006 ? 0.9 * ease(-0.002, -0.014, y) : 0),
  );

/** 각관을 이어 붙인 옆 다리: 위가 조금 좁은 사다리꼴 고리. 옆에서 본 도형을 밀어 만들고 네 귀는 둥글게 */
function sideFrame(top: number, foot: number, y0: number, y1: number): BufferGeometry {
  const bar = 0.023;
  const slant = (foot - top) / (y1 - y0);
  const lean = Math.hypot(1, slant);
  /** 안쪽으로 inset 들어온 사다리꼴 */
  const line = (inset: number): Pt[] => {
    const at = (y: number) => foot - slant * (y - y0) - inset * lean;
    return [[-at(y0 + inset), y0 + inset], [at(y0 + inset), y0 + inset], [at(y1 - inset), y1 - inset], [-at(y1 - inset), y1 - inset]];
  };
  const dots = (list: Pt[]) => list.map(([x, y]) => new Vector2(x, y));
  const shape = new Shape(dots(fillet(line(0), [0.026, 0.026, 0.02, 0.02], 4)));
  shape.holes.push(new Path(dots(fillet(line(bar), 0.007, 2))));
  const bevel = 0.0035;
  const g = new ExtrudeGeometry(shape, { depth: bar - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, bevel - bar / 2);
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const flat = y < y0 + bar + 0.004 || y > y1 - bar - 0.004;
    // 금속의 결은 세운 관에서는 위아래로, 누운 관에서는 앞뒤로 흐름
    uv.setXY(i, flat ? y + z : x + z, flat ? x : y);
  }
  g.clearGroups();
  g.rotateY(-Math.PI / 2);
  return shaded(smooth(g, 0.6), (_, y) => 0.68 * ease(y1 - 0.13, y1, y));
}

/** 책상: 모서리를 얇게 굴린 상판 + 사다리꼴 철제 옆 다리 둘 + 안으로 들어간 보강틀 + 뒤쪽의 전선 구멍 하나 */
export function Desk({ w, d, h, tint }: Props) {
  const { accent, color } = FURNITURE_CATALOG.desk;
  const frame = frameMat(accent);
  const under = h - TOP;
  const lift = 0.01;
  const x = w / 2 - 0.06;
  const [top, foot] = [d / 2 - 0.055, d / 2 - 0.022];
  const head = under - GAP;
  const [hx, hz] = holeAt(w, d);
  const rail = x * 2 - 0.022;
  // 뒤쪽 가로대가 걸리는 높이에서 뒷다리 가운데의 자리
  const brace = head * 0.62;
  const backAt = foot - ((foot - top) * (brace - lift)) / (head - lift) - 0.0115;
  return (
    <>
      <Top id={`desktop|${w}|${d}`} make={() => boardGeometry(roundedRect(w, d, 0.014, 4), TOP, { hole: oval(HOLE, HOLE, 16).map(([a, b]): Pt => [hx + a, hz + b]) })} h={h} material={woodMat(tint ?? color)} />
      <Part id="desk-grommet" make={grommet} position={[hx, h, hz]} material={plasticMat('#23282f', 0.6)} />

      {[-1, 1].map((s) => (
        <group key={s} position={[s * x, 0, 0]}>
          <Part id={`deskside|${top}|${foot}|${head}`} make={() => sideFrame(top, foot, lift, head)} material={frame} />
          <Part id={`deskgap|${top}`} make={() => shadowGap(0.0234, top * 2 - 0.042, 0.0036)} position={[0, under, 0]} material={gapMat()} />
          {[-1, 1].map((z) => (
            <Foot key={z} r={0.0125} h={lift + 0.001} z={z * (foot - 0.045)} />
          ))}
        </group>
      ))}
      <Rail len={rail} h={0.034} t={0.018} along="x" at={[0, top - 0.05]} y={under} metal material={frame} />
      <Rail len={rail} h={0.034} t={0.018} along="x" at={[0, -(top - 0.012)]} y={under} metal material={frame} />
      <BentTube path={[[-x, brace, -backAt], [x, brace, -backAt]]} bend={0} r={0.009} material={frame} />
    </>
  );
}

/* ---------- ㄱ자 책상 ---------- */

/** 두 상판이 맞닿는 줄에 남긴 골의 반폭 */
const SEAM = 0.0007;

/**
 * ㄱ자 상판의 한 장. 맞닿는 변(join, z 좌표)만 모서리를 거의 세워, 두 장이 만나는 자리에 머리카락 굵기의 골이 남게 함.
 * from·to = 그 변에서 이웃과 맞닿는 구간
 */
function halfTop(points: readonly Pt[], grain: 'x' | 'z', seam: { z: number; side: 1 | -1; from: number; to: number }): BufferGeometry {
  const g = boardGeometry(points, TOP, { grain });
  const { position: p, shade } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const gap = (seam.z - p.getZ(i)) * seam.side;
    if (gap > 0.0045 || p.getX(i) < seam.from - 0.0045 || p.getX(i) > seam.to + 0.0001) continue;
    p.setZ(i, seam.z - seam.side * (gap * 0.16 + (p.getY(i) > TOP / 2 - 0.001 ? 0 : SEAM * 0.3)));
    if (p.getY(i) < TOP / 2 - 0.0001) shade.setX(i, 0.9);
  }
  return g;
}

/** ㄱ자 책상: 결이 저마다의 길이를 따라 흐르는 두 장의 상판 + 끝이 가는 각관 다리 다섯 + 안으로 들어간 ㄱ자 보강틀 */
export function CornerDesk({ w, d, h, tint }: Props) {
  const color = tint ?? FURNITURE_CATALOG.cornerDesk.color;
  const frame = frameMat(FURNITURE_CATALOG.cornerDesk.accent);
  const wood = woodMat(color);
  // 상판의 자리는 2D 도면·충돌 판정과 같은 식을 씀
  const { main, side } = cornerDeskParts(w * 100, d * 100);
  const [x0, x1, z0, z1] = [main.x, main.x + main.w, main.y, side.y + side.h].map(M);
  const [ix, iz] = [side.x, main.y + main.h].map(M);
  const under = h - TOP;
  const e = 0.045;
  const [left, right, back, front, arm, inner] = [x0 + e, x1 - e, z0 + e, z1 - e, ix + e, iz - e];
  const legs: Pt[] = [[left, back], [left, inner], [right, back], [arm, front], [right, front]];
  // [방향, 시작, 끝, 줄의 자리]. 마지막 둘은 다리가 없는 안쪽 귀에서 서로 맞물림
  const rails: ['x' | 'z', number, number, number][] = [
    ['x', left, right, back],
    ['z', back, inner, left],
    ['z', back, front, right],
    ['x', arm, right, front],
    ['x', left, arm + 0.019, inner],
    ['z', inner - 0.004, front, arm],
  ];
  const size = `${w}|${d}`;
  return (
    <>
      <Top
        id={`cornermain|${size}`}
        make={() => halfTop(fillet([[x0, z0], [x1, z0], [x1, iz], [ix, iz], [x0, iz]], [0.014, 0.014, 0, 0, 0.014], 4), 'x', { z: iz, side: 1, from: ix, to: x1 })}
        h={h}
        material={wood}
      />
      <Top id={`cornerside|${size}`} make={() => halfTop(fillet([[ix, iz], [x1, iz], [x1, z1], [ix, z1]], [0, 0, 0.014, 0.014], 4), 'z', { z: iz, side: -1, from: ix, to: x1 })} h={h} material={wood} />
      {legs.map(([x, z]) => (
        <Post key={`${x}${z}`} h={under - GAP} x={x} z={z} wide={0.027} thin={0.02} material={frame} />
      ))}
      {rails.map(([along, a, b, at]) => (
        <Rail key={`${along}${at}`} len={b - a - 0.02} h={0.034} t={0.018} along={along} at={along === 'x' ? [(a + b) / 2, at] : [at, (a + b) / 2]} y={under} metal material={frame} />
      ))}
    </>
  );
}

/* ---------- 식탁 · 바 테이블 ---------- */

/** 식탁 상판의 밑면 모서리를 안으로 더 깎은 폭: 옆에서 보면 날렵하고, 실제 두께는 그대로 */
const TUCK = 0.011;
/** 둥근 네모의 둘레에서 바깥을 보는 방향 × TUCK */
const tuckOf = (w: number, d: number, r: number) => (x: number, z: number): Pt => {
  const [ax, az] = [Math.abs(x) - (w / 2 - r), Math.abs(z) - (d / 2 - r)];
  const [ux, uz] = ax > 0 && az > 0 ? [ax / Math.hypot(ax, az), az / Math.hypot(ax, az)] : ax - r > az - r ? [1, 0] : [0, 1];
  return [Math.sign(x) * ux * TUCK, Math.sign(z) * uz * TUCK];
};

/** 아랫변이 완만한 활처럼 들린 긴 에이프런. 원점 = 윗변의 가운데 */
function archRail(len: number, tall: number, rise: number, t: number): BufferGeometry {
  const steps = 10;
  const low = Array.from({ length: steps + 1 }, (_, i): Pt => {
    const k = i / steps;
    return [(k - 0.5) * len, -tall + rise * (1 - (2 * k - 1) ** 2) ** 0.8];
  });
  const shape = new Shape([...low, [len / 2, 0] as Pt, [-len / 2, 0] as Pt].map(([x, y]) => new Vector2(x, y)));
  const bevel = 0.003;
  const g = new ExtrudeGeometry(shape, { depth: t - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, bevel - t / 2);
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i) + p.getZ(i));
  g.clearGroups();
  return shaded(smooth(g, 0.6), (_, y) => 0.72 * clamp01(1 + y / tall) ** 1.5);
}

/** 식탁: 밑면을 비스듬히 깎은 둥근 상판 + 활처럼 휜 에이프런 + 벌어진 원목 다리와 황동 캡 */
function WoodTable({ w, d, h, tint }: Props) {
  const color = tint ?? FURNITURE_CATALOG.diningTable.color;
  const leg = tint ? toneColor(tint, -0.16) : '#b58d60';
  const wood = boardMat(leg);
  const under = h - TOP;
  const r = 0.015;
  const foot = 0.0096;
  const lean = under * Math.tan(SPLAY);
  const inset = 0.022 + foot;
  const [ox, oz] = [lean * 0.72, lean * 0.69];
  const [x, z] = [w / 2 - inset - ox, d / 2 - inset - oz];
  const [tall, t] = [0.058, 0.02];
  return (
    <>
      <Top id={`diningtop|${w}|${d}`} make={() => boardGeometry(roundedRect(w, d, 0.045, 6), TOP, { tuck: tuckOf(w, d, 0.045) })} h={h} material={boardMat(color)} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Part id={`tablearch|${x}`} make={() => archRail(x * 2 - 0.02, tall, 0.016, t)} position={[0, under - GAP, s * (z + 0.004)]} material={wood} />
          <Part id={`tablegap|${x}`} make={() => shadowGap(x * 2 - 0.02, t + 0.0004, 0.0032)} position={[0, under, s * (z + 0.004)]} material={gapMat()} />
          <Rail len={z * 2 - 0.02} h={tall} t={t} along="z" at={[s * (x + 0.004), 0]} y={under} material={wood} />
        </group>
      ))}
      {CORNERS.map(([sx, sz]) => (
        <Leg key={`${sx}${sz}`} h={under} r={r} foot={foot} out={[sx * ox, sz * oz]} x={sx * x} z={sz * z} cap={0.034} dusk={0.12} material={boardMat(leg, true)} />
      ))}
    </>
  );
}

/** 바 테이블: 얇은 상판 + 끝이 가는 각관 다리와 보강틀 + 앞쪽에 발을 올리는 황동 봉 */
function BarTable({ w, d, h, tint }: Props) {
  const color = tint ?? FURNITURE_CATALOG.diningTable.color;
  const frame = frameMat(FURNITURE_CATALOG.diningTable.accent);
  const under = h - TOP;
  const [x, z] = [w / 2 - 0.05, d / 2 - 0.05];
  const rest = Math.min(0.27, h * 0.27);
  // 양 끝은 앞다리 속에 묻히고, 가운데는 다리보다 앞으로 나온 봉
  const bar: V3[] = [[-x, rest, z], [-x, rest, z + 0.032], [x, rest, z + 0.032], [x, rest, z]];
  return (
    <>
      <Top id={`bartop|${w}|${d}`} make={() => boardGeometry(roundedRect(w, d, 0.012, 4), TOP)} h={h} material={boardMat(color)} />
      {CORNERS.map(([sx, sz]) => (
        <Post key={`${sx}${sz}`} h={under - GAP} x={sx * x} z={sz * z} wide={0.026} thin={0.02} material={frame} />
      ))}
      {[-1, 1].map((s) => (
        <group key={s}>
          <Rail len={x * 2 - 0.02} h={0.032} t={0.018} along="x" at={[0, s * z]} y={under} metal material={frame} />
          <Rail len={z * 2 - 0.02} h={0.032} t={0.018} along="z" at={[s * x, 0]} y={under} metal material={frame} />
          {/* 발받침을 받치는 옆 가로대 */}
          <BentTube path={[[s * x, rest, -z], [s * x, rest, z]]} bend={0} r={0.009} material={frame} />
        </group>
      ))}
      <BentTube path={[[-x, rest, -z], [x, rest, -z]]} bend={0} r={0.009} material={frame} />
      <BentTube path={bar} bend={0.022} r={0.0108} round={12} material={capMat()} />
    </>
  );
}

/** 높이에 따라 식탁 또는 바 테이블 */
export const DiningTable = (p: Props) => (p.h * 100 >= BAR_TABLE_H ? <BarTable {...p} /> : <WoodTable {...p} />);

/* ---------- 원형 테이블 ---------- */

/** 기둥 받침과 기둥이 만나는 높이. 그 자리를 황동 고리가 감쌈 */
const COLLAR = 0.03;

/**
 * 원형 테이블의 기둥: 얇은 원반 받침이 완만하게 솟아 가는 기둥이 되고, 상판 밑에서 다시 나팔처럼 벌어져 받침판이 됨.
 * 한 번에 돌려 깎은 몸이라 이음새가 없음. base = 받침의 반지름, post = 기둥의 반지름, plate = 받침판의 반지름, top = 윗면의 높이
 */
const pedestal = (base: number, post: number, plate: number, top: number) =>
  spun(
    [
      [base - 0.006, 0.004, 0.5],
      [base - 0.0012, 0.0055, 0.2],
      [base, 0.008],
      [base - 0.0012, 0.0105],
      [base - 0.005, 0.0122],
      [base * 0.62, 0.0158],
      [post * 2.4, 0.0205, 0.06],
      [post * 1.55, 0.0245, 0.2],
      [post * 1.16, COLLAR, 0.34],
      [post, COLLAR + 0.012, 0.16],
      [post * 0.94, top * 0.36],
      ...flow([[post * 0.94, top - 0.17], [post, top - 0.1], [post * 1.3, top - 0.055], [post * 2, top - 0.026], [Math.max(post * 2.9, plate * 0.62), top - 0.011], [plate - 0.002, top - 0.0055]], 14).map(([r, y]): Groove => [r, y, 0.66 * ease(top - 0.19, top - 0.012, y)]),
      [plate, top - 0.004, 0.55],
      [plate, top, 0.75],
      [0, top, 0.8],
    ],
    WIDE,
    0.9,
  );

/** 원형 테이블: 밑면을 깊게 깎아 가장자리가 날렵한 원판 + 나팔처럼 벌어진 기둥 하나 + 얇은 원반 받침 */
export function CafeTable({ w, h, tint }: Props) {
  const { color, accent } = FURNITURE_CATALOG.cafeTable;
  const r = w / 2;
  const under = h - TOP;
  const post = between(r * 0.066, 0.021, 0.032);
  const base = r * 0.56;
  const plate = Math.min(0.15, r * 0.42);
  const tuck = (x: number, z: number): Pt => {
    const k = 0.016 / (Math.hypot(x, z) || 1);
    return Math.hypot(x, z) > r * 0.5 ? [x * k, z * k] : [0, 0];
  };
  return (
    <>
      <Top id={`cafetop|${w}`} make={() => boardGeometry(oval(r, r, 48), TOP, { tuck })} h={h} material={boardMat(tint ?? color)} />
      <Part id={`cafegap|${plate}`} make={() => spun([[plate - 0.003, -GAP - 0.001], [plate - 0.003, 0.0005]], WIDE)} position={[0, under, 0]} material={gapMat()} />
      <Part id={`cafepost|${base}|${post}|${plate}|${under}`} make={() => pedestal(base, post, plate, under - GAP)} material={steelMat(accent)} />
      <Part
        id={`cafecollar|${post}`}
        make={() => spun([[post * 1.1, -0.0035, 0.3], [post * 1.28, -0.0028], [post * 1.3, 0], [post * 1.28, 0.0028], [post * 1.02, 0.0036, 0.3]], 24)}
        position={[0, COLLAR + 0.004, 0]}
        material={capMat()}
      />
      <Part id={`cafepad|${base}`} make={() => spun([[base - 0.012, 0], [base - 0.012, 0.0055]], WIDE)} material={plasticMat('#1b1e22', 0.8)} />
    </>
  );
}

/* ---------- 좌식 테이블 ---------- */

/** 좌식 테이블: 귀를 크게 굴린 낮은 상판 + 활처럼 들린 얇은 에이프런 + 안쪽에서 벌어진 짧은 원목 다리와 황동 캡 */
export function FloorTable({ w, d, h, tint }: Props) {
  const color = tint ?? FURNITURE_CATALOG.floorTable.color;
  const leg = tint ? toneColor(tint, -0.2) : FURNITURE_CATALOG.floorTable.accent;
  const wood = boardMat(leg);
  const under = h - TOP;
  const corner = 0.08;
  const lean = under * Math.tan(SPLAY);
  // 다리의 자리는 2D 도면과 같이 귀에서 9cm 안쪽
  const [x, z] = [w / 2 - 0.09, d / 2 - 0.09];
  const [tall, t] = [between(h * 0.11, 0.03, 0.042), 0.018];
  return (
    <>
      <Top id={`floortop|${w}|${d}`} make={() => boardGeometry(roundedRect(w, d, corner, 8), TOP, { tuck: tuckOf(w, d, corner) })} h={h} material={boardMat(color)} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Part id={`floorarch|${x}|${tall}`} make={() => archRail(x * 2 - 0.02, tall, 0.01, t)} position={[0, under - GAP, s * (z + 0.003)]} material={wood} />
          <Part id={`floorgap|${x}`} make={() => shadowGap(x * 2 - 0.02, t + 0.0004, 0.0032)} position={[0, under, s * (z + 0.003)]} material={gapMat()} />
          <Rail len={z * 2 - 0.02} h={tall - 0.002} t={t} along="z" at={[s * (x + 0.003), 0]} y={under} material={wood} />
        </group>
      ))}
      {CORNERS.map(([sx, sz]) => (
        <Leg key={`${sx}${sz}`} h={under} r={0.0165} foot={0.0108} out={[sx * lean * 0.72, sz * lean * 0.69]} x={sx * x} z={sz * z} cap={0.024} dusk={0.08} material={boardMat(leg, true)} />
      ))}
    </>
  );
}
