import { BufferGeometry, Float32BufferAttribute } from 'three';
import { rng } from '../../lib/textures';
import type { V3 } from './parts';
import { cordGeometry } from './pieces';

/** 화분 식물이 함께 쓰는 잎과 흙 */

export interface LeafShape {
  /** 잎 폭의 분포: 0 = 잎자루, 1 = 끝 */
  outline: (t: number) => number;
  /** 가운데 잎맥을 따라 접힌 정도 */
  fold: number;
  /** 끝으로 갈수록 아래로 처지는 각도 (rad) */
  droop: number;
  /** 가장자리가 갈라진 깊이 (몬스테라) */
  split?: number;
  /** 길이 · 폭을 나눈 수 */
  rows: number;
  cols?: number;
}

/** 원점에서 +z 로 뻗으며 끝이 아래로 휘는 가운데 선 */
function spine(len: number, droop: number, rows: number) {
  const out: { y: number; z: number; pitch: number }[] = [];
  let y = 0;
  let z = 0;
  for (let j = 0; j <= rows; j++) {
    const pitch = -droop * (j / rows) ** 1.4;
    if (j) {
      y += (Math.sin(pitch) * len) / rows;
      z += (Math.cos(pitch) * len) / rows;
    }
    out.push({ y, z, pitch });
  }
  return out;
}

/** 잎 한 장 */
export function leafGeometry(len: number, width: number, { outline, fold, droop, split = 0, rows, cols = 6 }: LeafShape): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  spine(len, droop, rows).forEach(({ y, z, pitch }, j) => {
    const t = j / rows;
    // 잎 가장자리에서 잎맥 쪽으로 파고드는 갈래 (밑동과 끝은 그대로)
    const cut = split * Math.max(0, Math.cos(t * Math.PI * 2 * 6)) ** 3 * Math.min(1, Math.max(0, (t - 0.18) * 6)) * Math.min(1, Math.max(0, (0.93 - t) * 8));
    const half = (width / 2) * outline(t);
    for (let i = 0; i <= cols; i++) {
      const s = (i / cols) * 2 - 1;
      const x = s * half * (1 - cut * Math.abs(s));
      const up = Math.abs(x) * fold;
      position.push(x, y + up * Math.cos(pitch), z - up * Math.sin(pitch));
      uv.push(x, t * len);
      if (!j || !i) continue;
      const q = j * (cols + 1) + i;
      const p = q - cols - 1;
      index.push(p - 1, q - 1, p, p, q - 1, q);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 잎 가운데를 지나는 도톰한 잎맥. 잎과 같은 자리에 겹쳐 그림 */
export function midribGeometry(len: number, { droop, rows }: LeafShape, r = len * 0.011): BufferGeometry {
  const all = spine(len, droop, rows);
  const step = Math.max(1, Math.floor(rows / 6));
  const path = all.filter((_, j) => j % step === 0 && j < rows * 0.94).map(({ y, z }): V3 => [0, y + r * 0.3, z]);
  return cordGeometry(path, r, false, 4);
}

/** 화분 흙: 가운데가 살짝 솟고 울퉁불퉁한 원판 (원점 = 가장자리 높이) */
export function soilGeometry(radius: number): BufferGeometry {
  const [rings, seg] = [5, 20];
  const rand = rng(77);
  const position: number[] = [0, radius * 0.05, 0];
  const uv: number[] = [0, 0];
  const index: number[] = [];
  for (let j = 1; j <= rings; j++) {
    const r = (radius * j) / rings;
    for (let i = 0; i < seg; i++) {
      const a = ((i + (j % 2) * 0.5) / seg) * Math.PI * 2;
      const bump = j < rings ? (rand() - 0.5) * Math.min(0.012, radius * 0.085) : 0;
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      position.push(x, radius * 0.05 * (1 - (j / rings) ** 2) + bump, z);
      uv.push(x, z);
      const q = 1 + (j - 1) * seg + i;
      const next = 1 + (j - 1) * seg + ((i + 1) % seg);
      if (j === 1) index.push(0, q, next);
      else index.push(q - seg, q, next, q - seg, next, next - seg);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 흙 위에 드문드문 놓인 마사토 알갱이 자리 [x, z, 크기] */
export function pebbles(radius: number, n: number): [number, number, number][] {
  const rand = rng(41);
  return Array.from({ length: n }, () => {
    const a = rand() * Math.PI * 2;
    const r = radius * (0.35 + rand() * 0.55);
    return [Math.sin(a) * r, Math.cos(a) * r, Number((radius * (0.035 + rand() * 0.03)).toFixed(3))];
  });
}
