import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { PerspectiveCamera, Vector2, Vector3 } from 'three';
import { finesReady } from '../../lib/finishLoader';
import { isMobileGPU } from '../../lib/gpuProfile';
import { insidePreset } from '../../lib/interiorView';
import { nextFrames, registerLiveView, registerViewCapturer, type ShotRequest } from '../../lib/viewCapture';
import { beyond } from '../../lib/veranda';
import { perspectivePose, roomReach, topPose, type CameraPose } from '../../lib/viewPoses';
import { FOV } from '../../store/uiStore';
import type { Furniture, Opening, Room } from '../../types/layout';
import { broken, darkness, safeScale, suspicious } from './gpuCaps';
import { aimInside, rangeOverview, releaseInside } from './insideCamera';
import { drawFrame, drawPlain, useLookStore } from './look';
import { requestShadowUpdate } from './shadowUpdate';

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

/** 방에 붙은 베란다 */
const annexOf = (openings: Opening[]) => {
  const door = beyond(openings);
  return door && { wall: door.wall, depth: door.veranda.depth };
};

/** 후처리(고화질)가 준비되기를 기다리는 최대 프레임 수. 넘으면 후처리 없이 찍음 */
const EFFECT_FRAMES = 240;
/** 마감재 그림을 기다리는 최대 시간 (ms) */
const FINE_WAIT = 8000;
/** 찍는 사이에 화면 크기가 바뀌어 시점이 흐트러졌을 때 다시 맞춰 보는 횟수 */
const TRIES = 3;

/**
 * Canvas 안에서 렌더러·씬·카메라·OrbitControls 에 접근해 4컷 시트와 실내 사진을 찍는다.
 * 캡처 전 카메라·컨트롤 상태를 저장하고, 끝나면(실패해도) 원래 시점·캔버스 크기로 즉시 복원.
 */
export function CaptureBridge({ room, openings, furniture }: Props) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null;
  const get = useThree((s) => s.get);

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
        order: cam.rotation.order,
        up: cam.up.clone(),
        fov: cam.fov,
        near: cam.near,
        far: cam.far,
        aspect: cam.aspect,
        view: cam.view && { ...cam.view },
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
        releaseInside(cam);
        cam.up.set(0, 1, 0);
        cam.fov = pose.fov;
        cam.aspect = aspect;
        cam.position.set(...pose.position);
        // 8~10m 방은 카메라가 그만큼 물러서므로, 먼 벽이 잘리지 않게 그리는 거리도 맞춤
        rangeOverview(cam, roomReach(layoutRef.current.room, annexOf(layoutRef.current.openings)) + 1.6);
        if (controls) {
          controls.target.set(...pose.target);
          controls.update();
        }
        cam.lookAt(...pose.target);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
      };

      const resize = (width: number, height: number, pixelRatio: number) => {
        gl.setPixelRatio(pixelRatio);
        gl.setSize(width, height, false);
      };
      const draw = () => drawFrame(gl, scene, cam);
      // 휴대폰·태블릿은 후처리 버퍼를 새로 만들지 않고 기본 렌더로 찍음 (전체뷰 컷과 같은 톤매핑)
      const plain = isMobileGPU();

      const results: HTMLCanvasElement[] = [];
      try {
        for (const shot of shots) {
          const { room: r, openings: o, furniture: f } = layoutRef.current;
          const annex = annexOf(o);
          const aspect = shot.width / shot.height;
          const inside = shot.kind === 'corner' || shot.kind === 'photo';
          // 코너 컷과 사진은 천장까지 닫힌 실내뷰 모습으로 (선택 테두리·충돌 표시 없이), 나머지는 위가 트인 모형으로
          useLookStore.setState({ shot: inside ? 'inside' : 'overview', marks: !inside, plain });
          const aim = () => {
            if (shot.kind === 'photo') return;
            if (shot.kind === 'corner') aimInside(cam, insidePreset('corner1', r, o, f, aspect), FOV.default, aspect);
            else applyPose(shot.kind === 'persp' ? perspectivePose(r, aspect, annex) : topPose(r, aspect, annex), aspect);
          };

          aim();
          if (inside) {
            // 고화질 마감재 그림을 막 그리기 시작했으면 다 될 때까지
            await nextFrames(1);
            await Promise.race([finesReady(), new Promise((r) => window.setTimeout(r, FINE_WAIT))]);
            if (!plain) await effectsReady();
          }
          // 출력 해상도로 드로잉 버퍼만 바꿈 (CSS 크기는 그대로 → 레이아웃 변화 없음)
          const scale = safeScale(gl, shot.width, shot.height);
          const [w, h] = [Math.round(shot.width * scale), Math.round(shot.height * scale)];
          for (let i = 0; i < TRIES; i++) {
            resize(w, h, 1);
            aim();
            const at = cam.position.clone();
            // 벽 가시성(useFrame)·그림자가 새 시점 기준으로 갱신되도록 1~2 프레임 대기 후 직접 렌더
            await nextFrames(2);
            // 화면 전환 직후라 그사이 캔버스나 카메라가 되돌아갔으면 처음부터 다시 (흐리게 찍히거나 엉뚱한 벽이 서 있지 않게)
            if (gl.domElement.width === w && gl.domElement.height === h && cam.position.distanceTo(at) < 0.001) break;
          }
          aim();
          if (inside && plain) drawPlain(gl, scene, cam);
          else draw();
          // 찍는 사이에 그래픽 연결이 끊기면 빈 그림이 저장되지 않게
          if (gl.getContext().isContextLost()) throw new Error('그래픽 장치 연결이 끊겼습니다.');

          const out = document.createElement('canvas');
          out.width = shot.width;
          out.height = shot.height;
          const ctx = out.getContext('2d');
          const keep = () => {
            if (!ctx) return;
            ctx.clearRect(0, 0, shot.width, shot.height);
            ctx.imageSmoothingQuality = 'high';
            // 그린 직후 같은 자리에서 바로 옮겨 담음
            ctx.drawImage(gl.domElement, 0, 0, shot.width, shot.height);
          };
          keep();
          if (inside) {
            const first = darkness(out);
            if (suspicious(first)) {
              // 거의 검은 그림: 기본 렌더로 한 번만 다시 그려 보고, 훨씬 밝게 나오면 그것으로 바꿈. 불 끈 밤이면 다시 그려도 어두우므로 처음 것을 그대로 씀
              gl.resetState();
              requestShadowUpdate();
              await nextFrames(2);
              aim();
              drawPlain(gl, scene, cam);
              if (gl.getContext().isContextLost()) throw new Error('그래픽 장치 연결이 끊겼습니다.');
              if (broken(first, darkness(gl.domElement))) keep();
            }
          }
          results.push(out);
        }
      } finally {
        useLookStore.setState({ shot: null, marks: true, plain: false });
        // 찍는 동안 화면 크기가 바뀌었으면 지금 크기로
        const { width, height } = get().size;
        const resized = width !== saved.size.x || height !== saved.size.y;
        resize(width, height, saved.pixelRatio);
        cam.up.copy(saved.up);
        cam.fov = saved.fov;
        cam.near = saved.near;
        cam.far = saved.far;
        cam.aspect = resized ? width / height : saved.aspect;
        cam.view = saved.view;
        cam.rotation.order = saved.order;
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
        draw();
      }
      return results;
    });

    registerLiveView({ scene, camera: cam });
    return () => {
      registerViewCapturer(null);
      registerLiveView(null);
    };
  }, [gl, scene, camera, controls, get]);

  return null;
}

/** 고화질 실내뷰의 후처리가 켜질 때까지 대기 (표준 화질이거나 후처리를 쓸 수 없으면 바로 끝남) */
async function effectsReady() {
  await nextFrames(1);
  for (let i = 0; i < EFFECT_FRAMES && useLookStore.getState().fxPending && !useLookStore.getState().fx; i++) await nextFrames(1);
}
