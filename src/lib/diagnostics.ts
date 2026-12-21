import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import type { Furniture, Opening, Room } from '../types/layout';
import { doorSwing, footprint, rectIntersectsSwing, rectsOverlap } from './geometry';

export interface Conflict {
  id: string;
  type: 'overlap' | 'door';
  ids: string[];
  message: string;
}

const label = (f: Furniture) => FURNITURE_CATALOG[f.type].label;

/** 가구 겹침 + 문 스윙 반경 침범 검사 (순수 함수) */
export function getConflicts(room: Room, openings: Opening[], furniture: Furniture[]): Conflict[] {
  const conflicts: Conflict[] = [];
  const rects = furniture.map(footprint);

  for (let i = 0; i < furniture.length; i++) {
    for (let j = i + 1; j < furniture.length; j++) {
      if (rectsOverlap(rects[i], rects[j])) {
        const a = furniture[i];
        const b = furniture[j];
        conflicts.push({
          id: `overlap:${a.id}:${b.id}`,
          type: 'overlap',
          ids: [a.id, b.id],
          message: `${label(a)} · ${label(b)} 겹침`,
        });
      }
    }
  }

  for (const op of openings) {
    if (op.kind !== 'door') continue;
    const swing = doorSwing(op, room);
    furniture.forEach((f, i) => {
      if (rectIntersectsSwing(rects[i], swing)) {
        conflicts.push({
          id: `door:${op.id}:${f.id}`,
          type: 'door',
          ids: [f.id],
          message: `${label(f)}이(가) 문 스윙 반경 침범`,
        });
      }
    });
  }

  return conflicts;
}
