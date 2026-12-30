import { HALF_WALL_H, isStructure } from '../data/furnitureCatalog';
import type { Furniture, InnerDoor, InnerDoorSpot, InnerDoorType, Rect } from '../types/layout';

/**
 * 내부 벽의 방문·개구부 규칙 (순수 함수, 단위 cm).
 * 여기의 좌표는 모두 회전 전 내부 벽 기준: 벽 가운데가 원점, 길이 = x, 앞쪽 = +y. 방 좌표로 옮기는 일은 innerWalls 가 맡음
 */

/** 문을 낼 수 있는 가장 짧은 벽 · 문 양쪽에 남기는 벽 기둥 · 문 높이 (그 위는 인방) */
export const MIN_DOOR_WALL = 110;
export const DOOR_PILLAR = 15;
export const DOOR_HEAD = 205;

const TYPES: InnerDoorType[] = ['open', 'swing', 'slide'];
const SPOTS: InnerDoorSpot[] = ['left', 'center', 'right'];
const NEW_DOOR: InnerDoor = { type: 'open', width: 80, at: 'center' };

export const doorWidths = (type: InnerDoorType): number[] => (type === 'slide' ? [80, 90, 100, 120] : [80, 90]);

type WallSize = Pick<Furniture, 'w' | 'h'>;

/** 방문을 낼 수 있는 벽인지: 길이 110cm 이상, 반가벽이 아님 */
export const canHaveDoor = ({ w, h }: WallSize) => w >= MIN_DOOR_WALL && h > HALF_WALL_H;

/** 이 벽에 넣을 수 있는 가장 넓은 문 */
export const doorRoom = (w: number) => w - DOOR_PILLAR * 2;

/** 벽 크기에 맞춘 문. 폭이 넘치면 들어가는 폭으로 줄이고, 낼 수 없는 벽이면 undefined. 바꿀 것이 없으면 받은 것 그대로 */
export function fitDoor(door: InnerDoor | undefined, wall: WallSize): InnerDoor | undefined {
  if (!door || !canHaveDoor(wall)) return undefined;
  const widths = doorWidths(door.type).filter((v) => v <= doorRoom(wall.w));
  const width = widths.filter((v) => v <= door.width).pop() ?? widths[0];
  return width === door.width ? door : { ...door, width };
}

/** 저장본에서 읽은 값을 쓸 수 있는 문으로. 문이 없거나 모르는 종류면 undefined */
export function sanitizeDoor(v: unknown): InnerDoor | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const { type, width, at, hinge, side, closed, glass } = v as Record<string, unknown>;
  if (!TYPES.includes(type as InnerDoorType)) return undefined;
  const kind = type as InnerDoorType;
  return {
    type: kind,
    width: doorWidths(kind).includes(width as number) ? (width as number) : NEW_DOOR.width,
    at: SPOTS.includes(at as InnerDoorSpot) ? (at as InnerDoorSpot) : NEW_DOOR.at,
    // 종류에 맞지 않는 값은 남기지 않아, 같은 문이면 저장되는 모양도 언제나 같음
    ...(kind !== 'open' && hinge === 'right' && { hinge }),
    ...(kind === 'swing' && side === 'back' && { side }),
    ...(kind !== 'open' && closed === true && { closed }),
    ...(kind === 'slide' && glass === 'clear' && { glass }),
  };
}

/** 편집: 지금 문(없으면 기본 문)에 바꿀 값만 얹음. undefined 를 주면 기본값으로 */
export const patchDoor = (door: InnerDoor | undefined, patch: Partial<InnerDoor>): InnerDoor => sanitizeDoor({ ...(door ?? NEW_DOOR), ...patch })!;

export const sameDoor = (a?: InnerDoor, b?: InnerDoor) =>
  a === b || (!!a && !!b && a.type === b.type && a.width === b.width && a.at === b.at && a.hinge === b.hinge && a.side === b.side && a.closed === b.closed && a.glass === b.glass);

export interface DoorSpan {
  door: InnerDoor;
  /** 통로가 시작하고 끝나는 x · 통로 높이 */
  from: number;
  to: number;
  head: number;
}

/** 내부 벽에 뚫린 통로. 막힌 벽이나 다른 가구면 null */
export function doorSpan(f: Pick<Furniture, 'type' | 'w' | 'h' | 'door'>): DoorSpan | null {
  const door = isStructure(f.type) ? fitDoor(f.door, f) : undefined;
  if (!door) return null;
  const free = doorRoom(f.w) - door.width;
  const from = -f.w / 2 + DOOR_PILLAR + { left: 0, center: free / 2, right: free }[door.at];
  // 천장에 닿지 않는 파티션은 위가 트여 있어 인방이 없음
  return { door, from, to: from + door.width, head: Math.min(DOOR_HEAD, f.h) };
}

/** 통로 양옆에 남은 벽 두 쪽의 바닥 자리 */
export const doorPillars = (f: Pick<Furniture, 'w' | 'd'>, { from, to }: DoorSpan): Rect[] => [
  { x: -f.w / 2, y: -f.d / 2, w: from + f.w / 2, h: f.d },
  { x: to, y: -f.d / 2, w: f.w / 2 - to, h: f.d },
];

/** 슬라이딩 중문의 문짝 수: 1m 부터는 3연동 */
export const slidePanels = (width: number) => (width >= 100 ? 3 : 2);
