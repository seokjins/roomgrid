import { useEffect, useRef } from 'react';
import { COLOR_PRESETS, normalizeColor, type ColorPreset } from '../../lib/colors';
import { useLayoutStore } from '../../store/layoutStore';

/** 색 고르는 창을 끌고 있을 때 3D 재질을 너무 자주 새로 만들지 않도록 두는 간격 (ms) */
const PICK_INTERVAL = 90;

interface SwatchProps {
  colors: readonly ColorPreset[];
  /** 직접 고른 색 (없으면 기본 색) */
  color: string | undefined;
  /** 지금 화면에 보이는 색 */
  shown: string;
  /** 색이 바뀌는 부위 이름 (예: 화분, 프레임) */
  part: string;
  /** null 이면 기본 색으로 */
  onPick: (color: string | null) => void;
  /**
   * line: 한 줄, 좁으면 가로로 넘겨 봄 (휴대폰·태블릿 시트)
   * panel: 이름·[기본 색] 아래에 촘촘한 한 줄 (좌측 패널)
   * wrap: 좁으면 다음 줄로 (인테리어 패널)
   */
  layout?: 'line' | 'panel' | 'wrap';
  className?: string;
}

/** 추천 8색 + 직접 선택 + [기본 색] */
export function SwatchBar({ colors, color, shown, part, onPick, layout = 'line', className = '' }: SwatchProps) {
  const timer = useRef<number>();
  const queued = useRef<string | null>(null);

  const flush = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (queued.current) onPick(queued.current);
    queued.current = null;
  };
  // 창을 닫아도 마지막으로 고른 색은 반영
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);

  const pick = (value: string) => {
    queued.current = value;
    if (timer.current === undefined) timer.current = window.setTimeout(() => flushRef.current(), PICK_INTERVAL);
  };

  const current = normalizeColor(shown) ?? '#FFFFFF';
  const preset = colors.some((p) => p.value === color);
  const custom = !!color && !preset;
  const panel = layout === 'panel';
  const cell = `grid shrink-0 touch-manipulation place-items-center rounded-full coarse:h-9 ${
    // 좁은 패널에서는 다음 색이 반쯤 보이는 폭으로 두어 옆으로 넘길 수 있다는 것을 알림
    panel ? 'h-6 w-[18px] coarse:w-[28px]' : 'h-7 w-7 coarse:w-[30px]'
  }`;
  const dot = (active: boolean) =>
    `block rounded-full border border-slate-300 coarse:h-[25px] coarse:w-[25px] ${panel ? 'h-4 w-4' : 'h-[22px] w-[22px]'} ${active ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-[#1e293b]' : ''}`;
  const reset = (
    <button
      type="button"
      onClick={() => onPick(null)}
      disabled={!color}
      className={`shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2 font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 ${
        panel ? 'ml-auto h-5 text-[10px] coarse:h-8 coarse:text-[11px]' : 'ml-0.5 h-7 text-[11px] coarse:h-9'
      }`}
    >
      기본 색
    </button>
  );

  const swatches = (
    <div
      role="group"
      aria-label={`${part} 선택`}
      className={`flex items-center py-0.5 coarse:gap-0 ${layout === 'wrap' ? 'flex-wrap' : 'overflow-x-auto [scrollbar-width:none]'} ${
        panel ? 'justify-between coarse:justify-start' : `gap-0.5 ${className}`
      }`}
    >
      {colors.map((p) => {
        const active = p.value === color;
        return (
          <button key={p.value} type="button" onClick={() => onPick(p.value)} aria-pressed={active} aria-label={`${part} ${p.label}`} title={p.label} className={cell}>
            <span className={dot(active)} style={{ backgroundColor: p.value }} />
          </button>
        );
      })}
      <label className={`${cell} relative cursor-pointer`} title="직접 선택">
        <span
          className={dot(custom)}
          style={{ background: custom ? color : 'conic-gradient(#ef4444,#f59e0b,#84cc16,#06b6d4,#6366f1,#d946ef,#ef4444)' }}
        />
        <input
          type="color"
          value={current.toLowerCase()}
          onChange={(e) => pick(e.target.value)}
          onBlur={() => flushRef.current()}
          aria-label={`${part} 직접 선택`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      {!panel && reset}
    </div>
  );
  if (!panel) return swatches;
  return (
    <div className={className}>
      <div className="flex items-center">
        <span className="text-[10px] font-semibold text-slate-400">{part}</span>
        {reset}
      </div>
      {swatches}
    </div>
  );
}

interface Props extends Pick<SwatchProps, 'color' | 'shown' | 'layout' | 'className'> {
  id: string;
  part?: string;
}

/** 선택한 가구·액자의 색 (다른 가구를 고르면 key 가 바뀌어, 고르던 색은 원래 가구에 반영되고 끝남) */
export function ColorBar({ id, part = '색상', ...rest }: Props) {
  const setItemColor = useLayoutStore((s) => s.setItemColor);
  return <SwatchBar key={id} colors={COLOR_PRESETS} part={part} onPick={(c) => setItemColor(id, c)} {...rest} />;
}
