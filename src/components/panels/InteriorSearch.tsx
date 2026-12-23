import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  CATEGORY_LABEL,
  LAMP_KEYWORDS,
  accentShownColor,
  floorShownColor,
  getFloor,
  getWall,
  matchesQuery,
  searchPresets,
  wallShownColor,
  type FinishPreset,
  type InteriorCategory,
  type LightPreset,
} from '../../data/interiorCatalog';
import { FLOOR_COLORS, WALL_COLORS, colorLabel } from '../../lib/colors';
import { readyThumb, requestThumb } from '../../lib/finishes';
import { useLayoutStore } from '../../store/layoutStore';
import type { AccentWall } from '../../types/layout';
import { SwatchBar } from '../editor2d/ColorBar';
import { WallPicker } from '../editor2d/WallControls';

type Filter = InteriorCategory | 'all';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'floor', label: '바닥' },
  { id: 'wall', label: '벽면' },
  { id: 'light', label: '조명' },
];

const SUGGESTIONS = ['오크', '타일', '포인트월', '전구색', '스탠드'];

/** 마감재 미리보기: 흰 바탕 무늬에 색을 곱해 지금 고른 색으로 보여 줌 (3D 와 같은 방식) */
function Thumb({ preset, color }: { preset: FinishPreset; color: string }) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const url = readyThumb(preset.id);
  useEffect(() => (url ? undefined : requestThumb(preset, refresh)), [preset, url]);
  return (
    <span
      className="block h-10 w-full rounded-[5px] bg-cover bg-center"
      style={{ backgroundColor: color, backgroundImage: url && `url(${url})`, backgroundBlendMode: 'multiply' }}
    />
  );
}

interface FinishPickerProps {
  items: FinishPreset[];
  activeId: string;
  /** 직접 고른 색. 있으면 모든 카드를 그 색으로 미리 보여 주고, 마감재를 바꿔도 색을 유지 */
  color: string | undefined;
  wide: boolean;
  label: string;
  onPick: (id: string) => void;
}

const nameOf = (p: FinishPreset, full: boolean) => (full ? p.name : (p.short ?? p.name));

/** 마감재 그리드 */
function FinishGrid({ items, activeId, color, wide, label, onPick }: FinishPickerProps) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-1.5 ${wide ? 'grid-cols-4 min-[600px]:grid-cols-8' : 'grid-cols-2'}`}>
      {items.map((p) => {
        const active = p.id === activeId;
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${p.name}: ${p.description}`}
            title={`${p.name} · ${p.description}`}
            onClick={() => onPick(p.id)}
            className={`min-w-0 rounded-lg border p-1 text-center transition ${
              active ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300' : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
            }`}
          >
            <Thumb preset={p} color={color ?? p.base} />
            <span className={`mt-1 block truncate text-[11px] font-semibold leading-tight tracking-tight ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
              {nameOf(p, false)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function SectionTitle({ category, count, now }: { category: InteriorCategory; count: number; now?: string }) {
  return (
    <p className="flex items-baseline gap-1.5 px-0.5 text-[11px]">
      <span className="shrink-0 font-semibold tracking-wider text-slate-400">
        {CATEGORY_LABEL[category]} · {count}
      </span>
      {now && <span className="ml-auto min-w-0 truncate font-medium text-slate-600">{now}</span>}
    </p>
  );
}

/** 둘 중 하나를 고르는 버튼 묶음 */
function Segment<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-lg bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`min-h-7 min-w-0 flex-auto truncate rounded-md px-1 text-[11px] font-semibold tracking-tight transition coarse:min-h-9 coarse:text-xs ${
            value === o.id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function FloorSection({ items, wide }: { items: FinishPreset[]; wide: boolean }) {
  const interior = useLayoutStore((s) => s.interior);
  const setInterior = useLayoutStore((s) => s.setInterior);
  return (
    <section className="flex flex-col gap-1.5">
      <SectionTitle category="floor" count={items.length} now={`${nameOf(getFloor(interior.floorId), wide)} · ${colorLabel(interior.floorColor, FLOOR_COLORS)}`} />
      <FinishGrid items={items} activeId={interior.floorId} color={interior.floorColor} wide={wide} label="바닥 마감재" onPick={(floorId) => setInterior({ floorId })} />
      <SwatchBar
        colors={FLOOR_COLORS}
        color={interior.floorColor}
        shown={floorShownColor(interior)}
        part="바닥 색"
        layout="wrap"
        onPick={(c) => setInterior({ floorColor: c ?? undefined }, 'floorColor')}
      />
    </section>
  );
}

function WallSection({ items, wide }: { items: FinishPreset[]; wide: boolean }) {
  const interior = useLayoutStore((s) => s.interior);
  const setInterior = useLayoutStore((s) => s.setInterior);
  const { accentWall: accent } = interior;
  // 껐다 다시 켜도 고르던 포인트월이 그대로 돌아오게
  const lastAccent = useRef<AccentWall | null>(null);
  if (accent) lastAccent.current = accent;
  const [target, setTarget] = useState<'accent' | 'base'>('accent');
  const onAccent = !!accent && target === 'accent';

  const setAccent = (patch: Partial<AccentWall>, merge?: string) => {
    if (!accent) return;
    const next = { ...accent, ...patch };
    if (!next.color) delete next.color;
    setInterior({ accentWall: next }, merge);
  };
  const toggle = (on: boolean) => {
    if (on === !!accent) return;
    setTarget('accent');
    const first: AccentWall = { wall: 'N', wallId: interior.wallId === 'wall-tambour' ? 'wall-stucco' : 'wall-tambour' };
    setInterior({ accentWall: on ? (lastAccent.current ?? first) : null });
  };

  const active = onAccent
    ? { id: accent.wallId, color: accent.color, shown: accentShownColor(accent) }
    : { id: interior.wallId, color: interior.wallColor, shown: wallShownColor(interior) };

  return (
    <section className="flex flex-col gap-1.5">
      <SectionTitle category="wall" count={items.length} now={`${nameOf(getWall(active.id), wide)} · ${colorLabel(active.color, WALL_COLORS)}`} />
      <Segment
        label="포인트월"
        value={accent ? 'accent' : 'same'}
        options={[
          { id: 'same', label: '전체 벽 동일' },
          { id: 'accent', label: '포인트월 1면 지정' },
        ]}
        onChange={(v) => toggle(v === 'accent')}
      />
      {accent && (
        <div className={`grid gap-1.5 ${wide ? 'grid-cols-2' : ''}`}>
          <WallPicker compact wall={accent.wall} label="포인트월을 적용할 벽면" onChange={(wall) => setAccent({ wall })} />
          <Segment
            label="꾸밀 벽"
            value={target}
            options={[
              { id: 'accent', label: '포인트 벽' },
              { id: 'base', label: '나머지 3면' },
            ]}
            onChange={setTarget}
          />
        </div>
      )}
      <FinishGrid
        items={items}
        activeId={active.id}
        color={active.color}
        wide={wide}
        label={onAccent ? '포인트월 마감재' : '벽면 마감재'}
        onPick={(wallId) => (onAccent ? setAccent({ wallId }) : setInterior({ wallId }))}
      />
      <SwatchBar
        key={onAccent ? 'accent' : 'base'}
        colors={WALL_COLORS}
        color={active.color}
        shown={active.shown}
        part={onAccent ? '포인트월 색' : '벽 색'}
        layout="wrap"
        onPick={(c) => (onAccent ? setAccent({ color: c ?? undefined }, 'accentColor') : setInterior({ wallColor: c ?? undefined }, 'wallColor'))}
      />
    </section>
  );
}

function LightSection({ items }: { items: LightPreset[] }) {
  const lightId = useLayoutStore((s) => s.interior.lightId);
  const setInterior = useLayoutStore((s) => s.setInterior);
  return (
    <section className="flex flex-col gap-1.5">
      <SectionTitle category="light" count={items.length} />
      {items.map((p) => {
        const active = p.id === lightId;
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={active}
            onClick={() => setInterior({ lightId: p.id })}
            className={`flex items-center gap-2.5 rounded-lg border p-1.5 text-left transition ${
              active ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-200' : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
            }`}
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md border border-slate-200 bg-slate-800">
              <span className="h-6 w-6 rounded-full" style={{ backgroundColor: p.color, boxShadow: `0 0 14px 6px ${p.color}` }} />
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-xs font-semibold ${active ? 'text-indigo-700' : 'text-slate-700'}`}>{p.name}</span>
              <span className="block truncate text-[11px] text-slate-400">{p.description}</span>
            </span>
            {active && <span className="shrink-0 pr-1 text-xs font-bold text-indigo-600">✓</span>}
          </button>
        );
      })}
    </section>
  );
}

/** 인테리어(마감재 서치) 패널. wide: 가로로 넓은 휴대폰 서랍 (그리드 4칸, 검색과 탭을 한 줄에) */
export function InteriorSearch({ wide = false }: { wide?: boolean }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const lampOn = useLayoutStore((s) => s.interior.lampOn);
  const setInterior = useLayoutStore((s) => s.setInterior);

  const results = useMemo(() => searchPresets(query, filter), [query, filter]);
  const floors = results.filter((r) => r.category === 'floor');
  const walls = results.filter((r) => r.category === 'wall');
  const lights = results.filter((r) => r.category === 'light');

  // 스탠드 토글: 조명 카테고리에서 보이고, '스탠드' 등으로 검색해도 나타남
  const showLamp = (filter === 'all' || filter === 'light') && (lights.length > 0 || matchesQuery(query, LAMP_KEYWORDS));

  return (
    <div className="flex flex-col gap-3">
      <div className={wide ? 'flex items-center gap-2' : 'flex flex-col gap-2'}>
        <div className="relative min-w-0 flex-1">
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
        <div className="flex shrink-0 gap-1" role="radiogroup" aria-label="카테고리">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`touch-target whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                filter === f.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {results.length === 0 && !showLamp && (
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

      {floors.length > 0 && <FloorSection items={floors} wide={wide} />}
      {walls.length > 0 && <WallSection items={walls} wide={wide} />}
      {lights.length > 0 && <LightSection items={lights} />}

      {showLamp && (
        <label className="relative flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-amber-50 text-base">💡</span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-slate-700">스탠드 조명</span>
            <span className="block truncate text-[11px] text-slate-400">협탁(없으면 책상) 위 · 19시 이후 자동 점등</span>
          </span>
          <input type="checkbox" role="switch" checked={lampOn} onChange={(e) => setInterior({ lampOn: e.target.checked })} className="peer sr-only" />
          <span className="relative h-5 w-9 shrink-0 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-300 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4" />
        </label>
      )}

      <p className="text-[11px] leading-relaxed text-slate-400">고르면 3D와 2D 바닥에 바로 반영되고, 클라우드 저장 시 함께 저장돼요.</p>
    </div>
  );
}
