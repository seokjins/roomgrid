import type { Furniture, Opening, Room, Wall } from '../types/layout';
import { footprint, nearestQuarter } from './geometry';

/** 벽을 "침대 · 창문 · 정면"처럼 방 안에서 알아보기 쉬운 이름으로 (순수 함수) */

const PLAIN: Record<Wall, string> = { N: '정면', E: '우측', S: '뒤쪽', W: '좌측' };
const HEADS: Wall[] = ['N', 'E', 'S', 'W'];
/** 벽에서 이만큼 안쪽까지는 벽에 붙인 침대 (cm) */
const NEAR = 40;

/** 침대 머리가 붙은 벽. 침대가 없거나 벽에서 떨어져 있으면 null */
function bedWall(room: Room, furniture: Furniture[]): Wall | null {
  const bed = furniture.find((f) => f.type === 'bed') ?? furniture.find((f) => f.type === 'mattress' || f.type === 'sofabed');
  if (!bed) return null;
  const head = HEADS[nearestQuarter(bed.rotation) / 90];
  const r = footprint(bed);
  const gap = { N: r.y, S: room.depth - r.y - r.h, W: r.x, E: room.width - r.x - r.w }[head];
  return gap <= NEAR ? head : null;
}

export function wallNotes(room: Room, openings: Opening[], furniture: Furniture[]): Record<Wall, string> {
  const bed = bedWall(room, furniture);
  const window = new Set(openings.filter((o) => o.kind === 'window').map((o) => o.wall));
  const name = (w: Wall) => (w === bed ? '침대' : window.has(w) ? '창문' : PLAIN[w]);
  return { N: name('N'), E: name('E'), S: name('S'), W: name('W') };
}

/** 포인트 벽을 처음 켤 때 고를 벽: 침대 머리 쪽, 없으면 정면 */
export const accentStart = (room: Room, furniture: Furniture[]): Wall => bedWall(room, furniture) ?? 'N';
