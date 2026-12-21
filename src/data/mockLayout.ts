import type { Furniture, FurnitureType, Opening, Room, Rotation } from '../types/layout';
import { FURNITURE_CATALOG } from './furnitureCatalog';

export const DEFAULT_ROOM: Room = { width: 360, depth: 320, wallHeight: 240 };

export const DEFAULT_OPENINGS: Opening[] = [
  { id: 'window-s', kind: 'window', wall: 'S', offset: 120, width: 120, sillHeight: 90, height: 120 },
  // 방 안에서 북쪽 벽을 볼 때 오른쪽(동쪽) 경첩, 방 안쪽으로 열림
  { id: 'door-n', kind: 'door', wall: 'N', offset: 260, width: 90, hinge: 'right', swing: 'inward', height: 210 },
];

function make(id: string, type: FurnitureType, x: number, y: number, rotation: Rotation = 0): Furniture {
  const { w, d, h } = FURNITURE_CATALOG[type];
  return { id, type, x, y, w, d, h, rotation };
}

/** 초기 배치: 충돌 0건이 되도록 구성 (x, y = 중심점) */
export function createMockFurniture(): Furniture[] {
  return [
    make('bed-1', 'bed', 50, 100),
    make('nightstand-1', 'nightstand', 120, 20),
    make('bookshelf-1', 'bookshelf', 200, 15),
    // 책상은 뒷면(-z)이 남쪽 창가 벽을 향하도록 180°, 의자는 책상을 바라보도록 180°
    make('desk-1', 'desk', 200, 290, 180),
    make('chair-1', 'chair', 202.5, 232.5, 180),
    make('wardrobe-1', 'wardrobe', 330, 165, 90),
  ];
}
