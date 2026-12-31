import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, PlaneGeometry, Sphere, Vector3, type Material } from 'three';
import { useSharedGeometry } from './geometryPool';
import type { V3 } from './parts';

/** 이보다 작은 모서리는 화면에서 1픽셀 안팎이라 곡면 대신 평면 한 번으로 깎음 (m) */
const CHAMFER_BELOW = 0.01;

/**
 * 모서리를 다듬은 상자. drei RoundedBox 와 크기·UV(미터 단위)는 같지만 법선을 식으로 바로 구해 만드는 시간이 거의 없고,
 * 삼각형 수가 1/5 이하라 첫 로딩과 휴대폰 그림자 렌더가 가벼워진다.
 *  - 1cm 미만: 모따기. 1픽셀보다 좁은 곡면에서 음영이 튀어 모서리가 점선처럼 보이는 현상이 없음
 *  - 1cm 이상: 매끈한 둥근 모서리
 */
export function roundedBoxGeometry(w: number, h: number, d: number, r: number): BufferGeometry {
  const core = [w / 2 - r, h / 2 - r, d / 2 - r];
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  // 선 면 넷은 모두 (가로, 세로), 위아래 면은 (가로, 깊이). 앞면과 옆면의 나뭇결이 같은 방향으로 이어짐
  const vertex = (p: number[], n: number[], axis: number) => {
    position.push(p[0], p[1], p[2]);
    normal.push(n[0], n[1], n[2]);
    uv.push(axis === 0 ? p[2] + core[2] : p[0] + core[0], axis === 1 ? 1 - (p[2] + core[2]) : p[1] + core[1]);
  };

  if (r < CHAMFER_BELOW) {
    // 볼록 다각형 하나를 바깥쪽을 향하도록 추가 (면 전체가 같은 법선)
    const polygon = (pts: number[][], out: number[], axis: number) => {
      const len = Math.hypot(...out);
      const n = out.map((v) => v / len);
      const [a, b, c] = pts;
      const u = b.map((v, i) => v - a[i]);
      const v = c.map((x, i) => x - a[i]);
      const facing = n[0] * (u[1] * v[2] - u[2] * v[1]) + n[1] * (u[2] * v[0] - u[0] * v[2]) + n[2] * (u[0] * v[1] - u[1] * v[0]);
      const base = position.length / 3;
      (facing < 0 ? [...pts].reverse() : pts).forEach((p) => vertex(p, n, axis));
      for (let i = 2; i < pts.length; i++) index.push(base, base + i - 1, base + i);
    };
    const signs = [1, -1];
    for (let axis = 0; axis < 3; axis++) {
      const a1 = (axis + 1) % 3;
      const a2 = (axis + 2) % 3;
      const at = (x: number, y: number, z: number) => {
        const p = [0, 0, 0];
        p[axis] = x;
        p[a1] = y;
        p[a2] = z;
        return p;
      };
      for (const s of signs) {
        const [c0, c1, c2] = [core[axis], core[a1], core[a2]];
        // 평평한 면
        polygon([at(s * (c0 + r), -c1, -c2), at(s * (c0 + r), c1, -c2), at(s * (c0 + r), c1, c2), at(s * (c0 + r), -c1, c2)], at(s, 0, 0), axis);
        // 이 축과 다음 축 사이의 모서리
        for (const t of signs) {
          polygon([at(s * (c0 + r), t * c1, -c2), at(s * (c0 + r), t * c1, c2), at(s * c0, t * (c1 + r), c2), at(s * c0, t * (c1 + r), -c2)], at(s, t, 0), axis);
        }
      }
    }
    // 여덟 꼭짓점
    for (const x of signs) for (const y of signs) for (const z of signs) {
      const [cx, cy, cz] = [x * core[0], y * core[1], z * core[2]];
      polygon([[cx + x * r, cy, cz], [cx, cy + y * r, cz], [cx, cy, cz + z * r]], [x, y, z], 1);
    }
  } else {
    const k = r < 0.03 ? 2 : 3;
    const n = 2 * k + 2;
    // 한 면을 가로지르는 눈금: 모서리 한가운데(45°) → 평면 → 반대쪽 모서리 한가운데
    const tilt = Array.from({ length: n }, (_, i) => (i <= k ? -Math.tan((Math.PI / 4) * (1 - i / k)) : Math.tan((Math.PI / 4) * ((i - k - 1) / k))));
    for (let axis = 0; axis < 3; axis++) {
      const a1 = (axis + 1) % 3;
      const a2 = (axis + 2) % 3;
      for (const side of [1, -1]) {
        const base = position.length / 3;
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            const len = Math.hypot(1, tilt[i], tilt[j]);
            const dir = [0, 0, 0];
            dir[axis] = side / len;
            dir[a1] = tilt[i] / len;
            dir[a2] = tilt[j] / len;
            const p = [0, 0, 0];
            p[axis] = side * core[axis] + dir[axis] * r;
            p[a1] = (i <= k ? -1 : 1) * core[a1] + dir[a1] * r;
            p[a2] = (j <= k ? -1 : 1) * core[a2] + dir[a2] * r;
            vertex(p, dir, axis);
            if (i === n - 1 || j === n - 1) continue;
            const q = base + i * n + j;
            if (side > 0) index.push(q, q + n, q + n + 1, q, q + n + 1, q + 1);
            else index.push(q, q + n + 1, q + n, q, q + 1, q + n + 1);
          }
        }
      }
    }
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.boundingSphere = new Sphere(new Vector3(), Math.hypot(w, h, d) / 2);
  return g;
}

/**
 * 쿠션·이불처럼 부드러운 물체용 형상.
 * 실제 치수(m)로 정점을 다시 계산하므로 크기를 바꿔도 모서리 반지름·주름 크기가 늘어나지 않는다.
 */

/** 윗면의 볼록함과 주름 */
interface Swell {
  /** 가운데가 볼록하게 솟는 높이 (m) */
  puff?: number;
  /** 구김 깊이 (m) */
  wrinkle?: number;
  /** 솜이 든 이불의 큰 주름 깊이 (m): 둥글게 부푼 결 사이로 좁은 골이 비스듬히 흐름 */
  billow?: number;
  seed?: number;
}

interface SoftShape extends Swell {
  /** 모서리 반지름 (m) */
  radius: number;
  /** 아래로 늘어진 천자락이 물결치는 폭 (m) */
  drape?: number;
  /** 옆면 가운데가 바깥으로 도톰하게 부푸는 폭 (m). 전체 크기는 그대로 두고 그만큼 안에서 시작함 */
  plump?: number;
  /** 베개: 가장자리로 갈수록 얇아지고 네 귀가 뾰족하게 */
  pillow?: boolean;
  /** 위에서 덮어 밑면이 보일 일이 없는 천: 밑면을 만들지 않음 */
  open?: boolean;
  /** 정점 간격 (m). 주름이 큰 천은 촘촘하게 */
  cell?: number;
  /** 아래에 깔린 천: 그 주름을 그대로 타고 덮임. w·h·d = 아래 천의 크기, dz = 아래 천 중심까지의 거리, lift = 윗면이 그보다 높은 만큼 (m) */
  over?: Swell & { w: number; h: number; d: number; dz: number; lift: number };
}

const clampTo = (v: number, m: number) => Math.max(-m, Math.min(m, v));
/** 가장자리 쪽에 정점을 더 촘촘히 배치 (둥근 모서리가 매끈하도록) */
const crowd = (t: number) => Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.75));

/** 여러 사인파를 겹친 천 구김 (-1~1) */
const crease = (x: number, z: number, s: number) =>
  0.5 * Math.sin(x * 9 + 2.2 * Math.sin(z * 3.1 + s)) + 0.33 * Math.sin(z * 6.4 + 1.8 * Math.sin(x * 4.3 + s * 1.7)) + 0.17 * Math.sin((x * 0.8 + z) * 15 + s * 2.3);

/** 솜이불 주름 (0 = 골, 1 = 부푼 자리): 결이 조금씩 휘는 두 방향의 둥근 이랑 */
const billows = (x: number, z: number, s: number) => {
  const warp = 0.2 * Math.sin(z * 5.2 + s) + 0.11 * Math.sin(x * 7.4 - z * 3.3 + s * 2.1);
  const a = Math.abs(Math.sin((x * 0.86 + z * 0.42 + warp) * 7.6 + s)) ** 0.7;
  const b = Math.abs(Math.sin((z * 0.92 - x * 0.5 + warp * 1.4) * 5.9 + s * 1.9)) ** 0.75;
  return 0.58 * a + 0.42 * b;
};

/** 윗면 한 점이 솟는 높이 (m) */
const swell = (x: number, z: number, hw: number, hd: number, { puff = 0, wrinkle = 0, billow = 0, seed = 0 }: Swell) =>
  puff * Math.max(0, 1 - (x / hw) ** 2) * Math.max(0, 1 - (z / hd) ** 2) + wrinkle * crease(x, z, seed) + billow * (billows(x, z, seed) - 0.5);

/** warp = 다 만든 정점을 마지막으로 옮기는 식 (휜 등받이처럼). 음영은 옮긴 뒤에 구함 */
export function softBoxGeometry(w: number, h: number, d: number, shape: SoftShape, warp?: (x: number, y: number, z: number) => [number, number, number]): BufferGeometry {
  const { radius, wrinkle = 0, drape = 0, plump = 0, pillow = false, open = false, seed = 0, cell = 0.05, over } = shape;
  const most = cell < 0.05 ? 64 : 36;
  const seg = (len: number) => Math.max(8, Math.min(most, Math.round(len / cell)));
  const nx = seg(w);
  const ny = Math.max(6, Math.min(12, Math.round(h / 0.025)));
  const nz = seg(d);
  const g = new BoxGeometry(2, 2, 2, nx, ny, nz);
  const hw = w / 2 - plump;
  const hh = h / 2;
  const hd = d / 2 - plump;
  const r = Math.max(0.001, Math.min(radius, hw, hh, hd));
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  // BoxGeometry 정점 순서: ±x 면, ±y 면, ±z 면
  const endX = 2 * (ny + 1) * (nz + 1);
  const endY = endX + 2 * (nx + 1) * (nz + 1);
  // 두 면 이상이 만나는 모서리 정점 (같은 자리끼리 묶음)
  const shared = new Map<number, number[]>();

  for (let i = 0; i < pos.count; i++) {
    const tx = pos.getX(i);
    const ty = pos.getY(i);
    const tz = pos.getZ(i);
    if (Number(Math.abs(tx) > 0.9999) + Number(Math.abs(ty) > 0.9999) + Number(Math.abs(tz) > 0.9999) > 1) {
      const key = (Math.round((tx + 1) * 500) * 1001 + Math.round((ty + 1) * 500)) * 1001 + Math.round((tz + 1) * 500);
      const twins = shared.get(key);
      if (twins) twins.push(i);
      else shared.set(key, [i]);
    }

    const bx = crowd(tx) * hw;
    const by = crowd(ty) * hh;
    const bz = crowd(tz) * hd;
    if (i < endX) uv.setXY(i, bz, by);
    else if (i < endY) uv.setXY(i, bx, -bz);
    else uv.setXY(i, bx, by);

    // 안쪽 상자에서 반지름만큼 부풀려 모서리를 둥글게
    const cx = clampTo(bx, hw - r);
    const cy = clampTo(by, hh - r);
    const cz = clampTo(bz, hd - r);
    let ox = bx - cx;
    let oy = by - cy;
    let oz = bz - cz;
    const len = Math.hypot(ox, oy, oz) || 1;
    ox /= len;
    oy /= len;
    oz /= len;
    let x = cx + ox * r;
    let y = cy + oy * r;
    let z = cz + oz * r;

    const ux = x / hw;
    const uz = z / hd;
    if (pillow) {
      y *= 0.16 + 0.84 * Math.sqrt(Math.max(0, (1 - Math.abs(ux) ** 3.2) * (1 - Math.abs(uz) ** 3.2)));
      x *= 1 - 0.07 * (1 - uz * uz);
      z *= 1 - 0.1 * (1 - ux * ux);
      y += Math.sign(ty) * wrinkle * crease(x * 1.6, z * 1.6, seed) * (1 - Math.abs(ux * uz));
    } else {
      const top = Math.max(0, oy);
      y += top * swell(x, z, hw, hd, shape);
      if (over) y += top * swell(x, z + over.dz, over.w / 2, over.d / 2, over);
      // 옆면: 아래로 갈수록 바깥으로 잔잔하게 물결 (안쪽의 침대 프레임을 파고들지 않도록 바깥쪽으로 치우침)
      const hang = over ? Math.max(0, hh - y - over.lift) / over.h : (1 - y / hh) / 2;
      const [s, along] = over ? [over.seed ?? 0, z + over.dz] : [seed, z];
      const wave = drape * hang * (0.6 + 0.4 * Math.sin(s + (x + along) * 7)) * (0.3 + 0.7 * Math.sin((x * oz + along * ox) * 26 + s));
      // 도톰한 방석: 옆면은 한가운데가, 모서리 쪽은 덜 부풂
      const belly = plump * (1 - (by / hh) ** 2) * (1 - 0.75 * Math.min(1, Math.abs(ox) > Math.abs(oz) ? uz * uz : ux * ux));
      x += ox * (wave + belly);
      z += oz * (wave + belly);
    }
    if (warp) [x, y, z] = warp(x, y, z);
    pos.setXYZ(i, x, y, z);
  }

  g.computeVertexNormals();
  // 면이 갈라지는 모서리에서도 음영이 이어지도록 같은 자리 정점의 법선을 평균
  const n = g.attributes.normal;
  shared.forEach((ids) => {
    if (ids.length < 2) return;
    let x = 0;
    let y = 0;
    let z = 0;
    for (const i of ids) {
      x += n.getX(i);
      y += n.getY(i);
      z += n.getZ(i);
    }
    const len = Math.hypot(x, y, z) || 1;
    for (const i of ids) n.setXYZ(i, x / len, y / len, z / len);
  });
  // 음영은 밑면까지 있는 채로 구한 뒤 밑면만 떼어 냄 (면 순서: ±x, +y, -y, ±z)
  if (open && g.index) {
    const { start, count } = g.groups[3];
    const all = g.index.array;
    g.setIndex([...all.slice(0, start), ...all.slice(start + count)]);
  }
  g.clearGroups();
  g.computeBoundingSphere();
  return g;
}

interface SoftBoxProps extends SoftShape {
  args: V3;
  material: Material;
  position?: V3;
  rotation?: V3;
}

/** 둥근 모서리 + 볼륨·구김이 있는 상자 */
export function SoftBox({ args: [w, h, d], material, position, rotation, ...shape }: SoftBoxProps) {
  const geo = useSharedGeometry(`soft|${w}|${h}|${d}|${JSON.stringify(shape)}`, () => softBoxGeometry(w, h, d, shape));
  return <mesh geometry={geo} material={material} position={position} rotation={rotation} castShadow receiveShadow />;
}

/**
 * UV 가 미터 단위인 평면 (u0, v0 = 시작 위치 m, stretch = 가로 무늬를 늘이고 줄이는 배율).
 * 문·창 구멍으로 나뉜 벽 조각들이 텍스처 하나를 함께 쓰면서도 무늬가 끊기지 않고 이어진다.
 */
export function useMeterPlane(w: number, h: number, u0 = 0, v0 = 0, stretch = 1): BufferGeometry {
  const geo = useMemo(() => {
    const g = new PlaneGeometry(Math.max(w, 0.0001), Math.max(h, 0.0001));
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * w * stretch, v0 + uv.getY(i) * h);
    return g;
  }, [w, h, u0, v0, stretch]);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}
