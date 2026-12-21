import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { useCoaching } from '../../hooks/useCoaching';
import { useConflicts } from '../../hooks/useConflicts';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';

export function DiagnosticsBar() {
  const { conflicts } = useConflicts();
  const coaching = useCoaching();
  const furniture = useLayoutStore((s) => s.furniture);
  const select = useLayoutStore((s) => s.select);
  const showToast = useCloudStore((s) => s.showToast);
  const ok = conflicts.length === 0;

  const labelOf = (id: string) => {
    const f = furniture.find((x) => x.id === id);
    return f ? FURNITURE_CATALOG[f.type].label : '';
  };

  return (
    <footer className="flex min-h-12 shrink-0 items-center gap-3 border-t border-slate-200 bg-white px-3 py-2 sm:px-5">
      <span className="hidden shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400 md:inline">공간 진단</span>

      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            ok ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-red-600 text-white shadow-sm'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-emerald-500' : 'bg-white'}`} />
          {conflicts.length} Conflict{conflicts.length === 1 ? '' : 's'}
        </span>

        {ok ? (
          <span className="hidden shrink-0 text-xs text-slate-500 lg:inline">겹침 없음 · 문 스윙 확보</span>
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

        <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" aria-hidden />
        <span className="shrink-0 text-[11px] font-semibold text-slate-400">환경 코칭</span>

        {coaching.length === 0 ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
            ✓ 채광·외풍 양호
          </span>
        ) : (
          coaching.map((c) => (
            <button
              key={c.id}
              type="button"
              title={c.tip}
              onClick={() => {
                select(c.ids[0]);
                showToast('info', c.tip);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-200"
            >
              <span aria-hidden>{c.kind === 'glare' ? '☀️' : '🌬️'}</span>
              {c.title}
              <span className="font-normal text-amber-700/80">· {labelOf(c.ids[0])}</span>
            </button>
          ))
        )}
      </div>
    </footer>
  );
}
