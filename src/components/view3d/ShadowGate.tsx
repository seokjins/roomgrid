import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useLayoutSource } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { repeatDaylight } from './daylight';
import { useLookStore } from './look';
import { DECOR_LAYER } from './parts';
import { holdShadow, layoutMoved, requestShadowUpdate, shadowPending, takeShadowUpdate } from './shadowUpdate';
import { capSunMap } from './sunMap';

/** 전체뷰에서 그림자가 이만큼(ms) 이어서 바뀌면 움직이는 중으로 보고, 이만큼 잠잠하면 멈춘 것으로 봄 */
const BURST = 60;
const CALM = 250;

/**
 * 그림자 맵을 매 프레임이 아니라 배치·시간이 바뀐 순간에만 다시 그린다.
 * 카메라만 돌리는 동안에는 그림자 렌더가 0회라 휴대폰에서도 부드럽고, 고화질 그림자를 쓸 여유가 생긴다.
 */
export function ShadowGate() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const layout = useLayoutSource();

  useEffect(() => {
    const prevHook = scene.onBeforeRender;
    gl.shadowMap.autoUpdate = false;
    requestShadowUpdate();
    scene.onBeforeRender = (renderer, _scene, camera) => {
      // 접지 그림자를 굽는 보조 카메라는 장식 레이어(천장·창틀)를 못 보므로, 메인 카메라로 그릴 때만 갱신
      renderer.shadowMap.needsUpdate = camera.layers.isEnabled(DECOR_LAYER) && (useLookStore.getState().shot !== null || !holdShadow()) && takeShadowUpdate();
    };
    const offLayout = layout.subscribe((now, before) => {
      const moved = now.furniture !== before.furniture || now.wallFrames !== before.wallFrames || now.openings !== before.openings || now.veranda !== before.veranda || now.entryway !== before.entryway;
      if (moved) layoutMoved();
      else requestShadowUpdate();
    });
    const offUi = useUiStore.subscribe(() => requestShadowUpdate());
    return () => {
      offLayout();
      offUi();
      scene.onBeforeRender = prevHook;
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, scene, layout]);

  // 전체뷰: 가구를 끌거나 채광을 재생하는 동안에만 칸 수를 절반으로 (실내뷰에서는 InsideLoop 이 정함). 사진은 늘 온전한 칸 수로
  const change = useRef({ from: 0, at: 0 });
  useFrame(() => {
    const { shot } = useLookStore.getState();
    if (useUiStore.getState().inside && shot === null) return;
    const c = change.current;
    const now = performance.now();
    if (shadowPending()) {
      if (now - c.at > CALM) c.from = now;
      c.at = now;
    }
    if (capSunMap(shot === null && now - c.at < CALM && c.at - c.from > BURST ? 2048 : Infinity)) {
      repeatDaylight();
      requestShadowUpdate();
    }
  }, -0.5);

  return null;
}
