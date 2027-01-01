import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { mixColor } from '../../lib/colors';
import { sofaSeats } from '../../lib/furnitureSize';
import { Pad, Pillow } from './cushions';
import { ArchFrame, RailFrame, SplayLeg } from './frames';
import { CORNERS, brass } from './joinery';
import { fabricMat, gapMat, metalMat, woodMat } from './materials';
import { RBox, type V3 } from './parts';
import { Slab } from './pieces';
import { Barrel, BarrelPlinth, SlopeArm, type BarrelShape } from './seating';
import { between, ticks } from './skin';
import { pale, partner } from './tones';

/** 2인 소파·소파베드·1인용 소파. 좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점, 앞 = +z */

interface SofaProps {
  w: number;
  d: number;
  h: number;
  /** 직접 고른 색 = 소파 천. 다리·나무 틀은 그대로 두고, 파이핑과 포인트 쿠션은 이 색에 맞춰 따라감 */
  tint?: string;
}

/** 등받이 7도 · 팔걸이 6도 */
const BACK_ANGLE = (7 * Math.PI) / 180;
const BACK = Math.tan(BACK_ANGLE);
const ARM = Math.tan((6 * Math.PI) / 180);

/** 방석 밑 깊숙한 곳의 그늘진 천: 소파 천과 같은 색을 어둡게 눌러, 검은 구멍처럼 보이지 않게 함 */
const dimMat = (fabric: string) => fabricMat(mixColor(fabric, '#17120e', 0.68));

const seatHeight = (h: number) => between(h * 0.56, 0.35, 0.46);

/** 포인트 쿠션이 선 각도 (네모난 것 · 길쭉한 것. 90도 = 곧게 섬)와, 등받이보다 높이 솟지 않는 크기 */
const LOLL = 1.08;
const PROP = 1.16;
const cushionFor = (h: number, seatY: number, most: number) => Math.min(most, (h - seatY - 0.022) / (Math.sin(LOLL) + 0.06));

/** 윗변의 안쪽 귀가 등쿠션에 살짝 묻히도록, 밑변을 등쿠션 앞면에서 띄우는 거리 */
const leanOut = (w: number, d: number, yaw: number, tilt: number) => d * Math.cos(tilt) + (w / 2) * Math.sin(Math.abs(yaw)) - 0.014;

/** 등쿠션에 비스듬히 기댄 포인트 쿠션. at = 밑변이 닿는 자리, yaw = 안쪽을 보는 각도, tilt = 선 각도 */
function Leant({ at: [x, y, z], w, d = w, t = 0.14, yaw, tilt, turn, color, seed }: { at: V3; w: number; d?: number; t?: number; yaw: number; tilt: number; turn: number; color: string; seed: number }) {
  return (
    <group position={[x, y, z]} rotation={[0, yaw, 0]}>
      <Pillow w={w} d={d} t={t} pinch={0.075} chop={d > 0.34 ? 0.016 : 0} seed={seed} position={[0, (d / 2) * Math.sin(tilt) * 0.94, (-d / 2) * Math.cos(tilt)]} rotation={[tilt, turn, 0]} material={fabricMat(color)} welt={fabricMat(color)} />
    </group>
  );
}

/** 2인 소파: 바깥으로 기운 팔걸이 + 뒤로 기운 등받이 + 나눈 방석·등쿠션 + 가는 나무 틀과 벌어진 다리 */
export function Sofa({ w, d, h, tint }: SofaProps) {
  const { color, accent } = FURNITURE_CATALOG.sofa;
  const fabric = tint ?? color;
  const cloth = fabricMat(fabric);
  const welt = fabricMat(partner(fabric, 0.16));
  const wood = woodMat(accent);
  const seatY = seatHeight(h);
  const pad = 0.155;
  const deckH = 0.085;
  const y0 = seatY - pad - deckH;
  const railH = 0.026;
  const armT = Math.min(0.12, w * 0.092);
  const armTop = Math.min(h - 0.09, seatY + 0.175);
  const armH = armTop - y0;
  const armLean = armH * ARM;
  // 가장 바깥으로 나온 자리(둥근 윗변 바로 밑)가 가구의 가로 끝에 닿게
  const armX = w / 2 - armLean - armT / 2 + 0.005 + (armLean * 0.046) / armH;
  const backT = 0.085;
  const backH = (h - 0.055 - y0) / Math.cos(BACK_ANGLE);
  const backFoot = -d / 2 + backH * Math.sin(BACK_ANGLE) + backT / 2;
  // 방석이 놓이는 안쪽 폭: 방석 밑면 높이에서 잰 팔걸이 사이
  const inner = (armX + (armLean * deckH) / armH - armT / 2) * 2 + 0.012;
  const seats = sofaSeats(w * 100);
  const sw = inner / seats;
  const front = d / 2 - 0.006;
  /** 등받이 앞면의 자리 (높이 y 에서) */
  const faceAt = (y: number) => backFoot + backT / 2 - (y - y0) * BACK;
  const backPad = 0.13;
  const seatBack = faceAt(seatY - pad) - 0.01;
  const seatD = front - seatBack;
  const tall = h - seatY + 0.03;
  const lean = (8.5 * Math.PI) / 180;
  const backY = seatY - 0.03 + (tall / 2) * Math.cos(lean);
  const backZ = faceAt(backY) + backPad / 2 + 0.004;
  /** 등쿠션 앞면의 자리 (높이 y 에서) */
  const sitAt = (y: number) => backZ + backPad / 2 + 0.03 - (y - backY) * Math.tan(lean);
  const foot = { x: w / 2 - armLean - 0.07, back: backFoot + 0.02, front: d / 2 - 0.085 };
  const rail = { back: backFoot - backT / 2 + 0.006, front: d / 2 - 0.035 };
  const small = cushionFor(h, seatY, Math.min(0.42, sw * 0.72));
  const bolster = { w: Math.min(0.46, sw * 0.8), d: Math.min(0.28, small * 0.7) };
  const mid = (front + seatBack) / 2;
  const spots = [
    { x: -inner / 2 + small * 0.6, z: sitAt(seatY + small * Math.sin(LOLL)) + leanOut(small, small, 0.26, LOLL), w: small },
    { x: inner / 2 - bolster.w * 0.6, z: sitAt(seatY + bolster.d * Math.sin(PROP)) + leanOut(bolster.w, bolster.d, 0.2, PROP), w: bolster.w },
  ];
  return (
    <>
      {/* 가는 나무 틀 + 끝에 황동 캡을 씌운 벌어진 다리 */}
      <RailFrame w={(w / 2 - armLean - 0.022) * 2} d={rail.front - rail.back} h={railH} band={0.022} front={0.03} position={[0, y0, (rail.front + rail.back) / 2]} material={wood} />
      {CORNERS.map(([sx, sz]) => (
        <SplayLeg key={`${sx}${sz}`} h={y0 - 0.002} r={0.019} out={[sx * 0.032, sz * 0.028]} x={sx * foot.x} z={sz > 0 ? foot.front : foot.back} material={woodMat(accent, true)} cap={brass()} />
      ))}
      {w >= 1.9 && [foot.front, foot.back].map((z) => <SplayLeg key={z} h={y0 - 0.002} r={0.019} out={[0, 0]} x={0} z={z} material={woodMat(accent, true)} cap={brass()} />)}
      {/* 방석을 받치는 아랫단과, 방석과의 사이에 남는 어두운 틈 */}
      <Pad args={[inner + 0.05, deckH, front - 0.014 - seatBack]} corner={0.02} edge={0.014} crown={0} plump={0} near={[0.4, 0.4, 0, 0, 0.5]} position={[0, y0 + deckH / 2, (front - 0.014 + seatBack) / 2]} material={cloth} />
      <RBox args={[inner - 0.07, 0.01, seatD - 0.11]} radius={0.002} position={[0, y0 + deckH + 0.002, mid - 0.004]} material={dimMat(fabric)} castShadow={false} />
      {/* 등받이: 눕힌 판을 세운 것이라 '뒤 두 귀'가 둥근 어깨가 됨 */}
      <Pad args={[inner + armT * 1.1, backT, backH]} corner={[0.1, 0.032]} edge={0.03} crown={0.004} plump={0.003} near={[0, 0, 0, 0.35, 0]} cell={0.2} position={[0, y0 + (backH / 2) * Math.cos(BACK_ANGLE), backFoot - (backH / 2) * Math.sin(BACK_ANGLE)]} rotation={[Math.PI / 2 - BACK_ANGLE, 0, 0]} material={cloth} welt={welt} />
      {[-1, 1].map((s) => (
        <SlopeArm key={s} args={[armT, armH, front - rail.back - 0.03]} lean={s * armLean} slope={0.026} seat={seatY - y0} position={[s * armX, y0, (front + 0.004 + rail.back + 0.03) / 2]} material={cloth} welt={welt} />
      ))}
      {Array.from({ length: seats }, (_, i) => {
        const x = -inner / 2 + sw * (i + 0.5);
        const rest = spots.slice(0, seats > 1 ? 2 : 1).map((p) => [p.x - x, p.z - mid - 0.05, p.w * 0.52, 0.11] as const);
        return (
          <group key={i}>
            <Pad args={[sw - 0.004, pad, seatD]} corner={0.05} edge={0.034} crown={0.022} dent={0.011} plump={0.009} near={[0.55, 0.55, 0.7, 0, 0.5]} rest={rest} seed={i * 1.9 + 1} position={[x, seatY - pad / 2, mid]} material={cloth} welt={welt} />
            {/* 등쿠션: 눕힌 쿠션을 세워 볼록한 면이 앞을 보게 하고 등받이를 따라 기댐 */}
            <Pad args={[sw - 0.01, backPad, tall]} corner={0.06} edge={0.044} crown={0.036} dent={0.006} plump={0.01} near={[0.5, 0.5, 0, 0.75, 0.3]} seams={[1]} seed={i * 2.3 + 4} position={[x, backY, backZ]} rotation={[Math.PI / 2 - lean, 0, 0]} material={cloth} welt={welt} />
          </group>
        );
      })}
      <Leant at={[spots[0].x, seatY + 0.012, spots[0].z]} w={small} yaw={0.26} tilt={LOLL} turn={0.1} color={pale(fabric, 0.55)} seed={8.2} />
      {seats > 1 && <Leant at={[spots[1].x, seatY + 0.012, spots[1].z]} w={bolster.w} d={bolster.d} t={0.13} yaw={-0.2} tilt={PROP} turn={-0.07} color={partner(fabric, 0.34)} seed={3.1} />}
    </>
  );
}

/** 소파베드: 월넛 상자 틀(앞판 = 당겨 펴는 침대 칸) + 가는 철제 다리 + 나무 테두리 등받이 + 두툼한 방석 */
export function SofaBed({ w, d, h, tint }: SofaProps) {
  const { color, accent } = FURNITURE_CATALOG.sofabed;
  const fabric = tint ?? color;
  const cloth = fabricMat(fabric);
  const welt = fabricMat(partner(fabric, 0.2));
  const wood = woodMat(accent);
  const seatY = seatHeight(h);
  const pad = 0.16;
  const boxH = between(seatY * 0.33, 0.11, 0.15);
  const boxTop = seatY - pad + 0.02;
  const legH = boxTop - boxH;
  const board = 0.022;
  const seats = w < 1.3 ? 1 : 2;
  const gap = 0.003;
  const front = d / 2;
  const lean = (8 * Math.PI) / 180;
  const tan = Math.tan(lean);
  const frameT = 0.022;
  const frameH = (h - legH - 0.03) / Math.cos(lean);
  // 등받이 틀은 상자 뒤쪽에 꽂혀 8도로 누움. 꼭대기가 가구의 뒤 끝
  const footZ = -d / 2 + (h - legH - 0.03) * tan + frameT / 2;
  const faceAt = (y: number) => footZ - (y - legH - 0.03) * tan + frameT / 2;
  const backPad = 0.15;
  const sw = (w - 0.012) / seats;
  const seatBack = faceAt(boxTop) + 0.004;
  const seatD = front - 0.008 - seatBack;
  const tall = h - seatY - 0.004;
  const backY = seatY - 0.022 + (tall / 2) * Math.cos(lean);
  const backZ = faceAt(backY) + backPad / 2 + 0.003;
  /** 등쿠션 앞면의 자리 (높이 y 에서) */
  const sitAt = (y: number) => backZ + backPad / 2 + 0.028 - (y - backY) * tan;
  const boxBack = footZ - frameT;
  const mid = (front + boxBack) / 2;
  const drawer = (w - board * 2 - gap * (seats + 1)) / seats;
  const metal = metalMat('#34373c');
  const small = cushionFor(h, seatY, Math.min(0.44, sw * 0.6));
  const bolster = { w: Math.min(0.48, sw * 0.68), d: Math.min(0.29, sw * 0.42, small * 0.76) };
  const spots = [
    { x: -w / 2 + small * 0.7, z: sitAt(seatY + small * Math.sin(LOLL)) + leanOut(small, small, 0.22, LOLL), w: small },
    { x: w / 2 - bolster.w * 0.62, z: sitAt(seatY + bolster.d * Math.sin(PROP)) + leanOut(bolster.w, bolster.d, 0.2, PROP), w: bolster.w },
  ];
  const seatMid = front - 0.008 - seatD / 2;
  const across = ticks(0.34, 1, 0.3);
  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <SplayLeg key={`${sx}${sz}`} h={legH + 0.004} r={0.0125} foot={0.0085} out={[sx * 0.03, sz * 0.022]} x={sx * (w / 2 - 0.1)} z={sz > 0 ? front - 0.09 : boxBack + 0.08} material={metal} />
      ))}
      {w >= 1.5 && [front - 0.09, boxBack + 0.08].map((z) => <SplayLeg key={z} h={legH + 0.004} r={0.0125} foot={0.0085} out={[0, 0]} x={0} z={z} material={metal} />)}
      {/* 상자 틀: 두께 2.2cm 판재로 짠 옆판·뒤판·바닥판 */}
      {[-1, 1].map((s) => (
        <RBox key={s} args={[board, boxH, front - boxBack]} radius={0.005} position={[s * (w / 2 - board / 2), legH + boxH / 2, mid]} material={wood} />
      ))}
      <RBox args={[w - board * 2, boxH, board]} radius={0.004} position={[0, legH + boxH / 2, boxBack + board / 2]} material={wood} />
      <RBox args={[w - board * 2, 0.018, front - boxBack - 0.05]} radius={0.003} position={[0, legH + 0.012, mid]} material={wood} />
      {/* 앞으로 당겨 펴는 침대 칸: 3mm 틈을 둔 앞판 + 홈 손잡이 */}
      <RBox args={[w - board * 2 + 0.002, boxH - 0.006, 0.004]} radius={0.001} position={[0, legH + boxH / 2, front - board - 0.004]} material={gapMat()} castShadow={false} />
      {Array.from({ length: seats }, (_, i) => (
        <group key={i} position={[-w / 2 + board + gap + drawer / 2 + i * (drawer + gap), legH + boxH / 2, front - board / 2 - 0.003]}>
          <RBox args={[drawer, boxH - gap * 2, board]} radius={0.0025} material={wood} />
          <Slab size={[0.13, 0.02, 0.0015]} corner={0.0095} upright position={[0, boxH / 2 - 0.03, board / 2 + 0.0002]} material={gapMat()} />
        </group>
      ))}
      <RBox args={[w - board * 2 - 0.004, 0.006, front - boxBack - 0.05]} radius={0.002} position={[0, legH + boxH - 0.016, mid]} material={gapMat()} castShadow={false} />
      {/* 등받이: 어깨가 둥근 나무 틀 + 가로대 둘 */}
      <group position={[0, legH + 0.03, footZ]} rotation={[-lean, 0, 0]}>
        <ArchFrame w={w - 0.03} h={frameH} r={0.075} band={0.026} t={frameT} material={wood} />
        {across.slice(0, 2).map((k) => (
          <RBox key={k} args={[w - 0.08, 0.045, 0.016]} radius={0.004} position={[0, frameH * k * 0.9, 0]} material={wood} />
        ))}
      </group>
      {Array.from({ length: seats }, (_, i) => {
        const x = -w / 2 + 0.006 + sw * (i + 0.5);
        const end = seats === 1 ? ([0, 0] as const) : i ? ([0.55, 0] as const) : ([0, 0.55] as const);
        const rest = spots.slice(0, seats).map((p) => [p.x - x, p.z - seatMid - 0.05, p.w * 0.52, 0.11] as const);
        return (
          <group key={i}>
            <Pad args={[sw - 0.004, pad, seatD]} corner={0.05} edge={0.036} crown={0.02} dent={0.01} plump={0.009} near={[end[0], end[1], 0.7, 0, 0.55]} rest={rest} seed={i * 1.7 + 2} position={[x, seatY - pad / 2, seatMid]} material={cloth} welt={welt} />
            <Pad args={[sw - 0.05, backPad, tall]} corner={0.06} edge={0.045} crown={0.032} dent={0.007} plump={0.01} near={[end[0] * 0.8, end[1] * 0.8, 0, 0.75, 0.3]} seams={[1]} seed={i * 2.9 + 6} position={[x, backY, backZ]} rotation={[Math.PI / 2 - lean, 0, 0]} material={cloth} welt={welt} />
          </group>
        );
      })}
      <Leant at={[spots[0].x, seatY + 0.012, spots[0].z]} w={small} yaw={0.22} tilt={LOLL} turn={0.09} color={pale(fabric, 0.6)} seed={4.4} />
      {seats > 1 && <Leant at={[spots[1].x, seatY + 0.012, spots[1].z]} w={bolster.w} d={bolster.d} t={0.13} yaw={-0.2} tilt={PROP} turn={-0.06} color={partner(fabric, 0.36)} seed={7.7} />}
    </>
  );
}

/** 1인용 소파: 바깥으로 벌어지며 등받이까지 이어지는 얇은 몸통 + 몸통을 따라 휜 세 갈래 등쿠션 + 도톰한 좌방석 + 둥근 받침판과 벌어진 다리 */
export function Armchair({ w, d, h, tint }: SofaProps) {
  const { color, accent } = FURNITURE_CATALOG.armchair;
  const fabric = tint ?? color;
  const cloth = fabricMat(fabric);
  const welt = fabricMat(partner(fabric, 0.16));
  const seatY = between(h * 0.54, 0.38, 0.46);
  const pad = 0.15;
  const deckH = 0.075;
  const y0 = seatY - pad - deckH;
  const t = between(w * 0.11, 0.07, 0.095);
  const armTop = Math.min(h - 0.12, seatY + 0.17);
  const shape: BarrelShape = { w, d, y0, arm: armTop, top: h, seat: seatY, t, lean: [ARM, BACK] };
  const inner = w - (t + (armTop - seatY + pad) * ARM) * 2 + 0.01;
  const front = d / 2 - 0.008;
  const thick = 0.095;
  // 좌방석은 등쿠션 밑으로 조금 들어가고, 뒤쪽 두 귀는 몸통의 둥근 안쪽에 맞게 크게 굴림
  const seatBack = -d / 2 + t + (h - seatY + pad) * BACK + 0.035;
  const seatD = front - seatBack;
  const mid = (front + seatBack) / 2;
  const sitZ = -d / 2 + t + (h - seatY - 0.12) * BACK + thick + 0.03;
  const pillow = Math.min(0.4, inner * 0.74);
  const spot = { x: 0.03, z: sitZ + pillow * 0.31 * Math.cos(1.1) + 0.045 };
  const plinth = 0.022;
  const legs = [
    { x: w / 2 - t / 2 - (armTop - y0) * ARM - 0.055, z: d / 2 - 0.115, out: 0.034 },
    { x: w * 0.27, z: -d * 0.25, out: 0.034 },
  ];
  return (
    <>
      <BarrelPlinth shape={shape} inset={0.012} h={plinth} material={woodMat(accent)} />
      {legs.flatMap((leg, i) => [-1, 1].map((s) => <SplayLeg key={`${i}${s}`} h={y0 - plinth + 0.002} r={0.0185} out={[s * leg.out, i ? -leg.out : leg.out * 0.8]} x={s * leg.x} z={leg.z} material={woodMat(accent, true)} cap={brass()} />))}
      <Barrel {...shape} lobes={3} span={w * 0.49} thick={thick} material={cloth} welt={welt} />
      {/* 좌방석 밑의 아랫단과 어두운 틈 */}
      <Pad args={[inner + 0.03, deckH, 0.16]} corner={0.02} edge={0.014} crown={0} plump={0} near={[0.45, 0.45, 0, 0, 0.5]} position={[0, y0 + deckH / 2, front - 0.012 - 0.08]} material={cloth} />
      <RBox args={[inner - 0.07, 0.01, seatD - 0.13]} radius={0.002} position={[0, y0 + deckH + 0.002, mid - 0.004]} material={dimMat(fabric)} castShadow={false} />
      <Pad args={[inner, pad, seatD]} corner={0.06} edge={0.036} crown={0.024} dent={0.012} plump={0.009} near={[0.6, 0.6, 0.6, 0, 0.5]} rest={[[spot.x, spot.z - mid - 0.05, pillow * 0.55, 0.11]]} seed={2.2} position={[0, seatY - pad / 2, mid]} material={cloth} welt={welt} />
      <Leant at={[spot.x, seatY + 0.014, spot.z]} w={pillow} d={pillow * 0.62} t={0.12} yaw={-0.14} tilt={1.1} turn={0.07} color={pale(fabric, 0.55)} seed={8.2} />
    </>
  );
}
