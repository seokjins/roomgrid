import { useEffect, useRef, useState } from 'react';
import { useDismiss } from '../../hooks/useDismiss';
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
import { pauseDay, playDay, useDayClock } from '../../store/dayClock';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import type { Facing, FurnitureType } from '../../types/layout';

/** 스탠드·데스크 조명이 놓이는 가구 */
const LAMP_HOSTS: FurnitureType[] = ['nightstand', 'desk', 'cornerDesk', 'floorLamp'];

/** 방위·시각·재생 상태와 지금 방에 드는 빛. 넓은 화면의 도구 줄과 휴대폰의 한 줄 요약이 함께 씀 */
function useEnv() {
  const facing = useLayoutStore((s) => s.facing);
  const hour = useLayoutStore((s) => s.hour);
  const openings = useLayoutStore(selectRoomOpenings);
  const lightPower = useLayoutStore((s) => s.interior.lightPower);
  const hasLamp = useLayoutStore((s) => s.furniture.some((f) => LAMP_HOSTS.includes(f.type)));
  const setFacing = useLayoutStore((s) => s.setFacing);
  const setHour = useLayoutStore((s) => s.setHour);
  const rendering = useUiStore((s) => s.rendering);
  const playing = useDayClock((s) => s.playing);

  const sun = computeSun(hour, facing);
  const main = mainWindow(openings);
  const windows = openings.filter((o) => o.kind === 'window').length;
  const mainWall = main?.wall ?? 'S';
  const mainFacing = wallFacing(mainWall, facing);
  // 어느 창이든 해가 그 벽 바깥쪽에 있으면 직사광 유입
  const sunIn = openings.some((o) => o.kind === 'window' && sunHitsWall(sun, o.wall));

  // 실사 렌더 창이 열리거나 이 도구가 사라지면(쇼룸 구경) 재생을 멈춤
  useEffect(() => {
    if (rendering) pauseDay();
  }, [rendering]);
  useEffect(() => pauseDay, []);

  const ceilingOn = ceilingLevel(lightPower, hour) > 0;
  // 요약 바에는 짧게, 펼친 곳에는 자세히
  const [light, lightShort] = sun.isNight
    ? ceilingOn
      ? [`💡 천장 조명${hasLamp ? '·스탠드' : ''} 켜짐`, '조명 켜짐']
      : hasLamp
        ? ['💡 스탠드만 켜짐', '스탠드 켜짐']
        : ['🌙 불을 모두 끔', '불 꺼짐']
    : !main
      ? ['창문이 없어 햇빛이 들지 않음', '창문 없음']
      : sunIn
        ? ['창으로 직사광 유입', '직사광']
        : ['간접광 (직사광 없음)', '간접광'];

  return {
    sun,
    hour,
    facing: mainFacing,
    /** 방위 버튼이 무엇의 방위인지: 창이 없으면 도면 아래쪽 벽 */
    facingOf: !main ? '아래 벽 방위' : windows > 1 ? '큰 창 방위' : '창문 방위',
    chooseFacing: (f: Facing) => setFacing(roomFacingFor(mainWall, f)),
    slide: (h: number) => {
      pauseDay();
      setHour(Math.round(h * 4) / 4);
    },
    playing,
    togglePlay: playing ? pauseDay : playDay,
    /** 재생 중에는 글자가 1분마다 떨리지 않게 5분 단위로 */
    clock: formatHour(playing ? Math.round(hour * 12) / 12 : hour),
    sunIn,
    light,
    lightShort,
  };
}
type Env = ReturnType<typeof useEnv>;

function FacingButtons({ env, className }: { env: Env; className: string }) {
  return (
    <div role="radiogroup" aria-label={env.facingOf} className={`rounded-md bg-slate-100 p-0.5 ${className}`}>
      {FACING_ORDER.map((f) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={env.facing === f}
          onClick={() => env.chooseFacing(f)}
          className={`touch-target whitespace-nowrap rounded px-2 py-1 text-xs font-semibold transition ${
            env.facing === f ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          {FACING_LABEL[f]}
        </button>
      ))}
    </div>
  );
}

const NIGHT_PCT = ((NIGHT_START - MIN_HOUR) / (MAX_HOUR - MIN_HOUR)) * 100;

function HourSlider({ env }: { env: Env }) {
  return (
    <input
      type="range"
      min={MIN_HOUR}
      max={MAX_HOUR}
      // 재생 중에는 손잡이가 15분씩 튀지 않고 부드럽게 미끄러짐
      step={env.playing ? 0.01 : 0.25}
      value={env.hour}
      onChange={(e) => env.slide(Number(e.target.value))}
      aria-label="시뮬레이션 시각"
      aria-valuetext={env.clock}
      className="time-slider w-full"
      style={{
        background: `linear-gradient(to right, #fcd9b8 0%, #fde68a 18%, #fef9c3 40%, #fdba74 ${NIGHT_PCT - 4}%, #7c6a9c ${NIGHT_PCT}%, var(--night-end, #1e293b) 100%)`,
      }}
    />
  );
}

function LightBadge({ env }: { env: Env }) {
  return (
    <span
      className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
        env.sun.isNight ? 'bg-slate-800 text-amber-200' : env.sunIn ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' : 'bg-slate-100 text-slate-500'
      }`}
    >
      {env.light}
    </span>
  );
}

const playLabel = (playing: boolean) => ({
  'aria-label': playing ? '일시정지' : '하루 재생',
  title: playing ? '일시정지' : '06시부터 하루 흐름 재생',
  children: playing ? '❚❚' : '▶',
});

/**
 * 3D 상단: 창문 방위 선택 + 시간 슬라이더(06:00~24:00) + 하루 재생.
 * 방위 버튼은 대표 창(가장 큰 창)이 바라보는 방위. 창을 다른 벽으로 옮기면 그 벽 기준으로 다시 계산된다.
 */
export function EnvToolbar() {
  const env = useEnv();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex items-center gap-2">
        <span className="whitespace-nowrap text-xs font-medium text-slate-500">{env.facingOf}</span>
        <FacingButtons env={env} className="flex" />
      </div>

      <div className="flex min-w-[220px] flex-1 items-center gap-2">
        <button
          type="button"
          onClick={env.togglePlay}
          className="touch-target grid h-7 w-7 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-xs text-slate-600 shadow-sm hover:bg-slate-50"
          {...playLabel(env.playing)}
        />
        <div className="relative flex-1">
          <HourSlider env={env} />
        </div>
        <span className="w-[92px] shrink-0 whitespace-nowrap text-right text-xs font-semibold tabular-nums text-slate-700">
          {env.sun.phase.icon} {env.clock} <span className="font-normal text-slate-400">{env.sun.phase.label}</span>
        </span>
      </div>

      <LightBadge env={env} />
    </div>
  );
}

/**
 * 휴대폰 3D 상단: 높이 36px 한 줄 요약 + 재생 버튼.
 * 요약을 누르면 방위·시간·빛 상태가 3D 를 밀지 않고 그 위에 떠서 펼쳐짐.
 */
export function EnvBar() {
  const env = useEnv();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(root, open, () => setOpen(false));

  return (
    <div ref={root} className="relative z-10 flex h-9 shrink-0 items-stretch border-b border-slate-200 bg-white dark:border-white/10 dark:bg-[#161b26]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="env-popover"
        aria-label={`채광 설정: ${env.clock} ${env.sun.phase.label}, ${env.facingOf} ${FACING_LABEL[env.facing]}, ${env.lightShort}`}
        className="flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap pl-3 text-xs text-slate-600"
      >
        <span>{env.sun.phase.icon}</span>
        <span className="font-semibold tabular-nums text-slate-800">
          {env.clock} {env.sun.phase.label}
        </span>
        <span className="text-slate-300">·</span>
        <span>{FACING_LABEL[env.facing]}</span>
        <span className="text-slate-300">·</span>
        <span className={env.sunIn && !env.sun.isNight ? 'font-semibold text-amber-700' : ''}>{env.lightShort}</span>
        <span className={`text-[10px] text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
      </button>
      <button
        type="button"
        onClick={env.togglePlay}
        className="grid w-11 shrink-0 place-items-center border-l border-slate-100 text-xs text-slate-600"
        {...playLabel(env.playing)}
      />

      {open && (
        <div
          id="env-popover"
          role="dialog"
          aria-label="채광 설정"
          className="absolute inset-x-2 top-full mt-1.5 flex max-w-md flex-col gap-1.5 rounded-xl border border-white/60 bg-white/85 dark:border-white/10 dark:bg-white/95 p-2 shadow-lg backdrop-blur-md [--touch:38px]"
        >
          <div className="flex items-center gap-2">
            <span className="shrink-0 whitespace-nowrap pl-1 text-xs font-medium text-slate-600">{env.facingOf}</span>
            <FacingButtons env={env} className="grid min-w-0 flex-1 grid-cols-4" />
            <button type="button" onClick={() => setOpen(false)} aria-label="채광 설정 닫기" className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-sm text-slate-500">
              ✕
            </button>
          </div>
          <div className="flex items-center gap-2 px-1">
            <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-slate-500">06시</span>
            <HourSlider env={env} />
            <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-slate-500">24시</span>
          </div>
          <div className="flex items-center justify-between gap-2 px-1 pb-0.5">
            <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-slate-700">
              {env.sun.phase.icon} {env.clock} <span className="font-normal text-slate-500">{env.sun.phase.label}</span>
            </span>
            <LightBadge env={env} />
          </div>
        </div>
      )}
    </div>
  );
}
