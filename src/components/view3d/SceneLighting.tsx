import { useMemo } from 'react';
import { DoubleSide } from 'three';
import { getLight } from '../../data/interiorCatalog';
import { computeSun } from '../../lib/sun';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Room } from '../../types/layout';
import { M, toWorld } from './coords';

const SUN_DISTANCE = 10;

/** 스탠드: 협탁 위(없으면 책상 모서리)에 놓인 작은 조명 */
function StandLamp({ host, room, color, on }: { host: Furniture; room: Room; color: string; on: boolean }) {
  const [x, z] = toWorld(host.x, host.y, room);
  const rotY = (-host.rotation * Math.PI) / 180;
  const onDesk = host.type === 'desk';
  // 가구 로컬 좌표에서 스탠드 위치 (책상이면 안쪽 모서리)
  const lx = onDesk ? M(host.w) / 2 - 0.15 : 0;
  const lz = onDesk ? -M(host.d) / 2 + 0.15 : 0;
  const top = M(host.h);

  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <group position={[lx, top, lz]}>
        <mesh position={[0, 0.01, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.08, 0.02, 24]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
        <mesh position={[0, 0.16, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.28, 8]} />
          <meshStandardMaterial color="#475569" />
        </mesh>
        <mesh position={[0, 0.33, 0]}>
          <cylinderGeometry args={[0.08, 0.12, 0.15, 24, 1, true]} />
          <meshStandardMaterial
            color="#fdf6e3"
            emissive={color}
            emissiveIntensity={on ? 1.6 : 0}
            side={DoubleSide}
            transparent
            opacity={0.95}
          />
        </mesh>
        <pointLight position={[0, 0.3, 0]} color={color} intensity={on ? 2.6 : 0} distance={4} decay={2} />
      </group>
    </group>
  );
}

/**
 * 태양광(DirectionalLight)·하늘광·실내 조명.
 * 방위·시간에 따라 태양 각도와 색이 바뀌고, 19시 이후에는 실내등·스탠드가 자동으로 켜진다.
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
  const lampHost = furniture.find((f) => f.type === 'nightstand') ?? furniture.find((f) => f.type === 'desk');
  const H = M(room.wallHeight);
  const sunPos = sun.direction.map((v) => v * SUN_DISTANCE) as [number, number, number];

  return (
    <>
      <color attach="background" args={[sun.background]} />
      <hemisphereLight color={sun.sky} groundColor={sun.ground} intensity={sun.hemiIntensity} />

      <directionalLight
        castShadow
        position={sunPos}
        color={sun.sunColor}
        intensity={sun.sunIntensity}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={1}
        shadow-camera-far={25}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />

      {/* 천장등: 낮에는 은은한 보조광, 19시 이후 자동 점등 */}
      <pointLight position={[0, H - 0.15, 0]} color={light.color} intensity={night ? 9 : 2.2} decay={2} />
      <ambientLight color={light.color} intensity={night ? 0.35 : 0.08} />
      {/* 천장등 갓: 아래를 향한 단면 원판이라 위(탑뷰·투시)에서는 가리지 않음 */}
      <mesh position={[0, H - 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.24, 32]} />
        <meshStandardMaterial color="#ffffff" emissive={light.color} emissiveIntensity={night ? 2 : 0.6} />
      </mesh>

      {lampHost && <StandLamp host={lampHost} room={room} color={light.color} on={lampOn} />}
    </>
  );
}
