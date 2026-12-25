import { OPENING_STEP, WALLS, WALL_PLAN_LABEL, wallEnds, wallLength, type NumRange } from '../../lib/openings';
import { FACING_LABEL, FACING_SHORT, wallFacing } from '../../lib/sun';
import { useLayoutStore } from '../../store/layoutStore';
import type { Wall } from '../../types/layout';
import { stepDownBy, stepUpBy } from './NumberStepper';

const WALL_ARROW: Record<Wall, string> = { N: '↑', E: '→', S: '↓', W: '←' };
const WALL_SHORT: Record<Wall, string> = { N: '위', E: '오른쪽', S: '아래', W: '왼쪽' };

interface WallPickerProps {
  wall: Wall;
  label: string;
  onChange: (w: Wall) => void;
  /** 화살표와 방위만 한 줄로 (좁은 패널) */
  compact?: boolean;
  /** 방위 대신 적을 이름 (예: 침대 · 창문) */
  notes?: Record<Wall, string>;
}

/** 문·창문·액자를 놓을 벽, 포인트월을 적용할 벽 고르기 */
export function WallPicker({ wall, label, onChange, compact = false, notes }: WallPickerProps) {
  const facing = useLayoutStore((s) => s.facing);
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-1">
      {WALLS.map((w) => {
        const active = w === wall;
        return (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${notes ? `${notes[w]} 쪽 · ` : ''}${WALL_PLAN_LABEL[w]} (${FACING_LABEL[wallFacing(w, facing)]})`}
            onClick={() => onChange(w)}
            title={compact ? WALL_PLAN_LABEL[w] : undefined}
            className={`flex min-w-0 items-center justify-center rounded-md border px-0.5 py-1 leading-none transition coarse:min-h-11 ${compact ? `min-h-8 gap-1 ${notes ? 'coarse:flex-col' : ''}` : 'min-h-[40px] flex-col'} ${
              active
                ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50'
            }`}
          >
            <span className="text-[13px] font-bold">{WALL_ARROW[w]}</span>
            {compact ? (
              <span className="whitespace-nowrap text-[11px] font-semibold">{notes?.[w] ?? FACING_SHORT[wallFacing(w, facing)]}</span>
            ) : (
              <span className="mt-0.5 truncate text-[10px] font-semibold tracking-tighter coarse:tracking-normal">
                {WALL_SHORT[w]}
                <span className="font-normal opacity-60"> {FACING_SHORT[wallFacing(w, facing)]}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface PositionProps {
  item: { wall: Wall; offset: number; width: number };
  range: NumRange;
  label: string;
  onMove: (offset: number) => void;
}

/** 벽을 따라 좌우 위치: 슬라이더 + 5cm 버튼 + 양쪽 모서리 거리 */
export function WallPosition({ item, range, label, onMove }: PositionProps) {
  const room = useLayoutStore((s) => s.room);
  const [startName, endName] = wallEnds(item.wall);
  const startGap = Math.round(item.offset);
  const endGap = Math.round(wallLength(item.wall, room) - item.offset - item.width);
  const nudge = (dir: 1 | -1) => {
    const target = dir > 0 ? stepUpBy(item.offset, OPENING_STEP) : stepDownBy(item.offset, OPENING_STEP);
    onMove(Math.min(Math.max(target, range.min), range.max));
  };
  const btn =
    'grid h-8 w-8 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-slate-600 coarse:h-11 coarse:w-11 hover:bg-slate-50 disabled:opacity-30';
  return (
    <div>
      <div className="mb-1 flex items-baseline gap-1">
        <span className="text-xs font-semibold text-slate-700">위치</span>
        <span className="ml-auto truncate text-[10px] tabular-nums text-slate-500">
          {startName} {startGap}cm · {endName} {endGap}cm
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => nudge(-1)} disabled={item.offset <= range.min} aria-label={`${startName}으로 ${OPENING_STEP}cm`} className={btn}>
          −
        </button>
        <input
          type="range"
          min={range.min}
          max={range.max}
          step={OPENING_STEP}
          value={item.offset}
          disabled={range.max <= range.min}
          onChange={(e) => onMove(Number(e.target.value))}
          aria-label={`${label} 벽 위 위치 (${startName} 모서리에서 cm)`}
          aria-valuetext={`${startName} ${startGap}cm, ${endName} ${endGap}cm`}
          className="h-8 min-w-0 flex-1 accent-indigo-600 coarse:h-11"
        />
        <button type="button" onClick={() => nudge(1)} disabled={item.offset >= range.max} aria-label={`${endName}으로 ${OPENING_STEP}cm`} className={btn}>
          +
        </button>
      </div>
    </div>
  );
}
