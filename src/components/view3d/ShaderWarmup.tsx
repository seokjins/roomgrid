import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';

/** 이 시간이 지나도 준비가 안 되면 기다리지 않고 그리기 시작 (ms) */
const MAX_WAIT = 20_000;

/**
 * 첫 화면과 화질 전환 때 필요한 셰이더를 그래픽 드라이버의 백그라운드 스레드에서 미리 컴파일한다.
 * 그동안 3D 렌더만 멈춰 두므로(Scene3D 의 frameloop) 2D 편집과 버튼은 끊기지 않는다.
 * Canvas 의 마지막 자식으로 두어 조명·환경맵이 모두 붙은 뒤에 시작한다.
 */
export function ShaderWarmup<K extends string>({ variant, onReady }: { variant: K; onReady: (variant: K) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const deadline = performance.now() + MAX_WAIT;
    gl.compile(scene, camera);
    // KHR_parallel_shader_compile 미지원 브라우저에서는 isReady 가 바로 true → 예전처럼 첫 프레임에서 컴파일
    const done = () => (gl.info.programs ?? []).every((p) => (p as unknown as { isReady: () => boolean }).isReady());
    let timer = window.setTimeout(function poll() {
      if (done() || performance.now() > deadline) onReady(variant);
      else timer = window.setTimeout(poll, 30);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [gl, scene, camera, variant, onReady]);

  return null;
}
