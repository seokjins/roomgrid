import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, MeshBasicMaterial, ShapeUtils, Vector2, type Mesh } from 'three';
import { isFloorDecor, isRoundType } from '../../data/furnitureCatalog';
import { cornerDeskParts, isRoundRug } from '../../lib/furnitureSize';
import { footprint, footprintSize } from '../../lib/geometry';
import { toZone, zoneOf } from '../../lib/veranda';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Room } from '../../types/layout';
import { M } from './coords';
import { DecorLayer, PICK_LAYER } from './parts';

/** 바닥에서 띄운 높이 (m) */
const Y = 0.016;
/** 가구 둘레에서 테두리까지의 틈 · 테두리 굵기 · 둘레를 감싸 올라가며 옅어지는 빛의 높이 (m) */
const GAP = 0.035;
const LINE = 0.022;
const GLOW = 0.2;
/** 화살표: 테두리에서 띄운 거리 · 길이 · 반폭 (m) */
const ARROW = { gap: 0.05, length: 0.1, half: 0.085 };
/** 벽까지 이만큼(cm) 남아 있어야 그쪽 화살표를 보여 줌 */
const ROOM_TO_MOVE = 5;
/** 바닥에서 잡을 수 있는 폭: 가구 둘레 바깥으로 (m) */
const REACH = 0.2;

const markMaterial = (color: string) => new MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
const SELECTED = markMaterial('#4f46e5');
const CONFLICT = markMaterial('#ef4444');

/** 실제로 차지하는 바닥 모양 (원형 가구는 원, ㄱ자 책상은 ㄱ자). 가구 중심 원점, 회전 반영, 단위 m */
function outline(item: Pick<Furniture, 'type' | 'w' | 'd' | 'h' | 'rotation'>, round: boolean): Vector2[] {
  const { w, d } = item;
  let points: [number, number][];
  if (round) points = Array.from({ length: 48 }, (_, i) => [(Math.cos((i / 24) * Math.PI) * w) / 2, (Math.sin((i / 24) * Math.PI) * w) / 2]);
  else if (item.type === 'cornerDesk') {
    const { main, side } = cornerDeskParts(w, d);
    const elbow = main.y + main.h;
    points = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [side.x, d / 2], [side.x, elbow], [-w / 2, elbow]];
  } else points = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  const turn = { 0: (x: number, y: number) => [x, y], 90: (x: number, y: number) => [-y, x], 180: (x: number, y: number) => [-x, -y], 270: (x: number, y: number) => [y, -x] }[item.rotation];
  return points.map(([x, y]) => {
    const [a, b] = turn(x, y);
    return new Vector2(M(a), M(b));
  });
}

/** 다각형을 바깥으로 m 만큼 넓힘 (모서리는 뾰족하게 이음) */
function grow(points: Vector2[], m: number): Vector2[] {
  const n = points.length;
  return points.map((p, i) => {
    const before = p.clone().sub(points[(i + n - 1) % n]).normalize();
    const after = points[(i + 1) % n].clone().sub(p).normalize();
    const [a, b] = [new Vector2(before.y, -before.x), new Vector2(after.y, -after.x)];
    return a.clone().add(b).multiplyScalar(m / (1 + a.dot(b))).add(p);
  });
}

type Arrows = readonly [left: boolean, right: boolean, back: boolean, front: boolean];
const NO_ARROWS: Arrows = [false, false, false, false];

/** 채움 + 테두리 + 옅은 빛 + 이동 화살표를 한 덩어리로 (투명도는 꼭짓점 색에) */
function buildMark(shape: Vector2[], fill: number, active: boolean, arrows: Arrows): BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const add = (x: number, y: number, z: number, a: number) => {
    position.push(x, y, z);
    color.push(1, 1, 1, a);
  };
  const inner = grow(shape, GAP);
  const outer = grow(shape, GAP + LINE);
  for (const t of ShapeUtils.triangulateShape(inner, [])) for (const i of t) add(inner[i].x, Y, inner[i].y, fill);
  inner.forEach((a, i) => {
    const j = (i + 1) % inner.length;
    const [b, c, d] = [inner[j], outer[j], outer[i]];
    for (const p of [a, b, c, a, c, d]) add(p.x, Y + 0.001, p.y, 0.95);
    if (!active) return;
    for (const [p, y, alpha] of [[d, 0, 0.42], [c, 0, 0.42], [c, GLOW, 0], [d, 0, 0.42], [c, GLOW, 0], [d, GLOW, 0]] as const) add(p.x, Y + y, p.y, alpha);
  });
  const xs = outer.map((p) => p.x);
  const zs = outer.map((p) => p.y);
  const sides = [[-1, 0, -Math.min(...xs)], [1, 0, Math.max(...xs)], [0, -1, -Math.min(...zs)], [0, 1, Math.max(...zs)]];
  sides.forEach(([dx, dz, reach], i) => {
    if (!arrows[i]) return;
    const base = reach + ARROW.gap;
    const at = (along: number, side: number) => add(dx * along - dz * side, Y + 0.001, dz * along + dx * side, 0.95);
    at(base, -ARROW.half);
    at(base, ARROW.half);
    at(base + ARROW.length, 0);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('color', new Float32BufferAttribute(color, 4));
  return g;
}

interface Props {
  item: Furniture;
  room: Room;
  selected: boolean;
  conflict: boolean;
  /** 끌어서 옮길 수 있는 화면인지 (쇼룸은 구경만) */
  movable: boolean;
}

/** 선택·충돌 표시. 충돌(다른 가구와 겹침·문 열림 반경 침범)이면 빨간색. 가구 회전과 상관없이 방 방향으로 놓임 */
export function SelectionMark({ item, room, selected, conflict, movable }: Props) {
  const { type, w, d, h, rotation } = item;
  const round = isRoundType(type) || (isFloorDecor(type) && isRoundRug(item));
  const zone = zoneOf(item, room, useLayoutStore((s) => s.veranda));
  const r = footprint(zone ? toZone(item, zone) : item);
  const { width, depth } = zone?.room ?? room;
  const arrows: Arrows =
    selected && movable && !item.locked
      ? [r.x > ROOM_TO_MOVE, width - r.x - r.w > ROOM_TO_MOVE, r.y > ROOM_TO_MOVE, depth - r.y - r.h > ROOM_TO_MOVE]
      : NO_ARROWS;
  const key = arrows.map(Number).join('');
  const geometry = useMemo(
    () => buildMark(outline({ type, w, d, h, rotation }, round), conflict ? 0.34 : 0.2, selected, [...key].map((c) => c === '1') as unknown as Arrows),
    [type, w, d, h, rotation, round, conflict, selected, key],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <DecorLayer>
      <mesh geometry={geometry} material={conflict ? CONFLICT : SELECTED} renderOrder={2} raycast={() => null} />
    </DecorLayer>
  );
}

/** 선택한 가구 둘레의 바닥에서도 잡아 끌 수 있게 하는 판정 면 (화면에는 안 그려짐) */
export function FloorHandle({ item }: { item: Furniture }) {
  const ref = useRef<Mesh>(null);
  useLayoutEffect(() => {
    ref.current?.layers.set(PICK_LAYER);
  });
  const { fw, fd } = footprintSize(item);
  return (
    <mesh ref={ref} position={[0, Y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[M(fw) + REACH * 2, M(fd) + REACH * 2]} />
      <meshBasicMaterial />
    </mesh>
  );
}

/** 처음 선택하는 순간 끊기지 않도록, 표시용 셰이더를 첫 화면과 함께 준비해 두는 보이지 않는 조각 */
export function MarkWarmup() {
  const geometry = useMemo(() => buildMark([new Vector2(0, 0), new Vector2(0.01, 0), new Vector2(0.01, 0.01)], 0, false, NO_ARROWS), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh visible={false} geometry={geometry} material={SELECTED} raycast={() => null} />;
}
