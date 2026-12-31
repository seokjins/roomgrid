import { useCloudStore } from '../store/cloudStore';
import { useLayoutStore, type MoveStart } from '../store/layoutStore';
import type { Veranda, VerandaFloor } from '../types/layout';

const toast = (text: string) => useCloudStore.getState().showToast('info', text, 4000);

/** 베란다를 붙임. 이미 있으면 그 베란다를 고름 */
export function addVerandaOrExplain() {
  const result = useLayoutStore.getState().addVeranda();
  if (result === 'exists') toast('베란다는 방에 하나만 둘 수 있어요. 지금 있는 베란다를 골랐어요');
  else if (result === 'no-wall') toast('네 벽에 모두 문이 있어 베란다를 붙일 벽이 없어요. 문을 옮기거나 지운 뒤 다시 눌러 주세요');
}

/** 베란다의 벽·깊이·중문을 바꿈. 자리가 모자라 방으로 들어온 가구가 있으면 알림 */
export function changeVeranda(patch: Partial<Pick<Veranda, 'wall' | 'depth' | 'doorWidth' | 'doorAlign'>>) {
  const moved = useLayoutStore.getState().updateVeranda(patch);
  if (moved === null) toast('문이 있는 벽에는 베란다를 붙일 수 없어요. 문을 다른 벽으로 옮긴 뒤 골라 주세요');
  else tellMoved(moved);
}

const tellMoved = (moved: number) => {
  if (moved > 0) toast(`베란다에 들어가지 않는 가구 ${moved}개를 방 안으로 옮겼어요`);
};

/** 깊이·중문 길이 슬라이더를 끄는 동안의 상태 */
export interface VerandaDrag {
  start: MoveStart;
  moved: number;
}

export const beginVerandaDrag = (): VerandaDrag => ({ start: useLayoutStore.getState().beginMove(), moved: 0 });

/** 끄는 동안: 되돌리기 기록 없이 화면에만 바로 반영 */
export function dragVeranda(drag: VerandaDrag, patch: Partial<Pick<Veranda, 'depth' | 'doorWidth'>>) {
  const s = useLayoutStore.getState();
  if (s.veranda && (Object.keys(patch) as (keyof typeof patch)[]).some((k) => s.veranda?.[k] !== patch[k])) drag.moved = s.updateVeranda(patch, drag.start) ?? 0;
}

/** 놓았을 때: 되돌리기 기록 한 번 */
export function endVerandaDrag({ start, moved }: VerandaDrag) {
  useLayoutStore.getState().commitVeranda(start);
  tellMoved(moved);
}

/** 베란다 바닥재를 바꿈 */
export const paintVeranda = (floorMaterial: VerandaFloor) => useLayoutStore.getState().setVerandaFloor(floorMaterial);

/** 베란다 삭제. 안에 있던 가구를 방으로 옮겼으면 알림 */
export function removeVerandaOrExplain() {
  const moved = useLayoutStore.getState().removeVeranda();
  if (moved > 0) toast(`베란다에 있던 가구 ${moved}개를 방 안으로 옮겼어요. 되돌리기를 누르면 베란다와 함께 돌아와요`);
}

/** 방 모서리에 화장실을 놓음. 이미 있으면 그 화장실을 고름 */
export function addBathroomOrExplain() {
  const result = useLayoutStore.getState().addBathroom();
  if (result === 'exists') toast('화장실은 방에 하나만 둘 수 있어요. 지금 있는 화장실을 골랐어요');
  else if (result !== 'ok') toast(`방에 맞춰 ${result.w}×${result.d}cm로 줄여 놓았어요. 크기는 편집 패널에서 바꿀 수 있어요`);
}

/** 문 앞에 현관 구역을 만듦. 이미 있으면 그 현관을 고름 */
export function addEntrywayOrExplain() {
  const result = useLayoutStore.getState().addEntryway();
  if (result === 'exists') toast('현관은 방에 하나만 둘 수 있어요. 지금 있는 현관을 골랐어요');
  else if (result === 'no-door') toast('문이 있어야 현관을 만들 수 있어요. 문을 먼저 추가해 주세요');
}
