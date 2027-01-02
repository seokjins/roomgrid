import { useRotateTap } from '../../hooks/useRotateTap';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture } from '../../types/layout';
import { heldLook } from './ItemActions';
import { RotateIcon } from './SizeParts';
import { DragSlider } from './SliderInput';

/** 버튼 한 번에 도는 각도 */
const TURN_STEP = 15;

const BTN =
  'flex h-8 touch-manipulation items-center justify-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white text-xs font-semibold tabular-nums text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 active:bg-indigo-100 coarse:h-11';

/**
 * 자유 각도 회전: [↻ 90°] [-15°] [+15°] [0°] + 0~359° 슬라이더(1°) + 지금 각도.
 * 슬라이더 양옆의 −·+ 는 1° 씩. 잠긴 가구도 눌리기는 하되 잠금 안내만 뜸
 */
interface Props {
  item: Furniture;
  /** 90° 버튼을 함께 둘지 (머리줄에 이미 있으면 false) */
  quarter?: boolean;
  /** 좁은 데스크톱 패널: 버튼을 다음 줄에 */
  narrow?: boolean;
  className?: string;
}

export function TurnControls({ item, quarter = true, narrow = false, className = '' }: Props) {
  const { id, rotation, locked } = item;
  const tap = useRotateTap(id);
  const turn = useLayoutStore((s) => s.turnFurniture);
  const beginMove = useLayoutStore((s) => s.beginMove);
  const commitMove = useLayoutStore((s) => s.commitMove);
  const by = (deg: number, text: string, cls: string) => (
    <button type="button" onClick={() => turn(id, rotation + deg)} aria-label={`${deg > 0 ? '시계' : '반시계'} 방향으로 ${Math.abs(deg)}° 회전`} className={`${BTN} ${cls}`}>
      {text}
    </button>
  );

  const reset = (
    <button type="button" onClick={() => turn(id, 0)} disabled={rotation === 0} aria-label="각도를 0°로 초기화" className={`${BTN} px-2 disabled:opacity-40`}>
      ↺ 0°
    </button>
  );
  const fill = narrow ? 'flex-1' : 'px-2';
  const buttons = (
    <>
      {quarter && (
        <button type="button" {...tap} aria-label={`90° 회전 (지금 ${rotation}°)`} className={`${BTN} ${fill} !text-indigo-700`}>
          <RotateIcon className="h-3.5 w-3.5" />
          90°
        </button>
      )}
      {by(-TURN_STEP, `-${TURN_STEP}°`, fill)}
      {by(TURN_STEP, `+${TURN_STEP}°`, fill)}
    </>
  );

  return (
    <div className={`space-y-1 ${heldLook(locked)} ${className}`} data-turn-controls="">
      <div className="flex items-center gap-1">
        <span className="mr-auto whitespace-nowrap text-xs font-semibold text-slate-700">
          회전{' '}
          <output aria-live="polite" className="ml-0.5 inline-block min-w-[2.4em] tabular-nums text-indigo-700" data-turn-angle="">
            {rotation}°
          </output>
        </span>
        {!narrow && buttons}
        {reset}
      </div>
      {narrow && <div className="flex gap-1">{buttons}</div>}
      <div className="flex items-center gap-1.5">
        {by(-1, '−', 'w-8 shrink-0 text-sm coarse:w-11')}
        <DragSlider
          key={id}
          label="회전 각도"
          value={rotation}
          min={0}
          max={359}
          step={1}
          unit="°"
          begin={beginMove}
          drag={(start, deg) => turn(id, deg, start)}
          end={(start) => commitMove(id, start)}
        />
        {by(1, '+', 'w-8 shrink-0 text-sm coarse:w-11')}
      </div>
    </div>
  );
}
