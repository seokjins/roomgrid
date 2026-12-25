import { useCallback } from 'react';
import { getWall, type WallPattern } from '../../data/interiorCatalog';
import { useLayoutStore } from '../../store/layoutStore';
import type { Wall } from '../../types/layout';

/** 벽마다 지금 바른 마감의 종류 (포인트 벽 포함) */
export function usePatternOf(): (wall: Wall) => WallPattern {
  const base = useLayoutStore((s) => s.interior.wallId);
  const wall = useLayoutStore((s) => s.interior.accentWall?.wall);
  const accent = useLayoutStore((s) => s.interior.accentWall?.wallId);
  return useCallback((w: Wall) => getWall(accent && w === wall ? accent : base).pattern as WallPattern, [base, wall, accent]);
}
