import { Capacitor } from '@capacitor/core';
import { useBootStore } from '../store/bootStore';

/** 3D 가 끝내 준비되지 않아도 이때는 등록함 (ms) */
const LATEST = 15_000;
/** 첫 화면이 뜬 뒤 숨을 돌릴 시간 (ms) */
const REST = 2000;

/**
 * 오프라인용 서비스워커 등록. 등록하면 앱 파일을 모두 미리 저장하느라 내려받기가 몰리므로,
 * 첫 화면의 3D 가 뜬 뒤에 시작해 첫 진입과 인터넷을 나눠 쓰지 않게 함.
 */
export function registerOffline() {
  // 안드로이드 앱은 파일이 앱 안에 들어 있어 따로 저장할 필요가 없음
  if (Capacitor.isNativePlatform() || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  let done = false;
  const register = () => {
    if (done) return;
    done = true;
    stop();
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(console.error);
  };
  const stop = useBootStore.subscribe((s) => s.scene === 'ready' && window.setTimeout(register, REST));
  window.setTimeout(register, LATEST);
}
