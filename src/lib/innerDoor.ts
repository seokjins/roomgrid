import { HALF_WALL_H, isStructure } from '../data/furnitureCatalog';
import type { Furniture, InnerDoor, InnerDoorSpot, InnerDoorType, Rect } from '../types/layout';

/**
 * 내부 벽의 방문·개구부 규칙 (순수 함수, 단위 cm).
 * 여기의 좌표는 모두 회전 전 내부 벽 기준: 벽 가운데가 원점, 길이 = x, 앞쪽 = +y. 방 좌표로 옮기는 일은 innerWalls 가 맡음
 */

/** 문 양쪽에 적어도 남기는 벽 기둥 · 문 높이 (그 위는 인방) */
export const DOOR_PILLAR = 10;
export const DOOR_HEAD = 205;
/** 벽 끝에 붙인 문도 자리가 넉넉하면 이만큼은 남김 (너비가 고정이던 때 저장한 방의 문 자리와 같음) */
const ROOMY_PILLAR = 15;

const TYPES: InnerDoorType[] = ['open', 'swing', 'slide'];
const SPOTS: InnerDoorSpot[] = ['left', 'center', 'right'];
const NEW_DOOR: InnerDoor = { type: 'open', width: 80, at: 'center' };

/** 빠르게 고르는 너비 */
export const DOOR_PRESETS = [80, 90, 120, 150, 180] as const;
const MIN_WIDTH: Record<InnerDoorType, number> = { open: 60, swing: 60, slide: 80 };
/** 여닫이는 문짝이 너무 커지지 않는 데까지만 */
const MAX_WIDTH: Record<InnerDoorType, number> = { open: Infinity, swing: 180, slide: Infinity };

/** 이 길이의 벽에 낼 수 있는 문 너비. 벽이 짧으면 max 가 min 보다 작음 */
export const doorRange = (type: InnerDoorType, wallW: number) => ({ min: MIN_WIDTH[type], max: Math.min(wallW - DOOR_PILLAR * 2, MAX_WIDTH[type]) });

/** 이 종류의 문을 낼 수 있는 가장 짧은 벽 */
export const minDoorWall = (type: InnerDoorType) => MIN_WIDTH[type] + DOOR_PILLAR * 2;

type WallSize = Pick<Furniture, 'w' | 'h'>;

/** 방문을 낼 수 있는 벽인지: 가장 좁은 문과 양쪽 기둥이 들어가는 길이, 반가벽이 아님 */
export const canHaveDoor = ({ w, h }: WallSize, type: InnerDoorType = 'open') => w >= minDoorWall(type) && h > HALF_WALL_H;

/** 문을 왼쪽 끝에 붙였을 때 남기는 기둥, 거기서 오른쪽 끝까지 옮길 수 있는 거리 */
function doorSlack(wallW: number, width: number) {
  const pillar = Math.min(ROOMY_PILLAR, (wallW - width) / 2);
  return { pillar, free: wallW - width - pillar * 2 };
}

/** 문을 좌우로 옮길 자리가 있는지 */
export const canShiftDoor = (wallW: number, width: number) => doorSlack(wallW, width).free >= 1;

/** 벽 크기에 맞춘 문. 너비가 넘치면 들어가는 너비로 줄이고, 낼 수 없는 벽이면 undefined. 바꿀 것이 없으면 받은 것 그대로 */
export function fitDoor(door: InnerDoor | undefined, wall: WallSize): InnerDoor | undefined {
  if (!door || !canHaveDoor(wall, door.type)) return undefined;
  const { min, max } = doorRange(door.type, wall.w);
  const width = Math.min(Math.max(door.width, min), max);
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
    // 벽보다 넓은 값은 벽 길이를 아는 fitDoor 가 줄임
    width: typeof width === 'number' && Number.isFinite(width) ? Math.min(Math.max(Math.round(width), MIN_WIDTH[kind]), MAX_WIDTH[kind]) : NEW_DOOR.width,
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
  const { pillar, free } = doorSlack(f.w, door.width);
  const from = -f.w / 2 + pillar + { left: 0, center: free / 2, right: free }[door.at];
  // 천장에 닿지 않는 파티션은 위가 트여 있어 인방이 없음
  return { door, from, to: from + door.width, head: Math.min(DOOR_HEAD, f.h) };
}

/** 통로 양옆에 남은 벽 두 쪽의 바닥 자리 */
export const doorPillars = (f: Pick<Furniture, 'w' | 'd'>, { from, to }: DoorSpan): Rect[] => [
  { x: -f.w / 2, y: -f.d / 2, w: from + f.w / 2, h: f.d },
  { x: to, y: -f.d / 2, w: f.w / 2 - to, h: f.d },
];

/** 슬라이딩 중문의 문짝 수: 2짝 · 150cm 부터 3연동 · 220cm 부터 4짝 */
export const slidePanels = (width: number) => (width >= 220 ? 4 : width >= 150 ? 3 : 2);

/** 여닫이 방문이 좌우 두 짝(양개문)으로 나뉘는지 */
export const isDoubleDoor = ({ type, width }: Pick<InnerDoor, 'type' | 'width'>) => type === 'swing' && width >= 110;

/** 여닫이 문짝마다 경첩 쪽 끝과 손잡이 쪽 끝의 x. 양개문은 양 끝에 경첩이 있고 가운데서 만남 */
export function swingLeaves({ door, from, to }: DoorSpan): { hinge: number; tip: number }[] {
  if (door.type !== 'swing') return [];
  const mid = (from + to) / 2;
  if (isDoubleDoor(door)) return [{ hinge: from, tip: mid }, { hinge: to, tip: mid }];
  return [door.hinge === 'right' ? { hinge: to, tip: from } : { hinge: from, tip: to }];
}
