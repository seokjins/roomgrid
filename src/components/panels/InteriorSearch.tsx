import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  CATEGORY_LABEL,
  CEILING_KEYWORDS,
  CEILING_LIGHTS,
  LAMP_KEYWORDS,
  LIGHT_POWERS,
  MAIN_FLOORS,
  MAIN_WALLS,
  MOOD_PRESETS,
  TREATMENT_KEYWORDS,
  WINDOW_TREATMENTS,
  accentShownColor,
  floorColorLabel,
  floorColors,
  floorShownColor,
  getFloor,
  getLight,
  getWall,
  isMood,
  keepFloorColor,
  matchesQuery,
  moodPatch,
  searchPresets,
  wallColors,
  wallShownColor,
  type FinishPreset,
  type InteriorCategory,
  type LightPreset,
} from '../../data/interiorCatalog';
import { colorLabel } from '../../lib/colors';
import { WALLS } from '../../lib/openings';
import { readyThumb, requestThumb } from '../../lib/finishes';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import { accentStart, wallNotes } from '../../lib/wallNotes';
import type { AccentWall, Wall } from '../../types/layout';
import { SearchBox } from '../editor2d/CatalogSearch';
import { SwatchBar } from '../editor2d/ColorBar';
import { WallPicker } from '../editor2d/WallControls';
import { CeilingCaption, CeilingTypePicker, LightColorPicker, PowerPicker, TreatmentCaption, TreatmentPicker } from './StylePickers';

type Filter = InteriorCategory | 'all';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'floor', label: '바닥' },
  { id: 'wall', label: '벽면' },
  { id: 'light', label: '조명' },
  { id: 'window', label: '창문' },
];

const SUGGESTIONS = ['오크', '타일', '포인트월', '전구색', '간접등', '커튼', '스탠드'];

/** 마감재가 아닌 항목(천장 조명·창문 스타일)도 이름·설명으로 찾도록 */
const CEILING_WORDS = [CATEGORY_LABEL.light, ...CEILING_KEYWORDS, ...CEILING_LIGHTS.flatMap((c) => [c.label, c.description])];
const TREATMENT_WORDS = [CATEGORY_LABEL.window, ...TREATMENT_KEYWORDS, ...WINDOW_TREATMENTS.flatMap((t) => [t.label, t.description])];

/** 마감재 미리보기: 흰 바탕 무늬에 색을 곱해 지금 고른 색으로 보여 줌 (3D 와 같은 방식) */
function Thumb({ preset, color, className = 'h-10 rounded-[5px]' }: { preset: FinishPreset; color: string; className?: string }) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const url = readyThumb(preset.id);
  useEffect(() => (url ? undefined : requestThumb(preset, refresh)), [preset, url]);
  return (
    <span
      className={`block w-full bg-cover bg-center ${className}`}
      style={{ backgroundColor: color, backgroundImage: url && `url(${url})`, backgroundBlendMode: 'multiply' }}
    />
  );
}

interface FinishPickerProps {
  items: FinishPreset[];
  activeId: string;
  /** 이 마감재로 바꿨을 때 이어질, 직접 고른 색 (없으면 기본 색으로 미리 보여 줌) */
  colorOf: (id: string) => string | undefined;
  wide: boolean;
  label: string;
  /** 가로로 넓을 때 한 줄에 놓을 칸 (Tailwind) */
  wideColumns?: string;
  onPick: (id: string) => void;
}

const nameOf = (p: FinishPreset, full: boolean) => (full ? p.name : (p.short ?? p.name));

/** 마감재 그리드 */
function FinishGrid({ items, activeId, colorOf, wide, label, wideColumns = 'grid-cols-4 min-[600px]:grid-cols-8', onPick }: FinishPickerProps) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-1.5 ${wide ? wideColumns : 'grid-cols-2'}`}>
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
            <Thumb preset={p} color={colorOf(p.id) ?? p.base} />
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
            value === o.id ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 자주 쓰는 마감재만 먼저. 나머지를 쓰고 있거나 검색 중이면 펼쳐서 */
function useMainFirst(items: FinishPreset[], main: number, activeId: string, searching: boolean) {
  const [more, setMore] = useState(false);
  const open = searching || more || items.findIndex((p) => p.id === activeId) >= main;
  const shown = open ? items : items.slice(0, main);
  return { shown, rest: items.length - shown.length, expand: () => setMore(true) };
}

function MoreButton({ rest, onClick }: { rest: number; onClick: () => void }) {
  if (rest <= 0) return null;
  return (
    <button type="button" onClick={onClick} className="touch-target self-center rounded-full px-2.5 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100">
      마감재 더 보기 ({rest})
    </button>
  );
}

/** 추천 무드 프리셋: 한 번 눌러 벽·바닥·간접등을 함께 바꿈. 되돌리기 한 번이면 원래대로 */
function MoodSection({ wide }: { wide: boolean }) {
  const interior = useLayoutStore((s) => s.interior);
  const setInterior = useLayoutStore((s) => s.setInterior);
  return (
    <section className="flex flex-col gap-1.5">
      <p className="px-0.5 text-[11px] font-semibold tracking-wider text-slate-400">추천 무드</p>
      <div role="group" aria-label="추천 무드 프리셋" className={`grid gap-1.5 ${wide ? 'grid-cols-4' : 'grid-cols-2'}`}>
        {MOOD_PRESETS.map((m) => {
          const active = isMood(interior, m);
          const wall = m.accent ?? m.look;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={active}
              aria-label={`${m.name}: ${m.description}`}
              title={m.description}
              onClick={() => {
                const { room, furniture } = useLayoutStore.getState();
                setInterior(moodPatch(m, accentStart(room, furniture)));
              }}
              className={`min-w-0 rounded-lg border p-1 text-center transition ${
                active ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300' : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
              }`}
            >
              <Thumb preset={getWall(wall.wallId)} color={('color' in wall ? wall.color : m.look.wallColor) ?? getWall(wall.wallId).base} className="h-5 rounded-t-[5px]" />
              <Thumb preset={getFloor(m.look.floorId)} color={m.look.floorColor ?? getFloor(m.look.floorId).base} className="h-4 rounded-b-[5px]" />
              <span className={`mt-1 block truncate text-[11px] font-semibold leading-tight tracking-tight ${active ? 'text-indigo-700' : 'text-slate-600'}`}>{m.name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function FloorSection({ items, wide, searching }: { items: FinishPreset[]; wide: boolean; searching: boolean }) {
  const interior = useLayoutStore((s) => s.interior);
  const setInterior = useLayoutStore((s) => s.setInterior);
  const { shown, rest, expand } = useMainFirst(items, MAIN_FLOORS, interior.floorId, searching);
  return (
    <section className="flex flex-col gap-1.5">
      <SectionTitle category="floor" count={items.length} now={`${nameOf(getFloor(interior.floorId), wide)} · ${floorColorLabel(interior)}`} />
      <FinishGrid
        items={shown}
        wideColumns="grid-cols-5"
        activeId={interior.floorId}
        colorOf={(id) => keepFloorColor(interior, id)}
        wide={wide}
        label="바닥 마감재"
        onPick={(floorId) => setInterior({ floorId, floorColor: keepFloorColor(interior, floorId) })}
      />
      <MoreButton rest={rest} onClick={expand} />
      <SwatchBar
        colors={floorColors(interior.floorId)}
        color={interior.floorColor}
        shown={floorShownColor(interior)}
        part="바닥 색"
        layout="wrap"
        onPick={(c) => setInterior({ floorColor: c ?? undefined }, 'floorColor')}
      />
    </section>
  );
}

/** 벽 고르기 버튼에 적을 이름. 가구를 끄는 동안에도 이름이 바뀔 때만 다시 그림 */
function useWallNotes() {
  const key = useLayoutStore((s) => WALLS.map((w) => wallNotes(s.room, selectRoomOpenings(s), s.furniture)[w]).join());
  return useMemo(() => Object.fromEntries(key.split(',').map((note, i) => [WALLS[i], note])) as Record<Wall, string>, [key]);
}

function WallSection({ items, wide, searching }: { items: FinishPreset[]; wide: boolean; searching: boolean }) {
  const interior = useLayoutStore((s) => s.interior);
  const setInterior = useLayoutStore((s) => s.setInterior);
  const { accentWall: accent } = interior;
  const notes = useWallNotes();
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
    const { room, furniture } = useLayoutStore.getState();
    const first: AccentWall = { wall: accentStart(room, furniture), wallId: interior.wallId === 'wall-tambour' ? 'wall-limewash' : 'wall-tambour' };
    setInterior({ accentWall: on ? (lastAccent.current ?? first) : null });
  };

  const active = onAccent
    ? { id: accent.wallId, color: accent.color, shown: accentShownColor(accent) }
    : { id: interior.wallId, color: interior.wallColor, shown: wallShownColor(interior) };
  const colors = wallColors(active.id);

  const { shown, rest, expand } = useMainFirst(items, MAIN_WALLS, active.id, searching);

  return (
    <section className="flex flex-col gap-1.5">
      <SectionTitle category="wall" count={items.length} now={`${nameOf(getWall(active.id), wide)} · ${colorLabel(active.color, colors)}`} />
      <Segment
        label="포인트월"
        value={accent ? 'accent' : 'same'}
        options={[
          { id: 'same', label: '전체 벽 동일' },
          { id: 'accent', label: '포인트 벽 적용' },
        ]}
        onChange={(v) => toggle(v === 'accent')}
      />
      {accent && (
        <div className={`grid gap-1.5 ${wide ? 'grid-cols-2' : ''}`}>
          <WallPicker compact notes={notes} wall={accent.wall} label="포인트월을 적용할 벽면" onChange={(wall) => setAccent({ wall })} />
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
        items={shown}
        wideColumns="grid-cols-3 min-[600px]:grid-cols-6"
        activeId={active.id}
        colorOf={() => active.color}
        wide={wide}
        label={onAccent ? '포인트월 마감재' : '벽면 마감재'}
        onPick={(wallId) => (onAccent ? setAccent({ wallId }) : setInterior({ wallId }))}
      />
      <MoreButton rest={rest} onClick={expand} />
      <SwatchBar
        key={onAccent ? 'accent' : 'base'}
        colors={colors}
        color={active.color}
        shown={active.shown}
        part={onAccent ? '포인트월 색' : '벽 색'}
        layout="wrap"
        onPick={(c) => (onAccent ? setAccent({ color: c ?? undefined }, 'accentColor') : setInterior({ wallColor: c ?? undefined }, 'wallColor'))}
      />
    </section>
  );
}

/** 조명: 천장 조명 종류 · 전원 · 색온도 (검색하면 맞는 항목만) */
function LightSection({ ceiling, colors, wide }: { ceiling: boolean; colors: LightPreset[]; wide: boolean }) {
  const light = useLayoutStore((s) => getLight(s.interior.lightId));
  const power = useLayoutStore((s) => LIGHT_POWERS.find((p) => p.id === s.interior.lightPower)!);
  return (
    <section className="flex flex-col gap-1.5">
      <SectionTitle category="light" count={CEILING_LIGHTS.length} now={`${power.label} · ${light.kelvin}K`} />
      {ceiling && (
        <>
          <CeilingTypePicker />
          <CeilingCaption />
        </>
      )}
      <div className={wide ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-1.5'}>
        {ceiling && <PowerPicker />}
        {colors.length > 0 && <LightColorPicker items={colors} />}
      </div>
      {ceiling && <p className="px-0.5 text-[11px] text-slate-400">자동은 19시~06시에 켜져요.</p>}
    </section>
  );
}

/** 창문 스타일: 문·창문을 따로 고르지 않아도 방의 창문에 바로 적용 */
function WindowSection({ wide }: { wide: boolean }) {
  const windows = useLayoutStore((s) => s.openings.filter((o) => o.kind === 'window').length);
  return (
    <section className="flex flex-col gap-1.5">
      <SectionTitle category="window" count={WINDOW_TREATMENTS.length} now={windows > 1 ? `창문 ${windows}개 모두 적용` : undefined} />
      <TreatmentPicker columns={wide ? 'grid-cols-6' : 'grid-cols-3'} />
      <TreatmentCaption />
    </section>
  );
}

/** 인테리어(마감재 서치) 패널. wide: 가로로 넓은 휴대폰 서랍 (그리드 4칸) */
export function InteriorSearch({ wide = false }: { wide?: boolean }) {
  const [text, setText] = useState('');
  const query = text.trim();
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const lampOn = useLayoutStore((s) => s.interior.lampOn);
  const hasWindow = useLayoutStore((s) => selectRoomOpenings(s).some((o) => o.kind === 'window'));
  const setInterior = useLayoutStore((s) => s.setInterior);

  const results = useMemo(() => searchPresets(query, filter), [query, filter]);
  const floors = results.filter((r) => r.category === 'floor');
  const walls = results.filter((r) => r.category === 'wall');
  const lights = results.filter((r) => r.category === 'light');

  // 천장 조명·스탠드·창문 스타일: 해당 카테고리에서 보이고, 검색해도 나타남
  const inLight = filter === 'all' || filter === 'light';
  const showCeiling = inLight && matchesQuery(query, CEILING_WORDS);
  const showLamp = inLight && (lights.length > 0 || matchesQuery(query, LAMP_KEYWORDS));
  const showWindow = hasWindow && (filter === 'all' || filter === 'window') && matchesQuery(query, TREATMENT_WORDS);
  // 검색어가 바뀌면 맨 위 결과부터
  useEffect(() => {
    if (query) root.current?.parentElement?.scrollTo({ top: 0 });
  }, [query]);

  const nothing = results.length === 0 && !showCeiling && !showLamp && !showWindow;

  return (
    <div ref={root} className="flex flex-col gap-3">
      {/* 가구 탭과 같은 자리·모양의 검색창. 검색하는 동안에는 위에 붙어 있음 */}
      <div className={`-mx-3 -mt-3 bg-white/95 px-3 pt-2.5 max-md:pt-2 ${query ? 'sticky -top-3 z-10 -mb-3 pb-2' : '-mb-1'}`}>
        <SearchBox value={text} onChange={setText} inputRef={input} label="마감재·조명·창문 검색" examples="오크, 타일, 커튼" />
      </div>
      <div className="flex gap-1" role="radiogroup" aria-label="카테고리">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="radio"
            aria-checked={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`min-w-0 flex-1 whitespace-nowrap rounded-full py-1 text-[11.5px] font-semibold transition coarse:min-h-10 ${
              filter === f.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 찾는 중이거나 한 분류만 볼 때는 결과가 바로 보이게 */}
      {!query && filter === 'all' && <MoodSection wide={wide} />}

      {nothing && (
        <div className="rounded-md bg-slate-50 px-3 py-4 text-center">
          <p className="text-xs text-slate-500">‘{query}’에 맞는 항목이 없어요</p>
          <div className="mt-2 flex flex-wrap justify-center gap-1">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setText(s);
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

      {floors.length > 0 && <FloorSection items={floors} wide={wide} searching={query !== ''} />}
      {walls.length > 0 && <WallSection items={walls} wide={wide} searching={query !== ''} />}
      {/* 커튼을 찾으면 간접등(커튼박스)보다 창문 스타일이 먼저 */}
      {query && showWindow && <WindowSection wide={wide} />}
      {(showCeiling || lights.length > 0) && <LightSection ceiling={showCeiling} colors={lights} wide={wide} />}

      {showLamp && (
        <label className="relative flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-amber-50 text-base">💡</span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-slate-700">장스탠드 조명</span>
            <span className="block truncate text-[11px] text-slate-400">19시 이후 자동 점등 · 책상 스탠드는 눌러서 켜고 끔</span>
          </span>
          <input type="checkbox" role="switch" checked={lampOn} onChange={(e) => setInterior({ lampOn: e.target.checked })} className="peer sr-only" />
          <span className="relative h-5 w-9 shrink-0 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-300 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-[#fff] after:shadow after:transition peer-checked:after:translate-x-4" />
        </label>
      )}

      {!query && showWindow && <WindowSection wide={wide} />}

      <p className="text-[11px] leading-relaxed text-slate-400">고르면 3D와 2D 바닥에 바로 반영되고 걸레받이는 벽 색을 따라가요. 바꾸면 바로 자동 저장돼요.</p>
    </div>
  );
}
