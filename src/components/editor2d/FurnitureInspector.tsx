import { useEffect, useState, type KeyboardEvent } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import {
  SIZE_KEYS,
  SIZE_LABEL,
  SIZE_PRESETS,
  SIZE_STEP,
  activePresetId,
  clampSize,
  defaultSize,
  sizeRange,
  stepDown,
  stepUp,
  type SizeKey,
  type SizePreset,
  type SizeRange,
} from '../../lib/furnitureSize';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture } from '../../types/layout';

type Variant = 'panel' | 'sheet';

interface StepperProps {
  sizeKey: SizeKey;
  value: number;
  range: SizeRange;
  compact: boolean;
  onChange: (v: number) => void;
}

/** cm 숫자 직접 입력(Enter/포커스 해제 시 반영) + 5cm 단위 −/＋ */
function SizeStepper({ sizeKey, value, range, compact, onChange }: StepperProps) {
  const { name, short } = SIZE_LABEL[sizeKey];
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);

  const commit = () => {
    setEditing(false);
    const n = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(n)) return setDraft(String(value));
    const v = Math.min(Math.max(Math.round(n), range.min), range.max);
    setDraft(String(v));
    if (v !== Math.round(n)) {
      // 범위를 벗어난 입력은 조용히 바꾸지 않고 이유를 알려줌
      const why = v === range.max && range.byRoom ? '방 크기에 맞춰' : '안전 범위에 맞춰';
      useCloudStore.getState().showToast('info', `${name}는 ${range.min}~${range.max}cm까지 가능해서 ${why} ${v}cm로 조정했어요`);
    }
    if (v !== value) onChange(v);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
    else if (e.key === 'Escape') {
      setDraft(String(value));
      setEditing(false);
      e.currentTarget.blur();
    }
  };

  const btn =
    'grid shrink-0 place-items-center text-base leading-none text-slate-600 transition hover:bg-slate-100 active:bg-slate-200 disabled:opacity-30 disabled:hover:bg-transparent';
  const stepper = (
    <div className="flex h-8 min-w-0 flex-1 items-stretch overflow-hidden rounded-md border border-slate-200 bg-white focus-within:border-indigo-400">
      <button
        type="button"
        onClick={() => onChange(Math.max(range.min, stepDown(value)))}
        disabled={value <= range.min}
        aria-label={`${name} ${SIZE_STEP}cm 줄이기`}
        className={`${btn} ${compact ? 'w-7' : 'w-8'}`}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={range.min}
        max={range.max}
        value={draft}
        onFocus={(e) => {
          setEditing(true);
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKey}
        aria-label={`${name}(${short}) cm, ${range.min}~${range.max}`}
        className="w-0 min-w-0 flex-1 border-x border-slate-200 bg-transparent text-center text-sm font-semibold tabular-nums text-slate-800 outline-none [appearance:textfield] focus:bg-indigo-50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        onClick={() => onChange(Math.min(range.max, stepUp(value)))}
        disabled={value >= range.max}
        aria-label={`${name} ${SIZE_STEP}cm 늘리기`}
        className={`${btn} ${compact ? 'w-7' : 'w-8'}`}
      >
        +
      </button>
    </div>
  );

  if (compact) {
    return (
      <div className="min-w-0">
        <div className="mb-1 flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-xs font-semibold text-slate-700">{name}</span>
          <span className="text-[10px] font-bold text-indigo-500">{short}</span>
          <span className="ml-auto text-[9px] tabular-nums text-slate-400">
            {range.min}–{range.max}
          </span>
        </div>
        {stepper}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <div className="w-11 shrink-0 leading-tight">
        <div className="whitespace-nowrap text-xs font-semibold text-slate-700">
          {name} <span className="text-[10px] font-bold text-indigo-500">{short}</span>
        </div>
        <div className="text-[9px] tabular-nums text-slate-400">
          {range.min}–{range.max}
        </div>
      </div>
      {stepper}
    </div>
  );
}

const presetSize = (p: SizePreset) => `${p.w}×${p.d}${p.h ? `×${p.h}` : ''}`;

function PresetButton({ preset, active, chip, onApply }: { preset: SizePreset; active: boolean; chip: boolean; onApply: () => void }) {
  const tone = active
    ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50';
  if (chip) {
    return (
      <button
        type="button"
        onClick={onApply}
        aria-pressed={active}
        className={`flex shrink-0 items-baseline gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition ${tone}`}
      >
        {preset.label}
        <span className="text-[10px] font-medium tabular-nums opacity-70">{presetSize(preset)}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onApply}
      aria-pressed={active}
      className={`min-w-0 rounded-md border px-1 py-1 text-center leading-tight transition ${tone}`}
    >
      <span className="block truncate text-[11px] font-semibold">{preset.label}</span>
      <span className="block truncate text-[9.5px] tabular-nums opacity-70">{presetSize(preset)}</span>
    </button>
  );
}

/**
 * 선택한 가구의 치수 편집기.
 * - panel: 데스크톱 좌측 패널 하단 고정 (세로 배치)
 * - sheet: 모바일 하단 진단 바 위 시트 (가로 3칸 + 프리셋 가로 스크롤)
 */
export function FurnitureInspector({ variant, className = '' }: { variant: Variant; className?: string }) {
  const item = useLayoutStore((s) => s.furniture.find((f) => f.id === s.selectedId) ?? null);
  const room = useLayoutStore((s) => s.room);
  const resizeFurniture = useLayoutStore((s) => s.resizeFurniture);
  const select = useLayoutStore((s) => s.select);

  if (!item) return null;

  const meta = FURNITURE_CATALOG[item.type];
  const def = defaultSize(item.type);
  const isDefault = item.w === def.w && item.d === def.d && item.h === def.h;
  const presets = SIZE_PRESETS[item.type];
  const activeId = activePresetId(item);
  const sheet = variant === 'sheet';

  /** 프리셋·초기화: 방에 안 들어가면 줄여서 적용하고 알려 줌 */
  const applySize = (target: Partial<Pick<Furniture, 'w' | 'd' | 'h'>>, label: string) => {
    resizeFurniture(item.id, target);
    const fitted = (Object.keys(target) as SizeKey[]).some(
      (k) => clampSize(item.type, k, target[k] as number, item.rotation, room) !== target[k],
    );
    const after = useLayoutStore.getState().furniture.find((f) => f.id === item.id);
    if (fitted && after) {
      useCloudStore.getState().showToast('info', `${label}: 방 크기에 맞춰 ${after.w}×${after.d}×${after.h}cm로 조정했어요`);
    }
  };

  const steppers = SIZE_KEYS.map((k) => (
    <SizeStepper
      key={`${item.id}-${k}`}
      sizeKey={k}
      value={item[k]}
      range={sizeRange(item.type, k, item.rotation, room)}
      compact={sheet}
      onChange={(v) => resizeFurniture(item.id, { [k]: v })}
    />
  ));
  const presetButtons = presets.map((p) => (
    <PresetButton
      key={p.id}
      preset={p}
      active={p.id === activeId}
      chip={sheet}
      onApply={() => applySize({ w: p.w, d: p.d, ...(p.h ? { h: p.h } : {}) }, `${meta.label} ${p.label}`)}
    />
  ));
  const resetLabel = `${def.w}×${def.d}×${def.h}`;

  if (sheet) {
    return (
      <section
        aria-label={`${meta.label} 크기 조정`}
        className={`shrink-0 border-t border-slate-200 bg-white px-3 pb-3 pt-2.5 shadow-[0_-6px_16px_rgba(15,23,42,0.06)] ${className}`}
      >
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: meta.fill }} />
          <span className="shrink-0 text-sm font-bold text-slate-800">{meta.label} 크기</span>
          <span className="truncate text-xs tabular-nums text-slate-500">
            {item.w}×{item.d}×{item.h}cm
          </span>
          <button
            type="button"
            onClick={() => applySize(def, '기본 크기')}
            disabled={isDefault}
            className="ml-auto shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            ↺ 기본 크기
          </button>
          <button
            type="button"
            onClick={() => select(null)}
            aria-label="크기 조정 닫기 (선택 해제)"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">{steppers}</div>
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">{presetButtons}</div>
      </section>
    );
  }

  return (
    <section aria-label={`${meta.label} 크기 조정`} className={`shrink-0 space-y-2.5 border-t border-slate-200 bg-slate-50/70 p-3 ${className}`}>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">가구 크기</span>
        <span className="ml-auto flex min-w-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: meta.fill }} />
          <span className="truncate text-[11px] font-semibold text-slate-700">{meta.label}</span>
        </span>
      </div>
      <div className="space-y-1.5">{steppers}</div>
      <div>
        <p className="mb-1 text-[10px] font-semibold text-slate-400">빠른 규격</p>
        <div className={`grid gap-1 ${presets.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>{presetButtons}</div>
      </div>
      <button
        type="button"
        onClick={() => applySize(def, '기본 크기')}
        disabled={isDefault}
        className="flex w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:cursor-default disabled:opacity-45 disabled:shadow-none"
      >
        <span aria-hidden>↺</span> 기본 크기로 초기화
        <span className="tabular-nums text-slate-400">{resetLabel}</span>
      </button>
    </section>
  );
}
