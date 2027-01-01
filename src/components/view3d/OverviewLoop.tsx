import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useDayClock } from '../../store/dayClock';
import { useDragStore } from '../../store/dragStore';
import { useLayoutSource } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { drawPlain, markMoved, useLookStore } from './look';
import { STEPS, adapt, changed, drawsAsked, found, stillRatio } from './pace';
import { shadowPending } from './shadowUpdate';

/** 마지막 변화 뒤 이만큼 잠잠하면 선명하게 다시 그림 (ms) */
const SETTLE = 160;
/** 배치·설정이 바뀐 뒤 그림자·접지 그늘·반사 환경까지 따라오도록 계속 그리는 시간 (ms) */
const LIVE = 500;
/** 프레임 사이가 이보다 벌어지면 화면이 멈췄던 것으로 봄 (ms) */
const STALL = 100;
/** 멈춤 때문에 다시 그릴 시간을 늘려 주는 횟수. 한 장 그리는 데 늘 STALL 이상 걸리는 기기는 이만큼만 더 그리고 쉼 */
const LATE = 3;
/** pace 의 found 에서 전체뷰 자리 */
const KIND = 2;
/** 전체뷰는 방 전체가 작게 보여 해상도 차이가 더 눈에 띄므로 여기(STEPS 의 0.72)까지만 낮춤 */
const LOWEST = 2;
/** 멈춘 화면의 최대 배율. 움직일 때 해상도를 끝까지 낮춰야 하는 느린 기기는 slow */
const STILL = { normal: 3, slow: 2 };
/** 움직이는 동안의 배율. 여기서 기기 속도에 맞춰 낮춤 */
const MOVING = 1.5;

/**
 * 전체뷰를 그리는 순서. 바뀌는 것이 있을 때만 그려, 가만히 둔 화면이 2D 편집·버튼까지 느리게 하거나 기기를 달구지 않게 한다.
 *  - 멈춘 화면: 기기 화면에 맞춰 선명하게 한 번 그리고 쉼
 *  - 돌리거나 끌거나 채광을 재생하는 동안: 기기 속도에 맞춰 해상도를 잠깐 낮춤
 * sharp 가 꺼져 있으면(그래픽 연결이 자꾸 끊긴 기기) 정해진 배율을 넘지 않는다.
 */
export function OverviewLoop({ sharp }: { sharp: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const layout = useLayoutSource();
  const loop = useRef({ view: new Float64Array(32), live: 0, late: 0, moved: -Infinity, sharp: false, drawn: 0, seen: 0, gaps: [] as number[], fast: 0, asked: -1, width: 0, height: 0 });

  // 배치·시간·선택이 바뀌거나 다른 앱에서 돌아오면 다시 그림
  useEffect(() => {
    const wake = () => {
      loop.current.live = performance.now() + LIVE;
      loop.current.late = 0;
    };
    wake();
    const off = [layout, useDayClock, useUiStore, useLookStore, useDragStore].map((s) => s.subscribe(wake));
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    return () => {
      off.forEach((f) => f());
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
    };
  }, [layout]);
  // 부모가 다시 그려졌으면(화질·충돌 표시 등) 장면도 바뀌었을 수 있음
  useEffect(() => {
    loop.current.live = performance.now() + LIVE;
  });
  useEffect(() => () => gl.setPixelRatio(dpr), [gl, dpr]);

  useFrame(() => {
    const s = loop.current;
    const now = performance.now();
    // 사진을 찍는 동안에는 CaptureBridge 가 그림
    if (useLookStore.getState().shot !== null) return;
    // 마감재 텍스처를 만드느라 화면이 멈췄으면 다시 그릴 시간을 지금부터 셈
    if (now - s.seen > STALL && s.live > s.seen && s.late++ < LATE) s.live = now + LIVE;
    s.seen = now;
    if (s.asked !== drawsAsked()) {
      s.asked = drawsAsked();
      s.live = now + LIVE;
    }
    camera.updateMatrixWorld();
    const canvas = gl.domElement;
    const area = size.width * size.height;
    const turned = changed(s.view, camera.matrixWorld.elements, camera.projectionMatrix.elements);
    const resized = canvas.width !== s.width || canvas.height !== s.height;
    const moving = turned || resized || now < s.live || shadowPending() || useDayClock.getState().playing;

    if (moving) {
      s.moved = now;
      markMoved(now);
      s.sharp = false;
      adapt(s, now - s.drawn, KIND, LOWEST);
      return draw((sharp ? stillRatio(dpr, area, MOVING) : dpr) * STEPS[found[KIND]]);
    }
    s.gaps.length = 0;
    if (s.sharp || now - s.moved < SETTLE) return;
    draw(sharp ? stillRatio(dpr, area, found[KIND] < LOWEST ? STILL.normal : STILL.slow) : dpr);
    s.sharp = true;

    function draw(ratio: number) {
      if (Math.abs(gl.getPixelRatio() - ratio) > 0.001) gl.setPixelRatio(ratio);
      drawPlain(gl, scene, camera);
      s.drawn = now;
      s.width = canvas.width;
      s.height = canvas.height;
    }
  }, 1);

  return null;
}
