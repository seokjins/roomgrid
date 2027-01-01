import type { Material } from 'three';
import { metalMat, plasticMat, woodMat } from './materials';
import { RBox } from './parts';
import { Cyl, Rod } from './pieces';

/**
 * 가구들이 함께 쓰는 짜맞춤 부재: 안으로 들어간 걸레받이, 끝이 가는 다리, 상판 아래 보강틀. (수납장과 하부장의 앞판은 cabinetry)
 * 모두 실제 치수(m)라 가구가 커져도 틈·손잡이·다리 굵기는 그대로다.
 */

/** 앞판 사이의 틈 (m). 전체뷰에서도 가는 그늘선으로 보이는 만큼 */
export const REVEAL = 0.005;

export const CORNERS: readonly [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** 두 짝씩 마주 보는 문에서 손잡이가 붙는 쪽 (1 = 오른쪽). 홀수의 마지막 짝은 안쪽, 한 짝이면 오른쪽 */
export const gripSide = (i: number, n: number) => (n > 1 && (i % 2 === 1 || i === n - 1) ? -1 : 1);

/** 안으로 들어간 걸레받이: 앞에서 보면 장 아래에 발끝이 들어가는 그늘이 생김 */
export function Plinth({ w, d, h, inset = 0.045, material }: { w: number; d: number; h: number; inset?: number; material: Material }) {
  return <RBox args={[w - 0.014, h + 0.004, d - inset]} radius={0.003} position={[0, h / 2 + 0.002, -inset / 2]} material={material} />;
}

/** 바닥에 닿는 다리 끝의 얇은 보호 캡 */
function Glide({ x, z, r }: { x: number; z: number; r: number }) {
  return <Cyl r={r} r2={r * 0.92} h={0.005} seg={14} position={[x, 0.0025, z]} material={plasticMat('#22262b', 0.8)} />;
}

/** 네 귀의 끝이 가는 원목 다리 + 바닥 캡. splay = 바깥으로 벌어진 폭 */
export function TaperLegs({ x, z, h, r = 0.018, color, splay = 0 }: { x: number; z: number; h: number; r?: number; color: string; splay?: number }) {
  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <group key={`${sx}${sz}`}>
          <Rod from={[sx * (x + splay), 0.004, sz * (z + splay)]} to={[sx * x, h, sz * z]} r={r * 0.6} r2={r} seg={16} material={woodMat(color, true)} />
          <Glide x={sx * (x + splay)} z={sz * (z + splay)} r={r * 0.56} />
        </group>
      ))}
    </>
  );
}

/** 상판 아래를 두르는 얇은 보강틀(에이프런). x·z = 다리 중심까지의 거리, y = 윗변 높이 */
export function Apron({ x, z, y, h = 0.05, t = 0.018, material }: { x: number; z: number; y: number; h?: number; t?: number; material: Material }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <RBox args={[x * 2, h, t]} radius={0.003} position={[0, y - h / 2, s * z]} material={material} />
          <RBox args={[t, h, z * 2]} radius={0.003} position={[s * x, y - h / 2, 0]} material={material} />
        </group>
      ))}
    </>
  );
}

/** 손잡이·노브의 황동 */
export const brass = () => metalMat('#b08d57');
