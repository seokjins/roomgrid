import { useMemo } from 'react';
import { getConflicts } from '../lib/diagnostics';
import { useLayoutStore } from '../store/layoutStore';

/** 현재 레이아웃의 충돌 목록과 충돌 가구 id 집합, 가구에 막힌 문 id 집합 */
export function useConflicts() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore((s) => s.openings);
  const furniture = useLayoutStore((s) => s.furniture);
  const wallFrames = useLayoutStore((s) => s.wallFrames);

  return useMemo(() => {
    const conflicts = getConflicts(room, openings, furniture, wallFrames);
    const conflictIds = new Set(conflicts.flatMap((c) => c.ids));
    const blockedDoors = new Set(conflicts.flatMap((c) => (c.type === 'door' ? [c.id.split(':')[1]] : [])));
    return { conflicts, conflictIds, blockedDoors };
  }, [room, openings, furniture, wallFrames]);
}
