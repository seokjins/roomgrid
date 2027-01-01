import type { RoomTemplate } from '../data/templates';
import { useLayoutStore } from '../store/layoutStore';
import { useCloudStore } from '../store/cloudStore';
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
 */
function loadTemplate({ name, layout }: RoomTemplate): boolean {
  const kept = keepCurrentWork();
  // 재생 중이던 시계가 템플릿의 시각을 덮지 않게
  pauseDay();
  useLayoutStore.getState().loadWhole(layout, name);
  markTemplate(useLayoutStore.getState().getSnapshot());
  setUrlLayoutId(null);
  return kept;
}

/**
 * 쇼룸에서 구경하던 원룸을 내 방에 불러오고 쇼룸을 닫음.
 * 확인창이 사라지고 눌린 표시가 풀리는 것이 먼저 보이도록 한 프레임 뒤에 한다. 내 방의 배치와 쇼룸 닫기를 같은 갱신으로 묶으므로,
 * 3D 는 보고 있던 모형을 그대로 이어 쓰고 처음부터 다시 만들지 않는다.
 */
export function moveIn(template: RoomTemplate) {
  requestAnimationFrame(() => {
    const ui = useUiStore.getState();
    if (ui.showroom !== template.id) return;
    const kept = loadTemplate(template);
    ui.setMobileDrawerOpen(false);
    ui.closeShowroom(true);
    // 휴대폰의 3D 화면에는 되돌리기 버튼이 없으므로 알림에 함께 둠
    const undo = { label: '되돌리기', run: () => useLayoutStore.getState().undo() };
    const { showToast } = useCloudStore.getState();
    if (kept) showToast('success', `‘${template.name}’을 내 방에 불러왔어요. 되돌리기로 이전 방을 복구할 수 있어요`, 6000, undo);
    else showToast('error', '저장 공간이 부족해 하던 방을 보관하지 못했어요. 필요하면 지금 되돌리기를 눌러 주세요', 8000, undo);
  });
}
