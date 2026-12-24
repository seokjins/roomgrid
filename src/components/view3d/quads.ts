import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { V3 } from './parts';

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();

/** 네 꼭짓점(보이는 쪽에서 볼 때 반시계 방향)으로 된 평평한 면들을 한 형상으로 */
export function quadGeometry(quads: [V3, V3, V3, V3][]): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  quads.forEach((q, i) => {
    const n = b.set(...q[1]).sub(a.set(...q[0])).cross(c.set(...q[2]).sub(a)).normalize();
    q.forEach((p, k) => {
      position.push(...p);
      normal.push(n.x, n.y, n.z);
      uv.push(k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0);
    });
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** 바깥을 보는 형상을 뒤집어 안쪽 면이 보이게 (오목한 매입등 속) */
export function insideOut(g: BufferGeometry): BufferGeometry {
  const { index, attributes } = g;
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const t = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, t);
    }
  }
  const n = attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}
