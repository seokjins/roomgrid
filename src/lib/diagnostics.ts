import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import type { Furniture, Opening, Room } from '../types/layout';
import { doorSwing, doorwayRect, footprint, rectIntersectsSwing, rectsOverlap } from './geometry';

/** 바깥으로 열리는 문 앞에 비워 둬야 하는 깊이 (cm) */
export const DOORWAY_DEPTH = 60;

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
    // 안여닫이: 문짝이 도는 부채꼴 / 밖여닫이: 부채꼴은 방 밖이므로 문 앞 드나드는 자리(60cm)만 검사
    const doorway = swing.inward ? null : doorwayRect(op, room, DOORWAY_DEPTH);
    furniture.forEach((f, i) => {
      const hit = doorway ? rectsOverlap(rects[i], doorway) : rectIntersectsSwing(rects[i], swing);
      if (hit) {
        conflicts.push({
          id: `door:${op.id}:${f.id}`,
          type: 'door',
          ids: [f.id],
          message: doorway ? `${label(f)}이(가) 문 앞 통로를 막음` : `${label(f)}이(가) 문 스윙 반경 침범`,
        });
      }
    });
  }

  return conflicts;
}
