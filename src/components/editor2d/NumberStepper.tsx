import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useCloudStore } from '../../store/cloudStore';

export interface StepperRange {
  min: number;
  max: number;
  /** 최대값이 방 크기(벽 길이·천장고) 때문에 줄어든 경우 → 안내 문구에 반영 */
  byRoom?: boolean;
}

interface Props {
  /** 표시 이름 (예: 가로) */
  name: string;
  /** 짧은 기호 (예: W) */
  short?: string;
  value: number;
  range: StepperRange;
  /** −/＋ 한 번에 바뀌는 양 (값은 이 단위 격자에 맞춰짐) */
  step?: number;
  /** compact: 이름이 위, 입력칸이 아래 (모바일 시트 3칸 배치) */
  compact?: boolean;
  /** 이름 옆 보조 표시 (예: 통창) */
  badge?: ReactNode;
  onChange: (v: number) => void;
}

/** 다음/이전 step 격자 값 (예: 5cm 단위 → 87 에서 + 는 90, − 는 85) */
export const stepUpBy = (v: number, step: number) => Math.floor(v / step) * step + step;
export const stepDownBy = (v: number, step: number) => Math.ceil(v / step) * step - step;

/** cm 숫자 직접 입력(Enter/포커스 해제 시 반영) + step 단위 −/＋ */
export function NumberStepper({ name, short, value, range, step = 5, compact = false, badge, onChange }: Props) {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);
  // 도면이나 3D 를 바로 누르면 선택이 풀려 입력칸이 먼저 사라지므로, 그 전에 포커스를 떼어 입력한 값을 확정함
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) return;
    const leave = (e: PointerEvent) => {
      if (e.target !== input.current) input.current?.blur();
    };
    window.addEventListener('pointerdown', leave, true);
    return () => window.removeEventListener('pointerdown', leave, true);
  }, [editing]);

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
  const label = short ? `${name}(${short})` : name;
  const stepper = (
    <div className="flex h-8 min-w-0 flex-1 items-stretch overflow-hidden coarse:h-[46px] rounded-md border border-slate-200 bg-white focus-within:border-indigo-400">
      <button
        type="button"
        onClick={() => onChange(Math.max(range.min, stepDownBy(value, step)))}
        disabled={value <= range.min}
        aria-label={`${name} ${step}cm 줄이기`}
        className={`${btn} ${compact ? 'w-7 coarse:w-[34px] min-[400px]:coarse:w-10 sm:coarse:w-11' : 'w-8 coarse:w-11'}`}
      >
        −
      </button>
      <input
        ref={input}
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
        aria-label={`${label} cm, ${range.min}~${range.max}`}
        className="w-0 min-w-0 flex-1 border-x border-slate-200 bg-transparent text-center text-sm font-semibold tabular-nums text-slate-800 outline-none [appearance:textfield] focus:bg-indigo-50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        onClick={() => onChange(Math.min(range.max, stepUpBy(value, step)))}
        disabled={value >= range.max}
        aria-label={`${name} ${step}cm 늘리기`}
        className={`${btn} ${compact ? 'w-7 coarse:w-[34px] min-[400px]:coarse:w-10 sm:coarse:w-11' : 'w-8 coarse:w-11'}`}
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
          {short && <span className="text-[10px] font-bold text-indigo-500">{short}</span>}
          {badge}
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
          {name} {short && <span className="text-[10px] font-bold text-indigo-500">{short}</span>}
        </div>
        <div className="whitespace-nowrap text-[9px] tabular-nums text-slate-400">
          {range.min}–{range.max}
          {badge}
        </div>
      </div>
      {stepper}
    </div>
  );
}
