import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { dayHour, dayPace, useDayClock, waitDay } from '../../store/dayClock';
import { useLayoutSource, useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { MOBILE_LIMIT, isMobileGPU } from '../../lib/gpuProfile';
import { DayBlend } from './dayBlend';
import { repeatDaylight, showDaylight } from './daylight';
import { holdEnvironment } from './environment';
import { gpuCost, timeGpu } from './gpuSpeed';
import { drawFrame, finishFrame, markMoved, useLookStore } from './look';
import { requestShadowUpdate } from './shadowUpdate';
import { capSunMap } from './sunMap';

/** 카메라나 가구가 움직이는 동안의 해상도 단계 (화면 배율 대비). 기기가 느리면 필요한 만큼만 낮춤 */
const STEPS = [1, 0.85, 0.72, 0.6, 0.5];
/** 채광을 재생하는 동안에는 시점을 돌리는 중이거나 표준 화질이어도 이 아래로 낮추지 않음 */
const PLAY_FLOOR = 0.85;
/** 움직일 때 목표로 하는 프레임 간격 (ms) */
const TARGET = 22;
/** 속도를 판단할 때 모아 보는 프레임 수. 가운데 값을 써서 한두 번 튀는 프레임은 무시 */
const SAMPLE = 7;
/** 마지막 변화 뒤 이만큼 잠잠하면 선명하게 다시 그림 (ms) */
const SETTLE = 160;
/** 배치·설정이 바뀐 뒤 그림자·접지 그늘까지 따라오도록 계속 그리는 시간 (ms) */
const LIVE = 500;
/** 시각만 바뀌었을 때 (슬라이더) */
const LIT = 120;
/** 프레임 사이가 이보다 벌어지면 화면이 멈췄던 것으로 봄 (ms) */
const STALL = 100;
/** 재생 중 카메라가 이만큼 멈춰 있으면 미리 그리기를 시작 (ms) */
const CALM = 140;
/** 고화질로 멈췄을 때의 해상도 배율과 최대 픽셀 수 (그래픽 메모리 보호) */
const SHARP = { ratio: 1.5, pixels: isMobileGPU() ? MOBILE_LIMIT.pixels : 3_200_000 };
/** 재생 중 매 프레임 방 전체를 새로 그려도 되는 그래픽 장치인지: 한 장에 이만큼(ms) 안에 그릴 수 있을 때 */
const BUDGET = { sharp: 9.5, plain: 11.5 };
/** 재생을 멈추고 이만큼 지나면 미리 그린 그림의 메모리를 돌려줌 (ms) */
const KEEP = 6000;

/** 이 기기에서 찾아 둔 해상도 단계 [기본 렌더, 후처리] (화면을 다시 열어도 이어서 사용) */
const found = [0, 0];
/** 재 보니 빨랐는데 막상 재생하면 느린 기기 */
let heavy = false;

/** 지난번에 그린 시점과 달라졌는지 (화면에서 알아볼 수 없는 차이는 무시) */
function changed(last: Float64Array, a: number[], b: number[]): boolean {
  let moved = false;
  for (let i = 0; i < 16; i++) {
    if (Math.abs(last[i] - a[i]) > 1e-4 || Math.abs(last[i + 16] - b[i]) > 1e-4) moved = true;
    last[i] = a[i];
    last[i + 16] = b[i];
  }
  return moved;
}

/** 시각만 바뀌었는지. 재생·슬라이더로 해만 움직일 때는 가구와 접촉 음영을 다시 계산하지 않아도 됨 */
const onlyHour = <T extends { hour: number }>(s: T, prev: T) => (Object.keys(s) as (keyof T)[]).every((k) => k === 'hour' || s[k] === prev[k]);

/** 느린 장치에서 해가 움직이는 동안의 그림자 맵 한 변의 칸 수. 그림자 범위가 창 크기에 꼭 맞아 이래도 한 칸이 2mm 를 넘지 않음 */
const MOVING_MAP = { normal: 1024, wide: 1536 };
const WIDE = 200;

/** 바뀌었으면 햇빛 그림자를 새로 그림 */
function chooseMap(size: number) {
  if (!capSunMap(size)) return;
  repeatDaylight();
  requestShadowUpdate();
}

/**
 * 실내뷰를 그리는 순서.
 *  - 멈춘 화면: 가장 선명하게 한 번 그린 뒤 바뀌는 것이 없는 동안 쉰다 (발열·배터리 절약).
 *  - 채광 재생: 해상도와 가장자리 다듬기를 멈춘 화면 그대로 유지한다. 빠른 그래픽 장치는 매 프레임 새로 그리고,
 *    느린 장치는 미리 그려 둔 두 시각의 그림에 지금의 햇빛 그림자를 입힌다 (dayBlend).
 *  - 카메라나 가구가 움직일 때: 화면 전체가 벽·바닥이라 무거우므로, 재생 중이 아니면 기기 속도에 맞춰 해상도를 잠깐 낮춘다.
 */
export function InsideLoop({ high }: { high: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const layout = useLayoutSource();
  const loop = useRef({ view: new Float64Array(32), live: 0, lit: 0, turned: 0, moved: 0, played: -Infinity, sharp: false, shaded: false, drawn: 0, seen: 0, beat: 17, gaps: [] as number[], fast: 0, width: 0, height: 0 });
  const blend = useRef<DayBlend | null>(null);

  // 배치·시간·화질·선택이 바뀌거나 다른 앱에서 돌아오면 다시 그림
  useEffect(() => {
    const wake = () => {
      loop.current.live = performance.now() + LIVE;
    };
    const light = () => {
      loop.current.lit = performance.now() + LIT;
    };
    wake();
    const off = [layout.subscribe((s, prev) => (onlyHour(s, prev) ? light() : wake())), useDayClock.subscribe(light), useUiStore.subscribe(wake), useLookStore.subscribe(wake)];
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    return () => {
      off.forEach((f) => f());
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
    };
  }, [layout]);
  useEffect(() => {
    loop.current.live = performance.now() + LIVE;
  }, [size, dpr, high, scene]);

  // 전체뷰로 돌아가면 원래 해상도로
  useEffect(() => () => gl.setPixelRatio(dpr), [gl, dpr]);
  useEffect(
    () => () => {
      blend.current?.dispose();
      blend.current = null;
      holdEnvironment(false);
      waitDay(false);
      capSunMap(Infinity);
    },
    [gl, scene, layout],
  );

  useFrame(() => {
    const s = loop.current;
    const { shot, fx } = useLookStore.getState();
    // 사진을 찍는 동안에는 CaptureBridge 가 그림
    if (shot !== null) return stopBlend();
    const now = performance.now();
    // 마감재 텍스처를 새로 만드느라 화면이 잠깐 멈췄으면, 그사이 다시 그릴 시간이 다 지나가 버리지 않게 지금부터 셈
    if (now - s.seen > STALL) {
      if (s.live > s.seen) s.live = now + LIVE;
      if (s.lit > s.seen) s.lit = now + LIT;
    }
    s.seen = now;
    const canvas = gl.domElement;
    const playing = layout.getState === useLayoutStore.getState && useDayClock.getState().playing;
    camera.updateMatrixWorld();
    const turned = changed(s.view, camera.matrixWorld.elements, camera.projectionMatrix.elements);
    // 캔버스 크기가 바뀌면 그림이 지워지므로 바로 다시 그림
    const resized = canvas.width !== s.width || canvas.height !== s.height;
    const edited = now < s.live || resized;
    if (turned || edited) {
      s.shaded = false;
      s.turned = now;
    }
    if (playing) s.played = now;
    const moving = turned || edited || playing || now < s.lit;
    const kind = fx ? 1 : 0;

    const area = size.width * size.height;
    const still = fx && high ? Math.min(Math.max(dpr, SHARP.ratio), Math.sqrt(SHARP.pixels / Math.max(1, area))) : dpr;
    const plain = Math.min(still, dpr);
    const cost = gpuCost(area * still * still);
    /** 재생 중에도 멈춘 화면과 똑같이 그릴 수 있는 장치 · 화면 배율 그대로면 매 프레임 그릴 수 있는 장치 */
    const swift = !heavy && cost !== null && cost < BUDGET.sharp;
    const quick = swift || (!heavy && cost !== null && (cost * plain * plain) / (still * still) < BUDGET.plain);

    if (!moving) {
      s.gaps.length = 0;
      if (now - s.played > KEEP) blend.current?.free();
      stopBlend();
      if (s.sharp || now - s.moved < SETTLE) return;
      chooseMap(Infinity);
      draw(still, true, false);
      s.sharp = s.shaded = true;
      return;
    }

    s.moved = now;
    s.sharp = false;
    markMoved(now);
    if (playing || now < s.lit || edited) {
      const wide = layout.getState().openings.some((o) => o.kind === 'window' && o.width > WIDE);
      chooseMap(quick ? Infinity : MOVING_MAP[wide ? 'wide' : 'normal']);
    }

    if (playing && fx && !quick && !edited && now - s.turned > CALM && flow()) return;
    stopBlend();

    if (playing || (now < s.lit && !turned && !edited)) {
      // 해만 움직임: 해상도를 지키고, 접촉 음영은 카메라가 움직였을 때만 다시 계산
      const calm = !turned && !edited;
      if (playing && quick) watch(s, now - s.drawn);
      if (!fx || (!quick && !calm)) adapt(s, now - s.drawn, kind);
      const held = plain * Math.max(PLAY_FLOOR, STEPS[found[kind]]);
      draw(swift ? still : fx && (quick || calm) ? plain : held, quick || calm, s.shaded);
      if (calm && fx) s.shaded = true;
      return;
    }
    adapt(s, now - s.drawn, kind);
    draw(swift ? still : plain * STEPS[found[kind]], swift, false);

    function draw(ratio: number, smooth: boolean, keepShade: boolean) {
      if (Math.abs(gl.getPixelRatio() - ratio) > 0.001) gl.setPixelRatio(ratio);
      const paint = () => drawFrame(gl, scene, camera, { smooth, keepShade });
      // 고화질로 온전히 그리는 장마다 속도를 재 둠
      if (fx && smooth && !keepShade) timeGpu(gl.getContext() as WebGL2RenderingContext, canvas.width * canvas.height, paint);
      else paint();
      s.drawn = now;
      s.width = canvas.width;
      s.height = canvas.height;
    }

    /** 미리 그려 둔 그림으로 이번 장을 만듦. 아직 쓸 수 없으면 false */
    function flow(): boolean {
      const [width, height] = [Math.floor(size.width * plain), Math.floor(size.height * plain)];
      if (!DayBlend.fits(width, height) || blend.current?.broken) return false;
      const b = (blend.current ??= new DayBlend(gl, scene, (hour) => {
        const { facing, interior } = layout.getState();
        holdEnvironment(false);
        showDaylight(hour, facing, interior);
        holdEnvironment(true);
      }));
      if (!b.warm()) return false;
      // 카메라가 막 멈췄으면 접촉 음영까지 계산한 선명한 한 장부터
      if (!s.shaded) {
        draw(plain, true, false);
        s.shaded = true;
        return true;
      }
      try {
        const hour = dayHour();
        b.at(hour);
        if (!b.ready(hour)) {
          // 첫 두 장을 그리는 잠깐 동안 화면과 시계를 그대로 세워 둠
          waitDay(true);
          b.prepare(hour, camera, width, height);
          return true;
        }
        waitDay(false);
        if (b.failed()) throw new Error('out of graphics memory');
        const picture = b.draw();
        if (Math.abs(gl.getPixelRatio() - plain) > 0.001) gl.setPixelRatio(plain);
        if (!finishFrame(gl, picture)) return false;
        // 한 장 늦었다고 다음 장에 일을 몰아주면 또 늦어지므로 평균 간격으로 셈
        s.beat += (Math.min(now - s.drawn, 50) - s.beat) * 0.1;
        b.ahead(dayPace(s.beat / 1000));
      } catch (e) {
        console.warn('day blend disabled', e);
        b.broken = true;
        b.free();
        gl.setRenderTarget(null);
        return false;
      }
      s.drawn = now;
      s.width = canvas.width;
      s.height = canvas.height;
      return true;
    }
  }, 1);

  function stopBlend() {
    if (!blend.current) return;
    blend.current.reset();
    waitDay(false);
    holdEnvironment(false);
  }

  return null;
}

/** 빠르다고 본 기기가 재생 중에 자꾸 늦으면 나눠 그리는 방법으로 바꿈 */
function watch(s: { gaps: number[] }, gap: number) {
  if (gap > 250) s.gaps.length = 0;
  else if (s.gaps.push(gap) >= SAMPLE * 2) {
    heavy = s.gaps.sort((a, b) => a - b)[SAMPLE] > TARGET;
    s.gaps.length = 0;
  }
}

/** 이어서 움직이는 프레임의 간격으로 기기의 속도를 재고 해상도 단계를 맞춤 */
function adapt(s: { gaps: number[]; fast: number }, gap: number, kind: number) {
  if (gap > 250) {
    s.gaps.length = 0;
    return;
  }
  s.gaps.push(gap);
  if (s.gaps.length < SAMPLE) return;
  const typical = s.gaps.sort((a, b) => a - b)[SAMPLE >> 1];
  s.gaps.length = 0;
  const step = found[kind];
  if (typical > TARGET * 1.2 && step < STEPS.length - 1) {
    // 픽셀 수에 비례한다고 보고 목표 간격에 맞는 단계로
    const want = STEPS[step] * Math.sqrt(TARGET / typical);
    const next = STEPS.findIndex((v) => v <= want + 0.03);
    found[kind] = Math.max(step + 1, next < 0 ? STEPS.length - 1 : next);
    s.fast = 0;
  } else if (typical < 18 && step > 0) {
    // 한참 여유가 있었으면 한 단계만 되돌려 봄
    if (++s.fast > 12) {
      found[kind] = step - 1;
      s.fast = -60;
    }
  } else s.fast = Math.min(s.fast, 0);
}
