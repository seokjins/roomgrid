import { useCloudStore } from '../store/cloudStore';
import { checkForUpdate } from './appUpdate';
import { requireOnline } from './requireOnline';

/**
 * 누를 때 받는 파일을 받지 못했을 때의 안내.
 * 인터넷이 끊겼거나, 켜 둔 사이 새 버전이 배포되어 예전 파일이 서버에서 사라진 경우. 뒤쪽이면 새 버전 안내도 띄움
 */
export function fileMissing(error: unknown) {
  console.error(error);
  if (!requireOnline()) return;
  useCloudStore.getState().showToast('error', '필요한 파일을 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요');
  checkForUpdate();
}
