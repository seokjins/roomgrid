import { create } from 'zustand';
import { MAX_HOUR, MIN_HOUR } from '../lib/sun';
import { useLayoutStore } from './layoutStore';

/** 06시부터 24시까지 도는 데 걸리는 시간(초). 빛이 옮겨 가는 것을 천천히 볼 수 있는 속도 */
const CYCLE = 21;
const PACE = (MAX_HOUR - MIN_HOUR) / CYCLE;
/** 화면이 잠깐 멈췄다 돌아와도 햇빛이 훌쩍 건너뛰지 않게, 한 번에 나아가는 시간(초)의 상한 */
const MAX_STEP = 0.1;
/** 시간 글자·슬라이더·2D 평면도에 시각을 알리는 간격(ms). 3D 는 이걸 기다리지 않고 매 프레임 움직임 */
const SYNC = 125;
/** 3D 가 이만큼(ms) 그려지지 않으면(2D 만 보는 중) 시계가 스스로 감 */
const IDLE = 300;

/**
 * 채광 재생 시계. 매 프레임 바뀌는 시각은 스토어 밖의 변수에 두어 리액트를 깨우지 않고,
 * 3D 화면이 useFrame 에서 직접 읽어 감(DayDriver). 스토어의 hour 는 SYNC 마다 한 번만 따라옴.
 */
export const useDayClock = create(() => ({ playing: false }));

let hour = MIN_HOUR;
let syncedAt = 0;
let framedAt = 0;
let timer = 0;

export const dayHour = () => hour;
/** 이만한 시간(초) 동안 흐르는 시각 */
export const dayPace = (seconds: number) => Math.min(seconds, MAX_STEP) * PACE;

let waiting = false;
/** 다음 장이 준비될 때까지 시계를 세워 둠 */
export const waitDay = (on: boolean) => void (waiting = on);
export const dayWaiting = () => waiting;

/** 재생 중인 시각을 스토어에 알림. 1분 단위로 다듬어 시간 글자와 어긋나지 않게 */
export function syncDay() {
  syncedAt = performance.now();
  useLayoutStore.getState().setHour(Math.round(hour * 60) / 60);
}

function advance(delta: number) {
  hour = Math.min(hour + dayPace(delta), MAX_HOUR);
  if (hour >= MAX_HOUR) pauseDay();
  else if (performance.now() - syncedAt >= SYNC) syncDay();
}

/** 3D 가 한 프레임 그릴 때마다 부름. 나아간 시각을 돌려줌 */
export function tickDay(delta: number) {
  framedAt = performance.now();
  if (useDayClock.getState().playing) advance(delta);
  return hour;
}

/** 재생 중이지만 이번 프레임에는 시간을 멈춰 둠 (사진 저장, 첫 장 준비). 스토어의 시각도 화면에 맞춰 둠 */
export function holdDay() {
  framedAt = performance.now();
  if (Math.abs(useLayoutStore.getState().hour - hour) > 0.01) syncDay();
}

/** 끝까지 갔으면 06시부터 다시 */
export function playDay() {
  if (useDayClock.getState().playing) return;
  const now = useLayoutStore.getState().hour;
  hour = now >= MAX_HOUR ? MIN_HOUR : now;
  syncDay();
  framedAt = performance.now();
  useDayClock.setState({ playing: true });
  let last = performance.now();
  timer = window.setInterval(() => {
    const now = performance.now();
    if (now - framedAt > IDLE) advance((now - last) / 1000);
    last = now;
  }, SYNC);
}

export function pauseDay() {
  if (!useDayClock.getState().playing) return;
  window.clearInterval(timer);
  useDayClock.setState({ playing: false });
  syncDay();
}
