import { useState } from 'react';
import { ROOM_TEMPLATES, templateCount, templatePyeong, type RoomTemplate } from '../../data/templates';
import { hasAnything, loadTemplate } from '../../lib/loadTemplate';
import { useCloudStore } from '../../store/cloudStore';
import { useUiStore } from '../../store/uiStore';
import { Panel } from '../layout/Panel';
import { MiniPlan } from './MiniPlan';

/** 카드 하나: 미니 평면도, 평수·구조, 이름, 한 줄 설명, 태그, 실측 치수. 휴대폰은 그림을 왼쪽에 둔 가로 카드, 그보다 넓으면 그림이 위인 세로 카드 */
function TemplateCard({ template, onPick }: { template: RoomTemplate; onPick: () => void }) {
  const { name, shape, description, tags, layout } = template;
  const { width, depth } = layout.room;
  return (
    <button
      type="button"
      onClick={onPick}
      data-template={template.id}
      className="group flex w-full gap-3 rounded-xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-indigo-400 hover:shadow-md focus-visible:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 active:bg-slate-50 md:flex-col md:gap-2.5 md:p-3"
    >
      {/* 도면은 다크모드에서도 편집 도면처럼 밝은 종이 위에 */}
      <span className="grid h-[132px] w-[108px] shrink-0 place-items-center self-center rounded-lg bg-[#f4f6f9] p-1 dark:bg-[#dbe2ec] md:h-[clamp(150px,24vh,210px)] md:w-full md:p-2">
        <MiniPlan layout={layout} label={`${name} 평면도`} className="h-full max-h-full w-full" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="self-start rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-indigo-700 md:text-xs">
          {templatePyeong(template)} · {shape}
        </span>
        <span className="mt-1 break-keep text-[15px] font-bold leading-snug text-slate-900">{name}</span>
        <span className="mt-0.5 break-keep text-xs leading-snug text-slate-600">{description}</span>
        <span className="mt-1 flex flex-wrap gap-x-1.5 text-[11px] font-medium text-indigo-600 md:text-xs">
          {tags.map((t) => (
            <span key={t}>#{t}</span>
          ))}
        </span>
        <span className="mt-auto flex items-center justify-between gap-2 pt-1.5 text-xs tabular-nums text-slate-600">
          <span className="whitespace-nowrap">
            <span className="font-semibold text-slate-800">
              {width}×{depth}cm
            </span>{' '}
            · 가구 {templateCount(template)}개
          </span>
          <span className="hidden whitespace-nowrap rounded-md bg-indigo-600 px-2.5 py-1 font-semibold text-white group-hover:bg-indigo-700 md:inline">불러오기</span>
        </span>
      </span>
    </button>
  );
}

/** [원룸 템플릿] 창. 빈 방이면 누르자마자 불러오고, 놓은 것이 있으면 한 번 물어봄 */
export function TemplatePanel({ onClose }: { onClose: () => void }) {
  const [asking, setAsking] = useState<RoomTemplate | null>(null);

  const load = (template: RoomTemplate) => {
    const kept = loadTemplate(template);
    useUiStore.getState().setMobileDrawerOpen(false);
    const { showToast } = useCloudStore.getState();
    if (kept) showToast('success', `‘${template.name}’ 템플릿을 불러왔어요. 되돌리기로 이전 방을 복구할 수 있어요`, 3500);
    else showToast('error', '저장 공간이 부족해 하던 방을 보관하지 못했어요. 필요하면 지금 되돌리기를 눌러 주세요', 6000);
    onClose();
  };

  return (
    <>
      <Panel title="인기 원룸 템플릿" wide="grid" onClose={onClose}>
        <p className="mb-2.5 break-keep text-sm text-slate-600">많이 사는 원룸 구조 4가지를 가구와 조명까지 채워 뒀어요. 불러온 뒤 내 방에 맞게 고쳐 보세요.</p>
        <div className="grid gap-2.5 md:grid-cols-2 md:gap-3">
          {ROOM_TEMPLATES.map((t) => (
            <TemplateCard key={t.id} template={t} onPick={() => (hasAnything() ? setAsking(t) : load(t))} />
          ))}
        </div>
      </Panel>
      {asking && (
        <Panel title={asking.name} onClose={() => setAsking(null)}>
          <p className="break-keep text-[15px] font-semibold text-slate-900">현재 방 배치가 선택한 템플릿으로 바뀝니다. 불러올까요?</p>
          <p className="mt-1 break-keep text-xs leading-relaxed text-slate-600">불러온 뒤 되돌리기(Ctrl+Z)를 누르면 지금 방으로 바로 돌아와요.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setAsking(null)} className="min-h-11 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">
              취소
            </button>
            <button type="button" onClick={() => load(asking)} className="min-h-11 rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700">
              불러오기
            </button>
          </div>
        </Panel>
      )}
    </>
  );
}
