import { isTouchDevice } from '../hooks/useMediaQuery';
import { isMobileGPU } from './gpuProfile';
import { useCloudStore } from '../store/cloudStore';
import { saveExportedImage } from './saveImage';
import { dateStamp } from './sheet';
import { getViewCapturer } from './viewCapture';

/** 실내 사진의 긴 변 (px). 고해상도 화면에서는 화면 픽셀(CSS 크기 × dpr)보다 작아지지 않게 키우되, 휴대폰·태블릿은 그래픽 메모리를 아낌 */
const LONG_SIDE = { touch: { min: 1920, max: 2400 }, desktop: { min: 2560, max: 3840 } };

const longSide = (screenSide: number) => {
  const { min, max } = LONG_SIDE[isTouchDevice() || isMobileGPU() ? 'touch' : 'desktop'];
  return Math.min(max, Math.max(min, Math.round(screenSide * window.devicePixelRatio)));
};

/** 지금 보고 있는 실내뷰를 UI 표시 없이 고해상도 PNG 로 저장. view = 화면에 보이는 크기 (CSS px) */
export async function saveInteriorPhoto(view: { width: number; height: number }): Promise<void> {
  const { showToast } = useCloudStore.getState();
  const capture = getViewCapturer();
  if (!capture) {
    showToast('error', '3D 화면이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.');
    return;
  }
  const aspect = view.width / Math.max(1, view.height);
  const long = longSide(Math.max(view.width, view.height));
  const [width, height] = aspect >= 1 ? [long, Math.round(long / aspect)] : [Math.round(long * aspect), long];
  try {
    const [photo] = await capture([{ kind: 'photo', width, height }]);
    await saveExportedImage(photo, `RoomGrid_interior_${dateStamp()}.png`);
  } catch (err) {
    console.error(err);
    showToast('error', '실내 사진을 저장하지 못했어요. 다시 시도해 주세요.');
  }
}
