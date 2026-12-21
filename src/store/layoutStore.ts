import { create } from 'zustand';
import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import { DEFAULT_INTERIOR, normalizeInterior } from '../data/interiorCatalog';
import { DEFAULT_OPENINGS, DEFAULT_ROOM, createMockFurniture } from '../data/mockLayout';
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

  addFurniture: (type: FurnitureType) => void;
  /** 원하는 중심점으로 이동 (스냅·벽 제한은 내부에서 처리) */
  moveFurniture: (id: string, cx: number, cy: number) => void;
  rotateFurniture: (id: string) => void;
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

let seq = 0;
const newId = (type: FurnitureType) => `${type}-${Date.now().toString(36)}-${++seq}`;

const initialLayout = () => ({
  room: DEFAULT_ROOM,
  openings: DEFAULT_OPENINGS,
  furniture: createMockFurniture(),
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

  addFurniture: (type) => {
    const { room } = get();
    const { w, d, h } = FURNITURE_CATALOG[type];
    const base = { w, d, h, rotation: 0 as Rotation };
    const pos = placeFurniture(base, room.width / 2, room.depth / 2, room);
    const item: Furniture = { id: newId(type), type, ...base, ...pos };
    set((s) => ({ furniture: [...s.furniture, item], selectedId: item.id, dirty: true }));
  },

  moveFurniture: (id, cx, cy) => {
    const { room, furniture } = get();
    const target = furniture.find((f) => f.id === id);
    if (!target) return;
    const pos = placeFurniture(target, cx, cy, room);
    if (pos.x === target.x && pos.y === target.y) return; // 변화 없으면 렌더 생략
    set({ furniture: furniture.map((f) => (f.id === id ? { ...f, ...pos } : f)), dirty: true });
  },

  rotateFurniture: (id) => {
    const { room, furniture } = get();
    set({
      dirty: true,
      furniture: furniture.map((f) => {
        if (f.id !== id) return f;
        const rotation = ((f.rotation + 90) % 360) as Rotation;
        const pos = placeFurniture({ ...f, rotation }, f.x, f.y, room);
        return { ...f, rotation, ...pos };
      }),
    });
  },

  removeFurniture: (id) =>
    set((s) => ({
      furniture: s.furniture.filter((f) => f.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
      dirty: true,
    })),

  select: (id) => set({ selectedId: id }),

  reset: () => set(initialLayout()),

  setTitle: (title) => set({ title, dirty: true }),
  setOptionName: (optionName) => set({ optionName, dirty: true }),
  setInterior: (patch) => set((s) => ({ interior: { ...s.interior, ...patch }, dirty: true })),
  setFacing: (facing) => set({ facing, dirty: true }),
  setHour: (hour) => set({ hour: Math.min(Math.max(hour, MIN_HOUR), MAX_HOUR) }),

  resizeRoom: (patch) => {
    const { room, openings, furniture } = get();
    const next = normalizeRoom({ ...room, ...patch });
    if (next.width === room.width && next.depth === room.depth && next.wallHeight === room.wallHeight) return;
    if (!resizeBase || resizeBase.lastOpenings !== openings || resizeBase.lastFurniture !== furniture) {
      resizeBase = { room, openings, furniture, lastOpenings: openings, lastFurniture: furniture };
    }
    const fitted = fitLayout(resizeBase.room, next, resizeBase.openings, resizeBase.furniture);
    resizeBase.lastOpenings = fitted.openings;
    resizeBase.lastFurniture = fitted.furniture;
    set({ room: next, ...fitted, dirty: true });
  },

  getSnapshot: () => {
    const { room, openings, furniture, interior, facing } = get();
    return { version: 1, room, openings, furniture, interior, facing };
  },

  applySnapshot: (snapshot, meta) => {
    // 범위를 벗어난 저장본(수동 편집 등)도 안전하게: 방 크기를 보정하고 벽 밖 요소를 안쪽으로
    const room = normalizeRoom(snapshot.room);
    const fitted = fitLayout(snapshot.room, room, snapshot.openings, snapshot.furniture);
    set({
      room,
      ...fitted,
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
