import { create } from 'zustand';
import { DEFAULT_INTERIOR, normalizeInterior } from '../data/interiorCatalog';
import { DEFAULT_OPENINGS, DEFAULT_ROOM, createMockFurniture } from '../data/mockLayout';
import { defaultSize, normalizeSize, resizedPosition, type FurnitureSize } from '../lib/furnitureSize';
import { placeFurniture } from '../lib/geometry';
import { fitLayout, normalizeRoom } from '../lib/roomSize';
import { MAX_HOUR, MIN_HOUR } from '../lib/sun';
import type {
  Facing,
  Furniture,
  FurnitureType,
  InteriorSettings,
  LayoutSnapshot,
  Opening,
  OptionName,
  Room,
  Rotation,
} from '../types/layout';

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
  /** 원하는 중심점으로 이동 (스냅·벽 제한은 내부에서 처리) */
  moveFurniture: (id: string, cx: number, cy: number) => void;
  rotateFurniture: (id: string) => void;
  /** 가구 치수 변경 (종류별·방 크기 범위 보정, 벽 밖으로 나가지 않게 위치 보정) */
  resizeFurniture: (id: string, patch: Partial<FurnitureSize>) => void;
  removeFurniture: (id: string) => void;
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

let seq = 0;
const newId = (type: FurnitureType) => `${type}-${Date.now().toString(36)}-${++seq}`;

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
      selectedId: prev.furniture.some((f) => f.id === s.selectedId) ? s.selectedId : null,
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
      selectedId: next.furniture.some((f) => f.id === s.selectedId) ? s.selectedId : null,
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
    const pos = placeFurniture(target, cx, cy, s.room);
    if (pos.x === target.x && pos.y === target.y) return; // 변화 없으면 렌더 생략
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
