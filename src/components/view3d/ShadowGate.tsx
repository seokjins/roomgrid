import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { DECOR_LAYER } from './parts';
import { requestShadowUpdate, takeShadowUpdate } from './shadowUpdate';
import { useLayoutSource } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';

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
      renderer.shadowMap.needsUpdate = camera.layers.isEnabled(DECOR_LAYER) && takeShadowUpdate();
    };
    const offLayout = layout.subscribe(() => requestShadowUpdate());
    const offUi = useUiStore.subscribe(() => requestShadowUpdate());
    return () => {
      offLayout();
      offUi();
      scene.onBeforeRender = prevHook;
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, scene, layout]);

  return null;
}
