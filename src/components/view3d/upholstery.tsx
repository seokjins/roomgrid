import type { Material } from 'three';
import type { V3 } from './parts';
import { Welt } from './pieces';
import { SoftBox } from './soft';

/** 스툴처럼 작은 좌판에 얹는 파이핑 방석. 치수는 모두 m (소파의 방석·등쿠션은 cushions 의 Pad) */

/** 둥근 모서리의 한가운데(45°)가 상자 면에서 안으로 들어온 거리 (모서리 반지름에 대한 비율). 이 선을 따라 파이핑을 두르면 표면에 꼭 붙음 */
const SEAM = 1 - Math.SQRT1_2;

interface CushionProps {
  /** 가로 · 두께 · 세로. 볼록하게 솟는 puff 를 뺀 크기 */
  args: V3;
  radius?: number;
  puff?: number;
  /** 옆면이 도톰하게 부푸는 폭. 가로·세로는 그대로 */
  plump?: number;
  wrinkle?: number;
  seed?: number;
  position?: V3;
  rotation?: V3;
  material: Material;
  /** 위아래 둘레의 박음질 선 */
  welt: Material;
}

/** 속이 꽉 찬 방석: 둥근 모서리와 볼록한 옆면, 위아래 이음매를 따라 두른 파이핑 */
export function Cushion({ args: [w, t, d], radius = 0.05, puff = 0.018, plump = 0.01, wrinkle, seed, position, rotation, material, welt }: CushionProps) {
  const r = Math.min(radius, t * 0.48);
  const e = r * SEAM;
  const inset = (plump + e) * 2 - 0.003;
  return (
    <group position={position} rotation={rotation}>
      <SoftBox args={[w, t, d]} radius={r} puff={puff} plump={plump} wrinkle={wrinkle} seed={seed} material={material} />
      {[1, -1].map((s) => (
        <Welt key={s} w={w - inset} d={d - inset} r={r * (1 - SEAM)} position={[0, s * (t / 2 - e), 0]} material={welt} />
      ))}
    </group>
  );
}
