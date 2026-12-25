import type { ReactNode } from 'react';

/** 아래에서 올라오는 메뉴의 한 줄: 아이콘, 이름, 한 줄 설명 */
export function SheetRow({ icon, title, note, disabled, onClick }: { icon: ReactNode; title: string; note: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={title}
      className="flex min-h-[60px] w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {icon}
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-slate-900">{title}</span>
        <span className="block break-keep text-xs leading-snug text-slate-600">{note}</span>
      </span>
      <span className="shrink-0 text-slate-400" aria-hidden="true">
        ›
      </span>
    </button>
  );
}
