import { FURNITURE_CATALOG, isFloorDecor, isPartition } from '../data/furnitureCatalog';
import type { Furniture, Opening, Room, WallFrame } from '../types/layout';
import { blocksWalkway } from './access';
import { footprintParts, surfaceUnder } from './footprints';
import { doorSwing, doorwayRect, rectIntersectsSwing, rectsOverlap } from './geometry';
import { OPENING_LABEL } from './openings';
import { frameOpeningOverlaps, framesOverlap } from './wallFrames';

/** 바깥으로 열리는 문 앞에 비워 둬야 하는 깊이 (cm) */
export const DOORWAY_DEPTH = 60;

export interface Conflict {
  id: string;
  type: 'overlap' | 'door' | 'passage' | 'frame';
  ids: string[];
  message: string;
}

const label = (f: Furniture) => FURNITURE_CATALOG[f.type].label;

/** 받침이 있으면 '이', 없으면 '가' */
const withSubject = (name: string) => `${name}${(name.charCodeAt(name.length - 1) - 0xac00) % 28 > 0 ? '이' : '가'}`;

/** 펼치거나 세워 두면 방을 가르는 것: 걸어 들어갈 자리가 끊기는지까지 검사 */
const splitsRoom = (f: Furniture) => f.type === 'dryingRack' || isPartition(f.type);

/**
 * 가구 겹침 + 문 스윙 반경 침범 + 빨래건조대·파티션의 통로 막음 + 액자와 문·창문 겹침 검사 (순수 함수).
 * 러그는 바닥 장식이라 검사하지 않고, 상판 위에 올린 미니 화분은 받치는 가구와의 겹침으로 보지 않는다.
 */
export function getConflicts(room: Room, openings: Opening[], all: Furniture[], frames: WallFrame[] = []): Conflict[] {
  const conflicts: Conflict[] = [];
  const furniture = all.filter((f) => !isFloorDecor(f.type));
  const parts = furniture.map(footprintParts);
  const hosts = furniture.map((f) => surfaceUnder(f, furniture)?.id);
  const touching = (i: number, j: number) => parts[i].some((a) => parts[j].some((b) => rectsOverlap(a, b)));

  for (let i = 0; i < furniture.length; i++) {
    for (let j = i + 1; j < furniture.length; j++) {
      if (hosts[i] === furniture[j].id || hosts[j] === furniture[i].id) continue;
      if (touching(i, j)) {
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
      if (hosts[i]) return;
      const hit = parts[i].some((r) => (doorway ? rectsOverlap(r, doorway) : rectIntersectsSwing(r, swing)));
      if (hit) {
        conflicts.push({
          id: `door:${op.id}:${f.id}`,
          type: 'door',
          ids: [f.id],
          message: doorway ? `${withSubject(label(f))} 문 앞 통로를 막음` : `${withSubject(label(f))} 문 스윙 반경 침범`,
        });
      }
    });
  }

  for (const f of furniture) {
    if (!splitsRoom(f) || conflicts.some((c) => c.type === 'door' && c.ids.includes(f.id))) continue;
    if (blocksWalkway(f, room, openings, furniture)) {
      conflicts.push({ id: `passage:${f.id}`, type: 'passage', ids: [f.id], message: `${withSubject(label(f))} 주 통로를 막음` });
    }
  }

  frames.forEach((f, i) => {
    for (const o of frameOpeningOverlaps(f, openings)) {
      conflicts.push({ id: `frame:${f.id}:${o.id}`, type: 'frame', ids: [f.id], message: `액자가 ${OPENING_LABEL[o.kind]}과 겹침` });
    }
    for (const g of frames.slice(i + 1)) {
      if (framesOverlap(f, g)) conflicts.push({ id: `frame:${f.id}:${g.id}`, type: 'frame', ids: [f.id, g.id], message: '액자끼리 겹침' });
    }
  });

  return conflicts;
}
