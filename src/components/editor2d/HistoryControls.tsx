import { useEffect } from 'react';
import { useLayoutStore } from '../../store/layoutStore';

function ArrowIcon({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 ${flip ? '-scale-x-100' : ''}`} fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
      <path d="M5.5 3.5 2.5 6.5l3 3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 6.5h6.5a4 4 0 0 1 0 8H7" strokeLinecap="round" />
    </svg>
  );
}

/** 되돌리기 / 다시 실행 버튼 + 단축키 (Ctrl/⌘+Z, Ctrl/⌘+Shift+Z, Ctrl+Y) */
export function HistoryControls() {
  const canUndo = useLayoutStore((s) => s.past.length > 0);
  const canRedo = useLayoutStore((s) => s.future.length > 0);
  const undo = useLayoutStore((s) => s.undo);
  const redo = useLayoutStore((s) => s.redo);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      // 입력칸에서는 브라우저 기본 되돌리기(글자 단위)를 그대로 둠
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const btn =
    'touch-target grid h-7 w-7 place-items-center rounded-md border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:cursor-default disabled:opacity-35 disabled:shadow-none';
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button type="button" onClick={undo} disabled={!canUndo} aria-label="되돌리기" title="되돌리기 (Ctrl+Z)" className={btn}>
        <ArrowIcon />
      </button>
      <button type="button" onClick={redo} disabled={!canRedo} aria-label="다시 실행" title="다시 실행 (Ctrl+Shift+Z)" className={btn}>
        <ArrowIcon flip />
      </button>
    </div>
  );
}
