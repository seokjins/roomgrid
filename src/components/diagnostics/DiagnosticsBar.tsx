import { useMemo, useState } from 'react';
import { furnitureName } from '../../data/furnitureCatalog';
import type { Coaching } from '../../lib/coaching';
import type { Conflict } from '../../lib/diagnostics';
import { PASSAGE_LEVEL_LABEL, minPassage, type PassageLevel } from '../../lib/passage';
import { useCoaching } from '../../hooks/useCoaching';
import { useConflicts } from '../../hooks/useConflicts';
import { useCloudStore } from '../../store/cloudStore';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import { Panel } from '../layout/Panel';

const PASSAGE_STYLE: Record<PassageLevel, string> = {
  roomy: 'bg-slate-50 text-slate-600 ring-slate-200',
  ok: 'bg-amber-50 text-amber-800 ring-amber-200',
  narrow: 'bg-red-50 text-red-700 ring-red-200',
};
const COACHING_ICON: Record<Coaching['kind'], string> = { glare: '☀️', draft: '🌬️', noise: '🔊' };
/** 휴대폰의 짧은 배지에 쓰는 말 */
const COACHING_SHORT: Record<Coaching['kind'], string> = { glare: '눈부심', draft: '외풍', noise: '소음' };
const conflictIcon = (c: Conflict) => (c.type === 'door' ? '🚪' : c.type === 'frame' ? '🖼️' : '⚠');

/** 한 줄 높이 안에서 작게 보이되, 손가락이 닿는 높이는 줄 전체 */
const BADGE = 'relative inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold after:absolute after:inset-x-0 after:-inset-y-1.5 max-[339px]:px-2';
const ROW = 'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition';

/** 배지를 누르면 펼쳐지는 자세한 내용. 항목을 누르면 그 가구를 고르고 닫힘 */
function DetailPanel({ conflicts, coaching, passage, labelOf, windowless, onPick, onClose }: { conflicts: Conflict[]; coaching: Coaching[]; passage: ReturnType<typeof minPassage>; labelOf: (id: string) => string; windowless: boolean; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Panel title="공간 진단" onClose={onClose}>
      {conflicts.length > 0 && (
        <section className="mb-4">
          <h3 className="mb-2 text-sm font-semibold text-red-700">겹침 {conflicts.length}건</h3>
          <ul className="flex flex-col gap-2">
            {conflicts.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onPick(c.ids[0])} className={`${ROW} min-h-11 border-red-200 bg-red-50 text-sm font-medium text-red-800 hover:bg-red-100`}>
                  <span aria-hidden="true">{conflictIcon(c)}</span>
                  <span className="min-w-0 break-keep">{c.message}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <h3 className="mb-2 text-sm font-semibold text-slate-800">채광·환경 코칭</h3>
      {coaching.length === 0 ? (
        <p className="break-keep rounded-xl bg-emerald-50 px-3 py-3 text-sm leading-relaxed text-emerald-800">{windowless ? '창문이 없는 방이라 햇빛이 들지 않아요. 외풍과 소음은 걱정 없어요.' : '지금 배치는 채광, 외풍, 소음 모두 양호해요.'}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {coaching.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c.ids[0])} className={`${ROW} border-amber-200 bg-amber-50 hover:bg-amber-100`}>
                <span aria-hidden="true">{COACHING_ICON[c.kind]}</span>
                <span className="min-w-0 break-keep text-sm">
                  <span className="font-semibold text-amber-900">
                    {c.title} · {labelOf(c.ids[0])}
                  </span>
                  <span className="mt-0.5 block leading-relaxed text-slate-700">{c.tip}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(conflicts.length > 0 || coaching.length > 0) && <p className="mt-2 text-xs text-slate-500">누르면 해당 가구를 골라 드려요.</p>}
      {passage && (
        <>
          <h3 className="mb-1 mt-4 text-sm font-semibold text-slate-800">가장 좁은 통로</h3>
          <p className="break-keep text-sm leading-relaxed text-slate-700">
            {passage.from} ↔ {passage.to} 사이 {passage.width}cm · {PASSAGE_LEVEL_LABEL[passage.level]} (75cm 이상이면 여유, 60cm 미만이면 좁아요)
          </p>
        </>
      )}
    </Panel>
  );
}

export function DiagnosticsBar() {
  const { conflicts } = useConflicts();
  const coaching = useCoaching();
  const furniture = useLayoutStore((s) => s.furniture);
  const select = useLayoutStore((s) => s.select);
  const showToast = useCloudStore((s) => s.showToast);
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore(selectRoomOpenings);
  const passage = useMemo(() => minPassage(room, furniture, openings), [room, furniture, openings]);
  const windowless = !openings.some((o) => o.kind === 'window');
  const [detail, setDetail] = useState(false);
  const ok = conflicts.length === 0;

  const labelOf = (id: string) => {
    const f = furniture.find((x) => x.id === id);
    return f ? furnitureName(f) : '';
  };

  const conflictText = ok ? '충돌 없음' : `겹침 ${conflicts.length}건`;
  const conflictStyle = ok ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-red-600 text-white shadow-sm';
  const dot = <span className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-emerald-500' : 'bg-[#fff]'}`} />;

  return (
    // 홈 화면 앱에서 하단 홈 인디케이터·좌우 안전 영역을 피해 배치
    <footer className="slim px-safe pb-safe-2 flex min-h-12 shrink-0 items-center gap-3 border-t border-slate-200 bg-white pt-2 dark:border-white/10 dark:bg-[#0f172a] [--safe-pad:0.75rem] max-md:min-h-0 max-md:pb-[env(safe-area-inset-bottom,0px)] max-md:pt-0 sm:[--safe-pad:1.25rem]">
      {/* 휴대폰·태블릿 세로: 짧은 배지 셋이 한 줄에 다 들어감. 자세한 내용은 눌러서 펼침 */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 max-md:h-9 max-[339px]:gap-1 lg:hidden">
        {ok ? (
          <span className={`${BADGE} ${conflictStyle}`}>
            {dot}
            {conflictText}
          </span>
        ) : (
          <button type="button" aria-haspopup="dialog" onClick={() => setDetail(true)} className={`${BADGE} ${conflictStyle}`}>
            {dot}
            {conflictText}
          </button>
        )}
        {passage && (
          <span className={`${BADGE} font-medium ring-1 ${PASSAGE_STYLE[passage.level]}`}>
            통로 최소 {passage.width}cm
            <span className="font-normal max-[385px]:hidden">· {PASSAGE_LEVEL_LABEL[passage.level]}</span>
          </span>
        )}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`채광·환경 코칭: ${coaching.length ? coaching.map((c) => c.title).join(', ') : windowless ? '창문 없음' : '양호'}. 자세히 보기`}
          onClick={() => setDetail(true)}
          className={`${BADGE} ml-auto ring-1 ${coaching.length ? 'bg-amber-100 text-amber-800 ring-amber-300' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'}`}
        >
          <span aria-hidden="true">{coaching.length ? '⚠' : '☀'}</span>
          {coaching.length === 0 ? (windowless ? '창문 없음' : '채광 양호') : coaching.length === 1 ? `${COACHING_SHORT[coaching[0].kind]} 주의` : `주의 ${coaching.length}건`}
        </button>
      </div>

      {/* PC: 넓은 한 줄에 모두 펼쳐 보임 */}
      <span className="hidden shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400 lg:inline">공간 진단</span>
      <div className="hidden min-w-0 flex-1 items-center gap-1.5 overflow-x-auto lg:flex">
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${conflictStyle}`}>
          {dot}
          {conflictText}
        </span>

        {ok ? (
          <span className="shrink-0 text-xs text-slate-500">겹침 없음 · 문 스윙 확보</span>
        ) : (
          conflicts.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => select(c.ids[0])}
              className="touch-target inline-flex shrink-0 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <span aria-hidden>{conflictIcon(c)}</span>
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
            <span className="font-normal">· {PASSAGE_LEVEL_LABEL[passage.level]}</span>
          </span>
        )}

        <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" aria-hidden />
        <span className="shrink-0 text-[11px] font-semibold text-slate-400">환경 코칭</span>

        {coaching.length === 0 ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
            {windowless ? '창문 없음 · 외풍·소음 양호' : '✓ 채광·외풍·소음 양호'}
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
              <span aria-hidden>{COACHING_ICON[c.kind]}</span>
              {c.title}
              <span className="font-normal text-amber-700">· {labelOf(c.ids[0])}</span>
            </button>
          ))
        )}
      </div>

      {detail && (
        <DetailPanel
          conflicts={conflicts}
          coaching={coaching}
          passage={passage}
          labelOf={labelOf}
          windowless={windowless}
          onPick={(id) => {
            select(id);
            setDetail(false);
          }}
          onClose={() => setDetail(false)}
        />
      )}
    </footer>
  );
}
