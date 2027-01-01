import type { Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { deskLampLevel } from '../../lib/ceiling';
import { isBarLamp } from '../../lib/tabletop';
import type { LightTone } from '../../types/layout';
import { spun } from './casing';
import { LIGHT_TONE } from './lampColor';
import { useLampGlow } from './lampGlow';
import { LampShade, opalShade } from './LampShade';
import { Part } from './legs';
import { metalMat, plasticMat } from './materials';
import type { V3 } from './parts';
import { Ball, Cyl, Hoop, Slab, roundedRect } from './pieces';
import { lerp } from './skin';
import { join, loft } from './sweep';

interface Props {
  w: number;
  d: number;
  h: number;
  tint?: string;
  isOn?: boolean;
  lightTone?: LightTone;
}

/** 갓과 확산판이 빛나는 정도. 켜면 한낮에도 켜진 줄 알아보게 방을 비추는 불빛(deskLampLevel)보다 높은 데서 시작함 */
const shown = (isOn: boolean, hour: number) => (isOn ? lerp(0.66, 1, (deskLampLevel(hour) - 0.32) / 0.68) : 0);

/** 손이 닿는 자리(스위치 · 관절의 축)에만 쓰는 황동 */
const brass = () => metalMat('#c2a268');
/** 상판에 닿는 밑바닥의 고무. 받침보다 작아 가는 그늘이 생김 */
const Pad = ({ r, z = 0 }: { r: number; z?: number }) => <Cyl r={r} h={0.0024} seg={20} position={[0, 0.0012, z]} material={plasticMat('#1b1e22', 0.8)} />;

/** 단스탠드형: 모서리를 깎은 묵직한 원판 받침 + 가는 브러시드 기둥 + 이음매 없는 오팔 유리 갓 + 받침 위의 돌림 스위치 */
function MoodLamp({ w, h, tint, isOn = true, lightTone = 'warm' }: Props) {
  const glow = useLampGlow({ shade: 'opal', color: '#f6f2ea', light: LIGHT_TONE[lightTone], power: { shade: 6.4, bulb: 4 }, level: (d) => shown(isOn, d.hour) }, [isOn]);
  const metal = metalMat(tint ?? FURNITURE_CATALOG.deskLamp.color);
  const r = w * 0.34;
  const [wide, tall] = [w * 0.485, h * 0.44];
  const crown = h - 0.0095;
  const y = crown - tall / 2;
  const mouth = y - tall / 2;
  return (
    <>
      <Pad r={r * 0.9} />
      <Part id={`mood-base|${r}`} make={() => spun([[0, 0.002, 0.7], [r * 0.94, 0.002, 0.6], [r * 0.985, 0.0034, 0.2], [r, 0.0062], [r, 0.0118], [r * 0.965, 0.0156], [r * 0.9, 0.0168], [r * 0.24, 0.0184, 0], [0.0125, 0.0192, 0.3], [0.0078, 0.0226, 0.2], [0.0058, 0.031], [0.0049, 0.05]], 24)} material={metal} />
      <Cyl r={0.0047} h={crown - 0.045} seg={14} position={[0, (crown + 0.045) / 2, 0]} material={metal} />
      {/* 갓 밑의 소켓: 기둥이 나팔처럼 벌어지며 전구를 받침 */}
      <Part id="mood-socket" make={() => spun([[0.0048, -0.028, 0.1], [0.0074, -0.02], [0.0128, -0.0125], [0.0146, -0.006], [0.0146, 0.016, 0.2], [0.012, 0.019, 0.4], [0, 0.019, 0.5]], 18)} position={[0, mouth + 0.016, 0]} material={metal} />
      <Ball r={0.026} seg={18} position={[0, y - tall * 0.06, 0]} material={glow.bulb} castShadow={false} />
      <LampShade line={opalShade(wide, tall)} seg={28} position={[0, y, 0]} material={glow.shade} />
      {/* 꼭지쇠 */}
      <Part id={`mood-cap|${wide}`} make={() => spun([[wide * 0.105, 0.0002, 0.4], [wide * 0.105, 0.0016], [wide * 0.085, 0.0026], [0.0042, 0.0032, 0.2], [0.0036, 0.0046, 0.1], [0.0052, 0.0066], [0.0042, 0.0088], [0, 0.0095]], 16)} position={[0, crown, 0]} material={metal} />
      {/* 돌림 스위치 */}
      <Part id="mood-knob" make={() => spun([[0.0086, 0, 0.5], [0.0084, 0.0008, 0.2], [0.0064, 0.0012, 0.4], [0.0064, 0.0074], [0.0056, 0.0082], [0, 0.0084]], 16)} position={[0, 0.0174, r * 0.62]} material={brass()} />
    </>
  );
}

/** LED 관절 스탠드의 헤드 (바닥 중심 원점, m). 불빛 자리도 여기서 정함 */
export const barHead = (d: number, h: number) => ({ y: h - 0.014, z: d / 2 - 0.028 });

/** 관절: 가로로 누운 원통 + 양옆 원판의 동심원 홈 + 드러난 황동 축 */
function Joint({ at, r, t, material }: { at: V3; r: number; t: number; material: Material }) {
  const disc = (s: number) => {
    const line = [[r, 0], [r, t - 0.0012], [r * 0.9, t], [r * 0.72, t], [r * 0.68, t - 0.0011, 0.7], [r * 0.56, t - 0.0011, 0.7], [r * 0.52, t - 0.0002], [0, t - 0.0002]] as const;
    return spun(line, 20).rotateZ(s * (-Math.PI / 2));
  };
  return (
    <group position={at}>
      <Part id={`joint|${r}|${t}`} make={() => join([disc(1), disc(-1)])} material={material} />
      <Cyl r={r * 0.34} h={t * 2 + 0.0022} seg={12} rotation={[0, 0, Math.PI / 2]} material={brass()} />
    </group>
  );
}

/** 두 관절을 잇는 납작한 팔. 단면의 넓은 쪽이 꺾이는 방향을 봄. x = 가운데에서 옆으로 비킨 거리들 */
function Arm({ from, to, wide, deep, x, material }: { from: V3; to: V3; wide: number; deep: readonly [number, number]; x: readonly number[]; material: Material }) {
  const [dy, dz] = [to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(dy, dz);
  return (
    <Part
      id={`arm|${len.toFixed(5)}|${wide}|${deep.join()}|${x.join()}`}
      make={() => join(x.map((at) => loft(deep.map((k, i) => roundedRect(wide, k, 0.0013, 2).map(([a, b]): V3 => [at + a, i * len, b])), { metal: true, crease: 0.72 })))}
      position={from}
      rotation={[Math.atan2(dz, dy), 0, 0]}
      material={material}
    />
  );
}

/** LED 관절형: 모서리를 깎은 원판 받침 + 두 줄 팔과 한 줄 팔이 둥근 관절 셋으로 이어짐 + 아래면이 빛나는 얇은 막대 헤드 */
function BarLamp({ w, d, h, tint, isOn = true, lightTone = 'warm' }: Props) {
  const glow = useLampGlow({ light: LIGHT_TONE[lightTone], power: { shade: 0, bulb: 3.4 }, level: (day) => shown(isOn, day.hour) }, [isOn]);
  const metal = metalMat(tint ?? '#3a3f46');
  const base = -d / 2 + 0.085;
  const foot: V3 = [0, 0.036, base];
  const elbow: V3 = [0, h * 0.56, -d / 2 + 0.022];
  const head = barHead(d, h);
  const neck: V3 = [0, head.y + 0.0016, head.z];
  return (
    <>
      <Pad r={0.068} z={base} />
      <group position={[0, 0, base]}>
        <Part id="bar-base" make={() => spun([[0, 0.002, 0.7], [0.071, 0.002, 0.6], [0.0745, 0.0032, 0.2], [0.0755, 0.0052], [0.0755, 0.0098], [0.0712, 0.0142], [0.066, 0.0152], [0.022, 0.016], [0.0185, 0.0166, 0.3], [0.0165, 0.0186, 0.2], [0.0142, 0.0244], [0.0085, 0.0272, 0.3], [0, 0.0272]], 24)} material={metal} />
        {/* 터치 단추: 가는 황동 고리 안의 오목한 면 */}
        <Part id="bar-touch" make={() => spun([[0.0098, 0, 0.4], [0.0098, 0.0009], [0.0084, 0.0011], [0.0078, 0.0004, 0.5], [0, 0.0001, 0.2]], 18)} position={[0, 0.0156, 0.0435]} material={brass()} />
      </group>
      {/* 관절을 물고 있는 받침의 두 귀 */}
      <Slab upright size={[0.0052, 0.022, 0.016]} corner={0.002} position={[0, 0.0262, base]} material={metal} />
      <Arm from={foot} to={elbow} wide={0.0032} deep={[0.0098, 0.0082]} x={[-0.0066, 0.0066]} material={metal} />
      <Arm from={elbow} to={neck} wide={0.0062} deep={[0.0088, 0.0066]} x={[0]} material={metal} />
      <Joint at={foot} r={0.0118} t={0.0105} material={metal} />
      <Joint at={elbow} r={0.0132} t={0.0105} material={metal} />
      <Joint at={neck} r={0.0088} t={0.0078} material={metal} />
      {/* 헤드: 끝이 둥근 얇은 금속 케이스. 확산판은 옆에서도 켜진 줄이 보이게 조금 내려옴 */}
      <Part
        id={`bar-head|${w}`}
        make={() => {
          const ring = (y: number, k: number) => roundedRect(w - k * 2, 0.05 - k * 2, 0.0245 - k, 6).map(([x, z]): V3 => [x, y, z]);
          return loft([ring(-0.0052, 0.0006), ring(-0.0046, 0), ring(0.0012, 0), ring(0.0038, 0.0016), ring(0.0046, 0.0046)], { metal: true, crease: 0.74, round: false, shade: ([, y]) => lerp(0.24, 0, (y + 0.0052) / 0.006) });
        }}
        position={[0, head.y - 0.0018, head.z]}
        material={metal}
      />
      <Slab size={[w - 0.008, 0.043, 0.0074]} corner={0.0205} position={[0, head.y - 0.0098, head.z]} material={glow.bulb} castShadow={false} receiveShadow={false} />
      <Hoop r={0.0048} tube={0.0007} seg={14} round={4} position={[w * 0.36, head.y + 0.0028, head.z]} rotation={[Math.PI / 2, 0, 0]} material={brass()} />
    </>
  );
}

/** 책상 스탠드. 둘레를 비추는 불빛은 SceneLighting 이 개수를 정해 놓고 켬 */
export const DeskLamp = (p: Props) => (isBarLamp(p) ? <BarLamp {...p} /> : <MoodLamp {...p} />);
