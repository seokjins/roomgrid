import { CATALOG_ORDER, CATEGORY_TABS, FURNITURE_CATALOG, inCategory, isBathroom, isRoundType } from '../../data/furnitureCatalog';
import { MAX_FURNITURE } from '../../lib/snapshot';
import { VERANDA_DEPTH } from '../../lib/veranda';
import { addBathroomOrExplain, addEntrywayOrExplain, addVerandaOrExplain } from '../../lib/verandaActions';
import { FRAME_DEFAULT } from '../../lib/wallFrames';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import type { FurnitureType } from '../../types/layout';
import { AddOpeningButtons } from './OpeningButtons';

function Card({ label, size, fill, round, onClick }: { label: string; size: string; fill: string; round?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/50 coarse:min-h-11"
    >
      {/* 휴대폰은 칸이 좁아 견본을 치수 옆에 작게 두고 이름을 끝까지 보여 줌 */}
      <span className={`h-6 w-6 shrink-0 border border-slate-300 max-sm:hidden ${round ? 'rounded-full' : 'rounded-md'}`} style={{ backgroundColor: fill }} />
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium leading-tight text-slate-700 group-hover:text-indigo-700 max-sm:text-[12.5px] max-sm:tracking-tight">{label}</span>
        <span className="flex items-center gap-1 whitespace-nowrap text-[11px] leading-tight text-slate-400">
          <span className={`h-2.5 w-2.5 shrink-0 border border-slate-300 sm:hidden ${round ? 'rounded-full' : 'rounded-sm'}`} style={{ backgroundColor: fill }} />
          {size}
        </span>
      </span>
    </button>
  );
}

/** gridClass: 칸 배치 (기본은 휴대폰 2~3칸, 태블릿·데스크톱 좌측 서랍 1칸) */
export function Palette({ gridClass = 'grid-cols-2 min-[480px]:grid-cols-3 sm:grid-cols-1' }: { gridClass?: string }) {
  const addFurniture = useLayoutStore((s) => s.addFurniture);
  const addWallFrame = useLayoutStore((s) => s.addWallFrame);
  const tab = useUiStore((s) => s.paletteTab);
  const setTab = useUiStore((s) => s.setPaletteTab);
  const types = CATALOG_ORDER.filter((t) => inCategory(t, tab));

  const addFrame = () => {
    if (!addWallFrame()) useCloudStore.getState().showToast('info', '네 벽 모두 액자를 걸 빈자리가 없어요');
  };

  const add = (type: FurnitureType) => {
    if (isBathroom(type)) return addBathroomOrExplain();
    if (!addFurniture(type)) useCloudStore.getState().showToast('info', `가구는 방 하나에 ${MAX_FURNITURE}개까지 놓을 수 있어요`);
  };

  return (
    <div>
      <div role="tablist" aria-label="가구 종류" className="sticky -top-3 z-10 -mx-3 -mt-3 mb-2 flex gap-1 overflow-x-auto bg-white/95 px-3 py-2 [scrollbar-width:none] sm:flex-wrap">
        {CATEGORY_TABS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={tab === c.id}
            onClick={() => setTab(c.id)}
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition coarse:min-h-10 ${
              tab === c.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      {tab === 'all' && <AddOpeningButtons className="mb-2" />}
      <div className={`grid gap-1.5 ${gridClass}`}>
        {types.map((type) => {
          const item = FURNITURE_CATALOG[type];
          const round = isRoundType(type);
          return <Card key={type} label={item.label} size={round ? `Ø${item.w} · H${item.h}` : `${item.w}×${item.d} cm`} fill={item.fill} round={round} onClick={() => add(type)} />;
        })}
        {(tab === 'all' || tab === 'structure') && <Card label="베란다" size={`깊이 ${VERANDA_DEPTH.min}~${VERANDA_DEPTH.max} cm`} fill="#dfe3e7" onClick={addVerandaOrExplain} />}
        {(tab === 'all' || tab === 'structure') && <Card label="현관 구역" size="문 앞 타일·단차" fill="#b9bdc1" onClick={addEntrywayOrExplain} />}
        {(tab === 'all' || tab === 'appliance') && <Card label="벽걸이 액자" size={`${FRAME_DEFAULT.width}×${FRAME_DEFAULT.height} cm`} fill="#d6d3cd" onClick={addFrame} />}
      </div>
    </div>
  );
}
