import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Mesh, PlaneGeometry } from 'three';
import { loadPostEffects } from './PostStage';
import { compileForEffects, whenReady } from './warm';
import { sheerMaterial } from './WindowTreatment3D';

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
    gl.compile(scene, camera);
    return whenReady(gl, MAX_WAIT, () => onReady(variant));
  }, [gl, scene, camera, variant, onReady]);

  return null;
}

/** 첫 화면이 뜬 뒤 이만큼 쉬었다가 나머지를 준비 (ms) */
const IDLE_DELAY = 1500;

/**
 * 첫 화면이 뜬 뒤 여유 있을 때, 나중에 처음 쓸 셰이더를 뒤에서 준비해 둔다.
 *  - 커튼·롤스크린의 반투명 천: 창문 스타일을 바꾸는 순간 끊기지 않게
 *  - 고화질이면 후처리 묶음과 후처리용 셰이더: 실내뷰에 처음 들어갈 때 바로 켜지게
 */
export function IdleWarmup({ effects }: { effects: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    let sheer: Mesh<PlaneGeometry, ReturnType<typeof sheerMaterial>> | null = null;
    const timer = window.setTimeout(() => {
      // 재질을 해제하면 셰이더도 버려지므로 화면이 닫힐 때까지 갖고 있음
      sheer = new Mesh(new PlaneGeometry(0.01, 0.01), sheerMaterial('chiffon'));
      gl.compile(sheer, camera, scene);
      if (!effects) return;
      compileForEffects(gl, sheer, camera, scene);
      compileForEffects(gl, scene, camera);
      loadPostEffects().catch(() => {
        /* 실내뷰에 들어갈 때 다시 시도 */
      });
    }, IDLE_DELAY);
    return () => {
      window.clearTimeout(timer);
      sheer?.geometry.dispose();
      sheer?.material.emissiveMap?.dispose();
      sheer?.material.dispose();
    };
  }, [gl, scene, camera, effects]);

  return null;
}
