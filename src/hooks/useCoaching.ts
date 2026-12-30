import { useMemo } from 'react';
import { getCoaching } from '../lib/coaching';
import { selectRoomOpenings, useLayoutStore } from '../store/layoutStore';

/** 현재 배치·방위 기준 환경 코칭 목록 */
export function useCoaching() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore(selectRoomOpenings);
  const furniture = useLayoutStore((s) => s.furniture);
  const facing = useLayoutStore((s) => s.facing);
  return useMemo(() => getCoaching(room, openings, furniture, facing), [room, openings, furniture, facing]);
}
