import { useCloudStore } from '../store/cloudStore';
import { isOnline, NETWORK_MESSAGE } from './network';

export const showNetworkToast = () => useCloudStore.getState().showToast('info', NETWORK_MESSAGE);

/** 인터넷이 꼭 필요한 버튼에서 먼저 부름. 끊겨 있으면 안내만 띄우고 false */
export function requireOnline(): boolean {
  if (isOnline()) return true;
  showNetworkToast();
  return false;
}
