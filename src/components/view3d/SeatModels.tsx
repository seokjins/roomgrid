import { BoxGeometry, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import type { PieceProps } from './CatalogModels';
import { boardMat, fabricMat, woodMat } from './materials';
import { RBox } from './parts';
import { Rod, Turned, discProfile, useGeometry } from './pieces';
import { SoftBox } from './soft';

/**
 * 스툴·식탁 의자·1인 소파·빈백 (좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점).
 * 식탁 의자는 책상 의자처럼 앉은 사람이 -z 를 보고(등받이 +z), 1인 소파·빈백은 2인 소파처럼 앞이 +z.
 */

const clampNum = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const CORNERS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

/* ---------- 스툴 ---------- */

/** 원형 스툴: 도톰한 둥근 방석 + 살짝 벌어진 다리 넷 + 십자 보강재 */
export function RoundStool({ w, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.roundStool;
  const wood = woodMat(accent);
  const r = w / 2;
  const pad = 0.075;
  const under = h - pad;
  const top = (r - 0.055) * Math.SQRT1_2;
  const foot = (r - 0.012) * Math.SQRT1_2;
  const brace = under * 0.36;
  const at = foot + (top - foot) * (brace / under);
  return (
    <>
      {/* 옆이 둥글게 부푼 방석: 아래는 살짝 오므라들고 윗면은 가운데가 볼록함 */}
      <Turned
        profile={[
          [0, under],
          [r - 0.03, under],
          [r - 0.012, under + 0.008],
          [r - 0.002, under + 0.024],
          [r, under + 0.036],
          [r - 0.004, under + 0.05],
          [r - 0.017, under + 0.062],
          [r - 0.04, under + 0.069],
          [r * 0.45, under + 0.074],
          [0, h],
        ]}
        material={fabricMat(tint ?? color)}
      />
      <Turned profile={discProfile(r - 0.022, under - 0.018, under + 0.002)} seg={28} material={wood} />
      {CORNERS.map(([x, z]) => (
        <Rod key={`${x}${z}`} from={[x * foot, 0, z * foot]} to={[x * top, under - 0.012, z * top]} r={0.011} r2={0.016} material={wood} />
      ))}
      {[1, -1].map((s) => (
        <Rod key={s} from={[-at, brace, -at * s]} to={[at, brace, at * s]} r={0.008} seg={10} material={wood} />
      ))}
    </>
  );
}

/** 사각 스툴: 도톰한 방석 + 네 귀의 곧은 다리 + 바닥 가까이 두른 프레임 */
export function SquareStool({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.squareStool;
  const wood = woodMat(accent);
  const pad = 0.085;
  const under = h - pad + 0.008;
  const leg = 0.026;
  const [x, z] = [w / 2 - leg / 2 - 0.008, d / 2 - leg / 2 - 0.008];
  return (
    <>
      <SoftBox args={[w, pad - 0.008, d]} radius={0.03} puff={0.008} wrinkle={0.001} position={[0, h - 0.008 - (pad - 0.008) / 2, 0]} material={fabricMat(tint ?? color)} />
      <RBox args={[w - 0.03, 0.03, d - 0.03]} radius={0.004} position={[0, under - 0.018, 0]} material={wood} />
      {CORNERS.map(([sx, sz]) => (
        <RBox key={`${sx}${sz}`} args={[leg, under - 0.006, leg]} radius={0.004} position={[sx * x, (under - 0.006) / 2, sz * z]} material={wood} />
      ))}
      {[-1, 1].map((s) => (
        <group key={s}>
          <RBox args={[x * 2, 0.018, 0.016]} radius={0.003} position={[0, 0.085, s * z]} material={wood} />
          <RBox args={[0.016, 0.018, z * 2]} radius={0.003} position={[s * x, 0.085, 0]} material={wood} />
        </group>
      ))}
    </>
  );
}

/* ---------- 식탁 의자 ---------- */

/** 등을 감싸도록 가운데가 뒤로 휜 나무 등판 */
function BackRail({ w, h, y, z, bend, material }: { w: number; h: number; y: number; z: number; bend: number; material: ReturnType<typeof boardMat> }) {
  const geometry = useGeometry(() => {
    const g = new BoxGeometry(w, h, 0.018, 14, 1, 1);
    const { position: p, uv } = g.attributes;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + bend * (1 - (p.getX(i) / (w / 2)) ** 2));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getY(i));
    g.computeVertexNormals();
    return g;
  }, [w, h, bend]);
  return <mesh geometry={geometry} position={[0, y, z]} rotation={[LEAN, 0, 0]} material={material} castShadow receiveShadow />;
}
/** 등받이가 뒤로 기운 각도 */
const LEAN = 0.13;

/** 등받이 의자: 나무 골조 + 얇은 패브릭 방석. 고른 색은 나무 골조에 */
export function DiningChair({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.diningChair;
  const wood = boardMat(tint ?? color);
  const seatY = clampNum(h * 0.56, 0.42, 0.48);
  const board = seatY - 0.03;
  const [x, front] = [w / 2 - 0.03, -d / 2 + 0.035];
  const bend = 0.022;
  // 기둥 꼭대기에서 휜 등판이 가구 크기를 넘지 않게
  const topZ = d / 2 - 0.02 - bend;
  const seatZ = topZ - (h - seatY) * Math.tan(LEAN);
  const railH = clampNum((h - seatY) * 0.36, 0.09, 0.16);
  const zAt = (y: number) => seatZ + (y - seatY) * Math.tan(LEAN);
  const railY = h - railH / 2;
  const lowY = seatY + (h - seatY) * 0.36;
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Rod from={[s * x, 0, front - 0.012]} to={[s * (x - 0.006), board, front + 0.004]} r={0.011} r2={0.017} material={wood} />
          {/* 뒷다리는 좌판 옆을 지나 등받이 기둥으로 이어짐 */}
          <Rod from={[s * x, 0, topZ]} to={[s * (x - 0.004), seatY, seatZ]} r={0.012} r2={0.016} material={wood} />
          <Rod from={[s * (x - 0.004), seatY - 0.01, seatZ]} to={[s * (x - 0.004), h - 0.012, zAt(h - 0.012)]} r={0.016} r2={0.011} material={wood} />
          <Rod from={[s * (x - 0.003), seatY * 0.42, front - 0.004]} to={[s * (x - 0.003), seatY * 0.42, seatZ + (topZ - seatZ) * 0.58]} r={0.008} seg={8} material={wood} />
        </group>
      ))}
      <RBox args={[w - 0.05, 0.024, seatZ - front + 0.05]} radius={0.01} position={[0, board, (seatZ + front) / 2 - 0.006]} material={wood} />
      <SoftBox args={[w - 0.064, 0.034, seatZ - front + 0.02]} radius={0.016} puff={0.007} position={[0, seatY - 0.006, (seatZ + front) / 2 - 0.01]} material={fabricMat(accent)} />
      <BackRail w={w - 0.054} h={railH} y={railY} z={zAt(railY)} bend={bend} material={wood} />
      <BackRail w={w - 0.066} h={0.034} y={lowY} z={zAt(lowY)} bend={bend * 0.8} material={wood} />
    </>
  );
}

/* ---------- 1인용 소파 ---------- */

/** 1인용 소파: 둥글게 감싼 팔걸이·등받이 + 도톰한 좌방석 + 기댄 등쿠션 */
export function Armchair({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.armchair;
  const fabric = tint ?? color;
  const cloth = fabricMat(fabric);
  const wood = woodMat(accent);
  const legH = 0.13;
  const arm = Math.min(0.13, w * 0.165);
  const back = Math.min(0.15, d * 0.19);
  const seatY = clampNum(h * 0.54, 0.38, 0.46);
  const armTop = Math.min(h - 0.1, seatY + 0.16);
  const inner = w - arm * 2;
  const seatD = d - back - 0.01;
  const backH = h - seatY + 0.02;
  const baseH = seatY - 0.13 - legH;
  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <Rod key={`${sx}${sz}`} from={[sx * (w / 2 - 0.045), 0, sz * (d / 2 - 0.045)]} to={[sx * (w / 2 - 0.075), legH + 0.02, sz * (d / 2 - 0.075)]} r={0.011} r2={0.02} material={wood} />
      ))}
      <SoftBox args={[w - arm * 0.7, baseH, d - 0.03]} radius={0.03} position={[0, legH + baseH / 2, 0]} material={cloth} />
      <SoftBox args={[w - 0.03, h - legH - 0.03, back]} radius={0.068} puff={0.006} position={[0, legH + (h - legH - 0.03) / 2, -d / 2 + back / 2]} material={cloth} />
      {[-1, 1].map((s) => (
        <SoftBox key={s} args={[arm, armTop - legH, d - 0.02]} radius={0.055} puff={0.01} position={[s * (w / 2 - arm / 2), (armTop + legH) / 2, 0.008]} material={cloth} />
      ))}
      <SoftBox args={[inner - 0.006, 0.17, seatD]} radius={0.055} puff={0.02} wrinkle={0.003} seed={2.2} position={[0, seatY - 0.095, d / 2 - 0.004 - seatD / 2]} material={cloth} />
      <SoftBox args={[inner - 0.012, 0.15, backH]} radius={0.062} puff={0.03} wrinkle={0.004} seed={5.1} position={[0, seatY + backH / 2 - 0.03, -d / 2 + back + 0.05]} rotation={[Math.PI / 2 - 0.15, 0, 0]} material={fabricMat(toneColor(fabric, 0.12))} />
    </>
  );
}

/* ---------- 빈백 ---------- */

/** 구체를 나눈 수 (세로선 · 위아래). 삼각형 약 800개 */
const SEG = 24;
const RINGS = 18;
/** 등받이 꼭대기의 앞뒤 자리 (-1 = 뒤 끝, 1 = 앞 끝) */
const PEAK = -0.4;
/** 배가 가장 부른 높이 (그 자리 윗면 높이에 대한 비율) */
const BELLY = 0.3;

const ease = (a: number, b: number, v: number) => {
  const t = clampNum((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 윗면 높이 (전체 높이에 대한 비율): 뒤는 봉긋한 등받이, 앞은 낮고 가운데가 눌린 앉는 자리 */
const loungeTop = (x: number, z: number) => {
  const back = ease(0.24, PEAK, z) * Math.exp(-(Math.abs(x / 0.92) ** 3));
  const dent = 0.13 * Math.exp(-(((z - 0.2) / 0.36) ** 2) - (x / 0.52) ** 2);
  return 0.5 + 0.5 * back - dent;
};

/**
 * 빈백 몸통: 구체의 정점을 옮겨 만든 물방울 라운지 형태. 아래는 바닥(y = 0)에 넓고 평평하게 붙음.
 * 비율로만 계산해 규격이 달라도 모양이 같고, 모든 정점이 가로 w · 세로 d · 높이 h 안에 들어감
 */
function beanbagGeometry(w: number, d: number, h: number): BufferGeometry {
  const g = new SphereGeometry(1, SEG, RINGS);
  const { position: p, normal: n, uv } = g.attributes;
  for (let j = 0; j <= RINGS; j++) {
    const tilt = (j / RINGS) * Math.PI;
    const upper = tilt <= Math.PI / 2;
    // 아래 반구: 배에서 바닥으로 말려 들어가는 옆면 → 평평한 밑면
    const under = clampNum((tilt / Math.PI - 0.5) / 0.22, 0, 1) * (Math.PI / 2);
    const r = upper ? Math.sin(tilt) ** 0.9 : under < Math.PI / 2 ? 1 - 0.16 * (1 - Math.cos(under)) : 0.84 * Math.max(0, (1 - tilt / Math.PI) / 0.28);
    const rise = upper ? BELLY + (1 - BELLY) * Math.cos(tilt) ** 0.7 : BELLY * (1 - Math.sin(under));
    for (let i = 0; i <= SEG; i++) {
      const at = j * (SEG + 1) + i;
      const a = (i / SEG) * Math.PI * 2;
      // 꼭지로 모이는 옅은 봉제 주름
      const crease = upper ? 1 - 0.022 * (0.5 + 0.5 * Math.cos(a * 6)) * Math.sin(tilt * 2) : 1;
      const x = Math.sin(a) * r * crease;
      const z = Math.cos(a) * r * crease + (upper ? PEAK * (1 - r * r) : 0);
      p.setXYZ(at, (x * w) / 2, Math.max(0, rise * loungeTop(x, z) * h), (z * d) / 2);
      uv.setXY(at, (i / SEG) * Math.PI * ((w + d) / 2), (j / RINGS) * (h + d / 2));
    }
  }
  g.computeVertexNormals();
  // 한 바퀴 돌아 만나는 세로선과 꼭지의 음영이 이어지도록
  const blend = (ids: number[]) => {
    const v = ids.reduce((sum, k) => sum.add(new Vector3(n.getX(k), n.getY(k), n.getZ(k))), new Vector3()).normalize();
    for (const k of ids) n.setXYZ(k, v.x, v.y, v.z);
  };
  for (let j = 1; j < RINGS; j++) blend([j * (SEG + 1), j * (SEG + 1) + SEG]);
  blend(Array.from({ length: SEG + 1 }, (_, i) => i));
  g.computeBoundingSphere();
  return g;
}

/** 빈백: 천 몸통 + 꼭지의 작은 천 고리 */
export function Beanbag({ w, d, h, tint }: PieceProps) {
  const fabric = tint ?? FURNITURE_CATALOG.beanbag.color;
  const loop = 0.034;
  const body = h - loop;
  const geometry = useGeometry(() => beanbagGeometry(w, d, body), [w, d, body]);
  return (
    <>
      <mesh geometry={geometry} material={fabricMat(fabric)} castShadow receiveShadow />
      <mesh position={[0, body - 0.008, (PEAK * d) / 2]} scale={[1, 1, 1.7]} material={fabricMat(toneColor(fabric, -0.18))} castShadow receiveShadow>
        <torusGeometry args={[0.034, 0.008, 6, 14, Math.PI]} />
      </mesh>
    </>
  );
}
