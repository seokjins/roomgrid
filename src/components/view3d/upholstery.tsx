import { BufferGeometry, Float32BufferAttribute, type Material } from 'three';
import { useSharedGeometry } from './geometryPool';
import type { V3 } from './parts';
import { Welt, cordGeometry } from './pieces';
import { SoftBox } from './soft';

/** 소파·의자·스툴이 함께 쓰는 천 부재: 파이핑을 두른 방석과, 팔걸이가 등받이로 이어지는 감싼 몸통. 치수는 모두 m */

/** 둥근 모서리의 한가운데(45°)가 상자 면에서 안으로 들어온 거리 (모서리 반지름에 대한 비율). 이 선을 따라 파이핑을 두르면 표면에 꼭 붙음 */
export const SEAM = 1 - Math.SQRT1_2;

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

interface ShellSize {
  w: number;
  d: number;
  /** 밑변 높이 · 팔걸이 윗면 · 등받이 윗면 */
  y0: number;
  arm: number;
  top: number;
  /** 두께 */
  t: number;
}

/** 단면이 바뀌는 자리마다의 [바깥쪽(+)·안쪽(-) 거리, 높이]. 안쪽 면은 위로 갈수록 뒤로 누워 등을 받침 */
function shellSection(t: number, y0: number, top: number, k: number): [number, number][] {
  const thin = t * 0.74;
  const cap = thin * 0.44;
  const crown = top - (1 - k) * t * 0.4;
  const mid = t / 2 - thin / 2;
  const lean = (y: number) => -t / 2 + (t - thin) * ((y - y0) / (crown - cap - y0));
  const waist = y0 + (crown - cap - y0) * 0.5;
  const pts: [number, number][] = [[-t / 2, y0], [lean(waist) - 0.008, waist], [lean(crown - cap), crown - cap]];
  for (let i = 1; i < 7; i++) {
    const a = Math.PI * (1 - i / 7);
    pts.push([mid + (Math.cos(a) * thin) / 2, crown - cap + Math.sin(a) * cap]);
  }
  pts.push([t / 2, crown - cap], [t / 2, waist], [t / 2, y0 + 0.03], [t / 2 - 0.02, y0]);
  return pts.map(([n, y]) => [n * k, y]);
}

/** 위에서 보면 U자인 감싼 몸통. 팔걸이 앞끝은 둥글게 오므라들고, 뒤로 갈수록 등받이 높이까지 매끄럽게 올라감. 앞 = +z */
function shell({ w, d, y0, arm, top, t }: ShellSize) {
  const R = Math.min(w, d) * 0.3;
  // 앞끝에는 파이핑이 덧붙으므로 그 굵기만큼 안쪽에서 끝냄
  const [hw, back, front] = [w / 2 - t / 2, -d / 2 + t / 2, d / 2 - 0.0035];
  const turn = back + R;
  const cap = t * 0.55;
  // 중심선: [x, z, 바깥 방향 x, z, 단면이 오므라든 정도]
  type Stop = [number, number, number, number, number];
  const side: Stop[] = [];
  for (const e of [0, 0.07, 0.25, 0.55, 1]) side.push([-hw, front - e * cap, -1, 0, Math.sqrt(1 - (1 - e) ** 2)]);
  for (const k of [0.34, 0.67]) side.push([-hw, front - cap + (turn - front + cap) * k, -1, 0, 1]);
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI * (1 + i / 12);
    side.push([-hw + R + Math.cos(a) * R, turn + Math.sin(a) * R, Math.cos(a), Math.sin(a), 1]);
  }
  const stops: Stop[] = [...side, [0, back, 0, -1, 1], ...side.map(([x, z, nx, nz, k]): Stop => [-x, z, -nx, nz, k]).reverse()];

  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  /** 윗면의 바깥 모서리를 따라 두르는 파이핑 자리 */
  const seam: V3[] = [];
  let along = 0;
  let n = 0;
  stops.forEach(([x, z, nx, nz, k], i) => {
    if (i) {
      // 앞끝이 오므라드는 자리는 겉면을 따라 잰 길이로 해야 무늬가 늘어나지 않음
      const [px, pz, pnx, pnz, pk] = stops[i - 1];
      const o = pk === k ? 0 : t / 2;
      along += Math.hypot(x + nx * o * k - px - pnx * o * pk, z + nz * o * k - pz - pnz * o * pk);
    }
    const s = Math.min(1, Math.max(0, (d * 0.2 - z) / (d * 0.52)));
    const pts = shellSection(t, y0, arm + (top - arm) * s * s * (3 - 2 * s), k);
    n = pts.length;
    let up = 0;
    pts.forEach(([o, y], j) => {
      if (j) up += Math.hypot(o - pts[j - 1][0], y - pts[j - 1][1]);
      position.push(x + nx * o, y, z + nz * o);
      uv.push(along, up);
      if (!i || !j) return;
      const q = i * n + j;
      index.push(q - n - 1, q - 1, q, q - n - 1, q, q - n);
    });
    const [so, sy] = pts[8];
    seam.push([x + nx * so, sy, z + nz * so]);
  });
  const body = new BufferGeometry();
  body.setAttribute('position', new Float32BufferAttribute(position, 3));
  body.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  body.setIndex(index);
  body.computeVertexNormals();
  return { body, seam };
}

/** 팔걸이와 등받이가 한 몸으로 이어진 둥근 몸통 (1인용 소파) */
export function WrapShell({ size, material, welt }: { size: ShellSize; material: Material; welt: Material }) {
  const key = Object.values(size).join('|');
  const body = useSharedGeometry(`shell|${key}`, () => shell(size).body);
  const seam = useSharedGeometry(`shellseam|${key}`, () => cordGeometry(shell(size).seam, 0.0035));
  return (
    <>
      <mesh geometry={body} material={material} castShadow receiveShadow />
      <mesh geometry={seam} material={welt} receiveShadow />
    </>
  );
}
