import type { SizePreset } from '../../lib/furnitureSize';

const presetSize = (p: SizePreset) => `${p.w}×${p.d}${p.h ? `×${p.h}` : ''}`;

/** 빠른 규격 버튼. chip: 가로로 넘기는 알약 모양 (휴대폰·태블릿) */
export function PresetButton({ preset, active, chip, onApply }: { preset: SizePreset; active: boolean; chip: boolean; onApply: () => void }) {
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
        <span className="text-[10px] font-medium tabular-nums">{presetSize(preset)}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onApply}
      aria-pressed={active}
      className={`min-w-0 rounded-md border px-0.5 py-1 text-center leading-tight transition coarse:min-h-11 ${tone}`}
    >
      {/* 화분 종류는 "크기 + 식물 이름"이라 좁은 칸에서 두 줄로 */}
      <span className={`block text-[11px] font-semibold ${preset.plantStyle ? 'break-keep' : 'truncate'}`}>{preset.label}</span>
      <span className="block truncate text-[9.5px] tabular-nums">{presetSize(preset)}</span>
    </button>
  );
}

export function RotateIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M13 8a5 5 0 1 1-1.6-3.7" strokeLinecap="round" />
      <path d="M11.8 1.6v3.2H8.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
