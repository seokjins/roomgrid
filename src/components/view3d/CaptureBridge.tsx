import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { PerspectiveCamera, Vector2, Vector3, type Mesh } from 'three';
import { nextFrames, registerViewCapturer, type ShotRequest } from '../../lib/viewCapture';
import { cornerPose, perspectivePose, topPose, type CameraPose } from '../../lib/viewPoses';
import type { Furniture, Opening, Room } from '../../types/layout';
import { M } from './coords';

interface OrbitLike {
  target: Vector3;
  enabled: boolean;
  minDistance: number;
  maxDistance: number;
  maxPolarAngle: number;
  update: () => void;
}

interface Props {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
}

/**
 * Canvas 안에서 렌더러·씬·카메라·OrbitControls 에 접근해 4컷 시트용 3D 이미지를 찍는다.
 * 캡처 전 카메라·컨트롤 상태를 저장하고, 끝나면(실패해도) 원래 시점·캔버스 크기로 즉시 복원.
 */
export function CaptureBridge({ room, openings, furniture }: Props) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null;
  const ceilingRef = useRef<Mesh>(null);

  // 최신 배치를 캡처 함수가 읽도록 ref 로 보관 (함수는 한 번만 등록)
  const layoutRef = useRef({ room, openings, furniture });
  layoutRef.current = { room, openings, furniture };

  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const cam = camera;

    registerViewCapturer(async (shots: ShotRequest[]) => {
      const saved = {
        position: cam.position.clone(),
        quaternion: cam.quaternion.clone(),
        up: cam.up.clone(),
        fov: cam.fov,
        aspect: cam.aspect,
        target: controls?.target.clone() ?? null,
        enabled: controls?.enabled ?? true,
        minDistance: controls?.minDistance ?? 0,
        maxDistance: controls?.maxDistance ?? Infinity,
        maxPolarAngle: controls?.maxPolarAngle ?? Math.PI,
        pixelRatio: gl.getPixelRatio(),
        size: gl.getSize(new Vector2()),
      };

      // 사용자 입력·감쇠가 캡처 중 카메라를 움직이지 않도록 컨트롤을 잠시 끄고 거리 제한 해제
      if (controls) {
        controls.enabled = false;
        controls.minDistance = 0;
        controls.maxDistance = Infinity;
        controls.maxPolarAngle = Math.PI;
      }

      const applyPose = (pose: CameraPose, aspect: number) => {
        cam.up.set(0, 1, 0);
        cam.fov = pose.fov;
        cam.aspect = aspect;
        cam.position.set(...pose.position);
        if (controls) {
          controls.target.set(...pose.target);
          controls.update();
        }
        cam.lookAt(...pose.target);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
      };

      const results: HTMLCanvasElement[] = [];
      try {
        for (const shot of shots) {
          const { room: r, openings: o, furniture: f } = layoutRef.current;
          const aspect = shot.width / shot.height;
          const pose =
            shot.kind === 'persp' ? perspectivePose(r, aspect) : shot.kind === 'top' ? topPose(r, aspect) : cornerPose(r, o, f, aspect);

          // 출력 해상도로 드로잉 버퍼만 바꿈 (CSS 크기는 그대로 → 레이아웃 변화 없음)
          gl.setPixelRatio(1);
          gl.setSize(shot.width, shot.height, false);
          if (ceilingRef.current) ceilingRef.current.visible = shot.kind === 'corner';
          applyPose(pose, aspect);

          // 벽 가시성(useFrame)·그림자가 새 시점 기준으로 갱신되도록 1~2 프레임 대기 후 직접 렌더
          await nextFrames(2);
          applyPose(pose, aspect);
          gl.render(scene, cam);

          const out = document.createElement('canvas');
          out.width = shot.width;
          out.height = shot.height;
          out.getContext('2d')?.drawImage(gl.domElement, 0, 0, shot.width, shot.height);
          results.push(out);
        }
      } finally {
        if (ceilingRef.current) ceilingRef.current.visible = false;
        gl.setPixelRatio(saved.pixelRatio);
        gl.setSize(saved.size.x, saved.size.y, false);
        cam.up.copy(saved.up);
        cam.fov = saved.fov;
        cam.aspect = saved.aspect;
        cam.position.copy(saved.position);
        cam.quaternion.copy(saved.quaternion);
        if (controls) {
          if (saved.target) controls.target.copy(saved.target);
          controls.minDistance = saved.minDistance;
          controls.maxDistance = saved.maxDistance;
          controls.maxPolarAngle = saved.maxPolarAngle;
          controls.update();
          controls.enabled = saved.enabled;
        }
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        gl.render(scene, cam);
      }
      return results;
    });

    return () => registerViewCapturer(null);
  }, [gl, scene, camera, controls]);

  const W = M(room.width);
  const D = M(room.depth);
  return (
    // 코너뷰(실내 시점)에서만 켜는 천장. 평소에는 위에서 내려다보는 단면 모형이라 숨김
    <mesh ref={ceilingRef} visible={false} position={[0, M(room.wallHeight), 0]} rotation={[Math.PI / 2, 0, 0]}>
      <planeGeometry args={[W, D]} />
      <meshStandardMaterial color="#f3f1ed" roughness={0.95} />
    </mesh>
  );
}
