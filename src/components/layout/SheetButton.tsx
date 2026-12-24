import { useSheetStore } from '../../store/sheetStore';

function SheetIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" />
      <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" />
      <rect x="1.5" y="9" width="5.5" height="5.5" rx="1" />
      <rect x="9" y="9" width="5.5" height="5.5" rx="1" />
    </svg>
  );
}

/** 2D 평면 + 3D 투시·탑뷰·실내뷰를 2×2 PNG 한 장으로 저장 */
export function SheetButton() {
  const busy = useSheetStore((s) => s.busy);
  const exportSheet = useSheetStore((s) => s.exportSheet);

  return (
    <button
      type="button"
      onClick={() => void exportSheet()}
      disabled={busy}
      aria-busy={busy}
      aria-label={busy ? '4개 시점 생성 중' : '4컷 저장'}
      title="2D 평면 · 3D 투시 · 탑뷰 · 실내뷰를 PNG 한 장으로 저장"
      className="touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-wait disabled:bg-indigo-50 disabled:text-indigo-700 sm:px-3"
    >
      {busy ? (
        <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" aria-hidden="true" />
      ) : (
        <SheetIcon />
      )}
      <span className="hidden xl:inline">{busy ? '4개 시점 생성 중...' : '4컷 저장'}</span>
    </button>
  );
}
