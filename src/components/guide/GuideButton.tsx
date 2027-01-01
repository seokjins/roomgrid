import { useEffect, useState } from 'react';
import { urlLayoutId } from '../../lib/snapshot';
import { useAuthStore } from '../../store/authStore';
import { useBootStore } from '../../store/bootStore';
import { openGuideOnStart, useGuideStore } from '../../store/guideStore';
import { useUiStore } from '../../store/uiStore';
import { GHOST } from '../layout/ghost';
import { lazyPanel } from '../layout/lazyPanel';

const UserGuideModal = lazyPanel(() => import('../UserGuideModal').then((m) => m.UserGuideModal));

/** 시작 화면이 걷히면서 포커스를 되돌린 다음에 띄움 (AuthGate 의 FADE_MS 보다 길게, ms) */
const START_MS = 300;

/** 상단 [사용법]. 앱을 열면 한 번 저절로 뜸 (공유 링크로 온 사람은 제외) */
export function GuideButton({ phone }: { phone: boolean }) {
  const { open, show, close } = useGuideStore();
  const [shared] = useState(() => urlLayoutId() !== null);
  // 로딩 화면과 시작 화면(로그인)이 닫힌 다음에
  const gateClosed = useAuthStore((s) => s.gate === 'closed');
  const ready = useBootStore((s) => s.finished) && gateClosed;

  useEffect(() => {
    if (!ready || shared) return;
    const timer = window.setTimeout(() => {
      if (!useUiStore.getState().templatesOpen) openGuideOnStart();
    }, START_MS);
    return () => window.clearTimeout(timer);
  }, [ready, shared]);

  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={show}
        aria-haspopup="dialog"
        aria-label="사용법"
        title="그림으로 보는 사용법"
        className={
          phone
            ? GHOST
            : 'touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50'
        }
      >
        <svg viewBox="0 0 16 16" className={`${phone ? 'h-5 w-5' : 'h-4 w-4'} shrink-0`} fill="none" stroke="currentColor" strokeWidth={phone ? 1.3 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="8" cy="8" r="6.2" />
          <path d="M6.2 6.3a1.85 1.85 0 1 1 2.7 1.65c-.6.32-.9.7-.9 1.35M8 11.5v.1" />
        </svg>
        {!phone && <span className="hidden xl:inline">사용법</span>}
      </button>
      {open && <UserGuideModal onClose={close} />}
    </span>
  );
}
