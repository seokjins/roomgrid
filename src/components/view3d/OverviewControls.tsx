import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import { perspectivePose } from '../../lib/viewPoses';
import type { Room } from '../../types/layout';
import { releaseInside } from './insideCamera';

export type OverviewMode = 'persp' | 'top' | 'corner';

export const OVERVIEWS: Record<OverviewMode, { label: string; position: [number, number, number]; target: [number, number, number] }> = {
  persp: { label: '투시', position: [0.6, 4.2, 5.4], target: [0, 0.6, 0] },
  top: { label: '탑뷰', position: [0, 7.5, 0.01], target: [0, 0, 0] },
  corner: { label: '코너', position: [4.6, 3.4, -3.8], target: [0, 0.6, 0] },
};

type ControlsLike = { target: Vector3; update: () => void };

/** 실내뷰에 들어가기 직전의 전체뷰 시점. 돌아오면 그대로 이어서 봄 */
export interface OverviewMemory {
  key: string;
  position: Vector3;
  target: Vector3;
}

/** 기본 시점은 360×320 방 기준. 방 크기에 비례해 카메라 거리를 늘리고 줄임 */
const viewFit = (width: number, depth: number) => Math.max(0.8, Math.hypot(width, depth) / Math.hypot(360, 320));

interface Props {
  mode: OverviewMode;
  /** 같은 시점 버튼을 다시 눌러도 움직이도록 올리는 값 */
  nonce: number;
  /** 방 크기 (cm) */
  width: number;
  depth: number;
  memory: MutableRefObject<OverviewMemory | null>;
}

const aspectOf = (size: { width: number; height: number }) => size.width / Math.max(1, size.height);

/** 쇼룸 전체뷰: 휴대폰 세로 화면에서도 방 전체가 들어오도록 화면 비율에 맞춰 시작하고, 자유롭게 돌려 봄 */
export function ShowroomOrbit({ room }: { room: Room }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null;
  const aspect = useThree((s) => aspectOf(s.size));

  const get = useThree((s) => s.get);

  useLayoutEffect(() => releaseInside(camera, aspectOf(get().size)), [camera, get]);
  useEffect(() => {
    const pose = perspectivePose(room, aspect);
    camera.position.set(...pose.position);
    camera.lookAt(...pose.target);
    controls?.target.set(...pose.target);
    controls?.update();
  }, [camera, controls, room, aspect]);

  return <OrbitControls makeDefault enableDamping dampingFactor={0.1} minDistance={2} maxDistance={20} maxPolarAngle={Math.PI / 2.05} />;
}

/** 전체뷰 시점: 방을 모형처럼 돌려 봄. 시점 버튼을 누르거나 방 크기가 바뀌면 카메라와 타깃을 옮김 */
export function OverviewControls({ mode, nonce, width, depth, memory }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null;
  const get = useThree((s) => s.get);
  const key = [mode, nonce, width, depth].join();
  const latest = useRef({ key, controls });
  latest.current = { key, controls };

  useLayoutEffect(() => {
    releaseInside(camera, aspectOf(get().size));
    return () => {
      const { key: at, controls: c } = latest.current;
      if (c) memory.current = { key: at, position: camera.position.clone(), target: c.target.clone() };
    };
  }, [camera, memory, get]);

  useEffect(() => {
    const v = OVERVIEWS[mode];
    const k = viewFit(width, depth);
    const back = memory.current?.key === key ? memory.current : null;
    if (back) camera.position.copy(back.position);
    else camera.position.set(v.position[0] * k, v.position[1] * k, v.position[2] * k);
    const target = back?.target ?? new Vector3(...v.target);
    if (controls) {
      controls.target.copy(target);
      controls.update();
      memory.current = null;
    } else {
      camera.lookAt(target);
    }
  }, [key, mode, camera, controls, width, depth, memory]);

  return (
    <OrbitControls
      makeDefault
      target={OVERVIEWS.persp.target}
      enableDamping
      dampingFactor={0.1}
      minDistance={2}
      maxDistance={16}
      maxPolarAngle={Math.PI / 2.05}
    />
  );
}
