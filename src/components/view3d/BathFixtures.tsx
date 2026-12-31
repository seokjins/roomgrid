import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, TubeGeometry, Vector3 } from 'three';
import { chromeMat, gapMat, glazeMat, metalMat, mirrorMat, paintMat, plasticMat } from './materials';
import { RBox, type V3 } from './parts';
import { Rod, Slab, Turned, discProfile, loftGeometry, useGeometry } from './pieces';

/**
 * 화장실 안의 변기·세면대·거울 수납장·샤워 수전 (단위 m).
 * 모두 등을 댄 벽면의 바닥 가운데가 원점이고 앞쪽이 +z. 적은 면으로만 만들어 휴대폰에서도 가볍게
 */

const WHITE = '#fafaf8';
/** 세면대·샤워 수전의 브러시드 니켈 */
const tap = () => metalMat('#cdd1d5');

/** 양변기: 타원 볼 + 물탱크 + 덮개 */
export function Toilet({ w, d }: { w: number; d: number }) {
  const ceramic = glazeMat(WHITE);
  const seat = plasticMat('#f4f4f1', 0.35);
  /** 물탱크 깊이, 볼이 시작하는 자리와 가운데, 볼의 반폭 · 반길이 */
  const tank = 0.17;
  const [from, to] = [tank + 0.02, d - 0.005];
  const cz = (from + to) / 2;
  const [a, b] = [(w - 0.02) / 2, (to - from) / 2];
  const top = 0.395;
  const bowl = useGeometry(
    () =>
      loftGeometry(
        [
          { c: [0, top, cz], a, b },
          { c: [0, top - 0.035, cz], a: a * 0.99, b: b * 0.99 },
          { c: [0, top - 0.14, cz - b * 0.07], a: a * 0.8, b: b * 0.87 },
          { c: [0, 0.14, cz - b * 0.14], a: a * 0.62, b: b * 0.78 },
          { c: [0, 0.03, cz - b * 0.14], a: a * 0.63, b: b * 0.82 },
          { c: [0, 0, cz - b * 0.14], a: a * 0.66, b: b * 0.85 },
        ],
        24,
      ),
    [a, b, cz],
  );
  const lid: V3 = [w - 0.012, to - from + 0.012, 0.018];
  return (
    <>
      <mesh geometry={bowl} material={ceramic} castShadow receiveShadow />
      {/* 볼 뒤에서 물탱크를 받치는 몸통 */}
      <RBox args={[w * 0.56, top, from + b * 0.5 - 0.02]} radius={0.03} position={[0, top / 2, 0.02 + (from + b * 0.5 - 0.02) / 2]} material={ceramic} />
      <RBox args={[w - 0.03, 0.37, tank - 0.006]} radius={0.022} position={[0, top + 0.185, tank / 2 + 0.003]} material={ceramic} />
      <RBox args={[w - 0.012, 0.028, tank + 0.008]} radius={0.01} position={[0, top + 0.383, tank / 2 + 0.008]} material={ceramic} />
      <Turned profile={discProfile(0.022, 0, 0.006, 0.002)} seg={20} position={[0, top + 0.396, tank / 2 + 0.008]} material={chromeMat()} />
      {/* 앞쪽이 둥근 시트와 덮개, 그 사이 가는 틈 */}
      <Slab size={lid} corner={0.045} top={w / 2 - 0.008} position={[0, top + 0.01, cz]} rotation={[0, Math.PI, 0]} material={seat} />
      <Slab size={[lid[0] - 0.012, lid[1] - 0.012, 0.004]} corner={0.04} top={w / 2 - 0.014} position={[0, top + 0.021, cz]} rotation={[0, Math.PI, 0]} material={gapMat()} castShadow={false} />
      <Slab size={lid} corner={0.045} top={w / 2 - 0.008} position={[0, top + 0.032, cz]} rotation={[0, Math.PI, 0]} material={seat} />
    </>
  );
}

const BASIN_TOP = 0.82;
const RIM = 0.05;

/**
 * 세면대 상판과 볼을 한 겹으로: 앞이 둥근 테두리의 옆면에서 윗면을 지나 오목한 볼의 가운데까지.
 * 볼 가운데에서 바라본 방향마다 바깥 테두리와 볼 테두리의 점을 구해 고리로 이음
 */
function basinGeometry(w: number, d: number, cz: number, a: number, b: number): BufferGeometry {
  const [x, z0] = [w / 2, 0.002];
  const round = Math.min(x - 0.001, d * 0.5);
  /** 앞쪽 두 모서리가 둥근 상판 안인지 */
  const within = (px: number, pz: number) => {
    const [qx, qz] = [Math.abs(px) - (x - round), pz - (d - round)];
    return pz >= z0 && Math.abs(px) <= x && (qx <= 0 || qz <= 0 ? pz <= d : Math.hypot(qx, qz) <= round);
  };
  const edge = (c: number, s: number) => {
    let [lo, hi] = [0, w + d];
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (within(c * mid, cz + s * mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const back = Math.atan2(z0 - cz, x);
  // 고르게 나눈 방향 + 벽 쪽 두 모서리
  const turns = [...Array.from({ length: 44 }, (_, i) => -Math.PI + ((i + 0.5) / 44) * Math.PI * 2), back, -Math.PI - back].sort((p, q) => p - q);
  const rays = turns.map((t) => {
    const [c, s] = [Math.cos(t), Math.sin(t)];
    return { c, s, out: edge(c, s), bowl: (a * b) / Math.hypot(b * c, a * s) };
  });
  type Ray = (typeof rays)[number];
  /** 바깥 아래에서 볼 바닥까지: [가운데에서의 거리, 높이] */
  const rings: ((r: Ray) => [number, number])[] = [
    (r) => [r.out - 0.004, -RIM],
    (r) => [r.out, -RIM + 0.004],
    (r) => [r.out, -0.01],
    (r) => [r.out - 0.002, -0.003],
    (r) => [r.out - 0.008, 0],
    (r) => [r.out - 0.01, 0],
    (r) => [r.bowl + 0.008, 0],
    (r) => [r.bowl + 0.006, 0],
    (r) => [r.bowl + 0.001, -0.003],
    (r) => [r.bowl * 0.985, -0.012],
    ...[[0.95, -0.04], [0.86, -0.078], [0.68, -0.106], [0.42, -0.12], [0.16, -0.125]].map(([k, y]) => (r: Ray): [number, number] => [r.bowl * k, y]),
  ];
  const position: number[] = [];
  const index: number[] = [];
  const n = rays.length;
  rings.forEach((ring, j) => {
    rays.forEach((r, i) => {
      const [dist, y] = ring(r);
      position.push(r.c * dist, BASIN_TOP + y, cz + r.s * dist);
      if (!j) return;
      const [p, q, k, l] = [(j - 1) * n + i, (j - 1) * n + ((i + 1) % n), j * n + i, j * n + ((i + 1) % n)];
      index.push(p, k, q, q, k, l);
    });
  });
  const last = (rings.length - 1) * n;
  position.push(0, BASIN_TOP - 0.1255, cz);
  for (let i = 0; i < n; i++) index.push(last + i, rings.length * n, last + ((i + 1) % n));
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Array((position.length / 3) * 2).fill(0), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 벽에 거는 세면대: 앞이 둥근 상판과 오목한 볼 + 반다리 + 수전 */
export function Basin({ w, d }: { w: number; d: number }) {
  const ceramic = glazeMat(WHITE);
  const chrome = chromeMat();
  /** 볼의 가운데 · 반폭 · 반길이 */
  const [cz, a, b] = [d * 0.58, w * 0.41, d * 0.335];
  const top = useGeometry(() => basinGeometry(w, d, cz, a, b), [w, d, cz, a, b]);
  const shell = useGeometry(
    () =>
      loftGeometry(
        [
          { c: [0, BASIN_TOP - RIM + 0.004, d * 0.52], a: w * 0.47, b: d * 0.45 },
          { c: [0, BASIN_TOP - 0.1, d * 0.5], a: w * 0.42, b: d * 0.4 },
          { c: [0, BASIN_TOP - 0.15, d * 0.44], a: w * 0.27, b: d * 0.27 },
          { c: [0, BASIN_TOP - 0.17, d * 0.4], a: w * 0.17, b: d * 0.18 },
        ],
        24,
      ),
    [w, d],
  );
  return (
    <>
      <mesh geometry={top} material={ceramic} castShadow receiveShadow />
      <mesh geometry={shell} material={ceramic} castShadow receiveShadow />
      <Turned profile={discProfile(0.02, 0, 0.004, 0.0015)} seg={18} position={[0, BASIN_TOP - 0.126, cz]} material={chrome} castShadow={false} />
      {/* 벽에 붙는 등판과 배관을 가리는 반다리 */}
      <RBox args={[w * 0.62, 0.13, 0.12]} radius={0.02} position={[0, BASIN_TOP - RIM - 0.06, 0.061]} material={ceramic} />
      <RBox args={[Math.min(0.17, w * 0.36), 0.36, Math.min(0.2, d * 0.5)]} radius={0.05} position={[0, 0.49, 0.002 + Math.min(0.2, d * 0.5) / 2]} material={ceramic} />
      {/* 수전: 몸통에서 볼 쪽으로 뻗는 토수구와 위의 레버 */}
      <Turned profile={discProfile(0.023, 0, 0.008, 0.002)} seg={20} position={[0, BASIN_TOP - 0.001, 0.055]} material={tap()} />
      <Rod from={[0, BASIN_TOP, 0.055]} to={[0, BASIN_TOP + 0.125, 0.055]} r={0.015} seg={16} material={tap()} />
      <Rod from={[0, BASIN_TOP + 0.1, 0.058]} to={[0, BASIN_TOP + 0.082, Math.min(0.17, cz)]} r={0.011} seg={12} material={tap()} />
      <Rod from={[0, BASIN_TOP + 0.13, 0.05]} to={[0, BASIN_TOP + 0.158, 0.115]} r={0.008} r2={0.006} seg={10} material={tap()} />
    </>
  );
}

/** 거울 문이 달린 벽걸이 수납장. 폭이 넉넉하면 두 짝 */
export function MirrorCabinet({ w, height }: { w: number; height: number }) {
  const [depth, y0, h] = [0.135, 1.2, Math.min(0.7, height - 1.2 - 0.12)];
  const doors = w >= 0.52 ? 2 : 1;
  const dw = w / doors;
  return (
    <group position={[0, y0 + h / 2, 0]}>
      <RBox args={[w - 0.004, h - 0.004, depth - 0.014]} radius={0.003} position={[0, 0, (depth - 0.014) / 2 + 0.001]} material={paintMat('#eef0f0', 0.5)} />
      {Array.from({ length: doors }, (_, i) => (
        <Slab key={i} size={[dw - 0.003, h, 0.014]} corner={0.004} upright position={[(i - (doors - 1) / 2) * dw, 0, depth - 0.007]} material={mirrorMat()} />
      ))}
    </group>
  );
}

/** 샤워기: 혼합 수전 + 미끄럼 봉에 건 손샤워기 + 늘어진 호스 */
export function ShowerSet() {
  const metal = tap();
  const [bar, y] = [0.055, 1.02];
  const hose = useGeometry(() => {
    const points: V3[] = [[0.02, y - 0.02, bar], [0.05, y - 0.2, bar + 0.02], [0.115, y - 0.33, bar + 0.02], [0.165, y - 0.16, bar + 0.015], [0.13, y + 0.3, bar + 0.02], [0.035, y + 0.6, bar + 0.045], [0, y + 0.73, bar + 0.05]];
    return new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 30, 0.0065, 6);
  }, []);
  return (
    <>
      {[-0.075, 0.075].map((x) => (
        <group key={x}>
          <Rod from={[x, y, 0]} to={[x, y, 0.012]} r={0.03} seg={20} material={metal} />
          <Rod from={[x, y, 0]} to={[x, y, bar]} r={0.014} seg={12} material={metal} />
        </group>
      ))}
      <Rod from={[-0.12, y, bar]} to={[0.12, y, bar]} r={0.022} seg={16} material={metal} />
      <Rod from={[0, y + 0.015, bar]} to={[0, y + 0.075, bar + 0.075]} r={0.009} r2={0.007} seg={10} material={metal} />
      {/* 미끄럼 봉과 벽 고정대 */}
      <Rod from={[0, y + 0.2, bar]} to={[0, y + 0.94, bar]} r={0.0095} seg={12} material={metal} />
      {[0.22, 0.92].map((k) => (
        <Rod key={k} from={[0, y + k, 0]} to={[0, y + k, bar + 0.012]} r={0.013} seg={12} material={metal} />
      ))}
      {/* 손샤워기와 걸이 */}
      <RBox args={[0.034, 0.05, 0.05]} radius={0.008} position={[0, y + 0.8, bar + 0.02]} material={metal} />
      <Rod from={[0, y + 0.72, bar + 0.048]} to={[0, y + 0.89, bar + 0.085]} r={0.011} r2={0.013} seg={12} material={metal} />
      <group position={[0, y + 0.905, bar + 0.1]} rotation={[-0.5, 0, 0]}>
        <Rod from={[0, 0, 0]} to={[0, 0, 0.022]} r={0.052} seg={24} material={metal} />
        <Rod from={[0, 0, 0.022]} to={[0, 0, 0.0245]} r={0.044} seg={24} material={plasticMat('#e8eaec', 0.6)} />
      </group>
      <mesh geometry={hose} material={metal} castShadow receiveShadow />
    </>
  );
}

/** 바닥 배수구: 네모난 스테인리스 덮개 */
export function Drain() {
  return (
    <>
      <RBox args={[0.13, 0.003, 0.13]} radius={0.0012} position={[0, 0.0002, 0]} material={metalMat('#c3c8cd')} castShadow={false} />
      {[-2, -1, 0, 1, 2].map((i) => (
        <RBox key={i} args={[0.09, 0.002, 0.006]} radius={0.0008} position={[0, 0.0024, i * 0.018]} material={gapMat()} castShadow={false} />
      ))}
    </>
  );
}
