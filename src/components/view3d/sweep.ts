import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { V3 } from './parts';
import { Skin, clamp01, type Vert } from './skin';

/**
 * 의자·테이블의 휘어진 부재를 만드는 도구. 단위 m.
 * 단면을 길이 방향으로 조금씩 바꿔 가며 잇기(loft), 다각형의 귀 둥글리기(fillet), 형상에 틈새 그늘 적기(shaded).
 */

export type Pt = [x: number, y: number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const centre = (ring: readonly V3[]): V3 => [0, 1, 2].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length) as V3;

/** 이미 만든 형상의 꼭짓점마다 틈새 그늘(shaderTuning 6번)을 적음 */
export function shaded(g: BufferGeometry, at: (x: number, y: number, z: number) => number): BufferGeometry {
  const { position: p } = g.attributes;
  const shade = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) shade[i] = clamp01(at(p.getX(i), p.getY(i), p.getZ(i)));
  g.setAttribute('shade', new Float32BufferAttribute(shade, 1));
  return g;
}

interface LoftOptions {
  /** 자리마다의 틈새 그늘 */
  shade?: (p: V3) => number;
  /** 이보다 많이 꺾인 곳은 모서리로 남김 (각도의 cos) */
  crease?: number;
  /** 넓은 면이 평평하게 남는 판재면 false */
  round?: boolean;
  /** 막지 않을 끝 (다른 부재 속에 묻히는 쪽) */
  open?: 'start' | 'end' | 'both';
  /** 금속처럼 결이 무늬의 세로로 흐르는 재질이면 true: 무늬 좌표를 [둘레, 길이] 로 */
  metal?: boolean;
}

/**
 * 점의 수가 같은 단면 고리들을 차례로 이은 부재 (의자 발·등판·등받이 기둥). 양 끝은 막음.
 * 무늬 좌표는 [길이, 둘레] 라 나뭇결이 부재를 따라 흐른다. 고리를 도는 방향은 어느 쪽이어도 됨
 */
export function loft(rings: readonly (readonly V3[])[], { shade = () => 0, crease = 0.5, round = true, open, metal = false }: LoftOptions = {}): BufferGeometry {
  const n = rings[0].length;
  const mids = rings.map(centre);
  const last = rings.length - 1;
  let run = 0;
  const along = mids.map((c, j) => (run += j ? Math.hypot(...sub(c, mids[j - 1])) : 0));
  const around = rings.map((ring) => {
    let turn = 0;
    return Array.from({ length: n + 1 }, (_, i) => (turn += i ? Math.hypot(...sub(ring[i % n], ring[i - 1])) : 0));
  });
  // 겉면이 바깥을 보도록 고리가 도는 방향을 읽음
  const j0 = last >> 1;
  const [p, q] = [rings[j0][0], rings[j0][1]];
  const inward = dot(cross(sub(mids[j0 + 1], mids[j0]), sub(q, p)), sub(p, mids[j0])) < 0;
  const body = new Skin().grid(
    n,
    last,
    (i, j): Vert => {
      const at = rings[j][i % n];
      return metal ? [...at, around[j][i], along[j], shade(at)] : [...at, along[j], around[j][i], shade(at)];
    },
    inward,
  );
  const cap = (j: number, flip: boolean) => {
    const ring = rings[j];
    const c = mids[j];
    const far = new Vector3(...sub(ring[0], c)).normalize();
    const side = new Vector3(...sub(ring[Math.round(n / 4)], c));
    side.addScaledVector(far, -side.dot(far)).normalize();
    body.grid(
      n,
      1,
      (i, k): Vert => {
        const at = k ? c : ring[i % n];
        const o = new Vector3(...sub(at, c));
        return [...at, o.dot(far), o.dot(side), shade(at)];
      },
      flip,
    );
  };
  if (open !== 'start' && open !== 'both') cap(0, !inward);
  if (open !== 'end' && open !== 'both') cap(last, inward);
  return body.build(crease, round);
}

/** 다각형의 귀를 둥글게 깎은 외곽. r = 귀의 반지름 (하나로 모두, 또는 귀마다), seg = 귀 하나를 나눈 수. 안으로 꺾인 귀도 됨 */
export function fillet(points: readonly Pt[], r: number | readonly number[], seg = 4): Pt[] {
  const n = points.length;
  const unit = (x: number, y: number): Pt => {
    const len = Math.hypot(x, y) || 1;
    return [x / len, y / len];
  };
  return points.flatMap(([x, y], i): Pt[] => {
    const [a, b] = [points[(i + n - 1) % n], points[(i + 1) % n]];
    const [u, v] = [unit(a[0] - x, a[1] - y), unit(b[0] - x, b[1] - y)];
    const half = Math.acos(Math.min(1, Math.max(-1, u[0] * v[0] + u[1] * v[1]))) / 2;
    const want = typeof r === 'number' ? r : r[i];
    // 거의 곧은 자리와 각지게 둘 귀는 그대로
    if (half > 1.5 || want <= 0) return [[x, y]];
    const reach = Math.min(want / Math.tan(half), Math.hypot(a[0] - x, a[1] - y) * 0.49, Math.hypot(b[0] - x, b[1] - y) * 0.49);
    const radius = reach * Math.tan(half);
    const mid = unit(u[0] + v[0], u[1] + v[1]);
    const c: Pt = [x + (mid[0] * radius) / Math.sin(half), y + (mid[1] * radius) / Math.sin(half)];
    const from = Math.atan2(y + u[1] * reach - c[1], x + u[0] * reach - c[0]);
    let sweep = Math.atan2(y + v[1] * reach - c[1], x + v[0] * reach - c[0]) - from;
    if (sweep > Math.PI) sweep -= Math.PI * 2;
    if (sweep < -Math.PI) sweep += Math.PI * 2;
    return Array.from({ length: seg + 1 }, (_, k) => [c[0] + Math.cos(from + (sweep * k) / seg) * radius, c[1] + Math.sin(from + (sweep * k) / seg) * radius]);
  });
}

/** 타원에 가까운 단면 (반지름 a · b). p 가 클수록 네모에 가까움 (2 = 타원) */
export const oval = (a: number, b: number, n = 12, p = 2): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const k = (Math.abs(c) ** p + Math.abs(s) ** p) ** (-1 / p);
    return [a * c * k, b * s * k];
  });

/** 부재 여럿을 한 형상으로 묶음 (의자 발 다섯 + 허브). 받은 형상은 버림 */
export function join(parts: BufferGeometry[]): BufferGeometry {
  const has = parts.some((g) => g.attributes.shade);
  const ready = parts.map((g) => (has && !g.attributes.shade ? shaded(g, () => 0) : g));
  const merged = mergeGeometries(ready);
  for (const g of parts) g.dispose();
  return merged;
}
