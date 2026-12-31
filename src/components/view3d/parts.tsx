import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Vector3, type Group, type Material } from 'three';
import { useSharedGeometry } from './geometryPool';
import { requestShadowUpdate } from './shadowUpdate';
import { roundedBoxGeometry } from './soft';

export type V3 = [number, number, number];

/**
 * 접지 그림자(ContactShadows)·클릭 판정에서 빼는 레이어.
 * 메인 카메라는 이 레이어도 함께 보도록 Scene3D 에서 켠다.
 */
export const DECOR_LAYER = 1;

/**
 * 클릭 판정 전용 레이어: 화면·그림자에는 그려지지 않고 레이캐스터만 보는 히트 박스용.
 * (잘린 앞쪽 벽의 문·창문도 클릭/탭으로 선택할 수 있게)
 */
export const PICK_LAYER = 2;

interface RBoxProps {
  args: V3;
  radius?: number;
  material: Material;
  position?: V3;
  rotation?: V3;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/** 모서리가 둥근 상자 (반지름은 가장 짧은 변에 맞춰 자동 제한) */
export function RBox({ args: [w, h, d], radius = 0.02, material, position, rotation, castShadow = true, receiveShadow = true }: RBoxProps) {
  const r = Math.max(0.0008, Math.min(radius, Math.min(w, h, d) / 2 - 0.0005));
  const geo = useSharedGeometry(`box|${w}|${h}|${d}|${r}`, () => roundedBoxGeometry(w, h, d, r));
  return <mesh geometry={geo} material={material} position={position} rotation={rotation} castShadow={castShadow} receiveShadow={receiveShadow} />;
}

/** 하위 메시를 모두 장식 레이어로 옮김 (접지 그림자·클릭 대상에서 제외) */
export function DecorLayer({ children }: { children: ReactNode }) {
  const ref = useRef<Group>(null);
  useLayoutEffect(() => {
    ref.current?.traverse((o) => o.layers.set(DECOR_LAYER));
  });
  return <group ref={ref}>{children}</group>;
}

const _cam = new Vector3();
const _origin = new Vector3();

/** 카메라가 벽 안쪽(방 쪽)에 있는지: 벽 로컬 +z = 방 안쪽 */
export function cameraInside(camera: { position: Vector3 }, position: readonly [number, number, number], normal: Vector3) {
  _origin.set(position[0], position[1], position[2]);
  return _cam.copy(camera.position).sub(_origin).dot(normal) > 0;
}

/**
 * 벽에 붙은 요소(창틀·문틀·걸레받이·액자) 묶음.
 * 카메라가 벽 바깥쪽에 있어 벽이 잘려 보이지 않을 때는 함께 숨겨 허공에 떠 보이지 않게 한다.
 * invert: 반대로 벽이 잘려 있을 때만 보임 (잘린 벽의 문·창 위치 가이드용).
 * 로컬 +z = 방 안쪽.
 */
export function WallSide({
  position,
  rotationY,
  invert = false,
  always = false,
  children,
}: {
  position: readonly [number, number, number];
  rotationY: number;
  invert?: boolean;
  /** 벽 뒤에서 봐도 숨기지 않음 */
  always?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<Group>(null);
  const normal = useRef(new Vector3(Math.sin(rotationY), 0, Math.cos(rotationY)));
  normal.current.set(Math.sin(rotationY), 0, Math.cos(rotationY));

  useFrame(({ camera }) => {
    const g = ref.current;
    if (!g) return;
    const visible = always ? !invert : cameraInside(camera, position, normal.current) !== invert;
    if (g.visible === visible) return;
    g.visible = visible;
    // 창틀 선반·몰딩이 드리우는 그림자도 함께 갱신
    requestShadowUpdate();
  });

  return (
    <group ref={ref} position={[...position]} rotation={[0, rotationY, 0]}>
      {children}
    </group>
  );
}
