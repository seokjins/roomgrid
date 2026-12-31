import { BufferGeometry, Float32BufferAttribute, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import type { PieceProps } from './CatalogModels';
import { useSharedGeometry } from './geometryPool';
import { Apron, CORNERS, Glide, TaperLegs } from './joinery';
import { boardMat, boucleMat, fabricMat, woodMat } from './materials';
import { RBox, type V3 } from './parts';
import { Ball, Hoop, Rod, Turned, WIDE, cordGeometry, discProfile } from './pieces';
import { SoftBox, softBoxGeometry } from './soft';
import { Cushion, WrapShell } from './upholstery';

/**
 * 스툴·식탁 의자·1인 소파·빈백 (좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점).
 * 식탁 의자는 책상 의자처럼 앉은 사람이 -z 를 보고(등받이 +z), 1인 소파·빈백은 2인 소파처럼 앞이 +z.
 */

const clampNum = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/* ---------- 스툴 ---------- */

/** 원형 스툴: 도톰한 둥근 부클레 방석 + 살짝 벌어진 원목 다리 넷 + 십자 보강재 */
export function RoundStool({ w, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.roundStool;
  const fabric = tint ?? color;
  const wood = woodMat(accent, true);
  const r = w / 2;
  const pad = 0.08;
  const under = h - pad;
  const top = (r - 0.055) * Math.SQRT1_2;
  const foot = (r - 0.014) * Math.SQRT1_2;
  const brace = under * 0.36;
  const at = foot + (top - foot) * (brace / under);
  return (
    <>
      {/* 옆이 둥글게 부푼 방석: 아래는 살짝 오므라들고 윗면은 가운데가 볼록함 */}
      <Turned
        seg={WIDE}
        profile={[
          [0, under],
          [r - 0.032, under],
          [r - 0.014, under + 0.007],
          [r - 0.003, under + 0.022],
          [r, under + 0.036],
          [r - 0.004, under + 0.051],
          [r - 0.016, under + 0.064],
          [r - 0.036, under + 0.0725],
          [r * 0.5, under + 0.0785],
          [0, h],
        ]}
        material={boucleMat(fabric)}
      />
      {/* 방석과 받침 사이의 파이핑 */}
      <Hoop r={r - 0.016} tube={0.004} seg={WIDE} position={[0, under + 0.004, 0]} rotation={[Math.PI / 2, 0, 0]} material={fabricMat(toneColor(fabric, -0.14))} castShadow={false} />
      <Turned profile={discProfile(r - 0.024, under - 0.02, under + 0.002)} material={woodMat(accent)} />
      {CORNERS.map(([x, z]) => (
        <group key={`${x}${z}`}>
          <Rod from={[x * foot, 0.004, z * foot]} to={[x * top, under - 0.012, z * top]} r={0.0105} r2={0.017} seg={16} material={wood} />
          <Glide x={x * foot} z={z * foot} r={0.0105} />
        </group>
      ))}
      {[1, -1].map((s) => (
        <Rod key={s} from={[-at, brace, -at * s]} to={[at, brace, at * s]} r={0.008} seg={12} material={wood} />
      ))}
    </>
  );
}

/** 사각 스툴: 파이핑을 두른 도톰한 부클레 방석 + 네 귀의 둥근 다리 + 바닥 가까이 두른 발걸이 */
export function SquareStool({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.squareStool;
  const fabric = tint ?? color;
  const wood = woodMat(accent, true);
  const pad = 0.08;
  const puff = 0.01;
  const under = h - pad - puff;
  const leg = 0.028;
  const [x, z] = [w / 2 - leg / 2 - 0.01, d / 2 - leg / 2 - 0.01];
  return (
    <>
      <Cushion args={[w, pad, d]} radius={0.034} puff={puff} plump={0.006} wrinkle={0.001} position={[0, under + pad / 2, 0]} material={boucleMat(fabric)} welt={fabricMat(toneColor(fabric, -0.14))} />
      <Apron x={x} z={z} y={under + 0.004} h={0.036} t={0.02} material={woodMat(accent)} />
      {CORNERS.map(([sx, sz]) => (
        <group key={`${sx}${sz}`}>
          <RBox args={[leg, under - 0.002, leg]} radius={0.008} position={[sx * x, under / 2 + 0.003, sz * z]} material={wood} />
          <Glide x={sx * x} z={sz * z} r={0.0125} />
        </group>
      ))}
      <Apron x={x} z={z} y={0.096} h={0.02} t={0.016} material={woodMat(accent)} />
    </>
  );
}

/* ---------- 식탁 의자 ---------- */

/** 등받이가 뒤로 기운 각도 (7.4°) */
const LEAN = 0.13;

/** 등을 감싸도록 가운데가 뒤로 휜 둥근 나무 등판. crown = 윗변 가운데가 솟은 높이 */
function BackRail({ w, h, y, z, bend, crown = 0, material }: { w: number; h: number; y: number; z: number; bend: number; crown?: number; material: Material }) {
  const geometry = useSharedGeometry(`rail|${w}|${h}|${bend}|${crown}`, () =>
    softBoxGeometry(w, h, 0.022, { radius: 0.0095, cell: 0.036 }, (px, py, pz) => {
      const arc = 1 - (px / (w / 2)) ** 2;
      return [px, py + (py > 0 ? crown * (arc - 1) : 0), pz + bend * arc];
    }),
  );
  return <mesh geometry={geometry} position={[0, y, z]} rotation={[LEAN, 0, 0]} material={material} castShadow receiveShadow />;
}

/** 등받이 의자: 둥글게 깎은 나무 골조 + 도톰한 패브릭 방석. 고른 색은 나무 골조에 */
export function DiningChair({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.diningChair;
  const wood = boardMat(tint ?? color, true);
  const across = boardMat(tint ?? color);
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
  const seatD = seatZ - front + 0.05;
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Rod from={[s * x, 0.004, front - 0.012]} to={[s * (x - 0.006), board, front + 0.004]} r={0.0115} r2={0.018} seg={16} material={wood} />
          {/* 뒷다리는 좌판 옆을 지나 등받이 기둥으로 이어짐 */}
          <Rod from={[s * x, 0.004, topZ]} to={[s * (x - 0.004), seatY, seatZ]} r={0.012} r2={0.0165} seg={16} material={wood} />
          <Rod from={[s * (x - 0.004), seatY - 0.01, seatZ]} to={[s * (x - 0.004), h - 0.012, zAt(h - 0.012)]} r={0.0165} r2={0.011} seg={16} material={wood} />
          <Ball r={0.0165} seg={14} position={[s * (x - 0.004), seatY - 0.004, seatZ]} material={wood} />
          <Rod from={[s * (x - 0.003), seatY * 0.42, front - 0.004]} to={[s * (x - 0.003), seatY * 0.42, seatZ + (topZ - seatZ) * 0.58]} r={0.0085} seg={10} material={wood} />
          <Glide x={s * x} z={front - 0.012} r={0.011} />
          <Glide x={s * x} z={topZ} r={0.0115} />
        </group>
      ))}
      {/* 좌판 틀 + 도톰한 방석 */}
      <RBox args={[w - 0.05, 0.028, seatD]} radius={0.01} position={[0, board, (seatZ + front) / 2 - 0.006]} material={across} />
      <SoftBox args={[w - 0.062, 0.042, seatD - 0.026]} radius={0.02} puff={0.006} plump={0.004} position={[0, seatY - 0.006, (seatZ + front) / 2 - 0.009]} material={fabricMat(accent)} />
      <BackRail w={w - 0.054} h={railH} y={railY} z={zAt(railY)} bend={bend} crown={0.012} material={across} />
      <BackRail w={w - 0.066} h={0.036} y={lowY} z={zAt(lowY)} bend={bend * 0.8} material={across} />
    </>
  );
}

/* ---------- 1인용 소파 ---------- */

/** 1인용 소파: 팔걸이가 등받이로 이어지는 둥근 몸통 + 도톰한 좌방석 + 기댄 등쿠션 + 허리 쿠션 */
export function Armchair({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.armchair;
  const fabric = tint ?? color;
  const cloth = boucleMat(fabric);
  const welt = fabricMat(toneColor(fabric, -0.16));
  const legH = 0.12;
  const t = Math.min(0.14, w * 0.175);
  const seatY = clampNum(h * 0.54, 0.38, 0.46);
  const armTop = Math.min(h - 0.1, seatY + 0.17);
  const inner = w - t * 2;
  const pad = 0.165;
  const baseTop = seatY - pad + 0.012;
  const seatD = d - t - 0.012;
  const backT = 0.13;
  const backH = h - seatY - 0.02;
  const pillow = Math.min(0.42, inner * 0.8);
  // 등쿠션은 뒤로 7° 기대고, 허리 쿠션은 그 앞에 기댐
  const lean = 0.125;
  const backZ = -d / 2 + t * 0.95 + backT / 2;
  return (
    <>
      <TaperLegs x={w / 2 - 0.1} z={d / 2 - 0.1} h={legH + 0.02} r={0.021} splay={0.022} color={accent} />
      {/* 좌방석을 받치는 아랫단: 앞에서만 보이고, 옆과 뒤는 둥근 몸통 안쪽에 숨음 */}
      <SoftBox args={[inner + 0.03, baseTop - legH, d - t * 1.5]} radius={0.03} position={[0, (legH + baseTop) / 2, t * 0.75 - 0.022]} material={cloth} />
      <WrapShell size={{ w, d, y0: legH + 0.012, arm: armTop, top: h, t }} material={cloth} welt={welt} />
      <Cushion args={[inner - 0.004, pad, seatD]} radius={0.055} puff={0.02} plump={0.012} wrinkle={0.002} seed={2.2} position={[0, seatY - pad / 2, d / 2 - 0.006 - seatD / 2]} material={cloth} welt={welt} />
      <Cushion args={[inner - 0.03, backT, backH]} radius={0.052} puff={0.024} plump={0.01} wrinkle={0.002} seed={5.1} position={[0, seatY + backH / 2, backZ]} rotation={[Math.PI / 2 - lean, 0, 0]} material={cloth} welt={welt} />
      <SoftBox args={[pillow, 0.15, pillow * 0.62]} radius={0.05} pillow wrinkle={0.005} cell={0.035} seed={8.2} position={[0.02, seatY + pillow * 0.3, backZ + backT / 2 + 0.075]} rotation={[Math.PI / 2 - 0.34, 0.06, 0]} material={fabricMat(toneColor(fabric, 0.5))} />
    </>
  );
}

/* ---------- 빈백 ---------- */

/** 둘레를 나눈 수: 박음질한 여섯 폭 × 폭마다 여섯 칸. 위아래는 앉는 자리의 굴곡이 꺾여 보이지 않게 30칸 (삼각형 약 2,200개) */
const PANELS = 6;
const CELLS = 6;
const RINGS = 30;
/** 등받이 꼭대기의 앞뒤 자리 (-1 = 뒤 끝, 1 = 앞 끝) */
const PEAK = -0.42;
/** 배가 가장 부른 높이 (그 자리 윗면 높이에 대한 비율). 낮을수록 바닥에 퍼져 눌린 무게감이 남 */
const BELLY = 0.26;
/** 바닥에 닿는 밑면의 크기 (배 둘레에 대한 비율) */
const FOOT = 0.9;

const ease = (a: number, b: number, v: number) => {
  const t = clampNum((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 윗면 높이 (전체 높이에 대한 비율): 뒤는 봉긋한 등받이, 앞은 낮고 가운데가 눌린 앉는 자리 */
const loungeTop = (x: number, z: number) => {
  const back = ease(0.2, PEAK, z) * Math.exp(-((Math.abs(x) / 0.88) ** 3.4));
  const dent = 0.185 * Math.exp(-(((z - 0.24) / 0.37) ** 2) - (x / 0.54) ** 2);
  return 0.52 + 0.48 * back - dent;
};

/** 몸통 겉면의 한 점. a = 둘레 방향(0 = 앞), j = 위(꼭지)에서 아래(밑면 가운데)까지. 규격이 달라도 모양이 같고, 가로 w · 세로 d · 높이 h 안에 들어감 */
function beanbagPoint(w: number, d: number, h: number, a: number, j: number, seam: boolean): V3 {
  const tilt = (j / RINGS) * Math.PI;
  const upper = tilt <= Math.PI / 2;
  // 아래 반구: 배에서 바닥으로 말려 들어가는 옆면 → 평평한 밑면
  const under = clampNum((tilt / Math.PI - 0.5) / 0.22, 0, 1) * (Math.PI / 2);
  const r = upper ? Math.sin(tilt) ** 0.9 : under < Math.PI / 2 ? 1 - (1 - FOOT) * (1 - Math.cos(under)) : FOOT * Math.max(0, (1 - tilt / Math.PI) / 0.28);
  const rise = upper ? BELLY + (1 - BELLY) * Math.cos(tilt) ** 0.62 : BELLY * (1 - Math.sin(under));
  // 폭 사이 이음선은 살짝 안으로 당겨지고, 폭 가운데는 통통하게 부풂
  const pull = seam ? 1 - 0.034 * Math.sin(Math.min(tilt, Math.PI * 0.62) * 1.55) : 1;
  const x = Math.sin(a) * r * pull;
  const z = Math.cos(a) * r * pull + (upper ? PEAK * (1 - r * r) : 0);
  return [(x * w) / 2, Math.max(0, rise * loungeTop(x, z) * h), (z * d) / 2];
}

/** 빈백 몸통: 물방울 라운지 형태. 아래는 바닥(y = 0)에 넓고 평평하게 붙음. 천 무늬는 폭마다 따로 재단한 것처럼 입힘 */
function beanbagGeometry(w: number, d: number, h: number): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const row = CELLS + 1;
  const at = (panel: number, j: number, i: number) => (panel * (RINGS + 1) + j) * row + i;
  for (let panel = 0; panel < PANELS; panel++) {
    let down = 0;
    let last: V3 | null = null;
    for (let j = 0; j <= RINGS; j++) {
      const pts = Array.from({ length: row }, (_, i) => beanbagPoint(w, d, h, ((panel + i / CELLS) / PANELS) * Math.PI * 2, j, i % CELLS === 0));
      const middle = pts[CELLS / 2];
      if (last) down += Math.hypot(middle[0] - last[0], middle[1] - last[1], middle[2] - last[2]);
      last = middle;
      let across = 0;
      const reach = pts.map((p, i) => (across += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) : 0));
      pts.forEach((p, i) => {
        position.push(...p);
        uv.push(reach[i] - across / 2 + panel * 0.37, down);
        if (!i || !j) return;
        const [q, b] = [at(panel, j, i), at(panel, j - 1, i)];
        index.push(b - 1, q - 1, q, b - 1, q, b);
      });
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // 폭이 만나는 이음선과 꼭지의 음영이 이어지도록
  const n = g.attributes.normal;
  const blend = (ids: number[]) => {
    const v = ids.reduce((sum, k) => sum.add(new Vector3(n.getX(k), n.getY(k), n.getZ(k))), new Vector3()).normalize();
    for (const k of ids) n.setXYZ(k, v.x, v.y, v.z);
  };
  for (let panel = 0; panel < PANELS; panel++) for (let j = 1; j < RINGS; j++) blend([at(panel, j, CELLS), at((panel + 1) % PANELS, j, 0)]);
  blend(Array.from({ length: PANELS * row }, (_, k) => at(Math.floor(k / row), 0, k % row)));
  return g;
}

/** 폭 사이를 박음질한 파이핑: 꼭지에서 바닥에 닿기 직전까지 */
function beanbagSeams(w: number, d: number, h: number): BufferGeometry {
  const cords = Array.from({ length: PANELS }, (_, k) =>
    cordGeometry([0.3, 0.7, ...Array.from({ length: Math.round(RINGS * 0.68) }, (_, j) => j + 1)].map((j) => beanbagPoint(w, d, h, (k / PANELS) * Math.PI * 2, j, true)), 0.0042, false, 4),
  );
  const g = mergeGeometries(cords);
  cords.forEach((c) => c.dispose());
  return g;
}

/** 빈백: 부클레 천 몸통 + 꼭지의 작은 천 고리 */
export function Beanbag({ w, d, h, tint }: PieceProps) {
  const fabric = tint ?? FURNITURE_CATALOG.beanbag.color;
  const loop = 0.034;
  const body = h - loop;
  const geometry = useSharedGeometry(`beanbag|${w}|${d}|${body}`, () => beanbagGeometry(w, d, body));
  const seams = useSharedGeometry(`beanbagseam|${w}|${d}|${body}`, () => beanbagSeams(w, d, body));
  const at: V3 = [0, body, (PEAK * d) / 2];
  return (
    <>
      <mesh geometry={geometry} material={boucleMat(fabric)} castShadow receiveShadow />
      <mesh geometry={seams} material={fabricMat(toneColor(fabric, -0.18))} receiveShadow />
      <Turned profile={[[0, -0.012], [0.03, -0.012], [0.027, -0.002], [0.016, 0.002], [0, 0.003]]} seg={18} position={at} material={fabricMat(toneColor(fabric, -0.18))} />
      <Hoop r={0.0275} tube={0.006} arc={Math.PI} seg={14} position={at} material={fabricMat(toneColor(fabric, -0.18))} />
    </>
  );
}
