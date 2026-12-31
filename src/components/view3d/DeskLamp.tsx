import { useEffect, useMemo } from 'react';
import { Color, DoubleSide, MeshStandardMaterial } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { deskLampLevel } from '../../lib/ceiling';
import { isBarLamp } from '../../lib/tabletop';
import { createTexture, lampShadeTexture } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import type { LightTone } from '../../types/layout';
import { useDaylight } from './daylight';
import { LIGHT_TONE } from './lampColor';
import { metalMat } from './materials';
import { RBox } from './parts';
import { Rod, Turned } from './pieces';

interface Props {
  w: number;
  d: number;
  h: number;
  tint?: string;
  isOn?: boolean;
  lightTone?: LightTone;
}

/** 켜고 끌 때 혼자 밝아지는 재질. 꺼지면 발광이 0 이라 갓과 전구가 평범한 천과 유리로 보임 */
function useGlow(isOn: boolean, tone: LightTone, power: { cloth: number; bulb: number }) {
  const own = useMemo(() => {
    const map = createTexture(lampShadeTexture());
    return {
      map,
      cloth: new MeshStandardMaterial({ color: FURNITURE_CATALOG.deskLamp.accent, emissiveMap: map, roughness: 0.95, side: DoubleSide, userData: { trace: 'shade' satisfies TraceTag } }),
      bulb: new MeshStandardMaterial({ color: '#f4f1ea', userData: { trace: 'bulb' satisfies TraceTag } }),
    };
  }, []);
  useEffect(() => () => Object.values(own).forEach((o) => o.dispose()), [own]);
  const { cloth, bulb } = power;
  useDaylight(
    ({ hour }) => {
      const level = isOn ? deskLampLevel(hour) : 0;
      const color = new Color(LIGHT_TONE[tone]);
      own.cloth.emissive.copy(color);
      own.bulb.emissive.copy(color);
      own.cloth.emissiveIntensity = cloth * level;
      own.bulb.emissiveIntensity = bulb * level;
    },
    [own, isOn, tone, cloth, bulb],
  );
  return own;
}

/** 무드등형: 원형 받침 + 가는 기둥 + 위로 좁아지는 패브릭 갓 + 갓 안의 전구 */
function MoodLamp({ w, h, tint, isOn = true, lightTone = 'warm' }: Props) {
  const glow = useGlow(isOn, lightTone, { cloth: 1.35, bulb: 4 });
  const metal = metalMat(tint ?? FURNITURE_CATALOG.deskLamp.color);
  const r = w * 0.34;
  const [top, bottom, tall] = [w * 0.36, w * 0.49, h * 0.46];
  const y = h - tall / 2 - 0.006;
  return (
    <>
      <Turned profile={[[0, 0], [r, 0], [r + 0.001, 0.004], [r - 0.003, 0.011], [r * 0.4, 0.017], [0.009, 0.026], [0, 0.026]]} material={metal} />
      <Rod from={[0, 0.02, 0]} to={[0, h - 0.004, 0]} r={0.0055} material={metal} />
      <Turned profile={[[0, y - 0.052], [0.013, y - 0.052], [0.015, y - 0.026], [0, y - 0.024]]} seg={20} material={metal} />
      <mesh position={[0, y, 0]} material={glow.bulb}>
        <sphereGeometry args={[0.027, 18, 12]} />
      </mesh>
      <mesh position={[0, y, 0]} material={glow.cloth} castShadow>
        <cylinderGeometry args={[top, bottom, tall, 44, 1, true]} />
      </mesh>
      {/* 갓 위·아래 테두리 + 갓을 잡는 살 */}
      {[
        [y + tall / 2, top],
        [y - tall / 2, bottom],
      ].map(([at, radius]) => (
        <mesh key={at} position={[0, at, 0]} rotation={[Math.PI / 2, 0, 0]} material={metal}>
          <torusGeometry args={[radius, 0.0021, 6, 44]} />
        </mesh>
      ))}
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return <Rod key={i} from={[0, h - 0.008, 0]} to={[Math.cos(a) * top, h - 0.008, Math.sin(a) * top]} r={0.0016} seg={6} material={metal} />;
      })}
    </>
  );
}

/** LED 관절 스탠드의 헤드 (바닥 중심 원점, m). 불빛 자리도 여기서 정함 */
export const barHead = (d: number, h: number) => ({ y: h - 0.014, z: d / 2 - 0.028 });

/** LED 관절형: 원형 받침 + 두 번 꺾인 가는 암 + 아래면이 빛나는 가로로 긴 헤드 */
function BarLamp({ w, d, h, tint, isOn = true, lightTone = 'warm' }: Props) {
  const glow = useGlow(isOn, lightTone, { cloth: 0, bulb: 3.4 });
  const metal = metalMat(tint ?? '#3a3f46');
  const base = -d / 2 + 0.085;
  const elbow: [number, number, number] = [0, h * 0.56, -d / 2 + 0.022];
  const head = barHead(d, h);
  return (
    <>
      <group position={[0, 0, base]}>
        <Turned profile={[[0, 0], [0.073, 0], [0.075, 0.003], [0.074, 0.013], [0.069, 0.017], [0, 0.017]]} material={metal} />
        <Turned profile={[[0, 0.016], [0.014, 0.016], [0.014, 0.034], [0.01, 0.038], [0, 0.038]]} seg={20} material={metal} />
      </group>
      <Rod from={[0, 0.03, base]} to={elbow} r={0.0065} material={metal} />
      <Rod from={elbow} to={[0, head.y + 0.002, head.z]} r={0.0055} material={metal} />
      {/* 관절 */}
      <Rod from={[-0.013, elbow[1], elbow[2]]} to={[0.013, elbow[1], elbow[2]]} r={0.012} seg={20} material={metal} />
      <Rod from={[-0.012, head.y + 0.002, head.z]} to={[0.012, head.y + 0.002, head.z]} r={0.0105} seg={20} material={metal} />
      {/* 헤드: 얇은 금속 케이스와, 옆에서도 켜진 줄이 보이게 조금 내려온 확산판 */}
      <RBox args={[w, 0.01, 0.05]} radius={0.004} position={[0, head.y - 0.002, head.z]} material={metal} />
      <mesh position={[0, head.y - 0.0105, head.z]} material={glow.bulb}>
        <boxGeometry args={[w - 0.008, 0.009, 0.044]} />
      </mesh>
    </>
  );
}

/** 책상 스탠드. 둘레를 비추는 불빛은 SceneLighting 이 개수를 정해 놓고 켬 */
export const DeskLamp = (p: Props) => (isBarLamp(p) ? <BarLamp {...p} /> : <MoodLamp {...p} />);
