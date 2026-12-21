import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { installPlatform } from '../../lib/pwaInstall';

function ShareIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <path d="M10 2.5v10M6.5 6 10 2.5 13.5 6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 8.5H5.5a1.5 1.5 0 0 0-1.5 1.5v6a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 16 16v-6a1.5 1.5 0 0 0-1.5-1.5H13" strokeLinecap="round" />
    </svg>
  );
}

function AddIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <rect x="3" y="3" width="14" height="14" rx="3" />
      <path d="M10 6.5v7M6.5 10h7" strokeLinecap="round" />
    </svg>
  );
}

function Step({ no, children }: { no: number; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-indigo-600 text-xs font-bold text-white">{no}</span>
      <span className="pt-0.5 text-sm leading-relaxed text-slate-700">{children}</span>
    </li>
  );
}

const Key = ({ children }: { children: ReactNode }) => (
  <span className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 align-middle text-xs font-semibold text-slate-800">
    {children}
  </span>
);

/** 브라우저 설치 창(beforeinstallprompt)을 쓸 수 없을 때 보여 주는 홈 화면 추가 안내 */
export function InstallGuideModal({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const platform = installPlatform();

  // 열릴 때 한 번만: 닫기 버튼 포커스, Esc 로 닫기, 배경 스크롤 잠금 (QR 모달과 같은 방식)
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return;
      e.stopPropagation();
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-guide-title"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <img src="/apple-touch-icon.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-xl shadow-sm" />
          <div className="min-w-0">
            <h2 id="install-guide-title" className="text-base font-bold text-slate-900">
              RoomGrid 앱으로 설치하기
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">홈 화면 아이콘으로 바로 열고, 주소창 없이 넓게 써요</p>
          </div>
        </div>

        {platform === 'ios' ? (
          <ol className="mt-5 space-y-3">
            <Step no={1}>
              Safari 주소창 옆(iPad는 오른쪽 위, iPhone은 아래)의 <Key><ShareIcon />공유</Key> 버튼을 누르세요.
            </Step>
            <Step no={2}>
              목록을 내려 <Key><AddIcon />홈 화면에 추가</Key>를 누르세요.
            </Step>
            <Step no={3}>
              오른쪽 위 <Key>추가</Key>를 누르면 홈 화면에 RoomGrid 아이콘이 생겨요.
            </Step>
          </ol>
        ) : platform === 'mac-safari' ? (
          <ol className="mt-5 space-y-3">
            <Step no={1}>
              Safari 메뉴의 <Key>파일</Key>을 여세요. (또는 <Key><ShareIcon />공유</Key> 버튼)
            </Step>
            <Step no={2}>
              <Key>Dock에 추가</Key>를 누르면 RoomGrid가 앱처럼 열려요.
            </Step>
          </ol>
        ) : (
          <ol className="mt-5 space-y-3">
            <Step no={1}>
              브라우저 메뉴 <Key>⋮</Key> 또는 <Key>≡</Key>를 여세요.
            </Step>
            <Step no={2}>
              <Key>앱 설치</Key> 또는 <Key><AddIcon />홈 화면에 추가</Key>를 누르세요.
            </Step>
            <Step no={3}>설치가 끝나면 홈 화면·앱 목록에서 RoomGrid를 바로 열 수 있어요.</Step>
          </ol>
        )}

        {platform === 'ios' && (
          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
            카카오톡·인스타그램 같은 앱 안의 브라우저에서는 메뉴가 보이지 않을 수 있어요. 오른쪽 위 메뉴에서 ‘Safari로 열기’를 먼저 눌러 주세요.
          </p>
        )}

        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="touch-target mt-5 w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          확인
        </button>
      </div>
    </div>,
    document.body,
  );
}
