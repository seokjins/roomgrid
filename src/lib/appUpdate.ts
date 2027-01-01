import { Capacitor } from '@capacitor/core';
import { create } from 'zustand';
import { metaOf, toHour, useLayoutStore } from '../store/layoutStore';
import { autosaveStamp, setAutosaveStamp } from './autosave';
import { timedFetch } from './network';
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

/** ready: 웹에 새 버전이 있음 · app: 설치한 안드로이드 앱이 스토어의 것보다 오래됨(old), 더는 지원하지 않음(unsupported) */
export const useUpdateStore = create<{ ready: boolean; app: 'latest' | 'old' | 'unsupported' }>()(() => ({ ready: false, app: 'latest' }));

const BUNDLE = /\/assets\/index-[\w-]+\.js/;

/** 서버에 있는 앱 파일 이름이 지금 실행 중인 것과 다른지 */
async function isOutdated(): Promise<boolean> {
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src.match(BUNDLE)?.[0];
  if (!running) return false; // 개발 서버
  const res = await fetch(`/?v=${Date.now()}`, { cache: 'no-store' });
  const latest = res.ok ? (await res.text()).match(BUNDLE)?.[0] : null;
  return !!latest && latest !== running;
}

/** 웹에 올려 둔 앱 버전 표 (public/app-version.json). 앱은 화면 파일을 안에 담고 있어 웹을 고쳐 배포해도 바뀌지 않으므로 따로 확인함 */
const VERSION_URL = 'https://roomgrid.kr/app-version.json';

/** 설치한 앱의 versionCode 와 비교. 표를 읽지 못하면 아무것도 막지 않음 */
async function checkApp() {
  const [{ App }, res] = await Promise.all([import('@capacitor/app'), timedFetch(VERSION_URL, { cache: 'no-store' })]);
  if (!res.ok) return;
  const { latest, min } = ((await res.json()) as { android?: { latest?: unknown; min?: unknown } }).android ?? {};
  const mine = Number((await App.getInfo()).build);
  if (!mine) return;
  if (typeof min === 'number' && mine < min) useUpdateStore.setState({ app: 'unsupported' });
  else if (typeof latest === 'number' && mine < latest) useUpdateStore.setState({ app: 'old' });
}

/** 지금 바로 서버의 버전과 비교. 새 버전이 있으면 안내를 띄움 */
export function checkForUpdate() {
  if (Capacitor.isNativePlatform()) return void checkApp().catch(() => {});
  if (useUpdateStore.getState().ready) return;
  isOutdated().then(
    (ready) => ready && useUpdateStore.setState({ ready }),
    () => {}, // 오프라인: 다음에 다시 확인
  );
}

export function watchForUpdate() {
  if (Capacitor.isNativePlatform()) return checkForUpdate(); // 앱은 켤 때 한 번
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
    const v = JSON.parse(raw) as { snapshot: unknown; id: string | null; title: string; visiting?: boolean; dirty: boolean; linkHour?: number | null; roomId?: string | null; roomSavedAt?: string | null; stamp?: string | null };
    if (!isSnapshot(v.snapshot)) return false;
    useLayoutStore.getState().applySnapshot(v.snapshot, { id: v.id, title: String(v.title), roomId: v.roomId, roomSavedAt: v.roomSavedAt });
    useLayoutStore.setState({ visiting: v.visiting === true, dirty: v.dirty, linkHour: toHour(v.linkHour) });
    // 다시 여는 사이에 다른 탭이 저장했으면 덮어쓰지 않게 (이전 버전이 맡긴 것에는 없음)
    if (v.stamp !== undefined) setAutosaveStamp(v.stamp ?? undefined);
    return true;
  } catch {
    return false;
  }
}
