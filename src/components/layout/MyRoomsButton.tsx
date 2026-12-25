import { useState } from 'react';
import { useAutosave } from '../../lib/autosave';
import { GHOST } from './ghost';
import { lazyPanel } from './lazyPanel';

const MyRoomsPanel = lazyPanel(() => import('./MyRoomsPanel').then((m) => m.MyRoomsPanel));

function FolderIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth={className.includes('h-5') ? 1.3 : 1.5} strokeLinejoin="round" aria-hidden="true">
      <path d="M1.8 12V4A1.2 1.2 0 0 1 3 2.8h3.2L7.8 4.6H13A1.2 1.2 0 0 1 14.2 5.8V12a1.2 1.2 0 0 1-1.2 1.2H3A1.2 1.2 0 0 1 1.8 12Z" />
    </svg>
  );
}

/** 고칠 때마다 이 기기에 자동 저장되고 있음을 알림. 휴대폰(phone)은 저장함 아이콘 모서리의 작은 초록 체크로 */
export function AutosaveStatus({ phone }: { phone: boolean }) {
  const ok = useAutosave((s) => s.ok);
  const label = ok ? '자동 저장됨' : '자동 저장 안 됨';
  const title = ok ? '고칠 때마다 이 기기에 자동으로 저장돼요' : '브라우저의 저장 공간이 막혀 있거나 가득 차 저장하지 못하고 있어요';
  if (phone) {
    return (
      <span
        role="status"
        aria-label={label}
        className={`pointer-events-none absolute bottom-1.5 right-1.5 z-10 grid h-[13px] w-[13px] place-items-center rounded-full ring-2 ring-white dark:ring-[#0f172a] max-[359px]:bottom-1 max-[359px]:right-1 ${ok ? 'bg-emerald-600' : 'bg-red-600'}`}
      >
        <svg viewBox="0 0 10 10" className="h-[9px] w-[9px]" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={ok ? 'm2.2 5.2 1.9 1.9 3.7-4' : 'M5 2v3.4M5 7.9v.1'} />
        </svg>
      </span>
    );
  }
  return (
    <span
      role="status"
      aria-label={label}
      title={title}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-semibold ring-1 min-[1420px]:px-2.5 min-[1420px]:py-1 ${
        ok ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-amber-300'
      }`}
    >
      {ok ? '✓' : '!'}
      <span className="hidden min-[1420px]:inline">{label}</span>
    </span>
  );
}

/** 상단 [내 방 저장함] */
export function MyRoomsButton({ phone }: { phone: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="내 방 저장함"
        title="지금 방을 저장하거나 저장한 방 불러오기"
        className={
          phone
            ? GHOST
            : 'touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-indigo-600 bg-indigo-600 px-2 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 sm:px-3'
        }
      >
        <FolderIcon className={phone ? 'h-5 w-5' : 'h-4 w-4'} />
        {!phone && <span className="hidden xl:inline">내 방 저장함</span>}
      </button>
      {open && <MyRoomsPanel onClose={() => setOpen(false)} />}
    </>
  );
}
