import { useEffect, useRef, useState } from 'react';
import { CATEGORY_TABS } from '../../data/furnitureCatalog';
import { CATALOG_ENTRIES, searchCatalog } from '../../lib/catalogEntries';
import { useUiStore } from '../../store/uiStore';
import { focusSearch, NoResults, SearchBox } from './CatalogSearch';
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
  const tab = useUiStore((s) => s.paletteTab);
  const setTab = useUiStore((s) => s.setPaletteTab);
  const [text, setText] = useState('');
  const query = text.trim();
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const entries = query ? searchCatalog(query) : CATALOG_ENTRIES.filter((e) => e.shownIn(tab));

  // 검색어가 바뀌면 가장 잘 맞는 것이 있는 맨 위부터
  useEffect(() => {
    if (query) root.current?.parentElement?.scrollTo({ top: 0 });
  }, [query]);

  return (
    <div ref={root}>
      {/* 검색하는 동안에는 분류 탭 대신 검색창이 위에 붙어 있음 (모든 분류에서 찾으므로 탭은 잠시 숨김) */}
      <div className={`-mx-3 -mt-3 bg-white/95 px-3 pt-2.5 max-md:pt-2 ${query ? 'sticky -top-3 z-10 pb-2' : ''}`}>
        <SearchBox value={text} onChange={setText} inputRef={input} label="가구·공간 검색" examples="스탠드, 쇼파, 화장실" />
      </div>
      <div
        role="tablist"
        aria-label="가구 종류"
        className={`sticky -top-3 z-10 -mx-3 mb-2 gap-1 overflow-x-auto bg-white/95 px-3 py-2 [scrollbar-width:none] sm:flex-wrap ${query ? 'hidden' : 'flex'}`}
      >
        {CATEGORY_TABS.map((c) => {
          const on = tab === c.id;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(c.id)}
              className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition coarse:min-h-10 ${
                on ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>
      <p role="status" className={query && entries.length ? 'mb-1.5 text-[11px] font-medium text-slate-500' : 'sr-only'}>
        {query && (entries.length ? `전체에서 ${entries.length}개 찾음` : '검색 결과 없음')}
      </p>
      {!query && tab === 'all' && <AddOpeningButtons className="mb-2" />}
      {entries.length > 0 ? (
        <div className={`grid gap-1.5 ${gridClass}`}>
          {entries.map((e) => (
            <Card key={e.key} label={e.label} size={e.size} fill={e.fill} round={e.round} onClick={e.add} />
          ))}
        </div>
      ) : (
        <NoResults
          query={query}
          onReset={() => {
            setText('');
            focusSearch(input);
          }}
        />
      )}
    </div>
  );
}
