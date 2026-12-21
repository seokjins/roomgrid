import { useMemo, useState } from 'react';
import {
  CATEGORY_LABEL,
  LAMP_KEYWORDS,
  matchesQuery,
  searchPresets,
  type InteriorCategory,
  type InteriorPreset,
} from '../../data/interiorCatalog';
import { accentWallTexture, floorTexture, textureDataUrl } from '../../lib/textures';
import { useLayoutStore } from '../../store/layoutStore';
import type { InteriorSettings } from '../../types/layout';

type Filter = InteriorCategory | 'all';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'floor', label: '바닥' },
  { id: 'wall', label: '벽면' },
  { id: 'light', label: '조명' },
];

const SUGGESTIONS = ['오크', '타일', '포인트월', '전구색', '스탠드'];

const SETTING_KEY: Record<InteriorCategory, keyof Pick<InteriorSettings, 'floorId' | 'wallId' | 'lightId'>> = {
  floor: 'floorId',
  wall: 'wallId',
  light: 'lightId',
};

/** 프리셋 미리보기 (캔버스로 그린 실제 텍스처 / 색 / 조명 글로우) */
function Swatch({ preset }: { preset: InteriorPreset }) {
  const cls = 'h-10 w-10 shrink-0 overflow-hidden rounded-md border border-slate-200';
  if (preset.category === 'floor') {
    return <img src={textureDataUrl(floorTexture(preset))} alt="" className={`${cls} object-cover`} />;
  }
  if (preset.category === 'wall') {
    const tex = accentWallTexture(preset);
    const accent = preset.accent;
    return (
      <div className={`${cls} flex`} style={{ backgroundColor: preset.base }}>
        {accent && (
          <div
            className="ml-auto h-full w-1/2"
            style={
              tex
                ? { backgroundImage: `url(${textureDataUrl(tex)})`, backgroundSize: '200% 100%' }
                : { backgroundColor: accent.color }
            }
          />
        )}
      </div>
    );
  }
  return (
    <div className={`${cls} grid place-items-center bg-slate-800`}>
      <div
        className="h-6 w-6 rounded-full"
        style={{ backgroundColor: preset.color, boxShadow: `0 0 14px 6px ${preset.color}` }}
      />
    </div>
  );
}

export function InteriorSearch() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const interior = useLayoutStore((s) => s.interior);
  const setInterior = useLayoutStore((s) => s.setInterior);

  const results = useMemo(() => searchPresets(query, filter), [query, filter]);
  const groups = (['floor', 'wall', 'light'] as const)
    .map((c) => ({ category: c, items: results.filter((r) => r.category === c) }))
    .filter((g) => g.items.length > 0);

  // 스탠드 토글: 조명 카테고리에서 보이고, '스탠드' 등으로 검색해도 나타남
  const showLamp =
    (filter === 'all' || filter === 'light') &&
    (groups.some((g) => g.category === 'light') || matchesQuery(query, LAMP_KEYWORDS));

  const isActive = (p: InteriorPreset) => interior[SETTING_KEY[p.category]] === p.id;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">⌕</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="오크, 타일, 전구색…"
          aria-label="마감재 키워드 검색"
          className="w-full rounded-md border border-slate-300 py-1.5 pl-7 pr-2 text-xs coarse:h-11 coarse:text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        />
      </div>

      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="카테고리">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="radio"
            aria-checked={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`touch-target rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              filter === f.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {groups.length === 0 && !showLamp && (
        <div className="rounded-md bg-slate-50 px-3 py-4 text-center">
          <p className="text-xs text-slate-500">‘{query}’에 맞는 마감재가 없어요</p>
          <div className="mt-2 flex flex-wrap justify-center gap-1">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setQuery(s);
                  setFilter('all');
                }}
                className="touch-target rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:border-indigo-300"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {groups.map((g) => (
        <section key={g.category} className="flex flex-col gap-1.5">
          <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {CATEGORY_LABEL[g.category]} · {g.items.length}
          </p>
          {g.items.map((p) => {
            const active = isActive(p);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => setInterior({ [SETTING_KEY[p.category]]: p.id })}
                className={`flex items-center gap-2.5 rounded-lg border p-1.5 text-left transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-200'
                    : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
                }`}
              >
                <Swatch preset={p} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-xs font-semibold ${active ? 'text-indigo-700' : 'text-slate-700'}`}>
                    {p.name}
                  </span>
                  <span className="block truncate text-[11px] text-slate-400">{p.description}</span>
                </span>
                {active && <span className="shrink-0 pr-1 text-xs font-bold text-indigo-600">✓</span>}
              </button>
            );
          })}
        </section>
      ))}

      {showLamp && (
        <label className="relative flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-amber-50 text-base">💡</span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-slate-700">스탠드 조명</span>
            <span className="block truncate text-[11px] text-slate-400">협탁(없으면 책상) 위 · 19시 이후 자동 점등</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={interior.lampOn}
            onChange={(e) => setInterior({ lampOn: e.target.checked })}
            className="peer sr-only"
          />
          <span className="relative h-5 w-9 shrink-0 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-300 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4" />
        </label>
      )}

      <p className="text-[11px] leading-relaxed text-slate-400">클릭하면 3D에 바로 반영되고, 클라우드 저장 시 함께 저장돼요.</p>
    </div>
  );
}
