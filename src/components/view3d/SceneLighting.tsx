import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { DoubleSide, PMREMGenerator, type DirectionalLight } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getLight } from '../../data/interiorCatalog';
import { computeSun } from '../../lib/sun';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Room } from '../../types/layout';
import { M, toWorld } from './coords';
import { metalMat } from './materials';
import { DecorLayer, RBox } from './parts';

const SUN_DISTANCE = 10;
/** 스탠드·데스크 조명: 아늑한 전구색 3000K */
const LAMP_COLOR = '#ffb56b';

/** 가구 위 로컬 좌표에 붙는 그룹 */
function OnFurniture({ host, room, local, children }: { host: Furniture; room: Room; local: [number, number, number]; children: ReactNode }) {
  const [x, z] = toWorld(host.x, host.y, room);
  const rotY = (-host.rotation * Math.PI) / 180;
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <group position={local}>{children}</group>
    </group>
  );
}

/** 침대 옆 스탠드: 황동 받침 + 패브릭 드럼 갓(발광) */
function StandLamp({ on }: { on: boolean }) {
  return (
    <>
      <mesh position={[0, 0.008, 0]} material={metalMat('#b08d57')} castShadow receiveShadow>
        <cylinderGeometry args={[0.065, 0.072, 0.016, 32]} />
      </mesh>
      <mesh position={[0, 0.15, 0]} material={metalMat('#b08d57')} castShadow>
        <cylinderGeometry args={[0.006, 0.006, 0.28, 10]} />
      </mesh>
      <mesh position={[0, 0.27, 0]}>
        <sphereGeometry args={[0.028, 16, 12]} />
        <meshStandardMaterial color="#fff6e8" emissive={LAMP_COLOR} emissiveIntensity={on ? 3 : 0} toneMapped={!on} />
      </mesh>
      <mesh position={[0, 0.32, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.115, 0.16, 40, 1, true]} />
        <meshStandardMaterial color="#f3e9d8" emissive={LAMP_COLOR} emissiveIntensity={on ? 0.85 : 0} roughness={0.85} side={DoubleSide} />
      </mesh>
      <pointLight position={[0, 0.29, 0]} color={LAMP_COLOR} intensity={on ? 2.4 : 0} distance={5} decay={2} />
    </>
  );
}

/** 데스크 조명: 꺾인 금속 암 + 아래를 비추는 갓 */
function DeskLamp({ on }: { on: boolean }) {
  const arm = metalMat('#2f343b');
  return (
    <>
      <mesh position={[0, 0.01, 0]} material={arm} castShadow receiveShadow>
        <cylinderGeometry args={[0.06, 0.065, 0.02, 28]} />
      </mesh>
      <RBox args={[0.016, 0.34, 0.016]} radius={0.006} position={[0.03, 0.18, 0.02]} rotation={[0.12, 0, -0.18]} material={arm} />
      <RBox args={[0.016, 0.24, 0.016]} radius={0.006} position={[0.12, 0.38, 0.06]} rotation={[0.35, 0, -1.05]} material={arm} />
      <group position={[0.2, 0.37, 0.1]} rotation={[0.25, 0, -0.35]}>
        <mesh position={[0, -0.02, 0]} castShadow>
          <cylinderGeometry args={[0.025, 0.065, 0.09, 28, 1, true]} />
          <meshStandardMaterial color="#2f343b" metalness={0.6} roughness={0.35} side={DoubleSide} />
        </mesh>
        <mesh position={[0, -0.055, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.058, 28]} />
          <meshStandardMaterial color="#fff6e8" emissive={LAMP_COLOR} emissiveIntensity={on ? 2.4 : 0} toneMapped={!on} />
        </mesh>
        <pointLight position={[0, -0.09, 0]} color={LAMP_COLOR} intensity={on ? 1.6 : 0} distance={3} decay={2} />
      </group>
    </>
  );
}

/** 금속·유리 반사용 주변광(IBL): 외부 HDR 없이 Three.js 내장 RoomEnvironment 로 생성 */
function useRoomEnvironment(intensity: number) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const envMap = useMemo(() => {
    const pmrem = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const tex = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    return tex;
  }, [gl]);

  useEffect(() => {
    scene.environment = envMap;
    return () => {
      scene.environment = null;
      envMap.dispose();
    };
  }, [scene, envMap]);

  useEffect(() => {
    scene.environmentIntensity = intensity;
  }, [scene, intensity]);
}

/**
 * 태양광(DirectionalLight)·하늘 반사광(Hemisphere)·실내 조명.
 * 방위·시간에 따라 태양 각도와 색이 바뀌고, 19시 이후에는 태양이 꺼지고 실내등·스탠드·데스크 조명이 켜진다.
 */
export function SceneLighting() {
  const hour = useLayoutStore((s) => s.hour);
  const facing = useLayoutStore((s) => s.facing);
  const interior = useLayoutStore((s) => s.interior);
  const room = useLayoutStore((s) => s.room);
  const furniture = useLayoutStore((s) => s.furniture);

  const sun = useMemo(() => computeSun(hour, facing), [hour, facing]);
  const light = getLight(interior.lightId);
  const night = sun.isNight;
  const lampOn = interior.lampOn || night;
  const nightstand = furniture.find((f) => f.type === 'nightstand');
  const desk = furniture.find((f) => f.type === 'desk');
  const H = M(room.wallHeight);
  const sunPos = sun.direction.map((v) => v * SUN_DISTANCE) as [number, number, number];
  // 태양 그림자 범위: 방 대각선 + 천장 높이만큼 (작은 방은 섀도맵 해상도를 더 촘촘하게)
  const shadowExtent = Math.max(3, Math.hypot(M(room.width), M(room.depth)) / 2 + H * 0.6);
  const sunRef = useRef<DirectionalLight>(null);
  useEffect(() => {
    // 그림자 카메라 범위는 prop 만 바꾸면 투영 행렬이 갱신되지 않으므로 직접 갱신
    sunRef.current?.shadow.camera.updateProjectionMatrix();
  }, [shadowExtent]);

  useRoomEnvironment(sun.envIntensity);

  return (
    <>
      <hemisphereLight color={sun.sky} groundColor={sun.ground} intensity={sun.hemiIntensity} />
      <ambientLight color={night ? light.color : '#ffffff'} intensity={sun.ambientIntensity + (night ? 0.08 : 0)} />

      {/* 창 방향에서 들어오는 주광 */}
      <directionalLight
        ref={sunRef}
        castShadow
        position={sunPos}
        color={sun.sunColor}
        intensity={sun.sunIntensity}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
        shadow-camera-near={1}
        shadow-camera-far={25}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
        shadow-radius={5}
      />

      {/* 실내 메인 조명(기본 주백색 4000K, 인테리어 서치에서 색온도 변경): 낮에는 은은한 보조광, 19시 이후 점등 */}
      <pointLight position={[0, H - 0.2, 0]} color={light.color} intensity={night ? 7 : 1.2} decay={2} />
      <DecorLayer>
        {/* 천장등 갓: 아래를 향한 단면 원판이라 위(탑뷰·투시)에서는 가리지 않음 */}
        <mesh position={[0, H - 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.24, 40]} />
          <meshStandardMaterial color="#ffffff" emissive={light.color} emissiveIntensity={night ? 2.2 : 0.5} />
        </mesh>
      </DecorLayer>

      {nightstand && (
        <OnFurniture host={nightstand} room={room} local={[-M(nightstand.w) * 0.18, M(nightstand.h), -M(nightstand.d) * 0.12]}>
          <StandLamp on={lampOn} />
        </OnFurniture>
      )}
      {desk && (
        <OnFurniture host={desk} room={room} local={[-M(desk.w) / 2 + 0.12, M(desk.h), -M(desk.d) / 2 + 0.12]}>
          <DeskLamp on={lampOn} />
        </OnFurniture>
      )}
    </>
  );
}
