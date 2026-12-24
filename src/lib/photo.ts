import { isTouchDevice } from '../hooks/useMediaQuery';
import { useCloudStore } from '../store/cloudStore';
import { dateStamp, downloadCanvas } from './sheet';
import { getViewCapturer } from './viewCapture';

/** 실내 사진의 긴 변 (px): 휴대폰·태블릿은 그래픽 메모리를 아끼려 조금 작게 */
const LONG_SIDE = { touch: 1920, desktop: 2560 };

/** 지금 보고 있는 실내뷰를 UI 표시 없이 고해상도 PNG 로 저장. aspect = 화면 가로 ÷ 세로 */
export async function saveInteriorPhoto(aspect: number): Promise<void> {
  const { showToast } = useCloudStore.getState();
  const capture = getViewCapturer();
  if (!capture) {
    showToast('error', '3D 화면이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.');
    return;
  }
  const long = isTouchDevice() ? LONG_SIDE.touch : LONG_SIDE.desktop;
  const [width, height] = aspect >= 1 ? [long, Math.round(long / aspect)] : [Math.round(long * aspect), long];
  try {
    const [photo] = await capture([{ kind: 'photo', width, height }]);
    const filename = `roomgrid-interior-${dateStamp()}.png`;
    await downloadCanvas(photo, filename);
    showToast('success', `${filename} 저장 완료`);
  } catch (err) {
    console.error(err);
    showToast('error', '실내 사진을 저장하지 못했어요. 다시 시도해 주세요.');
  }
}
