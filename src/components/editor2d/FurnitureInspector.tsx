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
  type SizeKey,
  type SizePreset,
} from '../../lib/furnitureSize';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture } from '../../types/layout';
import { NumberStepper } from './NumberStepper';

/** panel: 데스크톱 좌측 패널 · sheet: 하단 시트 · body: 모바일 미니 바에서 [크기]로 펼치는 본문(머리줄 없음) */
type Variant = 'panel' | 'sheet' | 'body';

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
        className={`touch-target flex shrink-0 items-baseline gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition coarse:items-center ${tone}`}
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
      className={`min-w-0 rounded-md border px-1 py-1 text-center leading-tight transition coarse:min-h-11 ${tone}`}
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
  const sheet = variant !== 'panel';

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
    <NumberStepper
      key={`${item.id}-${k}`}
      name={SIZE_LABEL[k].name}
      short={SIZE_LABEL[k].short}
      value={item[k]}
      range={sizeRange(item.type, k, item.rotation, room)}
      step={SIZE_STEP}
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

  if (variant === 'body') {
    return (
      <div className={className}>
        <div className="grid grid-cols-3 gap-2">{steppers}</div>
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">
          <button
            type="button"
            onClick={() => applySize(def, '기본 크기')}
            disabled={isDefault}
            className="touch-target flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
          >
            ↺ 기본 크기
          </button>
          {presetButtons}
        </div>
      </div>
    );
  }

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
            className="touch-target ml-auto shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            ↺ 기본 크기
          </button>
          <button
            type="button"
            onClick={() => select(null)}
            aria-label="크기 조정 닫기 (선택 해제)"
            className="touch-target grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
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
        className="flex w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] coarse:min-h-11 font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:cursor-default disabled:opacity-45 disabled:shadow-none"
      >
        <span aria-hidden>↺</span> 기본 크기로 초기화
        <span className="tabular-nums text-slate-400">{resetLabel}</span>
      </button>
    </section>
  );
}
