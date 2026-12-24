import { useEffect, useRef, useState } from 'react';
import { useInitialLoad } from '../../hooks/useInitialLoad';
import { useBootStore } from '../../store/bootStore';
import { useCloudStore } from '../../store/cloudStore';
import { useUiStore } from '../../store/uiStore';

/** 이보다 오래 걸리면 안내와 [다시 시도] (ms). 페이지를 열기 시작한 때부터 셈 */
const LATE = 10_000;
/** 막대를 끝까지 채우는 시간과 걷히는 시간 (ms). 걷히는 시간은 index.html 의 #splash 와 같게 */
const FILL_MS = 260;
const FADE_MS = 300;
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
 *  - 진행률: 앱 실행 → 공유된 배치 받기(?id=) → 3D Canvas → 텍스처·셰이더. 모두 끝나면 100% 를 채우고 걷힘
 *  - 배치를 받지 못하거나 10초가 넘으면 안내와 [다시 시도]. 3D 준비만 남았으면 2D 는 쓸 수 있으므로 바로 들어감
 */
export function LoadingScreen() {
  const { retry, skip } = useInitialLoad();
  const data = useBootStore((s) => s.data);
  const scene = useBootStore((s) => s.scene);
  const finished = useBootStore((s) => s.finished);
  // [2D] 화면으로 시작하면 3D 는 숨겨져 있어 준비를 시작하지 않음
  const only2d = useUiStore((s) => s.view === '2d');
  const splash = useRef<HTMLElement | null>(null);
  const deadline = useRef(LATE);
  // 응답이 없어 다시 시도하면 data 는 그대로 'loading' 이므로, 이 값으로 기다리는 시간을 새로 셈
  const [attempt, setAttempt] = useState(0);
  // 로딩 중에 뜬 마지막 안내 (불러옴 · 찾을 수 없음)
  const toast = useCloudStore((s) => s.toast);
  const notice = useRef(toast);
  if (toast && !finished) notice.current = toast;

  const shares = [
    { share: 1, done: only2d || scene !== 'waiting' },
    { share: 2, done: only2d || scene === 'ready' },
    ...(data === 'none' ? [] : [{ share: 2, done: data === 'done' }]),
  ];
  const total = shares.reduce((sum, s) => sum + s.share, 0);
  const left = shares.filter((s) => !s.done).map((s) => s.share);
  const value = APP_SHARE + (1 - APP_SHARE) * (1 - left.reduce((a, b) => a + b, 0) / total);
  const limit = left.length ? value + ((1 - APP_SHARE) * Math.min(...left) * 0.7) / total : 1;
  const waitingData = data === 'loading' || data === 'failed';

  // 막대와 문구
  useEffect(() => {
    if (finished) return;
    const el = (splash.current ??= document.getElementById('splash'));
    if (!el) {
      document.getElementById('root')?.removeAttribute('inert');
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
    if (data === 'failed') return;
    // 3D 준비만 남았는데 오래 걸리면 앱으로 들어감 (3D 칸에 따로 준비 중 표시가 있음)
    // 인터넷이 끊긴 것이 분명하면 10초를 기다리지 않고 바로 안내
    const wait = waitingData && !navigator.onLine ? 0 : Math.max(0, deadline.current - performance.now());
    const timer = window.setTimeout(() => (waitingData ? say(true) : useBootStore.setState({ scene: 'ready' })), wait);
    return () => window.clearTimeout(timer);
  }, [data, waitingData, attempt, finished, retry, skip]);

  // 모두 준비됨: 새 배치를 그린 첫 화면이 나온 뒤 막대를 채우고 걷음
  const ready = left.length === 0;
  useEffect(() => {
    const el = splash.current;
    if (!ready || !el || finished) return;
    let timer = 0;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        timer = window.setTimeout(() => {
          el.classList.add('done');
          document.getElementById('root')?.removeAttribute('inert');
          // 불러오기 결과 안내는 로딩 화면에 가려져 있었으므로 다시 보여 줌
          if (notice.current) useCloudStore.getState().showToast(notice.current.kind, notice.current.text);
          timer = window.setTimeout(() => {
            el.remove();
            useBootStore.setState({ finished: true });
          }, FADE_MS);
        }, FILL_MS);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [ready, finished]);

  return null;
}
