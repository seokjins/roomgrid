import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { Pipe } from './frames';
import { useSharedGeometry } from './geometryPool';
import { fabricMat } from './materials';
import type { V3 } from './parts';
import { cordGeometry } from './pieces';
import { Skin, clamp01, ease, lerp, noise, type Vert } from './skin';
import { partner } from './tones';

/** 빈백. 좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점, 앞 = +z */

interface BeanbagProps {
  w: number;
  d: number;
  h: number;
  /** 직접 고른 색 = 겉천. 파이핑·꼭지·손잡이 고리는 이 색보다 한 톤 짙게 따라감 */
  tint?: string;
}

/**
 * 옆에서 본 물방울 실루엣. 바닥에서 꼭지까지 올라가는 고리마다
 * [앞 끝의 z, 높이 | 뒤 끝의 z, 높이 | 좌우 폭], 모두 가구 크기에 대한 비율 (z·폭은 중심에서 -1 ~ 1, 높이는 0 ~ 1).
 * 앞 끝의 줄은 바닥 → 앞 볼록 → 앉는 자리의 턱 → 오목한 자리 → 봉긋한 등받이로 이어진다.
 */
const PROFILE: readonly (readonly [fz: number, fy: number, bz: number, by: number, x: number])[] = [
  [0.8, 0, -0.8, 0, 0.82],
  [0.955, 0.07, -0.955, 0.075, 0.955],
  [1, 0.19, -1, 0.21, 1],
  [0.965, 0.32, -0.995, 0.35, 0.995],
  [0.83, 0.42, -0.975, 0.48, 0.955],
  [0.6, 0.43, -0.95, 0.585, 0.895],
  [0.33, 0.365, -0.92, 0.675, 0.83],
  [0.07, 0.35, -0.885, 0.755, 0.755],
  [-0.13, 0.45, -0.845, 0.825, 0.67],
  [-0.27, 0.64, -0.795, 0.88, 0.56],
  [-0.38, 0.8, -0.735, 0.935, 0.425],
  [-0.47, 0.915, -0.665, 0.973, 0.265],
  [-0.535, 0.975, -0.605, 0.99, 0.095],
];
/** 꼭지의 자리 */
const PEAK = [-0.57, 1] as const;
/** 박음질한 폭의 수와, 폭 하나를 나눈 눈금 (솔기 가까이는 촘촘하게) */
const PANELS = 6;
const CELLS = [0, 0.06, 0.19, 0.34, 0.5, 0.66, 0.81, 0.94, 1];
const CENTRE = 4;
/** 고리 사이를 나눈 수 */
const STEPS = 2;
/** 폭의 가운데가 솔기보다 부푸는 높이 (m) */
const PUFF = 0.016;

/** 고리 표를 부드럽게 이은 값 (Catmull-Rom). t = 고리 번호 */
function ring(t: number): number[] {
  const last = PROFILE.length - 1;
  const i = Math.min(last - 1, Math.floor(t));
  const k = t - i;
  const [a, b, c, d] = [-1, 0, 1, 2].map((o) => PROFILE[Math.min(last, Math.max(0, i + o))]);
  return b.map((v, n) => v + 0.5 * k * (c[n] - a[n] + k * (2 * a[n] - 5 * v + 4 * c[n] - d[n] + k * (3 * (v - c[n]) + d[n] - a[n]))));
}

function beanbag(w: number, d: number, h: number) {
  const last = PROFILE.length - 1;
  // 부푸는 높이까지 더해도 가구의 가로·세로를 넘지 않음
  const [hw, hd] = [w / 2 - PUFF - 0.002, d / 2 - PUFF - 0.002];
  /** 부풀기 전의 겉면: a = 둘레 각도 (0 = 앞), t = 고리 번호 */
  const bare = (a: number, t: number): V3 => {
    const [fz, fy, bz, by, x] = ring(t);
    const k = (1 - Math.cos(a)) / 2;
    // 아래쪽은 둥근 네모에 가깝게 퍼지고, 등받이로 올라갈수록 둥글어짐
    const square = 1 + 0.1 * (1 - ease(1, 6, t)) * Math.sin(2 * a) ** 2;
    const mid = (fz + bz) / 2;
    return [Math.sin(a) * x * square * hw, lerp(fy, by, k) * h, (mid + Math.cos(a) * ((fz - bz) / 2) * square) * hd];
  };
  /** 등과 자리가 만나 접힌 골에서 얼마나 가까운지 (0~1) */
  const crook = (a: number, t: number) => Math.exp(-(((t - 7.1) / 1.15) ** 2)) * ease(-0.1, 0.75, Math.cos(a));
  const at = (panel: number, q: number, t: number): { p: V3; n: V3; shade: number } => {
    // 솔기가 앞 한가운데를 지나지 않게 반 폭 돌려 놓음
    const a = ((panel + q - 0.5) * Math.PI * 2) / PANELS;
    const p = bare(a, t);
    const [u, v] = [bare(a + 0.01, t), bare(a, Math.min(last, t + 0.02))];
    const [v0, sign] = t + 0.02 > last ? [bare(a, t - 0.02), -1] : [v, 1];
    const [ex, ey, ez] = [u[0] - p[0], u[1] - p[1], u[2] - p[2]];
    const [fx, fy, fz] = [(v0[0] - p[0]) * sign, (v0[1] - p[1]) * sign, (v0[2] - p[2]) * sign];
    const cross: V3 = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
    const len = Math.hypot(...cross) || 1;
    const n: V3 = [cross[0] / len, cross[1] / len, cross[2] / len];
    const seam = Math.abs(q - 0.5) * 2;
    const grow = ease(0, 1.6, t) * (1 - ease(last - 2.4, last, t));
    // 바닥에 눌린 자리와 등이 꺾인 자리에 몰린 주름
    const low = ease(0.15, 0.9, t) * (1 - ease(1.5, 3.6, t));
    const fold = crook(a, t);
    const crease = 0.0045 * low * noise(a * 7.5, t * 0.7, 3) + 0.011 * fold * noise(a * 1.6 + 4, t * 2.3, 8) + 0.0035 * grow * noise(a * 2.2, t * 0.9, 5);
    const lift = PUFF * grow * (1 - seam ** 2.6) + crease * (1 - seam ** 6) - 0.002 * grow * seam ** 12;
    const shade = 1 - (1 - 0.55 * (1 - ease(0, 0.11, p[1] / h))) * (1 - 0.4 * fold) * (1 - 0.3 * seam ** 9 * grow) * (1 - clamp01(-crease * 42));
    return { p: [p[0] + n[0] * lift, Math.max(0, p[1] + n[1] * lift), p[2] + n[2] * lift], n, shade };
  };
  const rows = last * STEPS;
  const body = new Skin();
  const apart = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const seams: V3[][] = [];
  /** 꼭지를 덮는 천의 자리: 몸통 겉면에서 살짝 띄움. 폭마다 [바깥 고리, 안쪽 고리] */
  const crown: V3[][] = [];
  const over = ({ p, n }: { p: V3; n: V3 }): V3 => [p[0] + n[0] * 0.0035, p[1] + n[1] * 0.0035, p[2] + n[2] * 0.0035];
  const peak: V3 = [0, PEAK[1] * h, PEAK[0] * hd];
  for (let panel = 0; panel < PANELS; panel++) {
    const lines = Array.from({ length: rows + 1 }, (_, j) => CELLS.map((q) => at(panel, q, j / STEPS)));
    // 천 무늬는 폭마다 따로 재단한 것처럼, 가운데 줄에서 좌우로 잰 길이와 바닥에서 잰 길이로
    let up = 0;
    const uv = lines.map((line, j) => {
      if (j) up += apart(line[CENTRE].p, lines[j - 1][CENTRE].p);
      let across = 0;
      const reach = line.map(({ p }, i) => (across += i ? apart(p, line[i - 1].p) : 0));
      return reach.map((r): [number, number] => [r - reach[CENTRE] + panel * 0.37, up]);
    });
    const tip = up + apart(lines[rows][CENTRE].p, peak);
    body.grid(CELLS.length - 1, rows + 1, (i, j): Vert => (j > rows ? [...peak, panel * 0.37, tip, 0] : [...lines[j][i].p, ...uv[j][i], lines[j][i].shade]), true);
    // 바닥에 붙은 밑면
    body.grid(CELLS.length - 1, 1, (i, j): Vert => {
      const [x, , z] = lines[0][i].p;
      return [x * (1 - j), 0, z * (1 - j), x * (1 - j), z * (1 - j), 0.6];
    });
    seams.push(lines.slice(1, -1).map((line) => line[0].p));
    crown.push(...[rows - 1, rows].map((j) => lines[j].slice(0, -1).map(over)));
  }
  // 여섯 폭이 모이는 꼭지를 덮은 둥근 천과 그 둘레의 파이핑
  const [outer, inner] = [0, 1].map((k) => crown.filter((_, i) => i % 2 === k).flat());
  const cap = new Skin().grid(outer.length, 2, (i, j): Vert => {
    const [x, y, z] = j < 2 ? [outer, inner][j][i % outer.length] : [peak[0], peak[1] + 0.0035, peak[2]];
    return [x, y, z, x, z];
  }, true);
  const hem = outer.filter((_, i) => i % 2 === 0);
  return { body, seams, cap, hem };
}

/** 빈백: 여섯 폭을 박음질한 물방울 몸통 + 솔기마다의 파이핑 + 꼭지의 손잡이 고리 */
export function Beanbag({ w, d, h, tint }: BeanbagProps) {
  const fabric = tint ?? FURNITURE_CATALOG.beanbag.color;
  const cloth = fabricMat(fabric);
  const trim = fabricMat(partner(fabric, 0.2));
  // 손잡이 고리의 꼭대기가 가구 높이가 되게
  const grip = 0.03;
  const body = h - grip;
  const key = `${w}|${d}|${body}`;
  const shell = useSharedGeometry(`beanbag|${key}`, () => beanbag(w, d, body).body.build(0.35));
  const seams = useSharedGeometry(`beanbagseam|${key}`, () => {
    const { seams: paths, hem } = beanbag(w, d, body);
    const cords = [...paths.map((path) => cordGeometry(path, 0.0042, false, 4)), cordGeometry(hem, 0.0042, true, 4)];
    const g = mergeGeometries(cords);
    cords.forEach((c) => c.dispose());
    return g;
  });
  const cap = useSharedGeometry(`beanbagcap|${key}`, () => beanbag(w, d, body).cap.build(0.3));
  const z = PEAK[0] * (d / 2 - PUFF);
  return (
    <>
      <mesh geometry={shell} material={cloth} castShadow receiveShadow />
      <mesh geometry={seams} material={trim} receiveShadow />
      <mesh geometry={cap} material={trim} receiveShadow />
      {/* 납작한 띠를 구부려 꿰맨 손잡이 고리 */}
      <group position={[0, body, z]} scale={[1, 1, 2.6]}>
        <Pipe path={[[-0.062, -0.022, 0], [-0.052, 0.002, 0], [-0.03, 0.021, 0], [0, 0.0255, 0], [0.03, 0.021, 0], [0.052, 0.002, 0], [0.062, -0.022, 0]]} r={0.005} seg={18} round={8} material={trim} />
      </group>
    </>
  );
}
