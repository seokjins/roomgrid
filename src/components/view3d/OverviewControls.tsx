import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import { filledPose, roomReach, type CameraPose } from '../../lib/viewPoses';
import type { Room, Veranda } from '../../types/layout';
import { rangeOverview, releaseInside } from './insideCamera';
import { useLookStore } from './look';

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
  /** 손으로 돌리거나 확대한 시점인지 */
  touched: boolean;
}

/** 기본 시점은 360×320 방 기준. 방 크기에 비례해 카메라 거리를 늘리고 줄임 */
const viewFit = (width: number, depth: number) => Math.max(0.8, Math.hypot(width, depth) / Math.hypot(360, 320));

interface Props {
  mode: OverviewMode;
  /** 같은 시점 버튼을 다시 눌러도 움직이도록 올리는 값 */
  nonce: number;
  room: Room;
  /** 방에 붙은 베란다까지 화면에 들어오게 */
  veranda: Veranda | null;
  phone: boolean;
  memory: MutableRefObject<OverviewMemory | null>;
}

/** 방 밖의 받침 그늘까지 더한 여유 (m) */
const AROUND = 1.6;

/** 방 전체가 한눈에 들어온 거리(fit)에서 이만큼까지 더 물러날 수 있음. 작은 방은 예전과 같은 거리까지 */
const farthest = (fit: number, least: number) => (fit * 1.6 > least ? fit * 1.6 : least);

/** 위아래 버튼 줄이 덮는 높이 (px). 방은 그 사이에 들어옴 */
const BARS = 52;

const aspectOf = (size: { width: number; height: number }) => size.width / Math.max(1, size.height);
/** 카메라에서 바라보는 점까지의 거리 (m) */
const span = ({ position: p, target: t }: Pick<CameraPose, 'position' | 'target'>) => Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]);

/**
 * 전체뷰 시점: 방을 모형처럼 돌려 봄. 시점 버튼을 누르거나 방 크기가 바뀌면 카메라와 타깃을 옮김.
 * 화면 크기가 바뀔 때(창 크기·주소창·선택 편집 바)도 맞추되, 손으로 돌려 놓은 시점은 건드리지 않음.
 */
export function OverviewControls({ mode, nonce, room, veranda, phone, memory }: Props) {
  const { width, depth, wallHeight } = room;
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null;
  const get = useThree((s) => s.get);
  const across = useThree((s) => s.size.width);
  const tall = useThree((s) => s.size.height);
  const key = [mode, nonce, width, depth, wallHeight, ...(veranda ? [veranda.wall, veranda.depth] : [])].join();
  /** 버튼에 가리지 않는 자리에 방 전체가 들어오는 시점 */
  const filled = useMemo(() => {
    if (across < 2 || tall < 2) return null;
    const clear = Math.max(tall - BARS * 2, tall * 0.6);
    const { position: p, target: t } = OVERVIEWS[mode];
    return filledPose({ width, depth, wallHeight }, [p[0] - t[0], p[1] - t[1], p[2] - t[2]], across / clear, clear / tall, phone ? 0.96 : 0.92, veranda);
  }, [mode, width, depth, wallHeight, veranda, across, tall, phone]);
  const reach = useMemo(() => roomReach({ width, depth, wallHeight }, veranda) + AROUND, [width, depth, wallHeight, veranda]);
  useFrame(() => rangeOverview(camera, reach));
  const touched = useRef(false);
  const latest = useRef({ key, controls });
  latest.current = { key, controls };

  useLayoutEffect(() => {
    releaseInside(camera, aspectOf(get().size));
    return () => {
      const { key: at, controls: c } = latest.current;
      if (c) memory.current = { key: at, position: camera.position.clone(), target: c.target.clone(), touched: touched.current };
    };
  }, [camera, memory, get]);

  useEffect(() => {
    const v = OVERVIEWS[mode];
    const k = viewFit(width, depth);
    const kept = memory.current?.key === key ? memory.current : null;
    const back = kept && (!filled || kept.touched) ? kept : null;
    touched.current = back?.touched ?? false;
    if (back) camera.position.copy(back.position);
    else if (filled) camera.position.set(...filled.position);
    else camera.position.set(v.position[0] * k, v.position[1] * k, v.position[2] * k);
    const target = back?.target ?? new Vector3(...(filled ?? v).target);
    if (controls) {
      controls.target.copy(target);
      controls.update();
      memory.current = null;
    } else {
      camera.lookAt(target);
    }
    // 화면 비율이 바뀐 것은 아래에서 따로 다룸
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mode, camera, controls, width, depth, memory]);

  // 4컷을 찍는 사이에 화면 크기가 바뀌면, 다 찍은 뒤에 맞춤
  const shooting = useLookStore((s) => s.shot !== null);
  useEffect(() => {
    if (!filled || !controls || touched.current || shooting) return;
    camera.position.set(...filled.position);
    controls.target.set(...filled.target);
    controls.update();
  }, [filled, controls, camera, shooting]);

  return (
    <OrbitControls
      makeDefault
      target={OVERVIEWS.persp.target}
      enableDamping
      dampingFactor={0.1}
      minDistance={2}
      maxDistance={farthest(filled ? span(filled) : roomReach(room, veranda) * 2.5, 16)}
      onStart={() => {
        touched.current = true;
      }}
      maxPolarAngle={Math.PI / 2.05}
    />
  );
}
