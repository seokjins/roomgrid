import { useState } from 'react';
import { useAutosave } from '../../lib/autosave';
import { lazyPanel } from './lazyPanel';

const MyRoomsPanel = lazyPanel(() => import('./MyRoomsPanel').then((m) => m.MyRoomsPanel));

function FolderIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" aria-hidden="true">
      <path d="M1.8 12V4A1.2 1.2 0 0 1 3 2.8h3.2L7.8 4.6H13A1.2 1.2 0 0 1 14.2 5.8V12a1.2 1.2 0 0 1-1.2 1.2H3A1.2 1.2 0 0 1 1.8 12Z" />
    </svg>
  );
}

/** 고칠 때마다 이 기기에 자동 저장되고 있음을 알림. 휴대폰은 자리가 좁아 저장함 버튼 모서리에 작은 ✓ 로 */
export function AutosaveStatus() {
  const ok = useAutosave((s) => s.ok);
  return (
    <span
      role="status"
      aria-label={ok ? '자동 저장됨' : '자동 저장 안 됨'}
      title={ok ? '고칠 때마다 이 기기에 자동으로 저장돼요' : '브라우저의 저장 공간이 막혀 있거나 가득 차 저장하지 못하고 있어요'}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-semibold ring-1 max-sm:pointer-events-none max-sm:absolute max-sm:-right-1 max-sm:-top-1 max-sm:z-10 max-sm:h-4 max-sm:w-4 max-sm:justify-center max-sm:p-0 max-sm:text-[10px] min-[1420px]:px-2.5 min-[1420px]:py-1 ${
        ok ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-amber-300'
      }`}
    >
      {ok ? '✓' : '!'}
      <span className="hidden min-[1420px]:inline">{ok ? '자동 저장됨' : '자동 저장 안 됨'}</span>
    </span>
  );
}

/** 상단 [내 방 저장함] */
export function MyRoomsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="내 방 저장함"
        title="지금 방을 저장하거나 저장한 방 불러오기"
        className="touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-indigo-600 bg-indigo-600 px-2 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 sm:px-3"
      >
        <FolderIcon />
        <span className="hidden xl:inline">내 방 저장함</span>
      </button>
      {open && <MyRoomsPanel onClose={() => setOpen(false)} />}
    </>
  );
}
