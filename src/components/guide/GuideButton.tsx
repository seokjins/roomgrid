import { useEffect, useState } from 'react';
import { urlLayoutId } from '../../lib/snapshot';
import { useAuthStore } from '../../store/authStore';
import { useBootStore } from '../../store/bootStore';
import { takeGuideHint, useGuideStore } from '../../store/guideStore';
import { GHOST } from '../layout/ghost';
import { lazyPanel } from '../layout/lazyPanel';

const UserGuideModal = lazyPanel(() => import('../UserGuideModal').then((m) => m.UserGuideModal));

/** 말풍선이 떠 있는 시간 (ms) */
const HINT_MS = 4000;

/** 상단 [사용법]. 처음 온 사람에게만 점과 4초짜리 말풍선을 보임 (공유 링크로 온 사람은 제외) */
export function GuideButton({ phone }: { phone: boolean }) {
  const { open, fresh, show, close } = useGuideStore();
  const [shared] = useState(() => urlLayoutId() !== null);
  const [hint, setHint] = useState(false);
  // 시작 화면이 닫히고 3D 가 보인 다음에
  const gateClosed = useAuthStore((s) => s.gate === 'closed');
  const ready = useBootStore((s) => s.finished && s.scene === 'ready') && gateClosed;

  useEffect(() => {
    if (ready && !shared && takeGuideHint()) setHint(true);
  }, [ready, shared]);
  useEffect(() => {
    if (!hint) return;
    const timer = window.setTimeout(() => setHint(false), HINT_MS);
    return () => window.clearTimeout(timer);
  }, [hint]);

  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={() => {
          setHint(false);
          show();
        }}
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
      {fresh && !shared && <span aria-hidden="true" className={`pointer-events-none absolute h-2.5 w-2.5 rounded-full bg-indigo-500 ring-2 ring-white dark:ring-[#0f172a] ${phone ? 'right-1 top-1' : '-right-0.5 -top-0.5'}`} />}
      {hint && (
        <span role="status" className="pointer-events-none absolute right-0 top-[calc(100%+9px)] z-30 animate-rise whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-lg motion-reduce:animate-none">
          처음이신가요?
          <span className="absolute -top-1 right-3.5 h-2.5 w-2.5 rotate-45 bg-indigo-600" aria-hidden="true" />
        </span>
      )}
      {open && <UserGuideModal onClose={close} />}
    </span>
  );
}
