import { getConflicts } from '../lib/diagnostics';
import { selectRoomOpenings, useLayoutStore } from '../store/layoutStore';
import type { Furniture, Opening, Room, WallFrame } from '../types/layout';

function inspect(room: Room, openings: Opening[], furniture: Furniture[], wallFrames: WallFrame[]) {
  const conflicts = getConflicts(room, openings, furniture, wallFrames);
  const conflictIds = new Set(conflicts.flatMap((c) => c.ids));
  const blockedDoors = new Set(conflicts.flatMap((c) => (c.type === 'door' ? [c.id.split(':')[1]] : [])));
  return { conflicts, conflictIds, blockedDoors };
}

/** 마지막으로 검사한 배치 둘(내 방과 쇼룸). 2D·3D·진단 바가 같은 배치를 저마다 다시 검사하지 않게 함께 씀 */
let seen: { of: Parameters<typeof inspect>; result: ReturnType<typeof inspect> }[] = [];

/** 현재 레이아웃의 충돌 목록과 충돌 가구 id 집합, 가구에 막힌 문 id 집합 */
export function useConflicts() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore(selectRoomOpenings);
  const furniture = useLayoutStore((s) => s.furniture);
  const wallFrames = useLayoutStore((s) => s.wallFrames);

  const of: Parameters<typeof inspect> = [room, openings, furniture, wallFrames];
  let hit = seen.find((s) => s.of.every((v, i) => v === of[i]));
  if (!hit) seen = [(hit = { of, result: inspect(...of) }), ...seen].slice(0, 2);
  return hit.result;
}
