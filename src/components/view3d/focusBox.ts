import { Vector3 } from 'three';
import { isWallMounted } from '../../data/furnitureCatalog';
import { restHeight } from '../../lib/footprints';
import { mountHeight } from '../../lib/wallUnits';
import { offWall } from '../../lib/interiorView';
import type { LayoutState } from '../../store/layoutStore';
import { FLOOR_Y, M, toWorld } from './coords';

/** 카메라가 바라볼 가구·액자의 가운데와 크기 (m) */
export function focusBox(id: string, { furniture, wallFrames, room }: Pick<LayoutState, 'furniture' | 'wallFrames' | 'room'>): { center: Vector3; radius: number } | null {
  const f = furniture.find((x) => x.id === id);
  if (f) {
    const [x, z] = toWorld(f.x, f.y, room);
    return { center: new Vector3(x, FLOOR_Y + M(isWallMounted(f.type) ? mountHeight(f, room) : restHeight(f, furniture)) + M(f.h) / 2, z), radius: M(Math.hypot(f.w, f.d, f.h)) / 2 };
  }
  const w = wallFrames.find((x) => x.id === id);
  if (!w) return null;
  const { x, z } = offWall(w.wall, w.offset + w.width / 2, 0.04, room);
  return { center: new Vector3(x, FLOOR_Y + M(w.mountHeight + w.height / 2), z), radius: M(Math.hypot(w.width, w.height)) / 2 };
}
