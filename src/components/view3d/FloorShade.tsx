import { useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { isBuilt, isFloorDecor, isRoundType, isTabletop, isWallMounted } from '../../data/furnitureCatalog';
import { getFloor } from '../../data/interiorCatalog';
import { pickRugRect } from '../../lib/decor';
import { placeRect } from '../../lib/footprints';
import { cornerDeskParts } from '../../lib/furnitureSize';
import { footprint, rectsOverlap } from '../../lib/geometry';
import { roomItems, zoneOf } from '../../lib/veranda';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, FurnitureType, Point, Rect, Room } from '../../types/layout';
import { M } from './coords';
import { useSharedGeometry } from './geometryPool';
import { shadeMat } from './materials';
import { DECOR_LAYER } from './parts';

/**
 * 가구가 바닥에 닿는 자리의 접촉 그림자.
 * 둥글게 옅어지는 그늘 그림 한 장(softSpotTexture)을 모든 가구가 나눠 쓰고, 판은 꼭짓점 16개뿐이라 가구가 많아도 가볍다.
 * 벽걸이 가전·가구 위 소품·러그와 방의 구조(내부 벽·화장실·현관·베란다)에는 깔지 않는다.
 */

/** 바닥에서 띄운 높이 (m). 러그 위에 놓인 가구는 러그 윗면(최대 0.0095)보다 위로 */
const LIFT = 0.002;
const ON_RUG = 0.0105;

/** 그늘이 가구 바깥으로 번지는 폭 (m) */
const SPREAD = 0.09;

/** 바닥까지 막힌 가구 · 둥근 받침 · 다리로 서서 아래가 트인 가구의 그늘 진하기 */
const DEPTH = { solid: 0.24, round: 0.22, legs: 0.16 };

/** 다리로 서서 아래가 트인 가구 */
const LEGGED: readonly FurnitureType[] = ['desk', 'cornerDesk', 'chair', 'diningChair', 'roundStool', 'squareStool', 'trolley', 'hanger', 'cafeTable', 'floorTable', 'diningTable', 'vanity', 'mirror', 'dryingRack'];

interface Foot {
  /** 가구 가운데에서 본 자리와 크기 (cm) */
  rect: Rect;
  opacity: number;
  round: boolean;
}

/** 가구가 바닥에 그늘을 드리우는 자리. 화분·스탠드는 잎이나 갓이 아니라 받침 크기로 */
function feet({ type, w, d }: Pick<Furniture, 'type' | 'w' | 'd'>): Foot[] {
  const at = (kw: number, kd = kw): Rect => ({ x: (-w * kw) / 2, y: (-d * kd) / 2, w: w * kw, h: d * kd });
  if (type === 'cornerDesk') return Object.values(cornerDeskParts(w, d)).map((rect) => ({ rect, opacity: DEPTH.legs, round: false }));
  if (type === 'plant') return [{ rect: at(0.56), opacity: DEPTH.round, round: true }];
  if (type === 'floorLamp') return [{ rect: at(0.8), opacity: DEPTH.round, round: true }];
  if (type === 'mobileTv') return [{ rect: { x: -20, y: -20, w: 40, h: 40 }, opacity: DEPTH.round, round: true }];
  if (type === 'beanbag') return [{ rect: at(0.9), opacity: DEPTH.solid, round: true }];
  const legs = LEGGED.includes(type);
  return [{ rect: at(1), opacity: legs ? DEPTH.legs : DEPTH.solid, round: isRoundType(type) }];
}

/** 변마다 그늘이 번질 수 있는 폭 (m): 왼쪽 · 오른쪽 · 뒤 · 앞 */
type Sides = readonly [number, number, number, number];

/**
 * 그늘 그림 한 장을 아홉 칸으로 나눠 붙인 판 (바닥에 눕힘, 앞 = +z).
 * 가운데는 고르게 짙고 가장자리에서만 옅어지므로, 가구가 길어져도 번지는 폭은 늘 같다.
 */
function shadeGeometry(w: number, d: number, round: boolean, [left, right, back, front]: Sides): BufferGeometry {
  // 가장자리에서 안쪽으로 옅어지기 시작하는 자리. 둥근 받침은 한가운데부터
  const fade = (len: number) => (round ? len / 2 : Math.min(0.1, len * 0.35));
  const [fx, fz] = [fade(w), fade(d)];
  const line = (len: number, f: number, lo: number, hi: number) => [
    [-len / 2 - lo, 0.5 - (0.5 * (f + lo)) / (f + SPREAD)],
    [-len / 2 + f, 0.5],
    [len / 2 - f, 0.5],
    [len / 2 + hi, 0.5 + (0.5 * (f + hi)) / (f + SPREAD)],
  ];
  const xs = line(w, fx, left, right);
  const zs = line(d, fz, back, front);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(zs.flatMap(([z]) => xs.flatMap(([x]) => [x, 0, z])), 3));
  g.setAttribute('uv', new Float32BufferAttribute(zs.flatMap(([, v]) => xs.flatMap(([, u]) => [u, v])), 2));
  g.setIndex([0, 1, 2].flatMap((j) => [0, 1, 2].flatMap((i) => [j * 4 + i, j * 4 + i + 4, j * 4 + i + 5, j * 4 + i, j * 4 + i + 5, j * 4 + i + 1])));
  return g;
}

/** 접지 그림자를 구울 때 그 안에 찍히지 않고 클릭도 받지 않는 장식 (DECOR_LAYER) */
function Shade({ foot: { rect, opacity, round }, sides, y }: { foot: Foot; sides: Sides; y: number }) {
  const [w, d] = [M(rect.w), M(rect.h)];
  const geometry = useSharedGeometry(`shade|${w}|${d}|${round}|${sides.join()}`, () => shadeGeometry(w, d, round, sides));
  return <mesh geometry={geometry} material={shadeMat(opacity)} position={[M(rect.x + rect.w / 2), y, M(rect.y + rect.h / 2)]} layers={DECOR_LAYER} raycast={() => null} />;
}

/** 이 가구가 러그(직접 놓은 것, 책상 아래에 저절로 깔린 것) 위에 걸쳐 있는지 */
function onRug(item: Furniture, furniture: Furniture[], room: Room, carpet: boolean): boolean {
  const mine = footprint(item);
  const rugs = furniture.filter((f) => isFloorDecor(f.type));
  if (rugs.length || carpet) return rugs.some((f) => rectsOverlap(footprint(f), mine));
  const auto = pickRugRect(room, roomItems(furniture, room));
  return auto !== null && rectsOverlap(auto, mine);
}

/** at = 가구를 세운 자리 (방 좌표 cm). 판은 벽에 닿으면 거기서 끊겨 벽 밖으로 새지 않음 */
export function FloorShade({ item, room, at }: { item: Furniture; room: Room; at: Point }) {
  const { type, w, d, rotation } = item;
  const plain = !isWallMounted(type) && !isTabletop(type) && !isFloorDecor(type) && !isBuilt(type);
  const lifted = useLayoutStore((s) => plain && onRug(item, s.furniture, room, getFloor(s.interior.floorId).pattern === 'carpet'));
  const veranda = useLayoutStore((s) => s.veranda);
  const parts = useMemo(() => (plain ? feet({ type, w, d }) : []), [plain, type, w, d]);
  if (!parts.length) return null;

  // 가구가 선 바닥 (방 안 또는 베란다)
  const zone = zoneOf(item, room, veranda) ?? { x: 0, y: 0, room };
  return parts.map((foot, i) => {
    const r = placeRect(foot.rect, { ...item, ...at });
    // 그 바닥의 북·동·남·서쪽 끝까지 남은 거리를 가구에서 본 뒤·오른쪽·앞·왼쪽으로 바꿔 읽음
    const left = [r.y - zone.y, zone.x + zone.room.width - r.x - r.w, zone.y + zone.room.depth - r.y - r.h, r.x - zone.x];
    // 비스듬하면 어느 면도 벽과 나란하지 않으므로, 가장 가까운 벽까지의 거리로 네 면을 똑같이 줄임
    const side = (k: number) => Math.max(0, Math.min(SPREAD, Math.round(rotation % 90 === 0 ? left[(k + rotation / 90) % 4] : Math.min(...left)) / 100));
    return <Shade key={i} foot={foot} sides={[side(3), side(1), side(0), side(2)]} y={lifted ? ON_RUG : LIFT} />;
  });
}
