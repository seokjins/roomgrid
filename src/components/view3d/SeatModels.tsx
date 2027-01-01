import type { Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import type { PieceProps } from './CatalogModels';
import { useSharedGeometry } from './geometryPool';
import { Apron, CORNERS, Glide } from './joinery';
import { boardMat, boucleMat, fabricMat, woodMat } from './materials';
import { RBox } from './parts';
import { Ball, Hoop, Rod, Turned, WIDE, discProfile } from './pieces';
import { SoftBox, softBoxGeometry } from './soft';
import { Cushion } from './upholstery';

/**
 * 스툴·식탁 의자 (좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점).
 * 식탁 의자는 책상 의자처럼 앉은 사람이 -z 를 봄(등받이 +z).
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
