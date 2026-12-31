import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { BufferGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, type Object3D, type WebGLRenderer } from 'three';
import { getFloor, getWall } from '../../data/interiorCatalog';
import { loadFine, loadPlaster } from '../../lib/finishLoader';
import type { InteriorSettings } from '../../types/layout';
import { loadPostEffects } from './PostStage';
import { flutedGlassMat, lacquerMaps } from './materials';
import { stillFor } from './look';
import { compileForEffects, whenReady } from './warm';
import { floorMaterial } from './RoomShell';
import { sampleLouver } from './WallRelief';
import { plainCloth, sheerMaterial } from './WindowTreatment3D';

/** 이 시간이 지나도 준비가 안 되면 기다리지 않고 그리기 시작 (ms) */
const MAX_WAIT = 20_000;

/** 긴 변이 이보다 큰 텍스처 (px): 지금은 노트북·모니터 화면 */
const LARGE = 600;

/**
 * 큰 텍스처를 셰이더 준비 전에 미리 올림.
 * 첫 화면을 그리는 도중에 올리면 브라우저가 전송 버퍼를 늘리려고 GPU 에 밀린 일을 모두 기다려 0.5초 가까이 멈춘다.
 */
function uploadLarge(gl: WebGLRenderer, scene: Object3D) {
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return;
    for (const t of [o.material.map, o.material.emissiveMap]) if (t && t.image?.width > LARGE) gl.initTexture(t);
  });
}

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
    uploadLarge(gl, scene);
    gl.compile(scene, camera);
    return whenReady(gl, MAX_WAIT, () => onReady(variant));
  }, [gl, scene, camera, variant, onReady]);

  return null;
}

/** 첫 화면이 뜬 뒤 이만큼 쉬었다가 나머지를 준비 (ms) */
const IDLE_DELAY = 1500;
/** 화면이 이만큼 멈춰 있어야 마감재 그림을 미리 그림 (ms) */
const QUIET = 1500;

/**
 * 첫 화면이 뜬 뒤 여유 있을 때, 나중에 처음 쓸 셰이더를 뒤에서 준비해 둔다.
 *  - 커튼·롤스크린의 반투명 천: 창문 스타일을 바꾸는 순간 끊기지 않게
 *  - 템바보드 루버: 벽 마감을 바꾸는 순간 끊기지 않게
 *  - 모루유리: 파티션이나 반투명 중문을 처음 놓는 순간 끊기지 않게
 *  - 바닥 재질 두 가지(코팅막 있는 포세린·대리석, 없는 나머지): 바닥재를 바꾸는 순간 끊기지 않게.
 *    쓰지 않는 쪽의 셰이더가 버려지지 않도록 견본을 계속 갖고 있음
 *  - 실내뷰에서만 쓰는 천장 벽지와 고화질 벽·바닥 그림: 백그라운드 스레드에서 그려 둠
 *  - 고화질이면 후처리 묶음과 후처리용 셰이더: 실내뷰에 처음 들어갈 때 바로 켜지게
 */
export function IdleWarmup({ effects, interior }: { effects: boolean; interior: InteriorSettings }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  const { floorId, wallId } = interior;
  const accentId = interior.accentWall?.wallId;
  useEffect(() => {
    const jobs: (() => Promise<void>)[] = [loadPlaster];
    if (effects) for (const p of [getFloor(floorId), getWall(wallId), accentId && getWall(accentId)]) if (p) jobs.push(() => loadFine(p));
    // 다른 스레드에서 그려도 코어가 적은 노트북에서는 화면이 함께 느려지므로, 손을 뗀 동안에만 하나씩
    let timer = window.setTimeout(function next() {
      const ready = stillFor() > QUIET && !document.hidden;
      if (ready) {
        void jobs.shift()?.().then(() => {
          if (jobs.length && timer) timer = window.setTimeout(next, 100);
        });
      } else timer = window.setTimeout(next, 300);
    }, IDLE_DELAY);
    return () => {
      window.clearTimeout(timer);
      timer = 0;
    };
  }, [effects, floorId, wallId, accentId]);

  useEffect(() => {
    let louver: ReturnType<typeof sampleLouver> | null = null;
    let floors: Mesh<BufferGeometry, ReturnType<typeof floorMaterial>>[] = [];
    let sheer: Mesh<BufferGeometry, ReturnType<typeof sheerMaterial>> | null = null;
    let fluted: Mesh | null = null;
    const timer = window.setTimeout(() => {
      // 재질을 해제하면 셰이더도 버려지므로 화면이 닫힐 때까지 갖고 있음
      sheer = new Mesh(plainCloth(new PlaneGeometry(0.01, 0.01)), sheerMaterial('chiffon'));
      gl.compile(sheer, camera, scene);
      louver = sampleLouver(new MeshStandardMaterial({ ...lacquerMaps(), roughness: 1 }));
      gl.compile(louver, camera, scene);
      fluted = new Mesh(new PlaneGeometry(0.01, 0.01), flutedGlassMat());
      gl.compile(fluted, camera, scene);
      floors = (['planks', 'porcelain'] as const).map((p) => new Mesh(new PlaneGeometry(0.01, 0.01), floorMaterial(p, { ...lacquerMaps(), roughness: 1 })));
      for (const f of floors) {
        f.receiveShadow = true;
        gl.compile(f, camera, scene);
      }
      if (!effects) return;
      compileForEffects(gl, sheer, camera, scene);
      compileForEffects(gl, louver, camera, scene);
      compileForEffects(gl, fluted, camera, scene);
      floors.forEach((f) => compileForEffects(gl, f, camera, scene));
      compileForEffects(gl, scene, camera);
      loadPostEffects().catch(() => {
        /* 실내뷰에 들어갈 때 다시 시도 */
      });
    }, IDLE_DELAY);
    return () => {
      window.clearTimeout(timer);
      (louver?.material as MeshStandardMaterial | undefined)?.dispose();
      louver?.dispose();
      // 재질은 파티션과 함께 쓰는 것이라 형상만 버림
      fluted?.geometry.dispose();
      for (const f of floors) {
        f.geometry.dispose();
        f.material.dispose();
      }
      sheer?.geometry.dispose();
      sheer?.material.emissiveMap?.dispose();
      sheer?.material.dispose();
    };
  }, [gl, scene, camera, effects]);

  return null;
}
