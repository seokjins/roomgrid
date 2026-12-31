import { memo, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Mesh, MeshStandardMaterial } from 'three';
import type { WallPattern } from '../../data/interiorCatalog';
import { BATH_DOOR_HEAD, bathDoorSpan, bathPlan, type BathPlan, type PlacedFixture } from '../../lib/bathroom';
import { leafAngle, mirrorSpot } from '../../lib/bathFittings';
import { COVE_RISE } from '../../lib/ceiling';
import { skirtingColor, toneColor } from '../../lib/colors';
import { entrywayPlace, entrywaySkirt } from '../../lib/entryway';
import { BASEBOARD, CASING, wallLift } from '../../lib/wallRelief';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Opening, Room, Wall } from '../../types/layout';
import { Basin, Drain, MirrorCabinet, ShowerSet, Toilet } from './BathFixtures';
import { M, toWorld, wallTransform } from './coords';
import { Frame, PROUD, SWING_JAMB } from './InnerDoor3D';
import { useLook } from './look';
import { SHELL_COLOR, bathFloorMat, bathWallMat, chromeMat, disposeBathTiles, lacquerMat, paintMat, shellMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, PICK_LAYER, RBox, WallSide, type V3 } from './parts';
import { Baseboard, LEAF_T, LeafPanel, Panel, WallGlow, useBaseFinish, useTintMat, wallPanels } from './RoomShell';
import { useMeterPlane } from './soft';
import type { Hole } from './wallMarks';
import { Louvers, Wainscot } from './WallRelief';

/**
 * 방 안쪽 모서리의 화장실 (중심 바닥 원점). 천장 없이 벽만 세운다.
 *  - 방 안에 선 면: 바깥은 지금 방의 벽지를 그대로 나눠 쓰고 안쪽은 타일. 문이 난 면은 왼쪽 벽 · 오른쪽 벽 · 문 위 인방으로 나눠 세움
 *  - 방 벽에 붙은 면: 바깥면을 만들지 않고, 벽에서 4cm 앞에 타일만 덧댐. 방 벽과 같은 평면에 겹치는 면이 없어 깜박이지 않음
 */

const SIDES: Wall[] = ['N', 'E', 'S', 'W'];
const IVORY = '#f4f1ea';
const TRIM = '#f6f4ef';
/** 바닥 타일 · 샤워 자리의 높이 (m): 가구 밑 그늘(1.2cm)이 타일 위에 그려지도록 그보다 낮게, 현관 나무 턱(5mm)보다는 높게 */
const FLOOR = { tile: 0.0064, wet: 0.0079 };
/** 돌 문턱의 높이 (m) */
const SILL_TOP = 0.02;
/** 벽체를 벽지·타일 면에서 안으로 물린 거리 (cm) · 방 벽에 닿는 끝을 띄운 거리 */
const INSET = { face: 0.2, end: 0.4 };
/** 벽 윗면을 방 벽보다 높인 거리 (cm): 방 벽과 그 몰딩의 윗면에 겹쳐도 깜박이지 않을 만큼만 */
const TOP_LIFT = 0.1;
/** 방 벽 상단 몰딩이 나온 두께 (cm): 모서리를 돌 때 그만큼 이어 붙임 */
const CROWN = { low: 1.4, high: 3 };

/**
 * 화장실 벽 한 면 (cm). 바깥에서 바라본 좌표: 바깥면 왼쪽 아래가 원점, +x 오른쪽, +z 바깥.
 * 벽체는 z = -t ~ 0
 */
interface Side {
  side: Wall;
  flush: boolean;
  at: V3;
  turn: number;
  length: number;
  t: number;
  /** 벽체가 놓이는 구간 */
  body: [number, number];
  /** 안쪽 타일면의 구간 */
  inner: [number, number];
  /** 바깥 모서리를 도는 끝인지 (왼쪽 · 오른쪽) */
  corners: [boolean, boolean];
  /** 뚫린 자리. 문이 난 면이면 문, 방 벽에 붙은 면이면 창문 */
  holes: Hole[];
}

/** 바깥에서 볼 때 왼쪽·오른쪽에 맞닿은 면 */
const BESIDE: Record<Wall, [Wall, Wall]> = { S: ['W', 'E'], N: ['E', 'W'], E: ['S', 'N'], W: ['N', 'S'] };
const TURN: Record<Wall, number> = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

/** 창틀·문선과 창턱이 덮는 만큼 넓혀 뚫음 (cm) */
const REVEAL = { side: 3.6, sill: 4.4, head: 1.4, door: 1.4 };

function sidesOf(item: Furniture, room: Room, plan: BathPlan, openings: Opening[]): Side[] {
  const { flush, wall } = plan;
  // 방 벽에 붙은 면은 정확히 그 벽 자리까지
  const x0 = flush.W ? -item.x : -item.w / 2;
  const x1 = flush.E ? room.width - item.x : item.w / 2;
  const z0 = flush.N ? -item.y : -item.d / 2;
  const z1 = flush.S ? room.depth - item.y : item.d / 2;
  const corner: Record<Wall, V3> = { S: [x0, 0, z1], N: [x1, 0, z0], E: [x1, 0, z1], W: [x0, 0, z0] };
  /** 도면 자리(화장실 중심 기준)가 그 면을 따라 놓이는 곳 */
  const along: Record<Wall, (x: number, y: number) => number> = { S: (x) => x - x0, N: (x) => x1 - x, E: (_, y) => z1 - y, W: (_, y) => y - z0 };
  const { gap, side: doorSide } = plan.door;

  return SIDES.map((side) => {
    const [left, right] = BESIDE[side];
    const upright = side === 'E' || side === 'W';
    const length = upright ? z1 - z0 : x1 - x0;
    const t = wall[side];
    /** 끝에서 벽체가 물러나는 거리: 옆 벽이 먼저 서 있으면 그 두께만큼, 방 벽에 닿거나 모서리를 이루면 살짝만 */
    const stop = (n: Wall) => (!flush[n] && (flush[side] || upright) ? wall[n] - INSET.face : flush[n] ? INSET.end : INSET.face);
    const inner: [number, number] = [wall[left], length - wall[right]];
    const span = (ax: number, ay: number, bx: number, by: number): [number, number] => {
      const [a, b] = [along[side](ax, ay), along[side](bx, by)];
      return a < b ? [a, b] : [b, a];
    };
    const holes: Hole[] = [];
    if (side === doorSide) {
      const [u0, u1] = span(gap.x, gap.y, gap.x + gap.w, gap.y + gap.h);
      holes.push({ u0, u1, v0: 0, v1: BATH_DOOR_HEAD });
    } else if (flush[side]) {
      for (const o of openings) {
        if (o.wall !== side) continue;
        const [a, b] = [o.offset, o.offset + o.width];
        const [u0, u1] = upright ? span(0, a - item.y, 0, b - item.y) : span(a - item.x, 0, b - item.x, 0);
        const window = o.kind === 'window';
        const grow = window && o.sillHeight > 2 ? REVEAL.side : REVEAL.door;
        const v0 = window ? Math.max(0, o.sillHeight - (o.sillHeight > 2 ? REVEAL.sill : 0)) : 0;
        const v1 = Math.min(room.wallHeight, (window ? o.sillHeight + o.height : o.height) + REVEAL.head);
        holes.push({ u0: Math.max(inner[0], u0 - grow), u1: Math.min(inner[1], u1 + grow), v0, v1 });
      }
      holes.sort((p, q) => p.u0 - q.u0);
    }
    // 가까이 붙은 창문끼리 넓힌 자리가 겹치지 않게
    const cut = holes.map((h, i) => ({ ...h, u0: Math.max(h.u0, holes[i - 1]?.u1 ?? -Infinity) })).filter((h) => h.u1 - h.u0 > 2);
    return { side, flush: flush[side], at: corner[side].map(M) as V3, turn: TURN[side], length, t, body: [stop(left), length - stop(right)], inner, corners: [!flush[left], !flush[right]], holes: cut };
  });
}

/** 구멍을 뺀 벽체 조각 (구간 a~b): 문이 있으면 왼쪽 벽 · 오른쪽 벽 · 상단 인방. 인방은 벽 끝까지 이어, 위에서 봐도 이음매가 없음 */
function pieces([a, b]: [number, number], height: number, holes: Hole[]): Hole[] {
  const head = Math.max(0, ...holes.map((h) => h.v1));
  const below = holes.length ? Math.min(head, height) : height;
  const walls = wallPanels(b - a, below, holes.map((h) => ({ ...h, u0: h.u0 - a, u1: h.u1 - a }))).map((p) => ({ ...p, u0: p.u0 + a, u1: p.u1 + a }));
  return below < height ? [...walls, { u0: a, u1: b, v0: below, v1: height }] : walls;
}

const At = ({ s, children }: { s: Side; children: ReactNode }) => (
  <group position={s.at} rotation={[0, s.turn, 0]}>
    {children}
  </group>
);

/** 벽체와 안쪽 타일면 */
function Shell({ s, height }: { s: Side; height: number }) {
  const body = shellMat();
  const tile = bathWallMat();
  const { inner, t, holes, flush } = s;
  const trim = paintMat(TRIM, 0.45);
  return (
    <>
      {pieces(s.body, height, holes).map((p) => {
        const top = p.v1 >= height ? p.v1 + TOP_LIFT : p.v1;
        return (
          <RBox
            key={`${p.u0},${p.v0}`}
            args={[M(p.u1 - p.u0), M(top - p.v0), M(t - INSET.face * 2)]}
            radius={0.001}
            position={[M(p.u0 + p.u1) / 2, M(p.v0 + top) / 2, -M(t) / 2]}
            material={body}
          />
        );
      })}
      {/* 안쪽에서 본 타일면: 왼쪽 모서리부터 온장으로 */}
      <group position={[M(inner[1]), 0, -M(t)]} rotation={[0, Math.PI, 0]}>
        {wallPanels(inner[1] - inner[0], height, holes.map((h) => ({ ...h, u0: inner[1] - h.u1, u1: inner[1] - h.u0 })).reverse()).map((p) => (
          <Tiles key={`${p.u0},${p.v0}`} {...p} material={tile} />
        ))}
      </group>
      {/* 방 벽의 창문 둘레: 타일 두께를 마감하는 테두리 */}
      {flush && holes.map((h) => <Reveal key={h.u0} hole={h} t={t} height={height} material={trim} />)}
    </>
  );
}

function Tiles({ u0, u1, v0, v1, material }: Hole & { material: MeshStandardMaterial }) {
  const geometry = useMeterPlane(M(u1 - u0), M(v1 - v0), M(u0), M(v0));
  return <mesh geometry={geometry} material={material} position={[M(u0 + u1) / 2, M(v0 + v1) / 2, 0]} receiveShadow />;
}

function Reveal({ hole: { u0, u1, v0, v1 }, t, height, material }: { hole: Hole; t: number; height: number; material: MeshStandardMaterial }) {
  const [w, depth, z] = [0.8, M(t) + 0.002, -M(t) / 2 - 0.002];
  const [a, b, lo, hi] = [M(u0), M(u1), M(v0), M(v1)];
  const e = M(w);
  return (
    <>
      {[a + e / 2, b - e / 2].map((x) => (
        <RBox key={x} args={[e, hi - lo, depth]} radius={0.0015} position={[x, (lo + hi) / 2, z]} material={material} castShadow={false} />
      ))}
      {v1 < height && <RBox args={[b - a - e * 2, e, depth]} radius={0.0015} position={[(a + b) / 2, hi - e / 2, z]} material={material} castShadow={false} />}
      {v0 > 0 && <RBox args={[b - a - e * 2, e, depth]} radius={0.0015} position={[(a + b) / 2, lo + e / 2, z]} material={material} castShadow={false} />}
    </>
  );
}

/** 방에서 보이는 바깥면: 방과 같은 벽지 + 걸레받이 (루버·몰딩 마감이면 그것까지) */
function Paper({ s, height }: { s: Side; height: number }) {
  const finish = useBaseFinish();
  const { length, holes, corners } = s;
  const skirting = useTintMat(skirtingColor(finish.color), 0.5);
  // 방 벽에 닿는 끝은 방의 걸레받이 앞에서, 모서리를 도는 끝은 두께만큼 더
  const ends: [number, number] = [corners[0] ? -BASEBOARD.depth : BASEBOARD.depth - BASEBOARD.bevel, length + (corners[1] ? BASEBOARD.depth : BASEBOARD.bevel - BASEBOARD.depth)];
  const [door] = holes;
  const skirts: [number, number][] = door ? [[ends[0], door.u0 - CASING.width], [door.u1 + CASING.width, ends[1]]] : [ends];
  return (
    <>
      {wallPanels(length, height, holes).map((p) => (
        <Panel key={`${p.u0},${p.v0}`} {...p} finish={finish} />
      ))}
      {skirts.map(([from, to]) => to - from > 1 && <Baseboard key={from} from={from} to={to} material={skirting} />)}
      {(finish.pattern as WallPattern) === 'wainscot' && <Wainscot length={length} height={height} holes={holes} material={finish.material} />}
    </>
  );
}

/** 방 벽 위쪽에 두른 것과 같은 2단 몰딩 (전체뷰에서만) */
function Crown({ s, height }: { s: Side; height: number }) {
  const mat = paintMat(TRIM, 0.45);
  const h = M(height);
  const bar = (out: number) => {
    const [a, b] = [s.corners[0] ? -out : 0, s.length + (s.corners[1] ? out : 0)];
    return { w: M(b - a), x: M(a + b) / 2 };
  };
  const [low, high] = [bar(CROWN.low), bar(CROWN.high)];
  return (
    <>
      <RBox args={[low.w, 0.05, 0.014]} radius={0.003} position={[low.x, h - 0.025, 0.007]} material={mat} castShadow={false} />
      {/* 벽체 속으로 조금 들어가, 위에서 볼 때 벽과 몰딩 사이에 금이 보이지 않게 */}
      <RBox args={[high.w, 0.018, 0.042]} radius={0.005} position={[high.x, h - 0.01, 0.009]} material={mat} castShadow={false} />
    </>
  );
}

/** 문틀 + 아이보리 문짝 */
function Door({ s, plan, low }: { s: Side; plan: BathPlan; low: boolean }) {
  const [{ u0, u1 }] = s.holes;
  const t = M(s.t);
  const out = plan.door.outward ? 1 : -1;
  /** 경첩에서 문짝이 뻗는 방향 */
  const dir = low ? 1 : -1;
  const gap = SWING_JAMB + 0.003;
  const w = M(u1 - u0) - gap * 2;
  const y = SILL_TOP + 0.003;
  const h = M(BATH_DOOR_HEAD) - gap - y;
  const turn = (leafAngle(plan) * Math.PI) / 180;
  return (
    <group position={[0, 0, -t / 2]}>
      <Frame span={{ from: u0, to: u1, head: BATH_DOOR_HEAD }} d={t} lintel jamb={SWING_JAMB} material={paintMat('#f0ece4', 0.45)} />
      <group position={[low ? M(u0) + gap : M(u1) - gap, y, out * (t / 2 + PROUD - 0.004)]} rotation={[0, -out * dir * turn, 0]}>
        <Leaf w={w} h={h} dir={dir} out={out} />
      </group>
    </group>
  );
}

/** 마루와 타일이 만나는 돌 문턱. 바닥에 구운 그늘에 덮이지 않게 장식 레이어에 두고 그 위로 올라오게 함 */
function Sill({ s }: { s: Side }) {
  const [{ u0, u1 }] = s.holes;
  return <RBox args={[M(u1 - u0) - SWING_JAMB * 2, SILL_TOP, M(s.t) + 0.012]} radius={0.003} position={[M(u0 + u1) / 2, SILL_TOP / 2, -M(s.t) / 2]} material={paintMat('#d9d7d1', 0.35)} castShadow={false} />;
}

/** 욕실 문짝: 윗부분은 얕은 패널, 아래는 환기 루버. 손잡이는 앞뒤로 */
function Leaf({ w, h, dir, out }: { w: number; h: number; dir: number; out: number }) {
  const paint = lacquerMat(IVORY);
  const shade = paintMat(toneColor(IVORY, -0.34), 0.7);
  const chrome = chromeMat();
  const vent = { w: w - 0.2, h: 0.2, y: 0.235 };
  const slats = 7;
  const knob = { x: dir * (w - 0.065), y: 0.99 };
  return (
    <>
      <RBox args={[w, h, LEAF_T]} radius={0.004} position={[(dir * w) / 2, h / 2, (-out * LEAF_T) / 2]} material={paint} />
      {[out, -out].map((side) => (
        <group key={side} position={[0, 0, side === out ? 0 : -out * LEAF_T]} rotation={[0, side > 0 ? 0 : Math.PI, 0]}>
          <LeafPanel w={w - 0.17} h={h * 0.4} x={(side * dir * w) / 2} y={h * 0.735} z={0} material={paint} />
          <RBox args={[vent.w, vent.h, 0.003]} radius={0.001} position={[(side * dir * w) / 2, vent.y, 0.0006]} material={shade} castShadow={false} />
          {Array.from({ length: slats }, (_, i) => (
            <RBox key={i} args={[vent.w, 0.024, 0.0045]} radius={0.0015} position={[(side * dir * w) / 2, vent.y - vent.h / 2 + ((i + 0.5) * vent.h) / slats, 0.0065]} rotation={[-0.42, 0, 0]} material={paint} castShadow={false} />
          ))}
          <RBox args={[0.05, 0.05, 0.007]} radius={0.002} position={[side * knob.x, knob.y, 0.0035]} material={chrome} castShadow={false} />
          <RBox args={[0.016, 0.016, 0.04]} radius={0.002} position={[side * knob.x, knob.y, 0.024]} material={chrome} castShadow={false} />
          <RBox args={[0.125, 0.016, 0.011]} radius={0.003} position={[side * (knob.x - dir * 0.053), knob.y, 0.046]} material={chrome} />
        </group>
      ))}
      {[0.22, h - 0.22].map((y) => (
        <mesh key={y} position={[0, y, 0]} material={chrome}>
          <cylinderGeometry args={[0.007, 0.007, 0.09, 8]} />
        </mesh>
      ))}
    </>
  );
}

/** 현관의 낮은 바닥까지 채우는 받침. 방 벽에 붙은 면은 벽이 잘려 보일 때 바닥판 옆면과 겹치지 않게 살짝 물림 */
function Plinth({ item: { w, d }, plan: { flush }, height }: { item: Furniture; plan: BathPlan; height: number }) {
  const [x0, x1] = [flush.W ? INSET.end : 0, flush.E ? INSET.end : 0];
  const [z0, z1] = [flush.N ? INSET.end : 0, flush.S ? INSET.end : 0];
  return <RBox args={[M(w - x0 - x1), M(height), M(d - z0 - z1)]} radius={0.001} position={[M(x0 - x1) / 2, -M(height) / 2 - 0.003, M(z0 - z1) / 2]} material={paintMat(SHELL_COLOR, 0.95)} castShadow={false} />;
}

/** 등을 댄 벽면의 가운데에 앞을 보게 놓음 */
function Placed({ spot: { wall, rect }, y = 0, children }: { spot: PlacedFixture; y?: number; children: (w: number, d: number) => ReactNode }) {
  const [cx, cy] = [rect.x + rect.w / 2, rect.y + rect.h / 2];
  const at: Record<Wall, [number, number, number]> = {
    N: [cx, rect.y, 0],
    S: [cx, rect.y + rect.h, Math.PI],
    W: [rect.x, cy, Math.PI / 2],
    E: [rect.x + rect.w, cy, -Math.PI / 2],
  };
  const [x, z, turn] = at[wall];
  const [w, d] = wall === 'N' || wall === 'S' ? [rect.w, rect.h] : [rect.h, rect.w];
  return (
    <group position={[M(x), y, M(z)]} rotation={[0, turn, 0]}>
      {children(M(w), M(d))}
    </group>
  );
}

/** 타일 바닥과 샤워 자리. 방 벽에 붙은 면은 그 벽까지 깔아, 벽이 잘려 보일 때 마루가 드러나지 않게 */
const TileFloor = memo(function TileFloor({ x0, x1, z0, z1, ix, iz, wet }: { x0: number; x1: number; z0: number; z1: number; /** 타일 온장이 시작하는 안쪽 모서리 */ ix: number; iz: number; wet: string }) {
  const floor = useMeterPlane(M(x1 - x0), M(z1 - z0), M(x0 - ix), M(iz - z1));
  const [sx, sy, sw, sh] = wet.split(',').map(Number);
  const zone = useMeterPlane(M(sw), M(sh), M(sx - ix), M(iz - sy - sh));
  const pick = useRef<Mesh>(null);
  useLayoutEffect(() => {
    pick.current?.layers.set(PICK_LAYER);
  });
  const lay = (x: number, z: number, y: number): { position: V3; rotation: V3 } => ({ position: [M(x), y, M(z)], rotation: [-Math.PI / 2, 0, 0] });
  return (
    <>
      <DecorLayer>
        <mesh geometry={floor} material={bathFloorMat()} {...lay((x0 + x1) / 2, (z0 + z1) / 2, FLOOR.tile)} receiveShadow />
        <mesh geometry={zone} material={bathFloorMat(true)} {...lay(sx + sw / 2, sy + sh / 2, FLOOR.wet)} receiveShadow />
      </DecorLayer>
      <mesh ref={pick} geometry={floor} {...lay((x0 + x1) / 2, (z0 + z1) / 2, FLOOR.tile)}>
        <meshBasicMaterial />
      </mesh>
    </>
  );
});

/** 방 벽이 잘려 보이지 않을 때 함께 숨는 부분. 안쪽 좌표는 화장실 중심 그대로 */
function WithWall({ wall, room, item, children }: { wall: Wall; room: Room; item: Furniture; children: ReactNode }) {
  const { position, rotationY } = wallTransform(wall, room);
  const [x, z] = toWorld(item.x, item.y, room);
  return (
    <group position={[-x, 0, -z]}>
      <WallSide position={position} rotationY={rotationY}>
        <group rotation={[0, -rotationY, 0]}>
          <group position={[x - position[0], 0, z - position[2]]}>{children}</group>
        </group>
      </WallSide>
    </group>
  );
}

export function Bathroom3D({ item, room }: { item: Furniture; room: Room }) {
  const openings = useLayoutStore(selectRoomOpenings);
  const inside = useLook() === 'inside';
  // 현관에 걸친 화장실은 낮은 바닥까지 내려옴
  const skirt = useLayoutStore((s) => (s.entryway ? entrywaySkirt(item, entrywayPlace(s.entryway, room, s.openings)) : 0));
  const { louver, pattern } = useBaseFinish();
  useEffect(() => disposeBathTiles, []);

  const plan = bathPlan(item, room, openings);
  const { low } = bathDoorSpan(item);
  const sides = useMemo(() => sidesOf(item, room, plan, openings), [item, room, plan, openings]);
  const free = sides.filter((s) => !s.flush);
  const flush = sides.filter((s) => s.flush);
  const doorSide = sides.find((s) => s.side === plan.door.side)!;
  const H = room.wallHeight;
  const { inner, basin, toilet, shower } = plan;
  const mirror = plan.bareMirror ? null : mirrorSpot(plan, plan.flush[basin.wall] && openings.some((o) => o.wall === basin.wall));
  const showerSpot = plan.bareShower ? null : shower;
  /** 벽에 거는 것: 그 벽이 잘려 보이지 않으면 함께 숨김 */
  const hung = (wall: Wall) => (
    <>
      {mirror?.wall === wall && <Placed spot={mirror}>{(w) => <MirrorCabinet w={w} height={M(H)} />}</Placed>}
      {showerSpot?.wall === wall && <Placed spot={showerSpot}>{() => <ShowerSet />}</Placed>}
    </>
  );
  const [x0, x1] = [plan.flush.W ? -item.x : inner.x, plan.flush.E ? room.width - item.x : inner.x + inner.w];
  const [z0, z1] = [plan.flush.N ? -item.y : inner.y, plan.flush.S ? room.depth - item.y : inner.y + inner.h];

  return (
    <>
      <Merged>
        {free.map((s) => (
          <At key={s.side} s={s}>
            <Shell s={s} height={H} />
            <Paper s={s} height={H} />
            {s === doorSide && <Door s={s} plan={plan} low={low} />}
          </At>
        ))}
        {free.map((s) => (
          <group key={s.side}>{hung(s.side)}</group>
        ))}
        <Placed spot={toilet}>{(w, d) => <Toilet w={w} d={d} />}</Placed>
        <Placed spot={basin}>{(w, d) => <Basin w={w} d={d} />}</Placed>
      </Merged>
      {louver &&
        free.map((s) => (
          <At key={s.side} s={s}>
            <Louvers length={s.length} height={H} holes={s.holes} material={louver} />
          </At>
        ))}
      {flush.map((s) => (
        <WithWall key={s.side} wall={s.side} room={room} item={item}>
          <Merged>
            <At s={s}>
              <Shell s={s} height={H} />
              {s === doorSide && <Door s={s} plan={plan} low={low} />}
            </At>
            {hung(s.side)}
          </Merged>
        </WithWall>
      ))}
      <TileFloor x0={x0} x1={x1} z0={z0} z1={z1} ix={inner.x} iz={inner.y + inner.h} wet={[shower.rect.x, shower.rect.y, shower.rect.w, shower.rect.h].join()} />
      <DecorLayer>
        <group position={[M(shower.rect.x + shower.rect.w / 2), FLOOR.wet, M(shower.rect.y + shower.rect.h / 2)]}>
          <Merged>
            <Drain />
          </Merged>
        </group>
        {doorSide.holes.length > 0 && (
          <At s={doorSide}>
            <Sill s={doorSide} />
          </At>
        )}
        {free.map((s) => (
          <At key={s.side} s={s}>
            <WallGlow length={s.length} height={H} holes={s.holes} lift={M(wallLift(pattern as WallPattern))} ends={s.corners} />
          </At>
        ))}
        <group visible={!inside}>
          <Merged>
            {free.map((s) => (
              <At key={s.side} s={s}>
                <Crown s={s} height={H} />
              </At>
            ))}
          </Merged>
        </group>
        {/* 커튼박스 홈처럼 천장이 들려 있는 자리까지 벽을 이어, 위로 틈이 보이지 않게 */}
        <group visible={inside}>
          <Merged>
            {free.map((s) => (
              <At key={s.side} s={s}>
                <RBox
                  args={[M(s.body[1] - s.body[0]), COVE_RISE + 0.01, M(s.t - INSET.face * 2)]}
                  radius={0.001}
                  position={[M(s.body[0] + s.body[1]) / 2, M(H) + COVE_RISE / 2 - 0.005, -M(s.t) / 2]}
                  material={paintMat(SHELL_COLOR, 0.95)}
                  castShadow={false}
                />
              </At>
            ))}
          </Merged>
        </group>
      </DecorLayer>
      {skirt > 0 && <Plinth item={item} plan={plan} height={skirt} />}
    </>
  );
}
