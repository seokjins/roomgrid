import { useConflicts } from '../../hooks/useConflicts';
import { useLayoutStore } from '../../store/layoutStore';

export function DiagnosticsBar() {
  const { conflicts } = useConflicts();
  const select = useLayoutStore((s) => s.select);
  const ok = conflicts.length === 0;

  return (
    <footer className="flex min-h-12 shrink-0 items-center gap-3 border-t border-slate-200 bg-white px-5 py-2">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">공간 진단</span>
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
          ok ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-red-600 text-white shadow-sm'
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-emerald-500' : 'bg-white'}`} />
        {conflicts.length} Conflict{conflicts.length === 1 ? '' : 's'}
      </span>

      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        {ok ? (
          <span className="text-xs text-slate-500">가구 겹침 없음 · 문 스윙 반경 확보됨</span>
        ) : (
          conflicts.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => select(c.ids[0])}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <span aria-hidden>{c.type === 'door' ? '🚪' : '⚠'}</span>
              {c.message}
            </button>
          ))
        )}
      </div>
    </footer>
  );
}
