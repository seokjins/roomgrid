import { useState } from 'react';
import { lazyPanel } from '../layout/lazyPanel';

const ContactPanel = lazyPanel(() => import('./ContactPanel').then((m) => m.ContactPanel));

/** 상단 [문의하기]. 좁은 화면에서는 아이콘만 (340px 보다 좁으면 [계정/앱 정보] 안의 문의로) */
export function ContactButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="문의하기"
        title="개발자에게 문의하기"
        className="touch-target inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 max-[339px]:hidden"
      >
        <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="1.6" y="3" width="12.8" height="10" rx="1.6" />
          <path d="m2.2 4.4 5.8 4.4 5.8-4.4" />
        </svg>
        <span className="hidden xl:inline">문의하기</span>
      </button>
      {open && <ContactPanel onClose={() => setOpen(false)} />}
    </>
  );
}
