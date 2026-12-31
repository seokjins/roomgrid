import { useEffect, useMemo } from 'react';
import { Color, DoubleSide, MeshStandardMaterial, type Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { deskLampLevel } from '../../lib/ceiling';
import { isBarLamp } from '../../lib/tabletop';
import { createTexture, lampShadeTexture } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import type { LightTone } from '../../types/layout';
import { useDaylight } from './daylight';
import { LIGHT_TONE } from './lampColor';
import { LampShade } from './LampShade';
import { metalMat } from './materials';
import type { V3 } from './parts';
import { Ball, Cyl, Hoop, Rod, Slab, Turned, WIDE } from './pieces';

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

/** 무드등형: 두 단으로 깎은 받침 + 가는 기둥 + 주름 잡힌 패브릭 갓 + 갓 안의 전구 + 당김 줄 */
function MoodLamp({ w, h, tint, isOn = true, lightTone = 'warm' }: Props) {
  const glow = useGlow(isOn, lightTone, { cloth: 1.35, bulb: 4 });
  const metal = metalMat(tint ?? FURNITURE_CATALOG.deskLamp.color);
  const r = w * 0.34;
  const [top, bottom, tall] = [w * 0.355, w * 0.485, h * 0.46];
  const crown = h - 0.013;
  const y = crown - tall / 2;
  const socket = y - 0.052;
  return (
    <>
      <Turned profile={[[0, 0], [r, 0], [r + 0.0015, 0.003], [r, 0.0075], [r * 0.8, 0.0105], [r * 0.76, 0.0155], [r * 0.34, 0.0205], [0.0095, 0.031], [0, 0.031]]} material={metal} />
      <Rod from={[0, 0.02, 0]} to={[0, crown, 0]} r={0.0052} seg={14} material={metal} />
      {/* 기둥 중간의 마디 + 전구 소켓 */}
      <Turned seg={18} profile={[[0, -0.006], [0.0058, -0.006], [0.0092, -0.002], [0.0092, 0.002], [0.0058, 0.006], [0, 0.006]]} position={[0, 0.034 + (socket - 0.034) * 0.36, 0]} material={metal} />
      <Turned profile={[[0, socket], [0.0115, socket], [0.015, socket + 0.004], [0.015, socket + 0.024], [0.012, socket + 0.028], [0, socket + 0.028]]} seg={20} material={metal} />
      <Ball r={0.027} seg={20} position={[0, y, 0]} material={glow.bulb} castShadow={false} />
      <LampShade top={top} bottom={bottom} height={tall} pleated position={[0, y, 0]} material={glow.cloth} />
      {/* 갓 위·아래 테두리 + 갓을 잡는 살 + 꼭대기 장식 */}
      {[
        [crown, top],
        [crown - tall, bottom],
      ].map(([at, radius]) => (
        <Hoop key={at} r={radius} tube={0.002} seg={WIDE} position={[0, at, 0]} rotation={[Math.PI / 2, 0, 0]} material={metal} castShadow={false} />
      ))}
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return <Rod key={i} from={[0, crown - 0.002, 0]} to={[Math.cos(a) * top, crown - 0.002, Math.sin(a) * top]} r={0.0016} seg={6} material={metal} />;
      })}
      <Turned seg={16} profile={[[0, 0], [0.0065, 0], [0.0045, 0.003], [0.0062, 0.0075], [0.0045, 0.0118], [0, 0.013]]} position={[0, crown, 0]} material={metal} />
      {/* 당김 줄과 구슬 */}
      <Rod from={[0.013, socket + 0.006, 0.006]} to={[0.0155, crown - tall - 0.034, 0.008]} r={0.0009} seg={6} material={metal} />
      <Ball r={0.0042} seg={12} position={[0.0156, crown - tall - 0.037, 0.008]} material={metal} />
    </>
  );
}

/** LED 관절 스탠드의 헤드 (바닥 중심 원점, m). 불빛 자리도 여기서 정함 */
export const barHead = (d: number, h: number) => ({ y: h - 0.014, z: d / 2 - 0.028 });

/** 관절: 가로로 누운 원판 + 양옆에 드러난 황동 축 */
function Joint({ at, r, material }: { at: V3; r: number; material: Material }) {
  const t = r * 0.95;
  return (
    <group position={at} rotation={[0, 0, Math.PI / 2]}>
      <Turned seg={20} profile={[[0, -t], [r * 0.86, -t], [r, -t * 0.8], [r, t * 0.8], [r * 0.86, t], [0, t]]} material={material} />
      <Cyl r={r * 0.42} h={t * 2 + 0.003} seg={14} material={metalMat('#c2a268')} castShadow={false} />
    </group>
  );
}

/** LED 관절형: 원형 받침 + 두 줄 암이 두 번 꺾이는 관절 + 아래면이 빛나는 둥근 끝의 헤드 */
function BarLamp({ w, d, h, tint, isOn = true, lightTone = 'warm' }: Props) {
  const glow = useGlow(isOn, lightTone, { cloth: 0, bulb: 3.4 });
  const metal = metalMat(tint ?? '#3a3f46');
  const base = -d / 2 + 0.085;
  const foot: V3 = [0, 0.036, base];
  const elbow: V3 = [0, h * 0.56, -d / 2 + 0.022];
  const head = barHead(d, h);
  const neck: V3 = [0, head.y + 0.002, head.z];
  const twin = 0.0062;
  return (
    <>
      <group position={[0, 0, base]}>
        <Turned profile={[[0, 0], [0.071, 0], [0.071, 0.003], [0.075, 0.004], [0.0755, 0.0085], [0.073, 0.0145], [0.067, 0.017], [0, 0.0175]]} material={metal} />
        <Turned profile={[[0, 0.016], [0.0165, 0.016], [0.015, 0.024], [0.0095, 0.03], [0, 0.03]]} seg={20} material={metal} />
        {/* 받침 앞쪽의 터치 단추 */}
        <Hoop r={0.0095} tube={0.0011} seg={20} round={4} position={[0, 0.0176, 0.043]} rotation={[Math.PI / 2, 0, 0]} material={metalMat('#c2a268')} castShadow={false} />
      </group>
      {[-1, 1].map((s) => (
        <Rod key={s} from={[s * twin, foot[1], foot[2]]} to={[s * twin, elbow[1], elbow[2]]} r={0.0036} seg={10} material={metal} />
      ))}
      <Rod from={elbow} to={neck} r={0.0052} r2={0.0044} seg={12} material={metal} />
      <Joint at={foot} r={0.0115} material={metal} />
      <Joint at={elbow} r={0.0128} material={metal} />
      <Joint at={neck} r={0.0098} material={metal} />
      {/* 헤드: 끝이 둥근 얇은 금속 케이스와, 옆에서도 켜진 줄이 보이게 조금 내려온 확산판 */}
      <Slab size={[w, 0.05, 0.01]} corner={0.021} position={[0, head.y - 0.002, head.z]} material={metal} />
      <Slab size={[w - 0.008, 0.043, 0.009]} corner={0.018} position={[0, head.y - 0.0105, head.z]} material={glow.bulb} castShadow={false} receiveShadow={false} />
    </>
  );
}

/** 책상 스탠드. 둘레를 비추는 불빛은 SceneLighting 이 개수를 정해 놓고 켬 */
export const DeskLamp = (p: Props) => (isBarLamp(p) ? <BarLamp {...p} /> : <MoodLamp {...p} />);
