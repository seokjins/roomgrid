import { create } from 'zustand';
import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import { DEFAULT_OPENINGS, DEFAULT_ROOM, createMockFurniture } from '../data/mockLayout';
import { placeFurniture } from '../lib/geometry';
import type { Furniture, FurnitureType, Opening, Room, Rotation } from '../types/layout';

interface LayoutState {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  selectedId: string | null;
  addFurniture: (type: FurnitureType) => void;
  /** 원하는 중심점으로 이동 (스냅·벽 제한은 내부에서 처리) */
  moveFurniture: (id: string, cx: number, cy: number) => void;
  rotateFurniture: (id: string) => void;
  removeFurniture: (id: string) => void;
  select: (id: string | null) => void;
  reset: () => void;
}

let seq = 0;
const newId = (type: FurnitureType) => `${type}-${Date.now().toString(36)}-${++seq}`;

export const useLayoutStore = create<LayoutState>()((set, get) => ({
  room: DEFAULT_ROOM,
  openings: DEFAULT_OPENINGS,
  furniture: createMockFurniture(),
  selectedId: null,

  addFurniture: (type) => {
    const { room } = get();
    const { w, d, h } = FURNITURE_CATALOG[type];
    const base = { w, d, h, rotation: 0 as Rotation };
    const pos = placeFurniture(base, room.width / 2, room.depth / 2, room);
    const item: Furniture = { id: newId(type), type, ...base, ...pos };
    set((s) => ({ furniture: [...s.furniture, item], selectedId: item.id }));
  },

  moveFurniture: (id, cx, cy) => {
    const { room, furniture } = get();
    const target = furniture.find((f) => f.id === id);
    if (!target) return;
    const pos = placeFurniture(target, cx, cy, room);
    if (pos.x === target.x && pos.y === target.y) return; // 변화 없으면 렌더 생략
    set({ furniture: furniture.map((f) => (f.id === id ? { ...f, ...pos } : f)) });
  },

  rotateFurniture: (id) => {
    const { room, furniture } = get();
    set({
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
    })),

  select: (id) => set({ selectedId: id }),

  reset: () => set({ room: DEFAULT_ROOM, openings: DEFAULT_OPENINGS, furniture: createMockFurniture(), selectedId: null }),
}));
