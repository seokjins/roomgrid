import { useState } from 'react';
import { FurnitureInspector } from '../editor2d/FurnitureInspector';
import { OpeningInspector } from '../editor2d/OpeningInspector';
import { Palette } from '../editor2d/Palette';
import { InteriorSearch } from './InteriorSearch';

type Tab = 'furniture' | 'interior';

const TABS: { id: Tab; label: string }[] = [
  { id: 'furniture', label: '가구' },
  { id: 'interior', label: '인테리어 서치' },
];

/** 좌측 패널: [가구] / [인테리어 서치] 탭 */
export function SidePanel() {
  const [tab, setTab] = useState<Tab>('furniture');

  return (
    <aside className="flex max-h-60 shrink-0 flex-col border-b border-slate-100 sm:max-h-none sm:w-52 sm:border-b-0 xl:w-56 sm:border-r">
      <div role="tablist" aria-label="편집 도구" className="m-3 mb-0 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold transition ${
              tab === t.id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto p-3"
      >
        {tab === 'furniture' ? <Palette /> : <InteriorSearch />}
      </div>
      {/* 선택한 가구·문·창문 편집 (데스크톱·태블릿). 모바일은 화면 하단 시트로 표시 */}
      <FurnitureInspector variant="panel" className="hidden sm:block" />
      <OpeningInspector variant="panel" className="hidden sm:block" />
    </aside>
  );
}
