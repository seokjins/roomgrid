import type { BufferGeometry } from 'three';
import type { V3 } from './parts';
import { quadGeometry } from './quads';

/**
 * 단면을 벽을 따라 밀어 만드는 몰딩 (단위 m, 벽 로컬: +x 벽을 따라, +y 위, +z 방 안쪽).
 * UV 는 벽지와 같은 미터 단위라 벽 재질을 그대로 입힐 수 있다.
 */

/** 단면의 한 점: 벽에서 나온 거리 z, 높이 y */
type Point = readonly [z: number, y: number];

function meterUv(g: BufferGeometry): BufferGeometry {
  const { position, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i), position.getY(i));
  return g;
}

/** 곧은 몰딩(걸레받이·허리선). profile 은 벽에 닿은 윗점에서 앞을 지나 아랫점까지 */
export function strip(u0: number, u1: number, profile: readonly Point[]): BufferGeometry {
  const quads: [V3, V3, V3, V3][] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [z0, y0] = profile[i];
    const [z1, y1] = profile[i + 1];
    quads.push([[u0, y1, z1], [u1, y1, z1], [u1, y0, z0], [u0, y0, z0]]);
    // 문 앞에서 끊긴 자리의 마구리
    quads.push([[u0, y1, 0], [u0, y1, z1], [u0, y0, z0], [u0, y0, 0]]);
    quads.push([[u1, y1, z1], [u1, y1, 0], [u1, y0, 0], [u1, y0, z0]]);
  }
  // 윗면처럼 넓이가 없는 마구리 조각은 뺌
  return meterUv(quadGeometry(quads.filter((q) => area(q) > 1e-10)));
}

/** 네 모서리를 45도로 맞댄 사각 몰딩. profile 의 첫 값은 바깥 테두리에서 안쪽으로 들어온 거리, 둘째 값은 튀어나온 높이 */
export function ring(a0: number, a1: number, b0: number, b1: number, profile: readonly (readonly [inset: number, z: number])[], base = 0): BufferGeometry {
  const corner = (k: number, [o, z]: readonly [number, number]): V3 => [k === 0 || k === 3 ? a0 + o : a1 - o, k < 2 ? b0 + o : b1 - o, base + z];
  const quads: [V3, V3, V3, V3][] = [];
  for (let k = 0; k < 4; k++) {
    const next = (k + 1) % 4;
    for (let i = 0; i < profile.length - 1; i++) quads.push([corner(k, profile[i]), corner(next, profile[i]), corner(next, profile[i + 1]), corner(k, profile[i + 1])]);
  }
  return meterUv(quadGeometry(quads));
}

function area([a, b, c, d]: [V3, V3, V3, V3]) {
  const cross = (p: V3, q: V3, r: V3) => {
    const [x1, y1, z1] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const [x2, y2, z2] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    return Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2);
  };
  return cross(a, b, c) + cross(a, c, d);
}
