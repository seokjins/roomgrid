import { useEffect, useRef, useState } from 'react';
import { useInitialLoad } from '../../hooks/useInitialLoad';
import { useAuthStore } from '../../store/authStore';
import { useBootStore } from '../../store/bootStore';
import { useCloudStore } from '../../store/cloudStore';

/** 이보다 오래 걸리면 안내와 [다시 시도] (ms). 페이지를 열기 시작한 때부터 셈 */
const LATE = 10_000;
/** 막대를 끝까지 채우는 시간과 걷히는 시간 (ms). 걷히는 시간은 index.html 의 #splash 와 같게 */
const FILL_MS = 140;
const FADE_MS = 200;
/** 앱 파일을 받아 화면을 만들기까지가 차지하는 몫 */
const APP_SHARE = 0.35;

const SHARED = '공유된 방을 불러오는 중...';
const PREPARING = '공간을 준비하는 중...';
const DELAYED = '연결이 지연되고 있습니다.';

declare global {
  interface Window {
    /** index.html 이 앱 파일을 기다리며 건 타이머 */
    splashTimer?: number;
  }
}

/** 뒤 화면을 누를 수 있게. 시작 화면이 이어서 떠 있으면 그 화면이 닫힐 때 풂 */
function openRoot() {
  if (useAuthStore.getState().gate === 'closed') document.getElementById('root')?.removeAttribute('inert');
}

/** 막대를 value 까지 채우고, 다음 단계 전(limit)까지는 천천히 더 감. 화면이 바빠도 끊기지 않게 브라우저 애니메이션으로 */
function fillBar(bar: HTMLElement, value: number, limit: number) {
  const x = (v: number) => `translateX(${(v - 1) * 100}%)`;
  const from = new DOMMatrixReadOnly(getComputedStyle(bar).transform).m41;
  bar.getAnimations().forEach((a) => a.cancel());
  bar.style.animation = 'none';
  bar.style.transform = x(limit);
  const now = `translateX(${from}px)`;
  if (value === limit) bar.animate([{ transform: now }, { transform: x(value) }], { duration: FILL_MS, easing: 'ease-out' });
  else bar.animate([{ transform: now, easing: 'ease-out' }, { transform: x(value), offset: 0.08, easing: 'cubic-bezier(0.1, 0.6, 0.3, 1)' }, { transform: x(limit) }], { duration: 5000 });
}

/**
 * 로딩 화면. 그림은 앱 파일을 받기 전부터 보이도록 index.html(#splash)에 있고, 여기서는 실제 준비 상태를 연결한다.
 *  - 진행률: 앱 실행 → 공유된 배치 받기(?id=). 모두 끝나면 100% 를 채우고 걷힘. 3D 는 기다리지 않음 (3D 칸에 따로 준비 화면이 있음)
 *  - 배치를 받지 못하거나 10초가 넘으면 안내와 [다시 시도]
 */
export function LoadingScreen() {
  const { retry, skip } = useInitialLoad();
  const data = useBootStore((s) => s.data);
  const finished = useBootStore((s) => s.finished);
  const splash = useRef<HTMLElement | null>(null);
  const deadline = useRef(LATE);
  // 응답이 없어 다시 시도하면 data 는 그대로 'loading' 이므로, 이 값으로 기다리는 시간을 새로 셈
  const [attempt, setAttempt] = useState(0);
  // 로딩 중에 뜬 마지막 안내 (불러옴 · 찾을 수 없음)
  const toast = useCloudStore((s) => s.toast);
  const notice = useRef(toast);
  if (toast && !finished) notice.current = toast;

  const waitingData = data === 'loading' || data === 'failed';
  const value = waitingData ? APP_SHARE : 1;
  const limit = waitingData ? APP_SHARE + (1 - APP_SHARE) * 0.7 : 1;

  // 막대와 문구
  useEffect(() => {
    if (finished) return;
    const el = (splash.current ??= document.getElementById('splash'));
    if (!el) {
      openRoot();
      useBootStore.setState({ finished: true });
      return;
    }
    el.querySelector('.meter')!.setAttribute('aria-valuenow', String(Math.round(value * 100)));
    fillBar(el.querySelector<HTMLElement>('.fill')!, value, limit);
  }, [value, limit, finished]);

  useEffect(() => {
    const el = splash.current;
    if (!el || finished) return;
    window.clearTimeout(window.splashTimer);
    const status = el.querySelector('.status')!;
    const actions = el.querySelector<HTMLElement>('.actions')!;
    const buttons = { retry: el.querySelector<HTMLElement>('.retry')!, skip: el.querySelector<HTMLElement>('.skip')! };
    const say = (late: boolean) => {
      status.textContent = late ? DELAYED : waitingData ? SHARED : PREPARING;
      actions.hidden = !late;
      buttons.skip.hidden = !late;
    };
    buttons.retry.onclick = () => {
      deadline.current = performance.now() + LATE;
      setAttempt((n) => n + 1);
      retry();
    };
    buttons.skip.onclick = skip;

    say(data === 'failed');
    if (data !== 'loading') return;
    // 인터넷이 끊긴 것이 분명하면 10초를 기다리지 않고 바로 안내
    const wait = !navigator.onLine ? 0 : Math.max(0, deadline.current - performance.now());
    const timer = window.setTimeout(() => say(true), wait);
    return () => window.clearTimeout(timer);
  }, [data, waitingData, attempt, finished, retry, skip]);

  // 모두 준비됨: 새 배치를 그린 첫 화면이 나오면 바로 걷음 (막대는 걷히는 동안 마저 참)
  const ready = !waitingData;
  useEffect(() => {
    const el = splash.current;
    if (!ready || !el || finished) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        el.classList.add('done');
        openRoot();
        // 불러오기 결과 안내는 로딩 화면에 가려져 있었으므로 다시 보여 줌
        if (notice.current) useCloudStore.getState().showToast(notice.current.kind, notice.current.text);
        window.setTimeout(() => el.remove(), FADE_MS);
        useBootStore.setState({ finished: true });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, finished]);

  return null;
}
