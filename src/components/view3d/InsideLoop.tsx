import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useLayoutSource } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { drawFrame, markMoved, useLookStore } from './look';

/** 움직이는 동안의 해상도 단계 (화면 배율 대비). 기기가 느리면 필요한 만큼만 낮춤 */
const STEPS = [1, 0.85, 0.72, 0.6, 0.5];
/** 움직일 때 목표로 하는 프레임 간격 (ms) */
const TARGET = 22;
/** 속도를 판단할 때 모아 보는 프레임 수. 가운데 값을 써서 한두 번 튀는 프레임은 무시 */
const SAMPLE = 7;
/** 마지막 변화 뒤 이만큼 잠잠하면 선명하게 다시 그림 (ms) */
const SETTLE = 160;
/** 배치·시간·설정이 바뀐 뒤 그림자·접지 그늘까지 따라오도록 계속 그리는 시간 (ms) */
const LIVE = 500;
/** 고화질로 멈췄을 때의 해상도 배율과 최대 픽셀 수 (그래픽 메모리 보호) */
const SHARP = { ratio: 1.5, pixels: 3_200_000 };

/** 이 기기에서 찾아 둔 해상도 단계 [기본 렌더, 후처리] (화면을 다시 열어도 이어서 사용) */
const found = [0, 0];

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

/**
 * 실내뷰를 그리는 순서.
 * 화면 전체가 벽·바닥이라 전체뷰보다 무거우므로, 움직이는 동안에는 기기 속도에 맞춰 해상도를 잠깐 낮추고
 * 멈추면 가장 선명하게 한 번 그린 뒤 바뀌는 것이 없는 동안 쉰다 (발열·배터리 절약).
 */
export function InsideLoop({ high }: { high: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const layout = useLayoutSource();
  const loop = useRef({ view: new Float64Array(32), live: 0, moved: 0, sharp: false, drawn: 0, gaps: [] as number[], fast: 0, width: 0, height: 0 });

  // 배치·시간·화질·선택이 바뀌거나 다른 앱에서 돌아오면 다시 그림
  useEffect(() => {
    const wake = () => {
      loop.current.live = performance.now() + LIVE;
    };
    wake();
    const off = [layout.subscribe(wake), useUiStore.subscribe(wake), useLookStore.subscribe(wake)];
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

  useFrame(() => {
    const s = loop.current;
    const { shot, fx } = useLookStore.getState();
    // 사진을 찍는 동안에는 CaptureBridge 가 그림
    if (shot !== null) return;
    const now = performance.now();
    const canvas = gl.domElement;
    camera.updateMatrixWorld();
    // 캔버스 크기가 바뀌면 그림이 지워지므로 바로 다시 그림
    const resized = canvas.width !== s.width || canvas.height !== s.height;
    const moving = changed(s.view, camera.matrixWorld.elements, camera.projectionMatrix.elements) || now < s.live || resized;
    const kind = fx ? 1 : 0;

    if (moving) {
      s.moved = now;
      s.sharp = false;
      markMoved(now);
      adapt(s, now - s.drawn, kind);
    } else {
      s.gaps.length = 0;
      if (s.sharp || now - s.moved < SETTLE) return;
      s.sharp = true;
    }

    const still = fx && high ? Math.min(Math.max(dpr, SHARP.ratio), Math.sqrt(SHARP.pixels / Math.max(1, size.width * size.height))) : dpr;
    const ratio = moving ? Math.min(still, dpr) * STEPS[found[kind]] : still;
    if (Math.abs(gl.getPixelRatio() - ratio) > 0.001) gl.setPixelRatio(ratio);
    drawFrame(gl, scene, camera, !moving);
    s.drawn = now;
    s.width = canvas.width;
    s.height = canvas.height;
  }, 1);

  return null;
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
