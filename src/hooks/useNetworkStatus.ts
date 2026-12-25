import { useSyncExternalStore } from 'react';
import { isOnline } from '../lib/network';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** 지금 인터넷에 연결되어 있는지. 끊기거나 다시 연결되면 화면이 따라 바뀜. 버튼을 막을 때는 lib/requireOnline */
export const useNetworkStatus = () => useSyncExternalStore(subscribe, isOnline);
