import { useCloudStore } from '../store/cloudStore';
import { nextFrames } from './viewCapture';

/** 배치를 기다리는 최대 프레임 수 (60Hz 에서 약 10초) */
const MAX_FRAMES = 600;

/** 공유 링크를 막 연 직후처럼 배치를 불러오는 중이면 끝날 때까지 대기 (그림이 이전 배치로 만들어지지 않게) */
export async function waitForLayout() {
  if (useCloudStore.getState().status !== 'loading') return;
  for (let i = 0; i < MAX_FRAMES && useCloudStore.getState().status === 'loading'; i++) await nextFrames(1);
  await nextFrames(4);
}
