import { hingeAtStart } from '../../lib/geometry';
import {
  DOOR_PRESETS,
  OPENING_LABEL,
  OPENING_STEP,
  WALLS,
  WALL_PLAN_LABEL,
  WINDOW_PRESETS,
  activeOpeningPreset,
  defaultOpening,
  heightRange,
  hingeFor,
  isFloorWindow,
  offsetRange,
  sillRange,
  wallEnds,
  wallLength,
  widthRange,
  type OpeningPreset,
} from '../../lib/openings';
import { FACING_LABEL, FACING_SHORT, wallFacing } from '../../lib/sun';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore, type OpeningPatch } from '../../store/layoutStore';
import type { DoorOpening, Opening, Wall } from '../../types/layout';
import { NumberStepper, stepDownBy, stepUpBy } from './NumberStepper';

/** panel: 데스크톱 좌측 패널 · sheet: 하단 시트 · body: 모바일 미니 바에서 [크기/위치]로 펼치는 본문(머리줄 없음) */
type Variant = 'panel' | 'sheet' | 'body';

const WALL_ARROW: Record<Wall, string> = { N: '↑', E: '→', S: '↓', W: '←' };
const WALL_SHORT: Record<Wall, string> = { N: '위', E: '오른쪽', S: '아래', W: '왼쪽' };
const KIND_COLOR: Record<Opening['kind'], string> = { window: '#0ea5e9', door: '#f59e0b' };

const toast = (text: string) => useCloudStore.getState().showToast('info', text);

/** 두세 개 중 하나를 고르는 작은 분할 버튼 */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[10px] font-semibold text-slate-400">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex rounded-md bg-slate-100 p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={`min-h-[28px] min-w-0 flex-1 truncate rounded coarse:min-h-11 px-1.5 py-1 text-[11px] font-semibold transition ${
              value === o.value ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const presetText = (p: OpeningPreset) => `${p.width}×${p.height}${p.sillHeight !== undefined ? ` · 창대 ${p.sillHeight}` : ''}`;

/**
 * 선택한 문·창문의 벽면·위치·치수 편집기.
 * - panel: 데스크톱 좌측 패널 하단
 * - sheet: 모바일 진단 바 위 하단 시트
 */
export function OpeningInspector({ variant, className = '' }: { variant: Variant; className?: string }) {
  const op = useLayoutStore((s) => s.openings.find((o) => o.id === s.selectedId) ?? null);
  const openings = useLayoutStore((s) => s.openings);
  const room = useLayoutStore((s) => s.room);
  const facing = useLayoutStore((s) => s.facing);
  const moveOpening = useLayoutStore((s) => s.moveOpening);
  const updateOpening = useLayoutStore((s) => s.updateOpening);
  const resetOpening = useLayoutStore((s) => s.resetOpening);
  const select = useLayoutStore((s) => s.select);

  if (!op) return null;

  const sheet = variant !== 'panel';
  const kindLabel = OPENING_LABEL[op.kind];
  const latest = () => useLayoutStore.getState().openings.find((o) => o.id === op.id);

  // ── 벽면 ──
  const changeWall = (wall: Wall) => {
    if (wall === op.wall) return;
    const L = wallLength(wall, room);
    if (!moveOpening(op.id, wall, (L - op.width) / 2)) {
      toast(`${WALL_PLAN_LABEL[wall]}에는 ${kindLabel}을(를) 놓을 공간이 부족해요`);
      return;
    }
    const after = latest();
    if (after && after.width !== op.width) toast(`${WALL_PLAN_LABEL[wall]} 길이에 맞춰 폭을 ${after.width}cm로 줄였어요`);
  };

  // ── 위치 ──
  const pos = offsetRange(op, op.wall, room);
  const L = wallLength(op.wall, room);
  const [startName, endName] = wallEnds(op.wall);
  const startGap = Math.round(op.offset);
  const endGap = Math.round(L - op.offset - op.width);
  const nudge = (dir: 1 | -1) => {
    const target = dir > 0 ? stepUpBy(op.offset, OPENING_STEP) : stepDownBy(op.offset, OPENING_STEP);
    moveOpening(op.id, op.wall, Math.min(Math.max(target, pos.min), pos.max));
  };

  // ── 치수 ──
  const apply = (patch: OpeningPatch, label?: string) => {
    const before = op;
    updateOpening(op.id, patch);
    const after = latest();
    if (!after) return;
    if (label) {
      const fitted = (Object.keys(patch) as (keyof OpeningPatch)[]).some(
        (k) => (after as unknown as Record<string, unknown>)[k] !== patch[k],
      );
      if (fitted) {
        const dims = `${after.width}×${after.height}${after.kind === 'window' ? ` · 창대 ${after.sillHeight}` : ''}cm`;
        toast(`${label}: 방 크기에 맞춰 ${dims}로 조정했어요`);
      }
      return;
    }
    // 창대를 올려 창 윗부분이 천장 한계를 넘으면 높이가 함께 줄어듦 → 알려줌
    if (patch.sillHeight !== undefined && after.height < before.height) {
      toast(`창 윗부분이 천장에 닿지 않게 창 높이를 ${after.height}cm로 줄였어요`);
    }
  };

  const steppers = [
    <NumberStepper
      key={`${op.id}-w`}
      name="가로"
      short="W"
      value={op.width}
      range={widthRange(op, room, openings)}
      step={OPENING_STEP}
      compact={sheet}
      onChange={(v) => apply({ width: v })}
    />,
    <NumberStepper
      key={`${op.id}-h`}
      name="높이"
      short="H"
      value={op.height}
      range={heightRange(op, room)}
      step={OPENING_STEP}
      compact={sheet}
      onChange={(v) => apply({ height: v })}
    />,
  ];
  if (op.kind === 'window') {
    steppers.push(
      <NumberStepper
        key={`${op.id}-sill`}
        name="창대"
        value={op.sillHeight}
        range={sillRange(room)}
        step={OPENING_STEP}
        compact={sheet}
        badge={isFloorWindow(op) ? <span className="ml-1 rounded bg-cyan-100 px-1 text-[9px] font-bold text-cyan-700">통창</span> : null}
        onChange={(v) => apply({ sillHeight: v })}
      />,
    );
  }

  const door = op.kind === 'door' ? (op as DoorOpening) : null;
  const doorControls = door && (
    // 데스크톱 좌측 패널은 폭이 좁아 한 줄에 하나씩 (라벨 잘림 방지)
    <div className={`grid gap-2 ${sheet ? 'grid-cols-2' : 'grid-cols-1'}`}>
      <Segmented
        label="경첩"
        value={hingeAtStart(door) ? 'start' : 'end'}
        options={[
          { value: 'start', label: startName, title: `도면 ${startName} 끝에 경첩` },
          { value: 'end', label: endName, title: `도면 ${endName} 끝에 경첩` },
        ]}
        onChange={(v) => apply({ hinge: hingeFor(door.wall, v === 'start') })}
      />
      <Segmented
        label="열림 방향"
        value={door.swing}
        options={[
          { value: 'inward', label: '안쪽', title: '방 안쪽으로 열림' },
          { value: 'outward', label: '바깥쪽', title: '방 바깥쪽으로 열림' },
        ]}
        onChange={(v) => apply({ swing: v })}
      />
    </div>
  );

  // ── 프리셋·초기화 ──
  const presets = op.kind === 'door' ? DOOR_PRESETS : WINDOW_PRESETS;
  const activeId = activeOpeningPreset(op);
  const presetButtons = presets.map((p) => {
    const active = p.id === activeId;
    const tone = active
      ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
      : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50';
    const onClick = () =>
      apply({ width: p.width, height: p.height, ...(p.sillHeight !== undefined ? { sillHeight: p.sillHeight } : {}) }, `${kindLabel} ${p.label}`);
    return sheet ? (
      <button
        key={p.id}
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`touch-target flex min-h-[30px] shrink-0 items-baseline gap-1 coarse:items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition ${tone}`}
      >
        {p.label}
        <span className="text-[10px] font-medium tabular-nums opacity-70">{presetText(p)}</span>
      </button>
    ) : (
      <button
        key={p.id}
        type="button"
        onClick={onClick}
        aria-pressed={active}
        title={presetText(p)}
        className={`min-w-0 rounded-md border px-1 py-1 text-center leading-tight transition coarse:min-h-11 ${tone}`}
      >
        <span className="block truncate text-[11px] font-semibold">{p.label}</span>
        <span className="block truncate text-[9.5px] tabular-nums opacity-70">
          {p.width}×{p.height}
        </span>
      </button>
    );
  });

  const def = defaultOpening(op, room);
  const isDefault = (Object.keys(def) as (keyof Opening)[]).every((k) => def[k] === op[k]);

  // ── 공통 조각 ──
  const wallButtons = (
    <div role="radiogroup" aria-label={`${kindLabel}을 놓을 벽면`} className="grid grid-cols-4 gap-1">
      {WALLS.map((w) => {
        const active = w === op.wall;
        return (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${WALL_PLAN_LABEL[w]} (${FACING_LABEL[wallFacing(w, facing)]})`}
            onClick={() => changeWall(w)}
            className={`flex min-h-[40px] min-w-0 flex-col coarse:min-h-11 items-center justify-center rounded-md border px-0.5 py-1 leading-none transition ${
              active
                ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50'
            }`}
          >
            <span className="text-[13px] font-bold">{WALL_ARROW[w]}</span>
            <span className="mt-0.5 truncate text-[10px] font-semibold">
              {WALL_SHORT[w]}
              <span className="font-normal opacity-60"> {FACING_SHORT[wallFacing(w, facing)]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );

  const positionControl = (
    <div>
      <div className="mb-1 flex items-baseline gap-1">
        <span className="text-xs font-semibold text-slate-700">위치</span>
        <span className="ml-auto truncate text-[10px] tabular-nums text-slate-500">
          {startName} {startGap}cm · {endName} {endGap}cm
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => nudge(-1)}
          disabled={op.offset <= pos.min}
          aria-label={`${startName}으로 ${OPENING_STEP}cm`}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-slate-600 coarse:h-11 coarse:w-11 hover:bg-slate-50 disabled:opacity-30"
        >
          −
        </button>
        <input
          type="range"
          min={pos.min}
          max={pos.max}
          step={OPENING_STEP}
          value={op.offset}
          disabled={pos.max <= pos.min}
          onChange={(e) => moveOpening(op.id, op.wall, Number(e.target.value))}
          aria-label={`${kindLabel} 벽 위 위치 (${startName} 모서리에서 cm)`}
          aria-valuetext={`${startName} ${startGap}cm, ${endName} ${endGap}cm`}
          className="h-8 min-w-0 flex-1 accent-indigo-600 coarse:h-11"
        />
        <button
          type="button"
          onClick={() => nudge(1)}
          disabled={op.offset >= pos.max}
          aria-label={`${endName}으로 ${OPENING_STEP}cm`}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-slate-600 coarse:h-11 coarse:w-11 hover:bg-slate-50 disabled:opacity-30"
        >
          +
        </button>
      </div>
    </div>
  );

  const summary =
    op.kind === 'window'
      ? `${op.width}×${op.height} · 창대 ${op.sillHeight}cm`
      : `${op.width}×${op.height}cm · ${op.swing === 'inward' ? '안' : '밖'}여닫이`;
  const chip =
    op.kind === 'window' ? `${FACING_LABEL[wallFacing(op.wall, facing)]} ${isFloorWindow(op) ? '통창' : '창'}` : WALL_PLAN_LABEL[op.wall];

  if (variant === 'body') {
    return (
      <div className={className}>
        {wallButtons}
        <div className="mt-2">{positionControl}</div>
        <div className={`mt-2 grid gap-2 ${steppers.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>{steppers}</div>
        {doorControls && <div className="mt-2">{doorControls}</div>}
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">
          <button
            type="button"
            onClick={() => resetOpening(op.id)}
            disabled={isDefault}
            className="touch-target flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
          >
            ↺ 기본
          </button>
          {presetButtons}
        </div>
      </div>
    );
  }

  if (sheet) {
    return (
      <section
        aria-label={`${kindLabel} 위치·크기 조정`}
        className={`max-h-[46vh] shrink-0 overflow-y-auto border-t border-slate-200 bg-white px-3 pb-3 pt-2.5 shadow-[0_-6px_16px_rgba(15,23,42,0.06)] ${className}`}
      >
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: KIND_COLOR[op.kind] }} />
          <span className="shrink-0 text-sm font-bold text-slate-800">{kindLabel}</span>
          <span className="truncate text-xs tabular-nums text-slate-500">{summary}</span>
          <button
            type="button"
            onClick={() => resetOpening(op.id)}
            disabled={isDefault}
            className="touch-target ml-auto shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            ↺ 기본
          </button>
          <button
            type="button"
            onClick={() => select(null)}
            aria-label={`${kindLabel} 편집 닫기 (선택 해제)`}
            className="touch-target grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>
        <div className="mt-2">{wallButtons}</div>
        <div className="mt-2">{positionControl}</div>
        <div className={`mt-2 grid gap-2 ${steppers.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>{steppers}</div>
        {doorControls && <div className="mt-2">{doorControls}</div>}
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">{presetButtons}</div>
      </section>
    );
  }

  return (
    <section
      aria-label={`${kindLabel} 위치·크기 조정`}
      className={`max-h-[70%] shrink-0 space-y-2.5 overflow-y-auto border-t border-slate-200 bg-slate-50/70 p-3 ${className}`}
    >
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{kindLabel} 설정</span>
        <span className="ml-auto flex min-w-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: KIND_COLOR[op.kind] }} />
          <span className="truncate text-[11px] font-semibold text-slate-700">{chip}</span>
        </span>
      </div>
      <div>
        <p className="mb-1 text-[10px] font-semibold text-slate-400">벽면</p>
        {wallButtons}
      </div>
      {positionControl}
      <div className="space-y-1.5">{steppers}</div>
      {doorControls}
      <div>
        <p className="mb-1 text-[10px] font-semibold text-slate-400">빠른 규격</p>
        <div className="grid grid-cols-3 gap-1">{presetButtons}</div>
      </div>
      <button
        type="button"
        onClick={() => resetOpening(op.id)}
        disabled={isDefault}
        className="flex w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] coarse:min-h-11 font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:cursor-default disabled:opacity-45 disabled:shadow-none"
      >
        <span aria-hidden>↺</span> 기본 위치·크기로 초기화
      </button>
      <p className="text-[10px] leading-snug text-slate-400">도면에서 끌어 옮기고, 다른 벽 쪽으로 끌면 그 벽으로 옮겨져요.</p>
    </section>
  );
}
