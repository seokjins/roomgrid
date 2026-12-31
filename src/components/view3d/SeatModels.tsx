import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import type { PieceProps } from './CatalogModels';
import { boardMat, fabricMat, gapMat, woodMat } from './materials';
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

const RINGS = 20;
const SEG = 40;
/** 천을 이어 붙인 조각 수 */
const PANELS = 6;

/**
 * 빈백 몸통: 바닥은 평평하고 아래쪽이 퍼지며, 위로 갈수록 뒤로 모여 봉긋해지고 앉는 앞면은 오목하게 눌림.
 * 모든 정점이 가로 w · 세로 d · 높이 h 안에 들어감
 */
function beanbagGeometry(w: number, d: number, h: number): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const smooth = (a: number, b: number, v: number) => {
    const t = clampNum((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  for (let j = 0; j <= RINGS; j++) {
    const t = j / RINGS; // 0 = 바닥, 1 = 꼭대기
    const y = t < 0.5 ? h * 0.42 * (t / 0.5) ** 1.35 : h * (0.42 + 0.58 * Math.sin(((t - 0.5) / 0.5) * (Math.PI / 2)));
    const v = y / h;
    // 배가 가장 부른 높이는 아래에서 1/4 쯤
    const wide = v < 0.26 ? 0.84 + 0.16 * Math.sin((v / 0.26) * (Math.PI / 2)) : Math.sqrt(Math.max(0, 1 - ((v - 0.26) / 0.74) ** 2.1));
    const back = -0.3 * smooth(0.26, 1, v);
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const [cx, cz] = [Math.cos(a), Math.sin(a)];
      // 앞쪽(+z)의 앉는 자리: 허리 높이에서 가장 깊음
      const seat = Math.max(0, cz) ** 1.3 * smooth(0.3, 0.62, v) * (1 - smooth(0.84, 1, v));
      // 조각 이음새와, 꼭대기로 모이며 깊어지는 주름
      const seam = 1 - (0.014 + 0.05 * smooth(0.55, 0.95, v)) * Math.max(0, Math.cos(a * PANELS + 0.4)) ** 6 * smooth(0.02, 0.2, v);
      const sag = 1 + 0.012 * Math.sin(a * 3 + v * 5) * smooth(0, 0.3, v) - 0.012;
      const r = wide * (1 - 0.44 * seat) * seam * sag;
      const z = clampNum(back + r * (cz < 0 ? 1 + back * smooth(0.2, 0.6, v) : 1) * cz, -1, 1);
      position.push((cx * r * w) / 2, y, (z * d) / 2);
      uv.push((i / SEG) * Math.PI * ((w + d) / 2), y * 1.4);
      if (!j || i === SEG) continue;
      const q = j * (SEG + 1) + i;
      const p = q - SEG - 1;
      index.push(p, q, p + 1, p + 1, q, q + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // 한 바퀴 돌아 만나는 자리와 꼭대기의 음영이 이어지도록
  const n = g.attributes.normal;
  for (let j = 0; j <= RINGS; j++) {
    const [p, q] = [j * (SEG + 1), j * (SEG + 1) + SEG];
    const sum = [n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)];
    const len = Math.hypot(...sum) || 1;
    for (const i of [p, q]) n.setXYZ(i, sum[0] / len, sum[1] / len, sum[2] / len);
  }
  for (let i = 0; i <= SEG; i++) n.setXYZ(RINGS * (SEG + 1) + i, 0, 1, 0);
  return g;
}

/** 빈백: 천 몸통 + 꼭대기 손잡이 끈. 바닥에 닿는 곳에 옅은 그늘 */
export function Beanbag({ w, d, h, tint }: PieceProps) {
  const fabric = tint ?? FURNITURE_CATALOG.beanbag.color;
  const body = h - 0.012;
  const geometry = useGeometry(() => beanbagGeometry(w, d, body), [w, d, body]);
  return (
    <>
      <mesh geometry={geometry} material={fabricMat(fabric)} castShadow receiveShadow />
      <Turned profile={discProfile(Math.min(w, d) * 0.4, 0.001, 0.012)} seg={28} material={gapMat()} />
      <SoftBox args={[0.1, 0.026, 0.028]} radius={0.011} position={[0, h - 0.013, -d * 0.15]} material={fabricMat(toneColor(fabric, -0.2))} />
    </>
  );
}
