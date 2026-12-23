import { create } from 'zustand';
import { DEFAULT_INTERIOR, normalizeInterior } from '../data/interiorCatalog';
import { DEFAULT_OPENINGS, DEFAULT_ROOM, createMockFurniture } from '../data/mockLayout';
import { defaultSize, normalizeSize, resizedPosition, type FurnitureSize } from '../lib/furnitureSize';
import { placeFurniture } from '../lib/geometry';
import { nudgeMove, snapMove } from '../lib/planGuides';
import { fitLayout, normalizeRoom } from '../lib/roomSize';
import { MAX_HOUR, MIN_HOUR } from '../lib/sun';
import { clampOpeningSize, defaultOpening, placeOpening, resizedOffset } from '../lib/openings';
import type {
  DoorHinge,
  DoorSwingDir,
  Facing,
  Furniture,
  FurnitureType,
  InteriorSettings,
  LayoutSnapshot,
  Opening,
  OptionName,
  Room,
  Rotation,
  Wall,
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

export const DEFAULT_TITLE = '내 방';

interface LayoutState {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  selectedId: string | null;

  /** 클라우드 메타데이터 */
  title: string;
  optionName: OptionName;
  /** 마지막으로 저장/불러온 Supabase 행 id */
  cloudId: string | null;
  /** cloudId 이후 변경 사항이 있는지 */
  dirty: boolean;

  /** 마감재·조명 (room_data 에 함께 저장) */
  interior: InteriorSettings;
  /** 창문 방위 (room_data 에 함께 저장) */
  facing: Facing;
  /** 시뮬레이션 시각 6~24 (보기 전용, 저장하지 않음) */
  hour: number;

  /** 되돌리기/다시 실행 기록 (방·창문·가구 배치만 대상) */
  past: HistoryEntry[];
  future: HistoryEntry[];
  undo: () => void;
  redo: () => void;

  addFurniture: (type: FurnitureType) => void;
  /** 원하는 중심점으로 이동 (그리드·정렬 스냅과 벽 제한은 내부에서 처리) */
  moveFurniture: (id: string, cx: number, cy: number) => void;
  /** 방향키 이동: 다음 10cm 눈금으로 (fine 이면 1cm 씩) */
  nudgeFurniture: (id: string, dirX: number, dirY: number, fine: boolean) => void;
  rotateFurniture: (id: string) => void;
  /** 가구 치수 변경 (종류별·방 크기 범위 보정, 벽 밖으로 나가지 않게 위치 보정) */
  resizeFurniture: (id: string, patch: Partial<FurnitureSize>) => void;
  removeFurniture: (id: string) => void;
  /**
   * 문·창문을 벽 위 원하는 위치로 (다른 벽으로 옮기기 포함).
   * 모서리 10cm·다른 개구부 간격을 지키는 가장 가까운 자리로 보정. 그 벽에 자리가 없으면 false.
   */
  moveOpening: (id: string, wall: Wall, offset: number) => boolean;
  /** 문·창문 치수·경첩·열림 방향 변경 (방·벽 범위로 보정, 폭은 가운데/붙은 모서리 기준으로 조정) */
  updateOpening: (id: string, patch: OpeningPatch) => void;
  /** 처음 위치·크기로 되돌림 */
  resetOpening: (id: string) => void;
  /** 가구 또는 문·창문 선택 (id 는 서로 겹치지 않음) */
  select: (id: string | null) => void;
  reset: () => void;

  setTitle: (title: string) => void;
  setOptionName: (name: OptionName) => void;
  setInterior: (patch: Partial<InteriorSettings>) => void;
  setFacing: (facing: Facing) => void;
  setHour: (hour: number) => void;
  /** 방 크기 변경 (범위·10cm 스냅 보정, 창문·문·가구 자동 보정) */
  resizeRoom: (patch: Partial<Room>) => void;
  getSnapshot: () => LayoutSnapshot;
  applySnapshot: (snapshot: LayoutSnapshot, meta: { id: string; title: string; optionName: OptionName }) => void;
  markSaved: (id: string) => void;
}

/**
 * 방 크기 조정의 기준 상태. 슬라이더로 줄였다 다시 늘려도 가구·창문이 원래 자리로 돌아오도록
 * 매번 이 기준에서 다시 계산한다. 크기 조정 외의 편집으로 배열이 바뀌면 기준을 새로 잡는다.
 */
let resizeBase: {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  lastOpenings: Opening[];
  lastFurniture: Furniture[];
} | null = null;

/**
 * 치수 조정의 기준 가구. +/− 를 연달아 눌러 벽에 밀렸다가 다시 줄여도 원래 자리로 돌아오도록
 * 같은 가구를 연속으로 조정하는 동안에는 이 기준에서 위치를 다시 계산한다.
 */
let sizeBase: { id: string; item: Furniture; last: Furniture[] } | null = null;

export interface HistoryEntry {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
}

const HISTORY_LIMIT = 60;
/** 같은 대상을 이 시간 안에 연속 편집하면(드래그·연속 클릭·슬라이더) 하나의 기록으로 합침 */
const MERGE_MS = 800;
let lastRecord = { key: '', time: 0 };

/** 변경 직전 상태를 기록하는 patch. key 가 같고 직전 기록과 가까우면 합침(null 이면 항상 새 기록) */
function recordHistory(s: Pick<LayoutState, 'room' | 'openings' | 'furniture' | 'past'>, key: string | null) {
  const now = Date.now();
  if (key && key === lastRecord.key && now - lastRecord.time < MERGE_MS) {
    lastRecord.time = now;
    return {};
  }
  lastRecord = { key: key ?? '', time: now };
  return {
    past: [...s.past, { room: s.room, openings: s.openings, furniture: s.furniture }].slice(-HISTORY_LIMIT),
    future: [] as HistoryEntry[],
  };
}

function pick<T extends object, K extends keyof T>(obj: T, keys: K[]): Partial<Pick<T, K>> {
  const out: Partial<Pick<T, K>> = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

let seq = 0;
const newId = (type: FurnitureType) => `${type}-${Date.now().toString(36)}-${++seq}`;

/** 되돌리기 후에도 선택을 유지할지: 가구든 문·창문이든 아직 존재하면 유지 */
const keepSelection = (entry: HistoryEntry, id: string | null) =>
  id && (entry.furniture.some((f) => f.id === id) || entry.openings.some((o) => o.id === id)) ? id : null;

const initialLayout = () => ({
  room: DEFAULT_ROOM,
  openings: DEFAULT_OPENINGS,
  furniture: createMockFurniture(),
  past: [] as HistoryEntry[],
  future: [] as HistoryEntry[],
  selectedId: null,
  title: DEFAULT_TITLE,
  optionName: 'A' as OptionName,
  cloudId: null,
  dirty: false,
  interior: { ...DEFAULT_INTERIOR },
  facing: 'S' as Facing,
  hour: 14,
});

export const useLayoutStore = create<LayoutState>()((set, get) => ({
  ...initialLayout(),

  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    lastRecord = { key: '', time: 0 };
    set({
      ...prev,
      past: s.past.slice(0, -1),
      future: [{ room: s.room, openings: s.openings, furniture: s.furniture }, ...s.future].slice(0, HISTORY_LIMIT),
      selectedId: keepSelection(prev, s.selectedId),
      dirty: true,
    });
  },

  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    lastRecord = { key: '', time: 0 };
    set({
      ...next,
      past: [...s.past, { room: s.room, openings: s.openings, furniture: s.furniture }].slice(-HISTORY_LIMIT),
      future: s.future.slice(1),
      selectedId: keepSelection(next, s.selectedId),
      dirty: true,
    });
  },

  addFurniture: (type) => {
    const s = get();
    const { room } = s;
    const sized = normalizeSize({ type, ...defaultSize(type), rotation: 0 as Rotation }, room);
    const base = { w: sized.w, d: sized.d, h: sized.h, rotation: 0 as Rotation };
    const pos = placeFurniture(base, room.width / 2, room.depth / 2, room);
    const item: Furniture = { id: newId(type), type, ...base, ...pos };
    set({ furniture: [...s.furniture, item], selectedId: item.id, dirty: true, ...recordHistory(s, null) });
  },

  moveFurniture: (id, cx, cy) => {
    const s = get();
    const target = s.furniture.find((f) => f.id === id);
    if (!target) return;
    const pos = snapMove(target, cx, cy, s.room, s.furniture);
    if (pos.x === target.x && pos.y === target.y) return; // 변화 없으면 렌더 생략
    set({
      furniture: s.furniture.map((f) => (f.id === id ? { ...f, ...pos } : f)),
      dirty: true,
      ...recordHistory(s, `move:${id}`),
    });
  },

  nudgeFurniture: (id, dirX, dirY, fine) => {
    const s = get();
    const target = s.furniture.find((f) => f.id === id);
    if (!target) return;
    const pos = nudgeMove(target, dirX, dirY, fine, s.room);
    if (pos.x === target.x && pos.y === target.y) return;
    set({
      furniture: s.furniture.map((f) => (f.id === id ? { ...f, ...pos } : f)),
      dirty: true,
      ...recordHistory(s, `move:${id}`),
    });
  },

  rotateFurniture: (id) => {
    const s = get();
    set({
      dirty: true,
      ...recordHistory(s, null),
      furniture: s.furniture.map((f) => {
        if (f.id !== id) return f;
        const rotation = ((f.rotation + 90) % 360) as Rotation;
        // 회전하면 가로·세로가 바뀌므로 방보다 길어지는 경우 치수도 함께 보정
        const turned = normalizeSize({ ...f, rotation }, s.room);
        const pos = placeFurniture(turned, f.x, f.y, s.room);
        return { ...turned, ...pos };
      }),
    });
  },

  resizeFurniture: (id, patch) => {
    const s = get();
    const cur = s.furniture.find((f) => f.id === id);
    if (!cur) return;
    if (!sizeBase || sizeBase.id !== id || sizeBase.last !== s.furniture) sizeBase = { id, item: cur, last: s.furniture };
    const size = normalizeSize({ ...cur, ...patch }, s.room);
    if (size.w === cur.w && size.d === cur.d && size.h === cur.h) return;
    const pos = resizedPosition(sizeBase.item, size, s.room);
    const furniture = s.furniture.map((f) => (f.id === id ? { ...f, w: size.w, d: size.d, h: size.h, ...pos } : f));
    sizeBase.last = furniture;
    set({ furniture, dirty: true, ...recordHistory(s, `size:${id}`) });
  },

  removeFurniture: (id) => {
    const s = get();
    set({
      furniture: s.furniture.filter((f) => f.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
      dirty: true,
      ...recordHistory(s, null),
    });
  },

  moveOpening: (id, wall, offset) => {
    const s = get();
    const cur = s.openings.find((o) => o.id === id);
    if (!cur) return false;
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
    if (!cur) return;
    // 종류에 맞는 필드만 반영 (창문에 경첩 등은 무시)
    const merged =
      cur.kind === 'door'
        ? { ...cur, ...pick(patch, ['width', 'height', 'hinge', 'swing']) }
        : { ...cur, ...pick(patch, ['width', 'height', 'sillHeight']) };
    const sized = clampOpeningSize(merged, s.room, s.openings);
    const desired = sized.width === cur.width ? cur.offset : resizedOffset(cur, sized.width, s.room);
    const next = placeOpening(sized, cur.wall, desired, s.room, s.openings) ?? sized;
    const same = (Object.keys(next) as (keyof typeof next)[]).every((k) => next[k] === cur[k as keyof typeof cur]);
    if (same) return;
    set({
      openings: s.openings.map((o) => (o.id === id ? next : o)),
      dirty: true,
      ...recordHistory(s, `opening-size:${id}`),
    });
  },

  resetOpening: (id) => {
    const s = get();
    const cur = s.openings.find((o) => o.id === id);
    if (!cur) return;
    const base = defaultOpening(cur, s.room);
    // 기본 자리가 다른 개구부와 겹치면 가장 가까운 빈 자리로
    const next = placeOpening(base, base.wall, base.offset, s.room, s.openings) ?? clampOpeningSize(base, s.room, s.openings);
    set({ openings: s.openings.map((o) => (o.id === id ? next : o)), dirty: true, ...recordHistory(s, null) });
  },

  select: (id) => set({ selectedId: id }),

  reset: () => {
    lastRecord = { key: '', time: 0 };
    set(initialLayout());
  },

  setTitle: (title) => set({ title, dirty: true }),
  setOptionName: (optionName) => set({ optionName, dirty: true }),
  setInterior: (patch) => set((s) => ({ interior: { ...s.interior, ...patch }, dirty: true })),
  setFacing: (facing) => set({ facing, dirty: true }),
  setHour: (hour) => set({ hour: Math.min(Math.max(hour, MIN_HOUR), MAX_HOUR) }),

  resizeRoom: (patch) => {
    const s = get();
    const { room, openings, furniture } = s;
    const next = normalizeRoom({ ...room, ...patch });
    if (next.width === room.width && next.depth === room.depth && next.wallHeight === room.wallHeight) return;
    if (!resizeBase || resizeBase.lastOpenings !== openings || resizeBase.lastFurniture !== furniture) {
      resizeBase = { room, openings, furniture, lastOpenings: openings, lastFurniture: furniture };
    }
    const fitted = fitLayout(resizeBase.room, next, resizeBase.openings, resizeBase.furniture);
    resizeBase.lastOpenings = fitted.openings;
    resizeBase.lastFurniture = fitted.furniture;
    set({ room: next, ...fitted, dirty: true, ...recordHistory(s, 'room') });
  },

  getSnapshot: () => {
    const { room, openings, furniture, interior, facing } = get();
    return { version: 1, room, openings, furniture, interior, facing };
  },

  applySnapshot: (snapshot, meta) => {
    // 범위를 벗어난 저장본(수동 편집 등)도 안전하게: 방 크기를 보정하고 벽 밖 요소를 안쪽으로
    const room = normalizeRoom(snapshot.room);
    const fitted = fitLayout(snapshot.room, room, snapshot.openings, snapshot.furniture);
    lastRecord = { key: '', time: 0 };
    set({
      room,
      ...fitted,
      // 다른 레이아웃을 불러오면 되돌리기 기록은 새로 시작
      past: [],
      future: [],
      // 이전 버전 저장본에는 없을 수 있으므로 기본값으로 보정
      interior: normalizeInterior(snapshot.interior),
      facing: toFacing(snapshot.facing),
      selectedId: null,
      title: meta.title,
      optionName: meta.optionName,
      cloudId: meta.id,
      dirty: false,
    });
  },

  markSaved: (id) => set({ cloudId: id, dirty: false }),
}));
