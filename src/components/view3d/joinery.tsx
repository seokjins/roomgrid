import type { Material } from 'three';
import { metalMat } from './materials';
import { RBox } from './parts';

/**
 * 가구들이 함께 쓰는 짜맞춤 부재: 안으로 들어간 걸레받이와 문 사이의 틈. (수납장과 하부장의 앞판은 cabinetry, 다리와 보강틀은 legs)
 * 모두 실제 치수(m)라 가구가 커져도 틈과 손잡이는 그대로다.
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

/** 손잡이·노브의 황동 */
export const brass = () => metalMat('#b08d57');
