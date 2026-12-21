import { useEffect, useState } from 'react';
import { FACING_LABEL, FACING_ORDER, MAX_HOUR, MIN_HOUR, NIGHT_START, computeSun, formatHour } from '../../lib/sun';
import { useLayoutStore } from '../../store/layoutStore';

/** 3D 상단: 창문 방위 선택 + 시간 슬라이더(06:00~24:00) + 하루 재생 */
export function EnvToolbar() {
  const facing = useLayoutStore((s) => s.facing);
  const hour = useLayoutStore((s) => s.hour);
  const setFacing = useLayoutStore((s) => s.setFacing);
  const setHour = useLayoutStore((s) => s.setHour);
  const [playing, setPlaying] = useState(false);

  const sun = computeSun(hour, facing);

  // 재생: 하루를 약 12초에 훑어봄
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const next = useLayoutStore.getState().hour + 0.15;
      if (next >= MAX_HOUR) {
        setHour(MAX_HOUR);
        setPlaying(false);
      } else {
        setHour(next);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [playing, setHour]);

  const togglePlay = () => {
    if (!playing && hour >= MAX_HOUR) setHour(MIN_HOUR);
    setPlaying((p) => !p);
  };

  const nightPct = ((NIGHT_START - MIN_HOUR) / (MAX_HOUR - MIN_HOUR)) * 100;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex items-center gap-2">
        <span className="whitespace-nowrap text-xs font-medium text-slate-500">창문 방위</span>
        <div role="radiogroup" aria-label="창문 방위" className="flex rounded-md bg-slate-100 p-0.5">
          {FACING_ORDER.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={facing === f}
              onClick={() => setFacing(f)}
              className={`whitespace-nowrap rounded px-2 py-1 text-xs font-semibold transition ${
                facing === f ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {FACING_LABEL[f]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-w-[220px] flex-1 items-center gap-2">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? '일시정지' : '하루 재생'}
          title={playing ? '일시정지' : '06시부터 하루 흐름 재생'}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-xs text-slate-600 shadow-sm hover:bg-slate-50"
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <div className="relative flex-1">
          <input
            type="range"
            min={MIN_HOUR}
            max={MAX_HOUR}
            step={0.25}
            value={hour}
            onChange={(e) => {
              setPlaying(false);
              setHour(Number(e.target.value));
            }}
            aria-label="시뮬레이션 시각"
            aria-valuetext={formatHour(hour)}
            className="time-slider w-full"
            style={{
              background: `linear-gradient(to right, #fcd9b8 0%, #fde68a 18%, #fef9c3 40%, #fdba74 ${nightPct - 4}%, #7c6a9c ${nightPct}%, #1e293b 100%)`,
            }}
          />
        </div>
        <span className="w-[92px] shrink-0 whitespace-nowrap text-right text-xs font-semibold tabular-nums text-slate-700">
          {sun.phase.icon} {formatHour(hour)} <span className="font-normal text-slate-400">{sun.phase.label}</span>
        </span>
      </div>

      <span
        className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
          sun.isNight
            ? 'bg-slate-800 text-amber-200'
            : sun.sunTowardWindow
              ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
              : 'bg-slate-100 text-slate-500'
        }`}
      >
        {sun.isNight ? '💡 실내등·스탠드 자동 점등' : sun.sunTowardWindow ? '창으로 직사광 유입' : '간접광 (직사광 없음)'}
      </span>
    </div>
  );
}
