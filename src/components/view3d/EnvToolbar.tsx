import { useEffect, useState } from 'react';
import { ceilingLevel } from '../../lib/ceiling';
import {
  FACING_LABEL,
  FACING_ORDER,
  MAX_HOUR,
  MIN_HOUR,
  NIGHT_START,
  computeSun,
  formatHour,
  mainWindow,
  roomFacingFor,
  sunHitsWall,
  wallFacing,
} from '../../lib/sun';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import type { FurnitureType } from '../../types/layout';

/** 스탠드·데스크 조명이 놓이는 가구 */
const LAMP_HOSTS: FurnitureType[] = ['nightstand', 'desk', 'cornerDesk', 'floorLamp'];

/**
 * 3D 상단: 창문 방위 선택 + 시간 슬라이더(06:00~24:00) + 하루 재생.
 * 방위 버튼은 대표 창(가장 큰 창)이 바라보는 방위. 창을 다른 벽으로 옮기면 그 벽 기준으로 다시 계산된다.
 */
export function EnvToolbar() {
  const facing = useLayoutStore((s) => s.facing);
  const hour = useLayoutStore((s) => s.hour);
  const openings = useLayoutStore((s) => s.openings);
  const lightPower = useLayoutStore((s) => s.interior.lightPower);
  const hasLamp = useLayoutStore((s) => s.furniture.some((f) => LAMP_HOSTS.includes(f.type)));
  const setFacing = useLayoutStore((s) => s.setFacing);
  const setHour = useLayoutStore((s) => s.setHour);
  const rendering = useUiStore((s) => s.rendering);
  const [playing, setPlaying] = useState(false);

  const sun = computeSun(hour, facing);
  const main = mainWindow(openings);
  const mainWall = main?.wall ?? 'S';
  const mainFacing = wallFacing(mainWall, facing);
  // 어느 창이든 해가 그 벽 바깥쪽에 있으면 직사광 유입
  const sunIn = openings.some((o) => o.kind === 'window' && sunHitsWall(sun, o.wall));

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

  // 실사 렌더 창이 열리면 재생을 멈춤
  useEffect(() => {
    if (rendering) setPlaying(false);
  }, [rendering]);

  const togglePlay = () => {
    if (!playing && hour >= MAX_HOUR) setHour(MIN_HOUR);
    setPlaying((p) => !p);
  };

  const ceilingOn = ceilingLevel(lightPower, hour) > 0.5;
  const nightLabel = ceilingOn ? `💡 천장 조명${hasLamp ? '·스탠드' : ''} 켜짐` : hasLamp ? '💡 스탠드만 켜짐' : '🌙 불을 모두 끔';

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
              aria-checked={mainFacing === f}
              onClick={() => setFacing(roomFacingFor(mainWall, f))}
              className={`touch-target whitespace-nowrap rounded px-2 py-1 text-xs font-semibold transition ${
                mainFacing === f ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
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
          className="touch-target grid h-7 w-7 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-xs text-slate-600 shadow-sm hover:bg-slate-50"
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
            : sunIn
              ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
              : 'bg-slate-100 text-slate-500'
        }`}
      >
        {sun.isNight ? nightLabel : sunIn ? '창으로 직사광 유입' : '간접광 (직사광 없음)'}
      </span>
    </div>
  );
}
