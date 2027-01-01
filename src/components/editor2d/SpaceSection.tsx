import type { ReactNode } from 'react';
import { useLayoutStore } from '../../store/layoutStore';
import { LockButton } from './ItemActions';
import { LockedNote } from './LockedNote';

interface Props {
  variant: 'panel' | 'sheet' | 'body';
  className?: string;
  name: string;
  item: { id: string; locked?: boolean };
  color: string;
  /** 이름 옆의 짧은 설명 (panel · sheet) */
  about: string;
  detail: string;
  remove: (className: string) => ReactNode;
  children: ReactNode;
}

/**
 * 베란다·현관 편집기의 틀.
 * panel: 데스크톱 좌측 패널 · sheet: 하단 시트 · body: 모바일 미니 바에서 펼치는 본문(머리줄 없음)
 */
export function SpaceSection({ variant, className = '', name, item, color, about, detail, remove, children }: Props) {
  const select = useLayoutStore((s) => s.select);
  if (variant === 'body') return <div className={className}><LockedNote locked={item.locked} />{children}</div>;
  if (variant === 'sheet') {
    return (
      <section aria-label={`${name} 설정`} className={`max-h-[46vh] shrink-0 overflow-y-auto border-t border-slate-200 bg-white px-3 pb-3 pt-2.5 shadow-[0_-6px_16px_rgba(15,23,42,0.06)] ${className}`}>
        <div className="mb-2 flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
          <span className="shrink-0 text-sm font-bold text-slate-800">{name}</span>
          <span className="truncate text-xs tabular-nums text-slate-500">{detail}</span>
          <LockButton id={item.id} locked={item.locked} className="touch-target ml-auto flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium" idle="border-slate-200 text-slate-600 hover:bg-slate-50" icon="h-3.5 w-3.5" />
          {remove('touch-target shrink-0 rounded-md border px-2 py-1 text-[11px] font-medium')}
          <button type="button" onClick={() => select(null)} aria-label={`${name} 편집 닫기 (선택 해제)`} className="touch-target grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            ✕
          </button>
        </div>
        <LockedNote locked={item.locked} />
        {children}
      </section>
    );
  }
  return (
    <section aria-label={`${name} 설정`} className={`max-h-[70%] shrink-0 space-y-2.5 overflow-y-auto border-t border-slate-200 bg-slate-50/70 p-3 ${className}`}>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{name} 설정</span>
        <span className="ml-auto flex min-w-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
          <span className="truncate text-[11px] font-semibold text-slate-700">{about}</span>
        </span>
      </div>
      <LockedNote locked={item.locked} />
      {children}
      {remove('touch-target w-full rounded-md border bg-white px-2.5 py-1.5 text-xs font-medium')}
    </section>
  );
}
