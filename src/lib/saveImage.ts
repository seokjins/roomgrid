import { Capacitor } from '@capacitor/core';
import { useCloudStore } from '../store/cloudStore';
import { downloadCanvas } from './sheet';

/** 앱에서 저장 창을 띄우는 중. 4컷·사진·렌더 버튼이 서로 달라도 한 번에 하나만 */
let sharing = false;

/** 그림을 PNG 로 저장하고 결과를 안내. 웹은 바로 내려받고, 안드로이드 앱은 공유/저장 창을 엶. 만들지 못하면 이유를 던짐 */
export async function saveImage(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const { showToast } = useCloudStore.getState();
  if (!Capacitor.isNativePlatform()) {
    await downloadCanvas(canvas, filename);
    showToast('success', `${filename} 저장 완료`);
    return;
  }
  if (sharing) return;
  sharing = true;
  try {
    const { shareCanvas } = await import('./nativeShare');
    const result = await shareCanvas(canvas, filename);
    if (result === 'sent') showToast('success', '선택한 앱으로 이미지를 보냈어요');
    else if (result === 'canceled') showToast('info', '이미지 저장을 취소했어요');
    else showToast('info', '공유 창을 닫았어요');
  } finally {
    sharing = false;
  }
}
