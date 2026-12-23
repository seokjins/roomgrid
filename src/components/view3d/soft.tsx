import { useEffect, useMemo } from 'react';
import { BoxGeometry, PlaneGeometry, type BufferGeometry, type Material } from 'three';
import type { V3 } from './parts';

/**
 * 쿠션·이불처럼 부드러운 물체용 형상.
 * 실제 치수(m)로 정점을 다시 계산하므로 크기를 바꿔도 모서리 반지름·주름 크기가 늘어나지 않는다.
 */

interface SoftShape {
  /** 모서리 반지름 (m) */
  radius: number;
  /** 윗면 가운데가 볼록하게 솟는 높이 (m) */
  puff?: number;
  /** 구김 깊이 (m) */
  wrinkle?: number;
  /** 아래로 늘어진 천자락이 물결치는 폭 (m) */
  drape?: number;
  /** 베개: 가장자리로 갈수록 얇아지고 네 귀가 뾰족하게 */
  pillow?: boolean;
  seed?: number;
}

const clampTo = (v: number, m: number) => Math.max(-m, Math.min(m, v));
/** 가장자리 쪽에 정점을 더 촘촘히 배치 (둥근 모서리가 매끈하도록) */
const crowd = (t: number) => Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.75));

/** 여러 사인파를 겹친 천 구김 (-1~1) */
const crease = (x: number, z: number, s: number) =>
  0.5 * Math.sin(x * 9 + 2.2 * Math.sin(z * 3.1 + s)) + 0.33 * Math.sin(z * 6.4 + 1.8 * Math.sin(x * 4.3 + s * 1.7)) + 0.17 * Math.sin((x * 0.8 + z) * 15 + s * 2.3);

export function softBoxGeometry(w: number, h: number, d: number, shape: SoftShape): BufferGeometry {
  const { radius, puff = 0, wrinkle = 0, drape = 0, pillow = false, seed = 0 } = shape;
  const seg = (len: number) => Math.max(8, Math.min(36, Math.round(len / 0.05)));
  const nx = seg(w);
  const ny = Math.max(6, Math.min(12, Math.round(h / 0.025)));
  const nz = seg(d);
  const g = new BoxGeometry(2, 2, 2, nx, ny, nz);
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  const r = Math.max(0.001, Math.min(radius, hw, hh, hd));
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  // BoxGeometry 정점 순서: ±x 면, ±y 면, ±z 면
  const endX = 2 * (ny + 1) * (nz + 1);
  const endY = endX + 2 * (nx + 1) * (nz + 1);
  const shared = new Map<string, number[]>();

  for (let i = 0; i < pos.count; i++) {
    const tx = pos.getX(i);
    const ty = pos.getY(i);
    const tz = pos.getZ(i);
    const key = `${tx.toFixed(4)},${ty.toFixed(4)},${tz.toFixed(4)}`;
    const twins = shared.get(key);
    if (twins) twins.push(i);
    else shared.set(key, [i]);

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
      y += top * (puff * (1 - ux * ux) * (1 - uz * uz) + wrinkle * crease(x, z, seed));
      // 옆면: 아래로 갈수록 바깥으로 잔잔하게 물결
      const hang = (1 - y / hh) / 2;
      const wave = drape * hang * (0.6 + 0.4 * Math.sin(seed + (x + z) * 7)) * Math.sin((x * oz + z * ox) * 26 + seed);
      x += ox * wave;
      z += oz * wave;
    }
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
export function SoftBox({ args: [w, h, d], material, position, rotation, radius, puff, wrinkle, drape, pillow, seed }: SoftBoxProps) {
  const geo = useMemo(
    () => softBoxGeometry(w, h, d, { radius, puff, wrinkle, drape, pillow, seed }),
    [w, h, d, radius, puff, wrinkle, drape, pillow, seed],
  );
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={material} position={position} rotation={rotation} castShadow receiveShadow />;
}

/**
 * UV 가 미터 단위인 평면 (u0, v0 = 시작 위치 m).
 * 문·창 구멍으로 나뉜 벽 조각들이 텍스처 하나를 함께 쓰면서도 무늬가 끊기지 않고 이어진다.
 */
export function useMeterPlane(w: number, h: number, u0 = 0, v0 = 0): BufferGeometry {
  const geo = useMemo(() => {
    const g = new PlaneGeometry(Math.max(w, 0.0001), Math.max(h, 0.0001));
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * w, v0 + uv.getY(i) * h);
    return g;
  }, [w, h, u0, v0]);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}
