import type { RoomTemplate } from '../data/templates';
import { useLayoutStore } from '../store/layoutStore';
import { pauseDay } from '../store/dayClock';
import { useUiStore } from '../store/uiStore';
import { keepCurrentWork, markTemplate } from './myRooms';
import { setUrlLayoutId } from './snapshot';

/** 방에 놓은 것이 하나라도 있는지: 가구·액자·내부 벽·화장실·베란다·현관. 문과 창문은 모든 방에 있으므로 세지 않음 */
export function hasAnything(): boolean {
  const { furniture, wallFrames, veranda, entryway } = useLayoutStore.getState();
  return furniture.length > 0 || wallFrames.length > 0 || veranda !== null || entryway !== null;
}

/**
 * 방을 템플릿으로 바꿈. 하던 방은 되돌리기 한 번으로 돌아오고, 저장하지 않은 작업은 자동 보관에도 남김. 보관하지 못했으면 false.
 * 2D 도면은 방 크기에 맞춰 저절로 커지고 작아지므로 3D 시점만 처음으로 돌린다.
 */
export function loadTemplate({ name, layout }: RoomTemplate): boolean {
  const kept = keepCurrentWork();
  // 재생 중이던 시계가 템플릿의 시각을 덮지 않게
  pauseDay();
  useLayoutStore.getState().loadWhole(layout, name);
  markTemplate(useLayoutStore.getState().getSnapshot());
  setUrlLayoutId(null);
  useUiStore.getState().showWholeRoom();
  return kept;
}
