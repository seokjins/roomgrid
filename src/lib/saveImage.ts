import { Capacitor } from '@capacitor/core';
import { useCloudStore } from '../store/cloudStore';
import { downloadCanvas } from './sheet';

/** 저장하는 중. 4컷·사진·렌더 버튼이 서로 달라도 한 번에 하나만 */
let saving = false;

/** 그림을 PNG 로 저장하고 결과를 안내. 웹은 바로 내려받고, 안드로이드 앱은 갤러리에 저장. 만들지 못하면 이유를 던짐 */
export async function saveImage(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  if (saving) return;
  saving = true;
  try {
    if (Capacitor.isNativePlatform()) await saveInApp(canvas, filename);
    else {
      await downloadCanvas(canvas, filename);
      // 브라우저는 다 내려받았는지 알려 주지 않으므로 시작했다고만 안내
      useCloudStore.getState().showToast('success', 'PNG 내려받기를 시작했어요. 다운로드 폴더를 확인해 주세요.', 4000);
    }
  } finally {
    saving = false;
  }
}

async function saveInApp(canvas: HTMLCanvasElement, filename: string) {
  const { showToast } = useCloudStore.getState();
  const native = await import('./nativeShare');
  const data = await native.toBase64(canvas);

  const share = async () => {
    const result = await native.shareImage(data, filename);
    if (result === 'sent') showToast('success', '선택한 앱으로 이미지를 보냈어요');
    else if (result === 'canceled') showToast('info', '이미지 공유를 취소했어요');
    else showToast('info', '공유 창을 닫았어요');
  };

  if (native.hasGallery()) {
    try {
      await native.saveToGallery(data, filename);
      const run = () =>
        void share().catch((e) => {
          console.error(e);
          showToast('error', '공유 창을 열지 못했어요. 이미지는 갤러리에 저장되어 있어요.');
        });
      showToast('success', '갤러리(RoomGrid 폴더)에 PNG로 저장되었어요.', 6000, { label: '공유', run });
      return;
    } catch (e) {
      console.error(e);
      const denied = (e as { code?: string }).code === 'PERMISSION_DENIED';
      showToast('info', denied ? '저장 권한이 없어 공유 창으로 열게요.' : '갤러리에 저장하지 못해 공유 창으로 열게요.', 4000);
    }
  }
  // 갤러리 저장이 없는 예전 앱이거나 저장하지 못했을 때만
  await share();
}
