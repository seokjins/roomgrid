import { createContext, useContext } from 'react';
import { createStore, useStore, type StateCreator, type StoreApi } from 'zustand';
import { DEFAULT_INTERIOR, normalizeInterior } from '../data/interiorCatalog';
import { DEFAULT_OPENINGS, DEFAULT_ROOM, createMockFurniture } from '../data/mockLayout';
import { canTilt, isBathroom, isStructure, isTabletop, isWallMounted } from '../data/furnitureCatalog';
import { defaultSize, fitTurned, normalizeSize, resizedPosition, type FurnitureSize } from '../lib/furnitureSize';
import { BATHROOM_ID, bathDoorOf, bathroomOf, openSides, packBathroom, sameBathDoor, sanitizeBathDoor, sanitizeBathroom, settleDoor, snapBathroom, turnBathroom } from '../lib/bathroom';
import { bathroomSpot } from '../lib/bathroomSpot';
import { dividerSpot, freeSpot } from '../lib/freeSpot';
import { fitsRoom, isTilted, normalizeAngle, placeFurniture } from '../lib/geometry';
import { normalizeColor } from '../lib/colors';
import { canHaveDoor, patchDoor, sameDoor } from '../lib/innerDoor';
import { easiestSwing } from '../lib/innerWalls';
import { nudgeMove, snapMove } from '../lib/planGuides';
import { fitLayout, normalizeRoom } from '../lib/roomSize';
import { MAX_FURNITURE, lampFields, packFurniture, sanitizeFurniture } from '../lib/snapshot';
import { MAX_HOUR, MIN_HOUR } from '../lib/sun';
import { isTable, withoutRiders } from '../lib/footprints';
import { copySpot } from '../lib/copySpot';
import { carryRiders, keepInside, tabletopSpot } from '../lib/tabletop';
import { FRAME_DEFAULT, clampFrame, findFrameSpot, frameOpeningOverlaps, placeFrame, resizedFrameOffset, sanitizeFrames, type FramePatch } from '../lib/wallFrames';
import { findUnitSpot, moveOnWall, rehang, turnToNextWall, wallSpot } from '../lib/wallUnits';
import { beyond, canAttach, fitDoor, sameVeranda, carryItems, fromZone, inVeranda, newVeranda, roomItems, roomOpenings, sanitizeVeranda, clampDepth, seatOut, seatsOut, toZone, VERANDA_ID, verandaSpot, zoneAt, zoneOf } from '../lib/veranda';
import { ENTRYWAY_ID, entrywayPlace, newEntryway, sanitizeEntryway } from '../lib/entryway';
import { MAX_OPENINGS, clampOpeningSize, defaultOpening, placeOpening, resizedOffset, widthRange } from '../lib/openings';
import { dressWindows } from '../lib/dressing';
import { findOpeningSpot } from '../lib/openingSpot';
import type {
  BathDoor,
  DoorHinge,
  DoorSwingDir,
  Facing,
  Furniture,
  FurnitureType,
  InnerDoor,
  InteriorSettings,
  LayoutSnapshot,
  Opening,
  PlantStyle,
  Point,
  Room,
  Rotation,
  Entryway,
  Veranda,
  VerandaFloor,
  Wall,
  WallFinish,
  WallFrame,
  WindowDressing,
} from '../types/layout';

export type OpeningPatch = Partial<{
  width: number;
  height: number;
  sillHeight: number;
  hinge: DoorHinge;
  swing: DoorSwingDir;
}>;

const FACINGS: Facing[] = ['S', 'E', 'W', 'N'];
const toFacing = (v: unknown): Facing => (FACINGS.includes(v as Facing) ? (v as Facing) : 'S');

/** 처음 여는 방과, 시각이 담기지 않은 이전 공유 링크의 시각 */
export const DEFAULT_HOUR = 14;
/** 저장본의 시각. 없거나 잘못된 값이면 null */
export const toHour = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, MIN_HOUR), MAX_HOUR) : null);

export const DEFAULT_TITLE = '내 방';

export interface LayoutState {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  wallFrames: WallFrame[];
  /** 외벽에 붙은 베란다 (room_data 에 함께 저장). 없으면 null */
  veranda: Veranda | null;
  entryway: Entryway | null;
  selectedId: string | null;

  /** 방 이름 (저장함·공유 링크·4컷 시트) */
  title: string;
  /** 이 배치를 마지막으로 공유했거나 공유 링크로 받은 Supabase 행 id */
  cloudId: string | null;
  /** cloudId 가 내가 공유한 것이 아니라 링크로 받아 연 것인지 */
  visiting: boolean;
  /** cloudId 이후 변경 사항이 있는지 (시각은 세지 않음) */
  dirty: boolean;
  /** cloudId 의 링크를 열면 보이는 시각. 시각이 담기지 않은 이전 링크거나 링크가 없으면 null */
  linkHour: number | null;
  /** 저장함의 어느 방을 편집 중인지. 저장하면 그 방에 덮어씀. 저장한 적 없으면 null */
  roomId: string | null;
  /** 그 방을 열거나 저장했을 때의 savedAt. 저장함의 것과 다르면 그사이 다른 곳에서 바뀐 것 */
  roomSavedAt: string | null;

  /** 마감재·조명 (room_data 에 함께 저장) */
  interior: InteriorSettings;
  /** 창문 방위 (room_data 에 함께 저장) */
  facing: Facing;
  /** 시뮬레이션 시각 6~24 (room_data 에 함께 저장). 보기 설정이라 바꿔도 고친 방(dirty)으로 치지 않고 되돌리기에도 남지 않음 */
  hour: number;

  /** 되돌리기/다시 실행 기록 (방·문·창문·가구·액자·마감재·방위) */
  past: HistoryEntry[];
  future: HistoryEntry[];
  undo: () => void;
  redo: () => void;

  /** 가구가 MAX_FURNITURE 개면 더하지 않고 false */
  addFurniture: (type: FurnitureType) => boolean;
  /** 원하는 중심점으로 이동 (그리드·정렬 스냅과 벽 제한은 내부에서 처리) */
  moveFurniture: (id: string, cx: number, cy: number, live?: boolean) => void;
  /**
   * 3D 에서 끌기: 시작할 때 beginMove 로 지금 상태를 받아 두고, 끄는 동안에는 live 로 옮겨 기록을 남기지 않는다.
   * 놓으면 commitMove 가 실제로 옮겨졌을 때만 기록 한 번, 취소하면 revertMove 가 처음 자리로.
   */
  beginMove: () => MoveStart;
  commitMove: (id: string, start: MoveStart) => void;
  revertMove: (start: MoveStart) => void;
  /** 방향키 이동: 다음 10cm 눈금으로 (fine 이면 1cm 씩) */
  nudgeFurniture: (id: string, dirX: number, dirY: number, fine: boolean) => void;
  /** 시계 방향으로 90° */
  rotateFurniture: (id: string) => void;
  /** 원하는 각도로 (1° 단위). 방 밖으로 나가면 안쪽으로 밀고, 돌린 채로 들어가지 않는 각도면 그대로 두고 안내. 끄는 동안에는 start 를 주어 기록 없이 돌리고, 놓으면 commitMove */
  turnFurniture: (id: string, deg: number, start?: MoveStart) => void;
  /** 가구 치수 변경 (종류별·방 크기 범위 보정, 벽 밖으로 나가지 않게 위치 보정). 슬라이더를 끄는 동안에는 start 를 주어 기록 없이 바꾸고, 놓으면 commitMove */
  resizeFurniture: (id: string, patch: Partial<FurnitureSize> & { plantStyle?: PlantStyle; finish?: WallFinish }, start?: MoveStart) => void;
  /** 내부 벽에 방문·개구부를 내거나 바꿈 (null 이면 막힌 벽으로). 낼 수 없는 벽이면 그대로 둠 */
  setInnerDoor: (id: string, patch: Partial<InnerDoor> | null, start?: MoveStart) => void;
  /** 너비 슬라이더를 놓음: start 부터 바뀐 것이 있으면 되돌리기 기록 한 번. 끄는 동안은 setInnerDoor 에 start 를 주어 기록 없이 바꿈 */
  commitInnerDoor: (id: string, start: MoveStart) => void;
  /** 가구·액자 색 변경 (null 이면 기본 색으로) */
  setItemColor: (id: string, color: string | null) => void;
  /** 책상 스탠드의 전원·빛 색 */
  setLamp: (id: string, patch: Pick<Furniture, 'isOn' | 'lightTone'>) => void;
  removeFurniture: (id: string) => void;
  /** 가구·내부 벽·화장실·현관·베란다의 잠금을 켜고 끔. 잠근 것은 고를 수만 있고 옮기기·회전·크기 변경·삭제는 막힘 (색·전원·바닥재는 바꿀 수 있음) */
  toggleLock: (id: string) => void;
  /** 가구·내부 벽을 원본 옆에 하나 더 놓고 고름. 복제본은 늘 잠기지 않은 상태. 방에 하나만 두는 구조물이면 single, 문·창문·액자면 other, 가구가 MAX_FURNITURE 개면 limit */
  duplicateFurniture: (id: string) => 'ok' | 'single' | 'other' | 'limit';
  /** 문·창문을 벽의 빈자리에 추가하고 고른 상태로. 기본 폭보다 좁게 넣었으면 그 폭을 돌려줌 */
  addOpening: (kind: Opening['kind']) => 'ok' | 'limit' | 'no-space' | { width: number };
  /** 문·창문 삭제. 방에 문이 하나는 남아야 하므로 마지막 문이면 false */
  removeOpening: (id: string) => boolean;
  /**
   * 문·창문을 벽 위 원하는 위치로 (다른 벽으로 옮기기 포함).
   * 모서리 10cm·다른 개구부 간격을 지키는 가장 가까운 자리로 보정. 그 벽에 자리가 없으면 false.
   */
  moveOpening: (id: string, wall: Wall, offset: number) => boolean;
  /** 문·창문 치수·경첩·열림 방향 변경 (방·벽 범위로 보정, 폭은 가운데/붙은 모서리 기준으로 조정) */
  updateOpening: (id: string, patch: OpeningPatch) => void;
  /** 창문 스타일(커튼·블라인드)·암막 색·개폐 변경. id 를 주지 않으면 모든 창문에, 베란다 id 면 유리 중문에 */
  setDressing: (patch: WindowDressing, id?: string) => void;
  /** 벽걸이 액자 추가. 네 벽 모두 자리가 없으면 false */
  addWallFrame: () => boolean;
  /** 액자를 벽 위 원하는 위치로 (문·창문·다른 액자를 피한 가장 가까운 자리). 자리가 없으면 false */
  moveWallFrame: (id: string, wall: Wall, offset: number, live?: boolean) => boolean;
  /** 액자 크기·설치 높이·그림 변경. 커진 액자가 들어갈 자리가 없으면 false */
  updateWallFrame: (id: string, patch: FramePatch) => boolean;
  removeWallFrame: (id: string) => void;
  /** 베란다를 붙이고 고른 상태로. 이미 있으면 그것을 고름. 붙일 벽이 없으면 no-wall */
  addVeranda: () => 'ok' | 'exists' | 'no-wall';
  /** 문 앞에 현관 구역을 만들고 고름. 이미 있으면 고르기만 함 */
  addEntryway: () => 'ok' | 'exists' | 'no-door';
  updateEntryway: (patch: Partial<Omit<Entryway, 'id'>>) => void;
  removeEntryway: () => void;
  /** 방 안쪽 모서리에 화장실을 놓고 고름. 이미 있으면 고르기만 함. 방이 좁아 표준보다 작게 놓았으면 그 크기를 돌려줌 */
  addBathroom: () => 'ok' | 'exists' | Pick<Furniture, 'w' | 'd'>;
  /** 화장실 문의 벽면·자리·너비·열림 방향·경첩 변경. 방 벽에 붙은 면에는 낼 수 없음 */
  setBathDoor: (patch: Partial<BathDoor>) => void;
  /** 베란다의 벽·깊이 변경. 안의 가구도 따라 옮기고, 자리가 모자라 방으로 들여놓은 개수를 돌려줌. 붙일 수 없는 벽이면 null */
  updateVeranda: (patch: Partial<Pick<Veranda, 'wall' | 'depth' | 'doorWidth' | 'doorAlign'>>, start?: MoveStart) => number | null;
  /** 깊이·중문 길이 슬라이더를 놓음: start 부터 바뀐 것이 있으면 되돌리기 기록 한 번. 끄는 동안은 updateVeranda 에 start 를 주어 기록 없이 바꿈 */
  commitVeranda: (start: MoveStart) => void;
  /** 베란다 바닥재 변경 */
  setVerandaFloor: (floor: VerandaFloor) => void;
  /** 베란다 삭제: 외벽·창문은 원래대로, 안에 둔 가구는 방 안쪽 경계로. 옮긴 가구 수를 돌려줌 */
  removeVeranda: () => number;
  /** 처음 위치·크기로 되돌림 */
  resetOpening: (id: string) => void;
  /** 가구 또는 문·창문 선택 (id 는 서로 겹치지 않음) */
  select: (id: string | null) => void;
  /** 처음 상태로. blank 면 방 크기·문·창문·마감재·화장실은 두고 가구와 액자만 비움. 되돌리기로 복구됨 */
  reset: (blank?: boolean) => void;
  /** 완성된 배치(원룸 템플릿)로 방을 통째로 바꿈. 저장함·링크와 이어지지 않은 새 방이 되고, 되돌리기 한 번으로 하던 방·시각으로 돌아감 */
  loadWhole: (layout: Pick<LayoutState, 'room' | 'openings' | 'furniture' | 'wallFrames' | 'interior' | 'facing' | 'veranda' | 'entryway' | 'hour'>, title: string) => void;

  setTitle: (title: string) => void;
  /** 마감재·색·조명 변경. merge 를 주면 짧은 시간 안의 연속 변경(색 끌어 고르기)을 되돌리기 기록 하나로 합침 */
  setInterior: (patch: Partial<InteriorSettings>, merge?: string) => void;
  setFacing: (facing: Facing) => void;
  setHour: (hour: number) => void;
  /** 방 크기 변경 (범위·10cm 스냅 보정, 창문·문·가구 자동 보정) */
  resizeRoom: (patch: Partial<Room>) => void;
  getSnapshot: () => LayoutSnapshot;
  applySnapshot: (snapshot: LayoutSnapshot, meta: { id: string | null; title: string; roomId?: string | null; roomSavedAt?: string | null }) => void;
  /** 공유용으로 올린 뒤: 올리는 동안 고치지 않았으면 지금 배치가 곧 그 링크의 내용 */
  markShared: (id: string, uploaded: LayoutState) => void;
}

/**
 * 방 크기 조정의 기준 상태. 슬라이더로 줄였다 다시 늘려도 가구·창문이 원래 자리로 돌아오도록
 * 매번 이 기준에서 다시 계산한다. 크기 조정 외의 편집으로 배열이 바뀌면 기준을 새로 잡는다.
 */
let resizeBase: {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  wallFrames: WallFrame[];
  veranda: Veranda | null;
  lastVeranda: Veranda | null;
  lastOpenings: Opening[];
  lastFurniture: Furniture[];
  lastFrames: WallFrame[];
} | null = null;

/**
 * 치수 조정의 기준 가구. +/− 를 연달아 눌러 벽에 밀렸다가 다시 줄여도 원래 자리로 돌아오도록
 * 같은 가구를 연속으로 조정하는 동안에는 이 기준에서 위치를 다시 계산한다.
 */
let sizeBase: { id: string; item: Furniture; before: Furniture[]; last: Furniture[] } | null = null;

/**
 * 돌리기의 기준 가구. 벽 옆에서 돌리다 안쪽으로 밀려도, 이어서 되돌리면 원래 자리로 돌아오도록
 * 같은 가구를 연속으로 돌리는 동안에는 이 기준에서 위치를 다시 계산한다.
 */
let spinBase: { id: string; item: Furniture; before: Furniture[]; last: Furniture[] } | null = null;

/**
 * 가구를 옮기기 시작한 순간의 배치. 그때 상판 위에 있던 스탠드만 끝까지 함께 데려가므로,
 * 책상을 끌고 지나간 자리의 바닥 스탠드가 딸려 오지 않는다. 다른 편집이 끼면 새로 잡는다.
 */
let rideBase: { id: string; before: Furniture[]; last: Furniture[]; time: number } | null = null;
function carryAlong(s: Pick<LayoutState, 'room' | 'furniture' | 'veranda'>, target: Furniture, next: Furniture[]): Furniture[] {
  if (!isTable(target.type)) return next;
  if (rideBase?.id !== target.id || rideBase.last !== s.furniture) rideBase = { id: target.id, before: s.furniture, last: s.furniture, time: 0 };
  rideBase.last = carryRiders(rideBase.before, next, s.room, s.veranda);
  rideBase.time = Date.now();
  return rideBase.last;
}

export interface HistoryEntry {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  wallFrames: WallFrame[];
  interior: InteriorSettings;
  facing: Facing;
  veranda: Veranda | null;
  entryway: Entryway | null;
  /** 초기화나 템플릿처럼 방이 통째로 바뀐 기록에만: 그때 어느 방이었는지와 보던 시각 */
  meta?: RoomMeta & Pick<LayoutState, 'hour'>;
}

/** 막힌 이유: 고른 것 자체가 잠겼거나(item), 잠긴 현관이 따라가는 문이거나(door), 그 각도로는 방에 들어가지 않거나(angle) */
export type LockReason = 'item' | 'door' | 'angle';
let tellLocked: (why: LockReason) => void = () => {};
/** 잠긴 것을 바꾸려 할 때 부를 안내 (cloudStore 가 알림으로 띄움) */
export const onLocked = (tell: typeof tellLocked) => {
  tellLocked = tell;
};
/** 잠겨 있으면 안내하고 true */
const held = (item: { locked?: boolean } | null | undefined): boolean => {
  if (item?.locked) tellLocked('item');
  return !!item?.locked;
};
/** 잠긴 현관이 따라가는 문인지. 문을 옮기면 현관도 밀리므로 함께 막음 */
export const isHeldDoor = (s: Pick<LayoutState, 'room' | 'openings' | 'entryway'>, id: string): boolean => !!s.entryway?.locked && entrywayPlace(s.entryway, s.room, s.openings)?.door.id === id;
const heldDoor = (s: LayoutState, id: string): boolean => {
  const yes = isHeldDoor(s, id);
  if (yes) tellLocked('door');
  return yes;
};

/** 어느 방을 편집 중인지 */
export type RoomMeta = Pick<LayoutState, 'title' | 'cloudId' | 'visiting' | 'dirty' | 'linkHour' | 'roomId' | 'roomSavedAt'>;

/**
 * 화장실 문의 기준. 끌다가 문이 난 면이 방 벽에 닿으면 문이 맞은편으로 옮겨 가는데, 이어서 떼어 내면 처음 고른 면으로 돌아오도록
 * 연달아 옮기는 동안에는 이 문에서 다시 계산한다.
 */
let bathBase: { door: BathDoor; last: Furniture[] } | null = null;

/** 끌기 전의 상태 */
export interface MoveStart {
  entry: HistoryEntry;
  dirty: boolean;
}

const entryOf = ({ room, openings, furniture, wallFrames, interior, facing, veranda, entryway }: HistoryEntry): HistoryEntry => ({ room, openings, furniture, wallFrames, interior, facing, veranda, entryway });
export const metaOf = ({ title, cloudId, visiting, dirty, linkHour, roomId, roomSavedAt }: RoomMeta): RoomMeta => ({ title, cloudId, visiting, dirty, linkHour, roomId, roomSavedAt });
/** 방이 통째로 바뀌기 직전의 상태 */
const wholeOf = (s: LayoutState): HistoryEntry => ({ ...entryOf(s), meta: { ...metaOf(s), hour: s.hour } });
/** 되돌리거나 다시 실행할 기록을 적용할 때, 지금 상태를 반대쪽 기록으로 */
const swapped = (s: LayoutState, to: HistoryEntry): HistoryEntry => (to.meta ? wholeOf(s) : entryOf(s));

const HISTORY_LIMIT = 60;
/** 같은 대상을 이 시간 안에 연속 편집하면(드래그·연속 클릭·슬라이더) 하나의 기록으로 합침 */
const MERGE_MS = 800;
let lastRecord = { key: '', time: 0 };

/** 변경 직전 상태를 기록하는 patch. key 가 같고 직전 기록과 가까우면 합침(null 이면 항상 새 기록) */
function recordHistory(s: Omit<HistoryEntry, 'meta'> & Pick<LayoutState, 'past'>, key: string | null) {
  const now = Date.now();
  if (key && key === lastRecord.key && now - lastRecord.time < MERGE_MS) {
    lastRecord.time = now;
    return {};
  }
  lastRecord = { key: key ?? '', time: now };
  return {
    past: [...s.past, entryOf(s)].slice(-HISTORY_LIMIT),
    future: [] as HistoryEntry[],
  };
}

function pick<T extends object, K extends keyof T>(obj: T, keys: K[]): Partial<Pick<T, K>> {
  const out: Partial<Pick<T, K>> = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

let seq = 0;
const newId = (type: FurnitureType | 'frame' | Opening['kind']) => `${type}-${Date.now().toString(36)}-${++seq}`;

/** 되돌리기 후에도 선택을 유지할지: 가구·문·창문·액자·베란다가 아직 존재하면 유지 */
const keepSelection = (entry: HistoryEntry, id: string | null) =>
  id && ([entry.furniture, entry.openings, entry.wallFrames].some((list) => list.some((x) => x.id === id)) || entry.veranda?.id === id || entry.entryway?.id === id) ? id : null;

/** 방 안에서 바닥을 차지하는 것들. 상판 위의 스탠드는 빈자리를 찾을 때 걸림돌이 아님 */
const standingItems = (furniture: Furniture[], room: Room) => withoutRiders(roomItems(furniture, room));

/** 베란다에 있던 가구를 방에 들여놓을 자리: near 에서 가장 가까운 빈자리 */
const indoorSpot = (s: Pick<LayoutState, 'room' | 'openings' | 'veranda'>) => (f: Furniture, near: Point, others: Furniture[]) => freeSpot(f, s.room, roomOpenings(s), others, near);

/** 베란다가 바뀔 때 안의 가구를 옮김. 상판 위의 스탠드는 받치는 가구를 따라감 */
function carryOut(furniture: Furniture[], room: Room, from: Veranda, to: Veranda | null, inside: ReturnType<typeof indoorSpot>) {
  const { furniture: moved, ...rest } = carryItems(withoutRiders(furniture), room, from, to, inside);
  return { ...rest, furniture: carryRiders(furniture, moved, room, to) };
}

/** 유리 중문이 새로 나는 벽의 액자·벽걸이 에어컨을 중문과 겹치지 않는 자리로. 옮길 자리가 없으면 그대로 둠 */
function clearDoor(s: Pick<LayoutState, 'room' | 'openings' | 'furniture' | 'wallFrames'>, veranda: Veranda) {
  const openings = roomOpenings({ ...s, veranda });
  let { furniture, wallFrames } = s;
  for (const f of s.wallFrames) {
    if (f.wall !== veranda.wall || !frameOpeningOverlaps(f, openings).length) continue;
    const next = placeFrame(f, f.wall, f.offset, s.room, openings, wallFrames) ?? findFrameSpot(f, s.room, openings, wallFrames.filter((x) => x.id !== f.id), furniture);
    if (next) wallFrames = wallFrames.map((x) => (x.id === f.id ? next : x));
  }
  for (const f of s.furniture) {
    if (!isWallMounted(f.type)) continue;
    const spot = wallSpot(f, s.room);
    if (spot.wall !== veranda.wall || !frameOpeningOverlaps(spot, openings).length) continue;
    const others = furniture.filter((x) => x.id !== f.id);
    const next = { ...f, ...findUnitSpot(f, s.room, openings, others, wallFrames) };
    furniture = furniture.map((x) => (x.id === f.id ? next : x));
  }
  return { furniture, wallFrames };
}

/** 베란다에서 돌리거나 크기를 바꾼 가구의 자리. 중심이 방으로 넘어갈 만큼 커지면 방 안쪽 경계로 들여놓음 */
function seatOrIndoor(f: Furniture, room: Room, veranda: Veranda): Point {
  const pos = seatOut(f, room, veranda);
  return seatsOut(pos, room, veranda.wall) ? pos : placeFurniture(f, pos.x, pos.y, room);
}

const initialLayout = () => ({
  room: DEFAULT_ROOM,
  openings: DEFAULT_OPENINGS,
  furniture: createMockFurniture(),
  wallFrames: [] as WallFrame[],
  veranda: null as Veranda | null,
  entryway: null as Entryway | null,
  past: [] as HistoryEntry[],
  future: [] as HistoryEntry[],
  selectedId: null,
  title: DEFAULT_TITLE,
  cloudId: null,
  visiting: false,
  dirty: false,
  linkHour: null as number | null,
  roomId: null,
  roomSavedAt: null,
  interior: { ...DEFAULT_INTERIOR },
  facing: 'S' as Facing,
  hour: DEFAULT_HOUR,
});

/** 화장실을 옮긴 뒤의 가구 목록. 문이 난 면이 방 벽에 닿으면 문을 맞은편으로 옮김. 바뀐 것이 없으면 null */
function withBathroomAt(s: Pick<LayoutState, 'room' | 'furniture'>, cur: Furniture, pos: Point): Furniture[] | null {
  if (!bathBase || bathBase.last !== s.furniture) bathBase = { door: bathDoorOf(cur), last: s.furniture };
  const next = settleDoor({ ...cur, ...pos, bath: bathBase.door }, s.room);
  if (next.x === cur.x && next.y === cur.y && sameBathDoor(next.bath, cur.bath)) return null;
  return (bathBase.last = s.furniture.map((f) => (f.id === cur.id ? next : f)));
}

const layoutState: StateCreator<LayoutState> = (set, get) => ({
  ...initialLayout(),

  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    lastRecord = { key: '', time: 0 };
    set({
      ...entryOf(prev),
      past: s.past.slice(0, -1),
      future: [swapped(s, prev), ...s.future].slice(0, HISTORY_LIMIT),
      selectedId: keepSelection(prev, s.selectedId),
      dirty: true,
      ...prev.meta,
    });
  },

  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    lastRecord = { key: '', time: 0 };
    set({
      ...entryOf(next),
      past: [...s.past, swapped(s, next)].slice(-HISTORY_LIMIT),
      future: s.future.slice(1),
      selectedId: keepSelection(next, s.selectedId),
      dirty: true,
      ...next.meta,
    });
  },

  addFurniture: (type) => {
    const s = get();
    if (s.furniture.length >= MAX_FURNITURE) return false;
    const { room } = s;
    const sized = normalizeSize({ type, ...defaultSize(type), rotation: 0 as Rotation }, room);
    const base = { w: sized.w, d: sized.d, h: sized.h, rotation: 0 as Rotation };
    const made: Furniture = { id: newId(type), type, ...base, x: 0, y: 0, ...(type === 'plant' && { plantStyle: 'medium' as PlantStyle }) };
    const openings = roomOpenings(s);
    const indoor = standingItems(s.furniture, room);
    const special = isStructure(type)
      ? dividerSpot(made, room, openings, indoor, s.wallFrames)
      : isWallMounted(type)
        ? findUnitSpot(made, room, openings, indoor, s.wallFrames)
        : // 베란다를 고른 채로 더하면 베란다에
          s.veranda && s.selectedId === VERANDA_ID
          ? verandaSpot(made, room, s.veranda, withoutRiders(s.furniture))
          : isTabletop(type)
            ? tabletopSpot(made, room, openings, s.furniture, s.selectedId)
            : null;
    const item = { ...made, ...(special ?? freeSpot(made, room, openings, indoor)) };
    set({ furniture: [...s.furniture, item], selectedId: item.id, dirty: true, ...recordHistory(s, null) });
    return true;
  },

  moveFurniture: (id, cx, cy, live) => {
    const s = get();
    const target = s.furniture.find((f) => f.id === id);
    if (!target || held(target)) return;
    if (isBathroom(target.type)) {
      const furniture = withBathroomAt(s, target, snapBathroom(target, cx, cy, s.room, standingItems(s.furniture, s.room)));
      if (furniture) set({ furniture, dirty: true, ...(!live && recordHistory(s, `move:${id}`)) });
      return;
    }
    const zone = zoneAt(target, cx, cy, s.room, s.veranda, beyond(roomOpenings(s)));
    const pos = isWallMounted(target.type)
      ? moveOnWall(target, cx, cy, s.room)
      : zone
        ? fromZone(snapMove(target, cx - zone.x, cy - zone.y, zone.room, s.furniture.filter((f) => inVeranda(f, s.room)).map((f) => toZone(f, zone))), zone)
        : snapMove(target, cx, cy, s.room, roomItems(s.furniture, s.room));
    if (pos.x === target.x && pos.y === target.y) return; // 변화 없으면 렌더 생략
    set({
      furniture: carryAlong(s, target, s.furniture.map((f) => (f.id === id ? { ...f, ...pos } : f))),
      dirty: true,
      ...(!live && recordHistory(s, `move:${id}`)),
    });
  },

  beginMove: () => {
    const s = get();
    rideBase = null;
    return { entry: entryOf(s), dirty: s.dirty };
  },

  commitMove: (id, start) => {
    const s = get();
    const from = start.entry.furniture.find((f) => f.id === id) ?? start.entry.wallFrames.find((f) => f.id === id);
    const to = s.furniture.find((f) => f.id === id) ?? s.wallFrames.find((f) => f.id === id);
    if (!from || !to) return;
    const same = 'x' in from && 'x' in to ? from.x === to.x && from.y === to.y && from.rotation === to.rotation && from.w === to.w && from.d === to.d && sameBathDoor(from.bath, to.bath) : 'offset' in from && 'offset' in to && from.offset === to.offset;
    if (same) return s.revertMove(start);
    lastRecord = { key: '', time: 0 };
    set({ past: [...s.past, start.entry].slice(-HISTORY_LIMIT), future: [], dirty: true });
  },

  revertMove: ({ entry, dirty }) => {
    const s = get();
    if (s.furniture !== entry.furniture || s.wallFrames !== entry.wallFrames) set({ furniture: entry.furniture, wallFrames: entry.wallFrames, dirty });
  },

  nudgeFurniture: (id, dirX, dirY, fine) => {
    const s = get();
    const target = s.furniture.find((f) => f.id === id);
    if (!target || held(target)) return;
    if (isBathroom(target.type)) {
      const furniture = withBathroomAt(s, target, nudgeMove(target, dirX, dirY, fine, s.room));
      if (furniture) set({ furniture, dirty: true, ...recordHistory(s, `move:${id}`) });
      return;
    }
    const zone = zoneOf(target, s.room, s.veranda);
    const step = zone ? seatOut({ ...target, ...fromZone(nudgeMove(toZone(target, zone), dirX, dirY, fine, zone.room), zone) }, s.room, s.veranda!) : nudgeMove(target, dirX, dirY, fine, s.room);
    const pos = isWallMounted(target.type) ? rehang({ ...target, ...step }, s.room) : step;
    if (pos.x === target.x && pos.y === target.y) return;
    // 방향키를 잠시 쉬었다 누르면 새로 옮기는 것으로 봄
    if (rideBase && Date.now() - rideBase.time > MERGE_MS) rideBase = null;
    set({
      furniture: carryAlong(s, target, s.furniture.map((f) => (f.id === id ? { ...f, ...pos } : f))),
      dirty: true,
      ...recordHistory(s, `move:${id}`),
    });
  },

  rotateFurniture: (id) => {
    const s = get();
    const cur = s.furniture.find((f) => f.id === id);
    if (held(cur)) return;
    // 비스듬한 가구는 눈금에 다시 맞추지 않고 그 자리에서 90° 더
    if (cur && cur.rotation % 90 !== 0) return s.turnFurniture(id, cur.rotation + 90);
    const furniture = s.furniture.map((f) => {
      if (f.id !== id) return f;
      if (isWallMounted(f.type)) return turnToNextWall(f, s.room);
      if (isBathroom(f.type)) return turnBathroom(f, s.room);
      const rotation = ((f.rotation + 90) % 360) as Rotation;
      // 상판 위의 스탠드는 눈금에 다시 맞추지 않고 제자리에서 돌림
      if (isTabletop(f.type)) return keepInside({ ...f, rotation }, s.room, s.veranda);
      const zone = zoneOf(f, s.room, s.veranda);
      if (zone) {
        // 베란다에서는 돌려서 들어가지 않으면 크기를 줄이지 않고 반대쪽을 보게 돌림
        const at = toZone(f, zone);
        const side = normalizeSize({ ...f, rotation }, zone.room);
        const turned = side.w === f.w && side.d === f.d ? side : { ...f, rotation: ((f.rotation + 180) % 360) as Rotation };
        return { ...turned, ...seatOrIndoor({ ...turned, ...fromZone(placeFurniture(turned, at.x, at.y, zone.room), zone) }, s.room, s.veranda!) };
      }
      // 회전하면 가로·세로가 바뀌므로 방보다 길어지는 경우 치수도 함께 보정
      const turned = normalizeSize({ ...f, rotation }, s.room);
      const pos = placeFurniture(turned, f.x, f.y, s.room);
      return { ...turned, ...pos };
    });
    const turned = s.furniture.find((f) => f.id === id);
    set({ furniture: turned && isTable(turned.type) ? carryRiders(s.furniture, furniture, s.room, s.veranda) : furniture, dirty: true, ...recordHistory(s, null) });
  },

  turnFurniture: (id, deg, start) => {
    const s = get();
    const cur = s.furniture.find((f) => f.id === id);
    if (!cur || !canTilt(cur.type) || held(cur)) return;
    const rotation = normalizeAngle(deg);
    if (rotation === cur.rotation) return;
    if (!spinBase || spinBase.id !== id || spinBase.last !== s.furniture) spinBase = { id, item: cur, before: s.furniture, last: s.furniture };
    const turned = { ...spinBase.item, rotation };
    // 크기는 줄이지 않음. 베란다보다 깊어 이미 넘쳐 있던 가구도 처음 각도로는 돌아갈 수 있게
    if (rotation !== spinBase.item.rotation && !fitsRoom(turned, zoneOf(cur, s.room, s.veranda)?.room ?? s.room)) return tellLocked('angle');
    const next = keepInside(turned, s.room, s.veranda);
    const furniture = carryRiders(spinBase.before, s.furniture.map((f) => (f.id === id ? next : f)), s.room, s.veranda);
    spinBase.last = furniture;
    set({ furniture, dirty: true, ...(!start && recordHistory(s, `turn:${id}`)) });
  },

  resizeFurniture: (id, patch, start) => {
    const s = get();
    const cur = s.furniture.find((f) => f.id === id);
    if (!cur) return;
    // 마감만 바꾸는 것은 잠겨 있어도 됨
    if (Object.keys(patch).some((k) => k !== 'finish') && held(cur)) return;
    if (!sizeBase || sizeBase.id !== id || sizeBase.last !== s.furniture) sizeBase = { id, item: cur, before: s.furniture, last: s.furniture };
    if (isBathroom(cur.type)) {
      // 벽을 넘겨 문이 맞은편으로 옮겨 갔다가 이어서 다시 줄이면 처음 고른 벽면으로 돌아옴
      const sized = normalizeSize({ ...cur, ...patch, bath: sizeBase.item.bath }, s.room);
      if (sized.w === cur.w && sized.d === cur.d) return;
      const next = settleDoor({ ...sized, ...resizedPosition(sizeBase.item, sized, s.room) }, s.room);
      const furniture = s.furniture.map((f) => (f.id === id ? next : f));
      sizeBase.last = furniture;
      set({ furniture, dirty: true, ...(!start && recordHistory(s, `size:${id}`)) });
      return;
    }
    if (isTabletop(cur.type)) {
      const size = normalizeSize({ ...cur, ...patch }, s.room);
      if (size.w === cur.w && size.d === cur.d && size.h === cur.h) return;
      const next = keepInside({ ...size, x: sizeBase.item.x, y: sizeBase.item.y }, s.room, s.veranda);
      const furniture = s.furniture.map((f) => (f.id === id ? next : f));
      sizeBase.last = furniture;
      set({ furniture, dirty: true, ...(!start && recordHistory(s, `size:${id}`)) });
      return;
    }
    const zone = zoneOf(cur, s.room, s.veranda);
    // 벽을 줄이다 사라지거나 좁아진 방문은, 이어서 다시 늘리면 원래대로 돌아옴
    const { door } = sizeBase.item;
    let size = normalizeSize({ ...cur, ...patch, ...(door && { door }) }, zone?.room ?? s.room);
    if (isTilted(size)) {
      const fitted = fitTurned(size, (['w', 'd'] as const).filter((k) => size[k] !== cur[k]), zone?.room ?? s.room);
      if (!fitted) return tellLocked('angle');
      size = fitted;
    }
    if (size.finish === 'room') delete size.finish; // 방 벽지가 기본값
    if (size.w === cur.w && size.d === cur.d && size.h === cur.h && size.plantStyle === cur.plantStyle && size.finish === cur.finish && sameDoor(size.door, cur.door)) return;
    const pos = zone ? seatOrIndoor({ ...size, ...fromZone(resizedPosition(toZone(sizeBase.item, zone), size, zone.room), zone) }, s.room, s.veranda!) : resizedPosition(sizeBase.item, size, s.room);
    const resized = { ...size, ...pos };
    const furniture = carryRiders(sizeBase.before, s.furniture.map((f) => (f.id !== id ? f : isWallMounted(f.type) ? rehang(resized, s.room) : resized)), s.room, s.veranda);
    sizeBase.last = furniture;
    set({ furniture, dirty: true, ...(!start && recordHistory(s, `size:${id}`)) });
  },

  setInnerDoor: (id, patch, start) => {
    const s = get();
    const cur = s.furniture.find((f) => f.id === id);
    if (!cur || !isStructure(cur.type) || (patch && !canHaveDoor(cur, patch.type ?? cur.door?.type)) || held(cur)) return;
    const { door: before, ...wall } = cur;
    let next: Furniture = wall;
    if (patch) {
      next = { ...wall, door: patchDoor(before, patch) };
      // 여닫이로 처음 바꿀 때는 가구와 벽에 걸리지 않는 쪽으로 열리게
      if (next.door?.type === 'swing' && before?.type !== 'swing') next = { ...wall, door: patchDoor(next.door, easiestSwing(next, s.room, standingItems(s.furniture, s.room))) };
      next = normalizeSize(next, s.room);
    }
    if (sameDoor(next.door, before)) return;
    set({ furniture: s.furniture.map((f) => (f.id === id ? next : f)), dirty: true, ...(!start && recordHistory(s, null)) });
  },

  commitInnerDoor: (id, { entry, dirty }) => {
    const s = get();
    const doorOf = (list: Furniture[]) => list.find((f) => f.id === id)?.door;
    if (sameDoor(doorOf(s.furniture), doorOf(entry.furniture))) {
      if (s.furniture !== entry.furniture) set({ furniture: entry.furniture, dirty });
      return;
    }
    lastRecord = { key: '', time: 0 };
    set({ past: [...s.past, entry].slice(-HISTORY_LIMIT), future: [], dirty: true });
  },

  setItemColor: (id, value) => {
    const s = get();
    const color = normalizeColor(value);
    const paint = <T extends { id: string; color?: string }>(list: T[]): T[] => {
      const cur = list.find((x) => x.id === id);
      if (!cur || cur.color === color) return list;
      return list.map((x) => {
        if (x.id !== id) return x;
        const next = { ...x, color };
        if (!color) delete next.color;
        return next;
      });
    };
    const furniture = paint(s.furniture);
    const wallFrames = paint(s.wallFrames);
    if (furniture === s.furniture && wallFrames === s.wallFrames) return;
    set({ furniture, wallFrames, dirty: true, ...recordHistory(s, `color:${id}`) });
  },

  setLamp: (id, patch) => {
    const s = get();
    const cur = s.furniture.find((f) => f.id === id);
    if (cur?.type !== 'deskLamp') return;
    const { isOn, lightTone, ...rest } = cur;
    const next: Furniture = { ...rest, ...lampFields({ isOn, lightTone, ...patch }) };
    if (next.isOn === isOn && next.lightTone === lightTone) return;
    set({ furniture: s.furniture.map((f) => (f.id === id ? next : f)), dirty: true, ...recordHistory(s, null) });
  },

  addWallFrame: () => {
    const s = get();
    const frame = findFrameSpot({ id: newId('frame'), wall: 'N', offset: 0, ...FRAME_DEFAULT }, s.room, roomOpenings(s), s.wallFrames, standingItems(s.furniture, s.room));
    if (!frame) return false;
    set({ wallFrames: [...s.wallFrames, frame], selectedId: frame.id, dirty: true, ...recordHistory(s, null) });
    return true;
  },

  moveWallFrame: (id, wall, offset, live) => {
    const s = get();
    const cur = s.wallFrames.find((f) => f.id === id);
    const next = cur && placeFrame(cur, wall, offset, s.room, roomOpenings(s), s.wallFrames);
    if (!cur || !next) return false;
    if (next.wall === cur.wall && next.offset === cur.offset && next.width === cur.width) return true;
    set({ wallFrames: s.wallFrames.map((f) => (f.id === id ? next : f)), dirty: true, ...(!live && recordHistory(s, `frame-move:${id}`)) });
    return true;
  },

  updateWallFrame: (id, patch) => {
    const s = get();
    const cur = s.wallFrames.find((f) => f.id === id);
    if (!cur) return false;
    const sized = clampFrame({ ...cur, ...patch }, s.room);
    const resized = sized.width !== cur.width || sized.height !== cur.height || sized.mountHeight !== cur.mountHeight;
    const next = resized ? placeFrame(sized, cur.wall, resizedFrameOffset(cur, sized.width, s.room), s.room, roomOpenings(s), s.wallFrames) : sized;
    if (!next) return false;
    if ((Object.keys(next) as (keyof WallFrame)[]).every((k) => next[k] === cur[k])) return true;
    set({ wallFrames: s.wallFrames.map((f) => (f.id === id ? next : f)), dirty: true, ...recordHistory(s, `frame-size:${id}`) });
    return true;
  },

  removeWallFrame: (id) => {
    const s = get();
    set({
      wallFrames: s.wallFrames.filter((f) => f.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
      dirty: true,
      ...recordHistory(s, null),
    });
  },

  removeFurniture: (id) => {
    const s = get();
    if (held(s.furniture.find((f) => f.id === id))) return;
    set({
      furniture: s.furniture.filter((f) => f.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
      dirty: true,
      ...recordHistory(s, null),
    });
  },

  toggleLock: (id) => {
    const s = get();
    const flip = <T extends { locked?: boolean }>(item: T): T => {
      const { locked, ...rest } = item;
      return (locked ? rest : { ...rest, locked: true }) as T;
    };
    const next =
      id === VERANDA_ID
        ? s.veranda && { veranda: flip(s.veranda) }
        : id === ENTRYWAY_ID
          ? s.entryway && { entryway: flip(s.entryway) }
          : s.furniture.some((f) => f.id === id) && { furniture: s.furniture.map((f) => (f.id === id ? flip(f) : f)) };
    if (next) set({ ...next, dirty: true, ...recordHistory(s, null) });
  },

  duplicateFurniture: (id) => {
    const s = get();
    const from = s.furniture.find((f) => f.id === id);
    if (!from) return id === VERANDA_ID || id === ENTRYWAY_ID ? 'single' : 'other';
    if (isBathroom(from.type)) return 'single';
    if (s.furniture.length >= MAX_FURNITURE) return 'limit';
    const { locked: _locked, ...rest } = from;
    const copy: Furniture = { ...rest, ...copySpot(from, s.room, s.veranda, s.furniture), id: newId(from.type) };
    set({ furniture: [...s.furniture, copy], selectedId: copy.id, dirty: true, ...recordHistory(s, null) });
    return 'ok';
  },

  addVeranda: () => {
    const s = get();
    if (s.veranda) {
      set({ selectedId: VERANDA_ID });
      return 'exists';
    }
    const veranda = newVeranda(s.openings);
    if (!veranda) return 'no-wall';
    set({ veranda, ...clearDoor(s, veranda), selectedId: VERANDA_ID, dirty: true, ...recordHistory(s, null) });
    return 'ok';
  },

  updateVeranda: (patch, start) => {
    const now = get();
    // 끄는 동안에는 언제나 잡기 전 배치에서 다시 계산해, 줄였다 늘리면 밀렸던 가구가 제자리로 돌아옴
    const s = start ? { ...now, ...start.entry } : now;
    const cur = s.veranda;
    if (!cur || !now.veranda) return null;
    if (held(now.veranda)) return 0;
    const veranda = fitDoor({ ...cur, ...patch, ...(patch.depth !== undefined && { depth: clampDepth(patch.depth) }) }, s.room);
    if (sameVeranda(veranda, now.veranda)) return 0;
    if (!canAttach(veranda.wall, s.openings)) return null;
    // 중문만 바뀌면 베란다 안의 가구는 그대로
    const carried = veranda.wall === cur.wall && veranda.depth === cur.depth ? { furniture: s.furniture, moved: 0 } : carryOut(s.furniture, s.room, cur, veranda, indoorSpot({ ...s, veranda }));
    set({ veranda, ...clearDoor({ ...s, furniture: carried.furniture }, veranda), dirty: true, ...(!start && recordHistory(s, null)) });
    return carried.moved;
  },

  commitVeranda: ({ entry, dirty }) => {
    const s = get();
    if (!s.veranda || !entry.veranda) return;
    if (sameVeranda(s.veranda, entry.veranda)) {
      if (s.veranda !== entry.veranda) set({ veranda: entry.veranda, furniture: entry.furniture, wallFrames: entry.wallFrames, dirty });
      return;
    }
    lastRecord = { key: '', time: 0 };
    set({ past: [...s.past, entry].slice(-HISTORY_LIMIT), future: [], dirty: true });
  },

  setVerandaFloor: (floor) => {
    const s = get();
    if (!s.veranda || (s.veranda.floorMaterial ?? 'lightGray') === floor) return;
    const { floorMaterial: _before, ...veranda } = s.veranda;
    set({ veranda: floor === 'lightGray' ? veranda : { ...veranda, floorMaterial: floor }, dirty: true, ...recordHistory(s, null) });
  },

  removeVeranda: () => {
    const s = get();
    if (!s.veranda || held(s.veranda)) return 0;
    const carried = carryOut(s.furniture, s.room, s.veranda, null, indoorSpot({ ...s, veranda: null }));
    set({
      veranda: null,
      furniture: carried.furniture,
      selectedId: s.selectedId === VERANDA_ID ? null : s.selectedId,
      dirty: true,
      ...recordHistory(s, null),
    });
    return carried.moved;
  },

  addEntryway: () => {
    const s = get();
    if (s.entryway) {
      set({ selectedId: ENTRYWAY_ID });
      return 'exists';
    }
    const entryway = newEntryway(s.openings, s.selectedId);
    if (!entryway) return 'no-door';
    set({ entryway, selectedId: ENTRYWAY_ID, dirty: true, ...recordHistory(s, null) });
    return 'ok';
  },

  updateEntryway: (patch) => {
    const s = get();
    const cur = s.entryway;
    if (!cur || (Object.keys(patch) as (keyof typeof patch)[]).every((k) => patch[k] === cur[k])) return;
    // 타일 색은 잠겨 있어도 바꿀 수 있음
    if (Object.keys(patch).some((k) => k !== 'tile') && held(cur)) return;
    set({ entryway: { ...cur, ...patch }, dirty: true, ...recordHistory(s, null) });
  },

  removeEntryway: () => {
    const s = get();
    if (!s.entryway || held(s.entryway)) return;
    set({ entryway: null, selectedId: s.selectedId === ENTRYWAY_ID ? null : s.selectedId, dirty: true, ...recordHistory(s, null) });
  },

  addBathroom: () => {
    const s = get();
    if (bathroomOf(s.furniture)) {
      set({ selectedId: BATHROOM_ID });
      return 'exists';
    }
    const made = bathroomSpot({ room: s.room, openings: roomOpenings(s), furniture: standingItems(s.furniture, s.room), frames: s.wallFrames, entryway: entrywayPlace(s.entryway, s.room, s.openings) });
    set({ furniture: [...s.furniture, made], selectedId: BATHROOM_ID, dirty: true, ...recordHistory(s, null) });
    const { w, d } = defaultSize('bathroom');
    return Math.min(made.w, made.d) < Math.min(w, d) || Math.max(made.w, made.d) < Math.max(w, d) ? { w: made.w, d: made.d } : 'ok';
  },

  setBathDoor: (patch) => {
    const s = get();
    const cur = bathroomOf(s.furniture);
    if (!cur || held(cur)) return;
    const bath = sanitizeBathDoor({ ...bathDoorOf(cur), ...patch });
    if (sameBathDoor(bath, cur.bath) || (patch.side && !openSides(cur, s.room).includes(patch.side))) return;
    set({ furniture: s.furniture.map((f) => (f.id === cur.id ? { ...f, bath } : f)), dirty: true, ...recordHistory(s, null) });
  },

  addOpening: (kind) => {
    const s = get();
    if (s.openings.filter((o) => o.kind === kind).length >= MAX_OPENINGS[kind]) return 'limit';
    const made = findOpeningSpot(newId(kind), kind, s.room, s.openings, standingItems(s.furniture, s.room), s.wallFrames, kind === 'door' ? s.veranda?.wall : undefined);
    if (!made) return 'no-space';
    set({ openings: [...s.openings, made], selectedId: made.id, dirty: true, ...recordHistory(s, null) });
    return made.width < defaultOpening(made, s.room).width ? { width: made.width } : 'ok';
  },

  removeOpening: (id) => {
    const s = get();
    const cur = s.openings.find((o) => o.id === id);
    // 잠긴 현관의 문은 따로 안내했으므로 설명을 더할 것이 없음
    if (!cur || heldDoor(s, id)) return true;
    if (cur.kind === 'door' && s.openings.filter((o) => o.kind === 'door').length === 1) return false;
    set({
      openings: s.openings.filter((o) => o.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
      dirty: true,
      ...recordHistory(s, null),
    });
    return true;
  },

  moveOpening: (id, wall, offset) => {
    const s = get();
    const cur = s.openings.find((o) => o.id === id);
    if (!cur) return false;
    if (heldDoor(s, id)) return true;
    // 베란다가 붙은 벽에는 유리 중문이 있어 문을 놓을 수 없음
    if (cur.kind === 'door' && s.veranda?.wall === wall) return false;
    const next = placeOpening(cur, wall, offset, s.room, s.openings);
    if (!next) return false;
    if (next.wall === cur.wall && next.offset === cur.offset && next.width === cur.width) return true;
    set({
      openings: s.openings.map((o) => (o.id === id ? next : o)),
      dirty: true,
      ...recordHistory(s, `opening-move:${id}`),
    });
    return true;
  },

  updateOpening: (id, patch) => {
    const s = get();
    const cur = s.openings.find((o) => o.id === id);
    if (!cur || (patch.width !== undefined && patch.width !== cur.width && heldDoor(s, id))) return;
    // 종류에 맞는 필드만 반영 (창문에 경첩 등은 무시)
    const merged =
      cur.kind === 'door'
        ? { ...cur, ...pick(patch, ['width', 'height', 'hinge', 'swing']) }
        : { ...cur, ...pick(patch, ['width', 'height', 'sillHeight']) };
    // 옆의 문·창문을 넘어가지 않게 지금 놓인 빈틈 안에서만 넓힘
    const room = widthRange(cur, s.room, s.openings, true).max;
    const sized = clampOpeningSize({ ...merged, width: Math.min(merged.width, room) }, s.room, s.openings);
    const desired = sized.width === cur.width ? cur.offset : resizedOffset(cur, sized.width, s.room);
    const next = placeOpening(sized, cur.wall, desired, s.room, s.openings);
    if (!next) return;
    const same = (Object.keys(next) as (keyof typeof next)[]).every((k) => next[k] === cur[k as keyof typeof cur]);
    if (same) return;
    set({
      openings: s.openings.map((o) => (o.id === id ? next : o)),
      dirty: true,
      ...recordHistory(s, `opening-size:${id}`),
    });
  },

  setDressing: (patch, id) => {
    const s = get();
    const next = dressWindows(s, patch, id);
    if (next) set({ ...next, dirty: true, ...recordHistory(s, null) });
  },

  resetOpening: (id) => {
    const s = get();
    const cur = s.openings.find((o) => o.id === id);
    if (!cur || heldDoor(s, id)) return;
    const base = defaultOpening(cur, s.room);
    if (cur.kind === 'door' && s.veranda?.wall === base.wall) base.wall = cur.wall;
    // 기본 자리가 다른 개구부와 겹치면 가장 가까운 빈 자리로
    const next = placeOpening(base, base.wall, base.offset, s.room, s.openings) ?? placeOpening(base, cur.wall, cur.offset, s.room, s.openings) ?? cur;
    set({ openings: s.openings.map((o) => (o.id === id ? next : o)), dirty: true, ...recordHistory(s, null) });
  },

  select: (id) => set({ selectedId: id }),

  reset: (blank) => {
    const s = get();
    lastRecord = { key: '', time: 0 };
    set({
      ...initialLayout(),
      ...(blank && { room: s.room, openings: s.openings, interior: s.interior, facing: s.facing, veranda: s.veranda, entryway: s.entryway, hour: s.hour, furniture: s.furniture.filter((f) => isBathroom(f.type)) }),
      past: [...s.past, wholeOf(s)].slice(-HISTORY_LIMIT),
    });
  },

  loadWhole: (layout, title) => {
    const s = get();
    lastRecord = { key: '', time: 0 };
    set({ ...initialLayout(), ...layout, title, past: [...s.past, wholeOf(s)].slice(-HISTORY_LIMIT) });
  },

  setTitle: (title) => set({ title, dirty: true }),
  setInterior: (patch, merge) => {
    const s = get();
    if ((Object.keys(patch) as (keyof InteriorSettings)[]).every((k) => patch[k] === s.interior[k])) return;
    set({ interior: { ...s.interior, ...patch }, dirty: true, ...recordHistory(s, merge ? `interior:${merge}` : null) });
  },
  setFacing: (facing) => {
    const s = get();
    if (facing !== s.facing) set({ facing, dirty: true, ...recordHistory(s, null) });
  },
  setHour: (hour) => set({ hour: Math.min(Math.max(hour, MIN_HOUR), MAX_HOUR) }),

  resizeRoom: (patch) => {
    const s = get();
    const { room, openings, furniture, wallFrames, veranda } = s;
    const next = normalizeRoom({ ...room, ...patch });
    if (next.width === room.width && next.depth === room.depth && next.wallHeight === room.wallHeight) return;
    if (!resizeBase || resizeBase.lastVeranda !== veranda || resizeBase.lastOpenings !== openings || resizeBase.lastFurniture !== furniture || resizeBase.lastFrames !== wallFrames) {
      resizeBase = { room, openings, furniture, wallFrames, veranda, lastVeranda: veranda, lastOpenings: openings, lastFurniture: furniture, lastFrames: wallFrames };
    }
    // 벽이 중문보다 짧아지면 중문도 줄임. 이어서 다시 넓히면 원래 폭으로
    const shrunk = resizeBase.veranda && fitDoor(resizeBase.veranda, next);
    const fitted = fitLayout(resizeBase.room, next, resizeBase.openings, resizeBase.furniture, resizeBase.wallFrames, false, shrunk);
    resizeBase.lastOpenings = fitted.openings;
    resizeBase.lastFurniture = fitted.furniture;
    resizeBase.lastFrames = fitted.wallFrames;
    resizeBase.lastVeranda = shrunk;
    // 줄어든 벽에서 밀려난 문이 베란다 벽으로 옮겨 오면 베란다를 접고 안의 가구를 들여놓음
    if (veranda && !canAttach(veranda.wall, fitted.openings)) {
      const carried = carryOut(fitted.furniture, next, veranda, null, indoorSpot({ room: next, openings: fitted.openings, veranda: null }));
      set({ room: next, ...fitted, furniture: carried.furniture, veranda: null, selectedId: s.selectedId === VERANDA_ID ? null : s.selectedId, dirty: true, ...recordHistory(s, 'room') });
      return;
    }
    set({ room: next, ...fitted, veranda: shrunk, dirty: true, ...recordHistory(s, 'room') });
  },

  getSnapshot: () => {
    const { room, openings, furniture, wallFrames, interior, facing, hour, veranda, entryway } = get();
    // 화장실은 가구 목록에서 떼어 따로 저장: 화장실을 모르는 이전 버전의 앱에서도 나머지 방이 그대로 열림
    const bathroom = bathroomOf(furniture);
    return { version: 1, room, openings, furniture: (bathroom ? furniture.filter((f) => f !== bathroom) : furniture).map(packFurniture), wallFrames, interior, facing, hour, ...(veranda && { veranda }), ...(entryway && { entryway }), ...(bathroom && { bathroom: packBathroom(bathroom) }) };
  },

  applySnapshot: (snapshot, meta) => {
    // 범위를 벗어난 저장본(수동 편집 등)도 안전하게: 방 크기를 보정하고 벽 밖 요소를 안쪽으로
    const room = normalizeRoom(snapshot.room);
    const veranda = sanitizeVeranda(snapshot.veranda, snapshot.openings, room);
    const bathroom = sanitizeBathroom(snapshot.bathroom, room);
    const furniture = snapshot.furniture.filter((f) => !isBathroom(f.type)).map(sanitizeFurniture);
    const fitted = fitLayout(snapshot.room, room, snapshot.openings, bathroom ? [bathroom, ...furniture] : furniture, sanitizeFrames(snapshot.wallFrames), true, veranda);
    const hour = toHour(snapshot.hour);
    lastRecord = { key: '', time: 0 };
    set({
      room,
      ...fitted,
      veranda,
      entryway: sanitizeEntryway(snapshot.entryway),
      // 다른 레이아웃을 불러오면 되돌리기 기록은 새로 시작
      past: [],
      future: [],
      // 이전 버전 저장본에는 없을 수 있으므로 기본값으로 보정
      interior: normalizeInterior(snapshot.interior),
      facing: toFacing(snapshot.facing),
      ...(hour !== null && { hour }),
      selectedId: null,
      title: meta.title,
      cloudId: meta.id,
      visiting: meta.id !== null,
      dirty: false,
      linkHour: meta.id === null ? null : hour,
      roomId: meta.roomId ?? null,
      roomSavedAt: meta.roomSavedAt ?? null,
    });
  },

  markShared: (id, uploaded) => {
    const s = get();
    const same = (['room', 'openings', 'furniture', 'wallFrames', 'interior', 'facing', 'veranda', 'entryway', 'title'] as const).every((k) => s[k] === uploaded[k]);
    set({ cloudId: id, visiting: false, dirty: !same, linkHour: uploaded.hour });
  },
});

export type LayoutStore = StoreApi<LayoutState>;

/** 내 방과 별개인 배치를 담는 스토어 (원룸 쇼룸) */
export const createLayoutStore = (): LayoutStore => createStore(layoutState);

/** 사용자가 편집하는 내 방. 저장·공유·4컷 시트는 항상 이 스토어만 읽음 */
const myRoom = createLayoutStore();

/** 이 안의 화면은 내 방 대신 주어진 배치를 그림. null 이면 내 방 */
export const LayoutScope = createContext<LayoutStore | null>(null);

/** 지금 화면이 그리는 배치의 스토어 (변화를 직접 구독할 때) */
export const useLayoutSource = (): LayoutStore => useContext(LayoutScope) ?? myRoom;

function useScopedLayout<T>(selector: (s: LayoutState) => T): T {
  return useStore(useLayoutSource(), selector);
}

/** 훅으로 부르면 LayoutScope 를 따르고, getState·subscribe 는 항상 내 방 */
export const useLayoutStore = Object.assign(useScopedLayout, myRoom);

/** 방 안에서 본 문·창문 (베란다가 붙은 벽은 유리 중문 하나로). 훅의 selector 로 씀 */
export const selectRoomOpenings = (s: Pick<LayoutState, 'room' | 'openings' | 'veranda'>) => roomOpenings(s);
