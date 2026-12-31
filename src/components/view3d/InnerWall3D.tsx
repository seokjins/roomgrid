import { useMemo } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import type { WallPattern } from '../../data/interiorCatalog';
import { COVE_RISE } from '../../lib/ceiling';
import { skirtingColor, toneColor } from '../../lib/colors';
import { entrywayPlace, entrywaySkirt } from '../../lib/entryway';
import { wallMode } from '../../lib/furnitureSize';
import { doorSpan, type DoorSpan } from '../../lib/innerDoor';
import { CASING, wallLift } from '../../lib/wallRelief';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Room } from '../../types/layout';
import { M } from './coords';
import { OpenFrame, SlideDoor, SlideGlass, SwingDoor } from './InnerDoor3D';
import { useLook } from './look';
import { SHELL_COLOR, boardMat, gapMat, paintMat, shellMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, type V3 } from './parts';
import { Baseboard, Panel, useBaseFinish, useTintMat, wallPanels } from './RoomShell';
import { useMeterPlane } from './soft';
import type { Hole } from './wallMarks';
import { Louvers, Wainscot } from './WallRelief';

/**
 * 방 안에 세우는 내부 벽 (중심 바닥 원점, 길이 = x, 두께 = z).
 * 마감을 따로 고르지 않으면 지금 방 벽지와 같은 재질을 그대로 나눠 써, 바깥벽과 이어져 보인다.
 */

const WHITE = FURNITURE_CATALOG.innerWall.color;
const WOOD = FURNITURE_CATALOG.innerWall.accent;
/** 천장까지 닿지 않는 벽의 윗면을 덮는 두겁 두께 (m) */
const CAP = 0.022;

/** 벽의 네 면: [면 이름, 가운데 자리, 돌린 각도, 길이] (m). 각 면의 로컬 +z 가 바깥 */
type Face = [string, V3, number, number];
const sidesOf = (w: number, d: number): Face[] => [
  ['front', [-w / 2, 0, d / 2], 0, w],
  ['back', [w / 2, 0, -d / 2], Math.PI, w],
  ['right', [w / 2, 0, d / 2], Math.PI / 2, d],
  ['left', [-w / 2, 0, -d / 2], -Math.PI / 2, d],
];
/** 통로 안쪽에서 보이는 벽 단면 두 면 */
const revealOf = (from: number, to: number, d: number): Face[] => [
  ['from', [from, 0, d / 2], Math.PI / 2, d],
  ['to', [to, 0, -d / 2], -Math.PI / 2, d],
];

interface BodyProps {
  w: number;
  d: number;
  h: number;
  full: boolean;
  /** 방문·개구부. 막힌 벽이면 null */
  span: DoorSpan | null;
}

interface Box {
  /** 가운데 자리 · 길이 (x) */
  x: number;
  w: number;
  /** 아래·위 */
  y0: number;
  y1: number;
}

/** 벽체를 이루는 상자: 막힌 벽은 하나, 통로가 있으면 왼쪽 벽 · 오른쪽 벽 · 문 위 인방 (파티션은 인방 없음) */
function boxesOf(w: number, top: number, span: DoorSpan | null): Box[] {
  if (!span) return [{ x: 0, w, y0: 0, y1: top }];
  const [a, b, head] = [M(span.from), M(span.to), M(span.head)];
  return [
    { x: (a - w / 2) / 2, w: a + w / 2, y0: 0, y1: top },
    { x: (b + w / 2) / 2, w: w / 2 - b, y0: 0, y1: top },
    ...(head < top ? [{ x: (a + b) / 2, w: b - a, y0: head, y1: top }] : []),
  ];
}

/** 바닥에 닿는 벽 조각마다 하나씩 덮는 두겁 */
const Caps = ({ boxes, h, d, over, material }: { boxes: Box[]; h: number; d: number; over: number; material: Parameters<typeof RBox>[0]['material'] }) => (
  <>
    {boxes.map((b) => b.y0 === 0 && <RBox key={b.x} args={[b.w + over, CAP, d + over]} radius={0.004} position={[b.x, h - CAP / 2, 0]} material={material} />)}
  </>
);

/** 방문이 있는 벽은 조각끼리 이어진 자리에 모따기 금이 보이지 않게 모서리를 거의 다듬지 않음 */
const edge = (span: DoorSpan | null, radius: number) => (span ? 0.0004 : radius);

/** 통로 가장자리를 벽 마감 그대로 두는 개구부인지 (문틀이 있으면 아님) */
const bare = (span: DoorSpan | null, relief = false) => span?.door.type === 'open' && !relief;

function PaperedWall({ w, d, h, full, span }: BodyProps) {
  const finish = useBaseFinish();
  const { material, color, louver } = finish;
  const pattern = finish.pattern as WallPattern;
  const skirting = useTintMat(skirtingColor(color), 0.5);
  const body = shellMat();
  const top = full ? h : h - CAP;
  const relief = M(wallLift(pattern));
  const open = bare(span, relief > 0);
  const boxes = boxesOf(w, top, span);
  const length = w * 100;
  /** 면마다 뚫린 자리 (cm). 뒷면은 좌우가 뒤집힘 */
  const holesOf = (key: string): Hole[] => {
    if (!span || (key !== 'front' && key !== 'back')) return [];
    const [a, b] = [span.from + length / 2, span.to + length / 2];
    return [key === 'front' ? { u0: a, u1: b, v0: 0, v1: span.head } : { u0: length - b, u1: length - a, v0: 0, v1: span.head }];
  };
  const faces: Face[] = [...sidesOf(w, d), ...(open && span ? revealOf(M(span.from), M(span.to), d) : [])];
  const inner = (key: string) => key === 'from' || key === 'to';
  /** 걸레받이는 통로에서 끊김: 문틀이 있으면 그 앞까지, 없으면 모서리를 돌아 안쪽 면으로 이어짐 */
  const skirts = (key: string, len: number): [number, number][] => {
    const [hole] = holesOf(key);
    const turn = open ? 1.2 : -CASING.width;
    return hole ? [[-1.2, hole.u0 + turn], [hole.u1 - turn, len + 1.2]] : [[-1.2, len + 1.2]];
  };
  return (
    <>
      <Merged>
        {/* 벽지보다 2mm 안쪽. 통로 위 조각은 양옆 조각 속까지 이어, 위에서 볼 때 이음매가 벌어져 보이지 않게 */}
        {boxes.map((b) => (
          <RBox key={`${b.x}${b.y0}`} args={[b.w + (b.y0 > 0 ? 0.008 : -0.004), b.y1 - b.y0, d - 0.004]} radius={0.001} position={[b.x, (b.y0 + b.y1) / 2, 0]} material={body} />
        ))}
        {faces.map(([key, position, turn, len]) => (
          <group key={key} position={position} rotation={[0, turn, 0]}>
            {wallPanels(len * 100, (inner(key) && span ? Math.min(M(span.head), top) : top) * 100, holesOf(key)).map((p) => (
              <Panel key={`${p.u0},${p.v0}`} {...p} finish={finish} />
            ))}
            {skirts(key, len * 100).map(([from, to]) => (
              <Baseboard key={from} from={from} to={to} material={skirting} />
            ))}
            {pattern === 'wainscot' && len === w && <Wainscot length={len * 100} height={top * 100} holes={holesOf(key)} material={material} />}
          </group>
        ))}
        {open && span && M(span.head) < top && <Soffit span={span} d={d} material={material} />}
        {!full && <Caps boxes={boxes} h={h} d={d} over={0.012 + relief * 2} material={paintMat('#f6f4ef', 0.45)} />}
        {span && <DoorSet span={span} d={d} lintel={M(span.head) < top} framed={relief > 0} />}
      </Merged>
      {louver &&
        sidesOf(w, d).map(([key, position, turn, len]) => (
          <group key={key} position={position} rotation={[0, turn, 0]}>
            <Louvers length={len * 100} height={top * 100} holes={holesOf(key)} material={louver} />
          </group>
        ))}
    </>
  );
}

/** 개구부 위쪽 벽의 아랫면 */
function Soffit({ span, d, material }: { span: DoorSpan; d: number; material: Parameters<typeof RBox>[0]['material'] }) {
  const geometry = useMeterPlane(M(span.to - span.from), d);
  return <mesh geometry={geometry} material={material} position={[M(span.from + span.to) / 2, M(span.head), 0]} rotation={[Math.PI / 2, 0, 0]} receiveShadow />;
}

/** 문틀과 문짝. framed = 문짝 없는 개구부에도 얇은 문틀이 필요한 마감 (루버·몰딩) */
function DoorSet({ framed = false, ...door }: { span: DoorSpan; d: number; lintel: boolean; framed?: boolean }) {
  const { type } = door.span.door;
  if (type === 'swing') return <SwingDoor {...door} />;
  if (type === 'slide') return <SlideDoor {...door} />;
  return framed ? <OpenFrame {...door} /> : null;
}

function WhiteWall({ w, d, h, full, span }: BodyProps) {
  const paint = paintMat(WHITE, 0.85);
  const trim = paintMat(toneColor(WHITE, -0.05), 0.5);
  const top = full ? h : h - CAP;
  const boxes = boxesOf(w, top, span);
  // 문틀이 있으면 걸레받이가 문틀 앞에서 끝남
  const lap = span && !bare(span) ? M(CASING.width) : -0.01;
  return (
    <Merged>
      {boxes.map((b) => (
        <RBox key={`${b.x}${b.y0}`} args={[b.w, b.y1 - b.y0, d]} radius={edge(span, 0.002)} position={[b.x, (b.y0 + b.y1) / 2, 0]} material={paint} />
      ))}
      {boxes.map((b) => {
        if (b.y0 > 0) return null;
        // 바깥 끝은 1cm 나오고, 통로 쪽 끝은 lap 만큼 물러남
        const inward = span ? lap : -0.01;
        const [l, r] = b.x <= 0 ? [-0.01, inward] : [inward, -0.01];
        return <RBox key={`s${b.x}`} args={[b.w - l - r, 0.06, d + 0.02]} radius={0.003} position={[b.x + (l - r) / 2, 0.03, 0]} material={trim} castShadow={false} />;
      })}
      {!full && <Caps boxes={boxes} h={h} d={d} over={0.012} material={trim} />}
      {span && <DoorSet span={span} d={d} lintel={M(span.head) < top} />}
    </Merged>
  );
}

/** 세로 우드 패널을 이어 붙인 벽: 패널 사이에 가는 줄눈 */
function WoodWall({ w, d, h, full, span }: BodyProps) {
  const wood = boardMat(WOOD);
  const top = full ? h : h - CAP;
  const count = Math.max(2, Math.round(w / 0.3));
  const plank = w / count;
  const skin = 0.012;
  const boxes = boxesOf(w, top, span);
  /** 앞뒤 면의 패널. 통로에 걸친 패널은 가장자리에서 갈라져, 통로 위로는 인방 높이만 남음 */
  const planks = Array.from({ length: count }, (_, i) => {
    const [l, r] = [-w / 2 + plank * i, -w / 2 + plank * (i + 1)];
    if (!span) return [{ i, l, r, y0: 0 }];
    return boxes.flatMap((b) => {
      const [from, to] = [Math.max(l, b.x - b.w / 2), Math.min(r, b.x + b.w / 2)];
      return to - from > 0.006 ? [{ i, l: from, r: to, y0: b.y0 }] : [];
    });
  }).flat();
  return (
    <Merged>
      {boxes.map((b) => (
        <RBox key={`${b.x}${b.y0}`} args={[b.w - 0.006, b.y1 - b.y0 - 0.002, d - skin * 2]} radius={0.001} position={[b.x, (b.y0 + b.y1) / 2, 0]} material={gapMat()} />
      ))}
      {[1, -1].flatMap((side) =>
        planks.map(({ i, l, r, y0 }) => (
          // 눕혀 만든 판을 세워 나뭇결이 위아래로 흐르게. 옆 판과 같은 무늬가 반복되지 않게 번갈아 뒤집음
          <RBox
            key={`${side}${i},${l}`}
            args={[top - y0, r - l - 0.004, skin]}
            radius={0.0015}
            position={[(l + r) / 2, (y0 + top) / 2, side * (d / 2 - skin / 2)]}
            rotation={[(i + (side > 0 ? 0 : 1)) % 4 < 2 ? 0 : Math.PI, 0, (i % 2 ? 1 : -1) * (Math.PI / 2)]}
            material={wood}
          />
        )),
      )}
      {[1, -1].map((side) => (
        <RBox key={side} args={[top, d - skin * 2, 0.008]} radius={0.0015} position={[side * (w / 2 - 0.004), top / 2, 0]} rotation={[0, Math.PI / 2, Math.PI / 2]} material={wood} />
      ))}
      {span && bare(span) && (
        <>
          {[M(span.from) - 0.004, M(span.to) + 0.004].map((x) => (
            <RBox key={x} args={[Math.min(M(span.head), top), d - skin * 2, 0.008]} radius={0.0015} position={[x, Math.min(M(span.head), top) / 2, 0]} rotation={[0, Math.PI / 2, Math.PI / 2]} material={wood} />
          ))}
          {M(span.head) < top && <RBox args={[M(span.to - span.from), 0.008, d - skin * 2]} radius={0.0015} position={[M(span.from + span.to) / 2, M(span.head) + 0.004, 0]} material={wood} />}
        </>
      )}
      {full ? (
        // 위에서 내려다볼 때 보이는 단면은 바깥벽과 같은 색
        <RBox args={[w, 0.004, d]} radius={0.001} position={[0, h - 0.001, 0]} material={paintMat(SHELL_COLOR, 0.95)} castShadow={false} />
      ) : (
        <Caps boxes={boxes} h={h} d={d} over={0.012} material={wood} />
      )}
      {span && <DoorSet span={span} d={d} lintel={M(span.head) < top} />}
    </Merged>
  );
}

export function InnerWall3D({ item, room }: { item: Furniture; room: Room }) {
  // 현관에 걸친 벽은 낮은 바닥까지 내려옴 (방바닥에 묻힌 부분은 보이지 않음)
  const skirt = useLayoutStore((s) => (s.entryway ? entrywaySkirt(item, entrywayPlace(s.entryway, room, s.openings)) : 0));
  const inside = useLook() === 'inside';
  const size = useMemo(() => ({ w: M(item.w), d: M(item.d), h: M(item.h), full: wallMode(item.h) === 'full', span: doorSpan({ type: item.type, w: item.w, h: item.h, door: item.door }) }), [item.type, item.w, item.d, item.h, item.door]);
  const { w, d, h, full, span } = size;
  const Body = item.finish === 'wood' ? WoodWall : item.finish === 'white' ? WhiteWall : PaperedWall;
  return (
    <>
      <Body {...size} />
      {span?.door.type === 'slide' && <SlideGlass span={span} d={d} />}
      {skirt > 0 && <RBox args={[w, M(skirt), d]} radius={0.001} position={[0, -M(skirt) / 2 - (span ? 0.002 : 0), 0]} material={paintMat(item.finish === 'wood' ? WOOD : SHELL_COLOR, 0.9)} castShadow={false} />}
      {/* 커튼박스 홈·마이너스 몰딩처럼 천장이 들려 있는 자리까지 벽을 이어, 위로 틈이 보이지 않게 */}
      {full && (
        <group visible={inside}>
          <DecorLayer>
            <RBox args={[w, COVE_RISE, d]} radius={0.001} position={[0, h + COVE_RISE / 2, 0]} material={paintMat(item.finish === 'wood' ? WOOD : SHELL_COLOR, 0.9)} castShadow={false} />
          </DecorLayer>
        </group>
      )}
    </>
  );
}
