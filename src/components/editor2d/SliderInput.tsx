import { useEffect, useRef } from 'react';
import { NumberStepper, type StepperRange } from './NumberStepper';

const CM_STEP = 5;

interface Props<T> {
  label: string;
  value: number;
  min: number;
  max: number;
  /** 눈금 한 칸과 단위 (주지 않으면 5cm) */
  step?: number;
  unit?: string;
  /** 끌기 시작: 지금 상태를 기억 */
  begin: () => T;
  /** 끄는 동안: 되돌리기 기록 없이 화면에만 */
  drag: (start: T, value: number) => void;
  /** 놓음: 되돌리기 기록 한 번 */
  end: (start: T) => void;
}

/** 끄는 동안 화면이 바로 따라오고, 놓았을 때 되돌리기 기록을 한 번만 남기는 슬라이더 */
export function DragSlider<T>({ label, value, min, max, step = CM_STEP, unit = 'cm', begin, drag, end }: Props<T>) {
  const started = useRef<{ from: T } | null>(null);
  const finish = () => {
    if (!started.current) return;
    end(started.current.from);
    started.current = null;
  };
  // 끄는 도중 패널이 닫히거나 손가락을 화면 밖에서 떼어도 기록이 빠지지 않게
  const slider = useRef<HTMLInputElement>(null);
  const last = useRef(finish);
  last.current = finish;
  useEffect(() => {
    const up = () => last.current();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('touchend', up);
    // 브라우저가 값을 확정했을 때 (막대를 톡 눌러 옮긴 경우 등)
    const bar = slider.current;
    bar?.addEventListener('change', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('touchend', up);
      bar?.removeEventListener('change', up);
      up();
    };
  }, []);
  return (
    <input
      ref={slider}
      type="range"
      min={min}
      // 최대값이 눈금에 맞지 않아도 끝까지 끌면 최대값이 되게 한 칸을 더 둠
      max={min + Math.ceil((max - min) / step) * step}
      step={step}
      value={value}
      disabled={max <= min}
      onChange={(e) => {
        started.current ??= { from: begin() };
        drag(started.current.from, Math.min(Number(e.target.value), max));
      }}
      onKeyUp={finish}
      onBlur={finish}
      aria-label={`${label} 슬라이더, ${min}~${max}${unit}`}
      aria-valuetext={`${value}${unit}`}
      className="block h-6 w-full cursor-pointer touch-pan-y accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-40 coarse:h-9"
    />
  );
}

/** 1cm 숫자 입력 */
export function CmStepper({ name, value, range, onChange }: { name: string; value: number; range: StepperRange; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="min-w-0 flex-1">
        <NumberStepper name={name} value={value} range={range} onChange={onChange} />
      </div>
      {/* 태블릿의 좁은 가구 목록 칸에서는 단위를 빼고 숫자가 잘리지 않게 */}
      <span className="shrink-0 text-[11px] font-semibold text-slate-500 sm:coarse:hidden">cm</span>
    </div>
  );
}
