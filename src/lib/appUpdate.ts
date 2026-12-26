import { create } from 'zustand';
import { metaOf, useLayoutStore } from '../store/layoutStore';
import { autosaveStamp, setAutosaveStamp } from './autosave';
import { isSnapshot } from './snapshot';

/**
 * 켜 둔 화면을 새 버전으로 바꾸기.
 * 홈 화면 앱이나 오래 켜 둔 탭은 배포 뒤에도 예전 코드로 계속 움직이므로, 다시 볼 때마다 서버의 버전과 비교해 알려 준다.
 */

const KEY = 'roomgrid:resume';
/** 이 간격 안에는 다시 확인하지 않음 */
const CHECK_GAP_MS = 60_000;
/** 계속 켜 둔 화면에서 확인하는 간격 */
const CHECK_EVERY_MS = 10 * 60_000;

export const useUpdateStore = create<{ ready: boolean }>()(() => ({ ready: false }));

const BUNDLE = /\/assets\/index-[\w-]+\.js/;

/** 서버에 있는 앱 파일 이름이 지금 실행 중인 것과 다른지 */
async function isOutdated(): Promise<boolean> {
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src.match(BUNDLE)?.[0];
  if (!running) return false; // 개발 서버
  const res = await fetch(`/?v=${Date.now()}`, { cache: 'no-store' });
  const latest = res.ok ? (await res.text()).match(BUNDLE)?.[0] : null;
  return !!latest && latest !== running;
}

/** 지금 바로 서버의 버전과 비교. 새 버전이 있으면 안내를 띄움 */
export function checkForUpdate() {
  if (useUpdateStore.getState().ready) return;
  isOutdated().then(
    (ready) => ready && useUpdateStore.setState({ ready }),
    () => {}, // 오프라인: 다음에 다시 확인
  );
}

export function watchForUpdate() {
  let last = Date.now();
  const check = () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_GAP_MS) return;
    last = Date.now();
    checkForUpdate();
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  window.setInterval(check, CHECK_EVERY_MS);
}

/** 새 버전으로 다시 열기. 저장하지 않은 배치도 이어서 쓸 수 있게 잠깐 맡겨 둠 */
export function applyUpdate() {
  const s = useLayoutStore.getState();
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ snapshot: s.getSnapshot(), id: s.cloudId, ...metaOf(s), stamp: autosaveStamp() ?? null }));
  } catch {
    /* 맡겨 둘 수 없는 환경이면 저장된 배치만 다시 불러옴 */
  }
  window.location.reload();
}

/** 맡겨 둔 배치를 되돌림. 화면을 그리기 전에 한 번만 부름. 되돌렸으면 true (주소의 배치를 다시 받지 않음) */
export function resumeLayout(): boolean {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return false;
    sessionStorage.removeItem(KEY);
    const v = JSON.parse(raw) as { snapshot: unknown; id: string | null; title: string; visiting?: boolean; dirty: boolean; roomId?: string | null; roomSavedAt?: string | null; stamp?: string | null };
    if (!isSnapshot(v.snapshot)) return false;
    useLayoutStore.getState().applySnapshot(v.snapshot, { id: v.id, title: String(v.title), roomId: v.roomId, roomSavedAt: v.roomSavedAt });
    useLayoutStore.setState({ visiting: v.visiting === true, dirty: v.dirty });
    // 다시 여는 사이에 다른 탭이 저장했으면 덮어쓰지 않게 (이전 버전이 맡긴 것에는 없음)
    if (v.stamp !== undefined) setAutosaveStamp(v.stamp ?? undefined);
    return true;
  } catch {
    return false;
  }
}
