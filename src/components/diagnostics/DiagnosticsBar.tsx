import { useMemo } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { PASSAGE_LEVEL_LABEL, minPassage, type PassageLevel } from '../../lib/passage';
import { useCoaching } from '../../hooks/useCoaching';
import { useConflicts } from '../../hooks/useConflicts';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';

const PASSAGE_STYLE: Record<PassageLevel, string> = {
  roomy: 'bg-slate-50 text-slate-600 ring-slate-200',
  ok: 'bg-amber-50 text-amber-800 ring-amber-200',
  narrow: 'bg-red-50 text-red-700 ring-red-200',
};

export function DiagnosticsBar() {
  const { conflicts } = useConflicts();
  const coaching = useCoaching();
  const furniture = useLayoutStore((s) => s.furniture);
  const select = useLayoutStore((s) => s.select);
  const showToast = useCloudStore((s) => s.showToast);
  const room = useLayoutStore((s) => s.room);
  const passage = useMemo(() => minPassage(room, furniture), [room, furniture]);
  const ok = conflicts.length === 0;

  const labelOf = (id: string) => {
    const f = furniture.find((x) => x.id === id);
    return f ? FURNITURE_CATALOG[f.type].label : '';
  };

  return (
    // 홈 화면 앱에서 하단 홈 인디케이터·좌우 안전 영역을 피해 배치
    <footer className="slim px-safe pb-safe-2 flex min-h-12 shrink-0 items-center gap-3 border-t border-slate-200 bg-white pt-2 [--safe-pad:0.75rem] max-md:min-h-0 max-md:p-0 max-md:pb-[env(safe-area-inset-bottom,0px)] max-md:[--touch:26px] sm:[--safe-pad:1.25rem]">
      <span className="hidden shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400 md:inline">공간 진단</span>

      {/* 휴대폰: 36px 한 줄을 화면 끝까지 쓰고 옆으로 넘겨 봄 */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto max-md:no-scrollbar max-md:fade-end max-md:h-9 max-md:overscroll-x-contain max-md:pl-3 max-md:pr-5">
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
              className="touch-target inline-flex shrink-0 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <span aria-hidden>{c.type === 'door' ? '🚪' : c.type === 'frame' ? '🖼️' : '⚠'}</span>
              {c.message}
            </button>
          ))
        )}

        {passage && (
          <span
            title={`최소 통로 폭: ${passage.from} ↔ ${passage.to} (75cm 이상 여유 · 60cm 미만 좁음)`}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${PASSAGE_STYLE[passage.level]}`}
          >
            통로 최소 {passage.width}cm
            <span className="opacity-70">· {PASSAGE_LEVEL_LABEL[passage.level]}</span>
          </span>
        )}

        <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" aria-hidden />
        <span className="shrink-0 text-[11px] font-semibold text-slate-400">환경 코칭</span>

        {coaching.length === 0 ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
            ✓ 채광·외풍·소음 양호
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
              className="touch-target inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-200"
            >
              <span aria-hidden>{c.kind === 'glare' ? '☀️' : c.kind === 'draft' ? '🌬️' : '🔊'}</span>
              {c.title}
              <span className="font-normal text-amber-700/80">· {labelOf(c.ids[0])}</span>
            </button>
          ))
        )}
      </div>
    </footer>
  );
}
