import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ContactView } from './components/ContactView';
import { AppErrorBoundary } from './components/ErrorBoundary';
import { ToastBubble, type ToastKind } from './components/layout/ToastBubble';
import { APP_ICON } from './lib/appIcon';
import { storedMember } from './lib/session';
import { startTheme } from './lib/theme';
import './index.css';

/** 브라우저에서 바로 여는 /contact. 3D 를 받지 않는 가벼운 페이지 (contact.html) */
function ContactPage() {
  const [member] = useState(storedMember);
  const [toast, setToast] = useState<{ id: number; kind: ToastKind; text: string } | null>(null);
  const timer = useRef(0);
  const notify = (kind: ToastKind, text: string) => {
    window.clearTimeout(timer.current);
    setToast({ id: Date.now(), kind, text });
    timer.current = window.setTimeout(() => setToast(null), 2800);
  };

  return (
    // 휴대폰에서는 페이지 자체가 움직이지 않으므로(index.css) 이 안에서 스크롤
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-[#0f172a] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-slate-900">
      <main className="mx-auto max-w-lg">
        <a href="/" className="inline-flex min-h-11 items-center gap-2.5 text-[17px] font-bold">
          <img src={APP_ICON} width={36} height={36} alt="" className="rounded-[9px]" />
          RoomGrid
        </a>
        <h1 className="mb-4 mt-4 text-2xl font-bold tracking-tight">문의하기</h1>
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6">
          <ContactView
            memberEmail={member?.email}
            notify={notify}
            privacy={
              <a href="/privacy" className="font-semibold text-indigo-700 underline underline-offset-2">
                개인정보처리방침
              </a>
            }
            after={
              <a href="/" className="flex min-h-11 items-center justify-center rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700">
                RoomGrid 열기
              </a>
            }
          />
        </div>
        <nav className="mt-4 flex flex-wrap gap-x-5 text-sm text-slate-600">
          {[
            ['/', 'RoomGrid 열기'],
            ['/privacy', '개인정보처리방침'],
            ['/terms', '이용약관'],
          ].map(([href, label]) => (
            <a key={href} href={href} className="inline-flex min-h-11 items-center underline underline-offset-2">
              {label}
            </a>
          ))}
        </nav>
      </main>
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(2rem+env(safe-area-inset-bottom,0px))] z-[60] flex justify-center px-4">
          <ToastBubble key={toast.id} kind={toast.kind} text={toast.text} />
        </div>
      )}
    </div>
  );
}

startTheme();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <ContactPage />
    </AppErrorBoundary>
  </StrictMode>,
);
