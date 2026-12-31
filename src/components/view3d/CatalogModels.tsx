import { useEffect, useMemo } from 'react';
import { Color, DoubleSide, MeshStandardMaterial } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { cornerDeskParts, drawerColumns, drawerRows, floorLampShade, mirrorLeans, sofaSeats, tvWidth, vanityMirror, vanityTop } from '../../lib/furnitureSize';
import { createTexture, lampShadeTexture, seedOf } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import type { Sides } from '../../lib/treatments';
import type { Furniture, FurnitureType, PlantStyle, Rect } from '../../types/layout';
import { M } from './coords';
import { useDaylight } from './daylight';
import { DeskLamp } from './DeskLamp';
import { boardMat, ceramicMat, fabricMat, gapMat, metalMat, mirrorMat, paintMat, plasticMat, steelMat, woodMat } from './materials';
import { DiningTable, LeaningMirror, MobileTv, ShoeRack, Sink, StandAC, WallAC, Washer } from './HomeModels';
import { FlutedPartition, SlatPartition } from './Partitions';
import { RBox, type V3 } from './parts';
import { Bedding, Keyboard, Monitor, Mug, Rod, Slab, Turned, discProfile, loftGeometry, useGeometry, type Ring } from './pieces';
import { Plant } from './Plant';
import { PottedPlant } from './PottedPlant';
import { LAMP_COLOR } from './lampColor';
import { Armchair, Beanbag, DiningChair, RoundStool, SquareStool } from './SeatModels';
import { SoftBox } from './soft';

/**
 * 확장 카탈로그 상세 모델 (좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점, 앞 = +z).
 * 전체를 늘이는 scale 대신 다리·판 두께·쿠션 두께를 실제 치수로 두고 폭·깊이·높이에 맞춰 다시 배치한다.
 */

export interface PieceProps extends Pick<Furniture, 'isOn' | 'lightTone'> {
  w: number;
  d: number;
  h: number;
  tint?: string;
  plantStyle?: PlantStyle;
  /** 창가 커튼이 윗면을 지나가는 깊이 (cm) */
  curtain: Sides;
}

const clampNum = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** 네 모서리 */
const CORNERS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** 네 귀의 가늘어지는 원목 다리 */
function TaperLegs({ x, z, h, r = 0.018, color, splay = 0 }: { x: number; z: number; h: number; r?: number; color: string; splay?: number }) {
  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <Rod key={`${sx}${sz}`} from={[sx * (x + splay), 0, sz * (z + splay)]} to={[sx * x, h, sz * z]} r={r * 0.62} r2={r} seg={16} material={woodMat(color)} />
      ))}
    </>
  );
}

/* ---------- 침실 ---------- */

function LowMattress({ w, d, h, tint }: PieceProps) {
  const base = Math.min(0.08, h * 0.32);
  return (
    <>
      {/* 바닥에서 살짝 띄운 낮은 원목 깔판 */}
      <RBox args={[w - 0.16, base * 0.45, d - 0.16]} radius={0.004} position={[0, base * 0.225, 0]} material={gapMat()} />
      <RBox args={[w, base * 0.6, d]} radius={0.012} position={[0, base * 0.7, 0]} material={woodMat('#b39169')} />
      <Bedding w={w} d={d} top={h} thick={h - base} duvet={tint ?? FURNITURE_CATALOG.mattress.color} />
    </>
  );
}

/** 소파·소파베드 공통: 좌방석 두께와 팔걸이 폭은 실제 치수로 두고 방석 수로 폭을 채움 */
function Couch({ w, d, h, fabric, arm, seats, bed = false }: PieceProps & { fabric: string; arm: number; seats: number; bed?: boolean }) {
  const cloth = fabricMat(fabric);
  const legH = bed ? 0.05 : 0.1;
  const seatY = clampNum(h * 0.56, 0.34, 0.46);
  const back = Math.min(0.2, d * 0.24);
  const baseTop = seatY - 0.14;
  const baseH = baseTop - legH;
  const inner = w - arm * 2;
  const sw = inner / seats;
  const seatD = d - back * 0.66 - 0.012;
  const backH = h - seatY + 0.03;
  const armTop = Math.min(h - 0.05, seatY + 0.17);
  const pillow = Math.min(0.4, sw * 0.62);

  return (
    <>
      {bed ? (
        CORNERS.map(([sx, sz]) => (
          <Rod key={`${sx}${sz}`} from={[sx * (w / 2 - 0.09), 0, sz * (d / 2 - 0.09)]} to={[sx * (w / 2 - 0.09), legH + 0.01, sz * (d / 2 - 0.09)]} r={0.022} material={plasticMat('#22262b', 0.5)} />
        ))
      ) : (
        <TaperLegs x={w / 2 - 0.08} z={d / 2 - 0.08} h={legH + 0.02} r={0.022} splay={0.012} color={FURNITURE_CATALOG.sofa.accent} />
      )}
      {/* 하부 프레임 + 뒤판 */}
      <SoftBox args={[w - arm * 0.6, baseH, d - 0.016]} radius={0.028} position={[0, legH + baseH / 2, 0]} material={cloth} />
      <SoftBox args={[inner + 0.03, h - legH - 0.035, back * 0.62]} radius={0.045} position={[0, legH + (h - legH - 0.035) / 2, -d / 2 + back * 0.31]} material={cloth} />
      {arm > 0 &&
        [-1, 1].map((s) => (
          <SoftBox key={s} args={[arm, armTop - legH, d]} radius={Math.min(0.05, arm * 0.45)} puff={0.006} position={[s * (w / 2 - arm / 2), (armTop + legH) / 2, 0]} material={cloth} />
        ))}
      {bed && (
        <>
          {/* 앞으로 당겨 펴는 침대 칸: 가로 이음새 + 당김 끈 */}
          <mesh position={[0, legH + baseH * 0.52, d / 2 - 0.0072]} material={gapMat()}>
            <planeGeometry args={[w - 0.05, 0.007]} />
          </mesh>
          {[-1, 1].map((s) => (
            <RBox key={s} args={[0.05, 0.075, 0.006]} radius={0.002} position={[s * w * 0.24, legH + baseH * 0.44, d / 2 - 0.004]} material={fabricMat(FURNITURE_CATALOG.sofabed.accent)} />
          ))}
        </>
      )}
      {Array.from({ length: seats }, (_, i) => {
        const x = -inner / 2 + sw * (i + 0.5);
        return (
          <group key={i}>
            <SoftBox args={[sw - 0.006, 0.16, seatD]} radius={0.05} puff={0.016} wrinkle={0.004} seed={i * 1.9 + 1} position={[x, seatY - 0.08, d / 2 - 0.006 - seatD / 2]} material={cloth} />
            {/* 등쿠션: 눕힌 쿠션을 세워 볼록한 면이 앞을 보게 하고 뒤로 살짝 기댐 */}
            <SoftBox args={[sw - 0.014, 0.15, backH]} radius={0.06} puff={0.026} wrinkle={0.005} seed={i * 2.3 + 4} position={[x, seatY + backH / 2 - 0.02, -d / 2 + back * 0.62 + 0.062]} rotation={[Math.PI / 2 - 0.13, 0, 0]} material={cloth} />
          </group>
        );
      })}
      {/* 던져 둔 쿠션 */}
      <SoftBox args={[pillow, 0.15, pillow]} radius={0.05} pillow wrinkle={0.005} seed={8.2} position={[-inner / 2 + pillow * 0.56, seatY + pillow * 0.46, -d / 2 + back * 0.62 + 0.2]} rotation={[Math.PI / 2 - 0.36, 0.16, 0]} material={fabricMat(toneColor(fabric, 0.42))} />
      {seats > 1 && (
        <SoftBox args={[pillow * 0.9, 0.14, pillow * 0.9]} radius={0.05} pillow wrinkle={0.005} seed={3.1} position={[inner / 2 - pillow * 0.52, seatY + pillow * 0.41, -d / 2 + back * 0.62 + 0.195]} rotation={[Math.PI / 2 - 0.36, -0.2, 0]} material={fabricMat(toneColor(fabric, -0.3))} />
      )}
    </>
  );
}

const Sofa = (p: PieceProps) => <Couch {...p} fabric={p.tint ?? FURNITURE_CATALOG.sofa.color} arm={Math.min(0.16, p.w * 0.12)} seats={sofaSeats(p.w * 100)} />;
const SofaBed = (p: PieceProps) => <Couch {...p} fabric={p.tint ?? FURNITURE_CATALOG.sofabed.color} arm={0} seats={p.w < 1.3 ? 1 : 2} bed />;

/* ---------- 책상·작업 ---------- */

function CornerDesk({ w, d, h, tint, curtain }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.cornerDesk.color;
  const metal = metalMat(FURNITURE_CATALOG.cornerDesk.accent);
  const topT = 0.03;
  const legH = h - topT;
  // 상판 두 장의 자리는 2D 도면·충돌 판정과 같은 식을 씀
  const parts = cornerDeskParts(w * 100, d * 100);
  const box = (r: Rect) => ({ x: M(r.x + r.w / 2), z: M(r.y + r.h / 2), w: M(r.w), d: M(r.h) });
  const main = box(parts.main);
  const side = box(parts.side);
  const e = 0.035;
  const left = -w / 2 + e;
  const right = w / 2 - e;
  const back = -d / 2 + e;
  const inner = main.z + main.d / 2 - e;
  const front = d / 2 - e;
  const armX = side.x - side.w / 2 + e;
  const legs: [number, number][] = [
    [left, back],
    [left, inner],
    [right, back],
    [armX, front],
    [right, front],
  ];
  const beam = (a: [number, number], b: [number, number]) => {
    const along = a[1] === b[1];
    const len = Math.abs(along ? b[0] - a[0] : b[1] - a[1]);
    return <RBox key={`${a}-${b}`} args={along ? [len, 0.03, 0.018] : [0.018, 0.03, len]} radius={0.005} position={[(a[0] + b[0]) / 2, legH - 0.016, (a[1] + b[1]) / 2]} material={metal} />;
  };
  // 모니터는 앉는 자리(안쪽 모서리) 쪽을 바라봄
  const [over, overSide] = curtain.map(M);
  const monX = -side.w / 2 - overSide / 2;
  const monZ = -d / 2 + Math.max(0.14, over + 0.1);
  const keysZ = Math.min(main.z + main.d / 2 - 0.12, monZ + 0.22);

  return (
    <>
      <RBox args={[main.w, topT, main.d]} radius={0.007} position={[main.x, h - topT / 2, main.z]} material={woodMat(color)} />
      <RBox args={[side.w, topT, side.d]} radius={0.007} position={[side.x, h - topT / 2, side.z]} material={woodMat(color, true)} />
      {legs.map(([x, z]) => (
        <RBox key={`${x}${z}`} args={[0.03, legH, 0.03]} radius={0.006} position={[x, legH / 2, z]} material={metal} />
      ))}
      {beam([left, back], [right, back])}
      {beam([left, back], [left, inner])}
      {beam([right, back], [right, front])}
      {beam([armX, front], [right, front])}
      {beam([left, inner], [armX, inner])}
      {beam([armX, inner], [armX, front])}
      <Monitor w={Math.min(0.62, w * 0.42)} position={[monX, h, monZ]} />
      <Keyboard position={[monX, h, keysZ]} />
      <RBox args={[0.06, 0.026, 0.1]} radius={0.013} position={[monX + 0.31, h + 0.013, keysZ]} material={plasticMat('#e5e7eb', 0.35)} />
      {/* 보조 상판: 노트와 머그 */}
      <RBox args={[0.18, 0.012, 0.25]} radius={0.003} position={[side.x - overSide / 2, h + 0.006, side.z - side.d * 0.08]} rotation={[0, 0.08, 0]} material={paintMat('#e8dccb', 0.7)} />
      <RBox args={[0.17, 0.01, 0.24]} radius={0.003} position={[side.x + 0.012 - overSide / 2, h + 0.017, side.z - side.d * 0.08]} rotation={[0, -0.06, 0]} material={paintMat('#7a8b6f', 0.6)} />
      <Mug position={[side.x + side.w / 2 - 0.09 - overSide, h, side.z + side.d / 2 - 0.12]} />
    </>
  );
}

function Trolley({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.trolley.color;
  const shell = steelMat(color);
  const dark = plasticMat(FURNITURE_CATALOG.trolley.accent, 0.5);
  const px = w / 2 - 0.03;
  const pz = d / 2 - 0.02;
  const wheel = 0.055;
  const top = h - 0.15;
  const levels = [0.11, (0.11 + top) / 2, top];
  const rim = 0.07;
  const books = ['#c2573a', '#2f4858', '#d9a441', '#7a8b6f'];

  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <group key={`${sx}${sz}`}>
          <Rod from={[sx * px, wheel, sz * pz]} to={[sx * px, h, sz * pz]} r={0.009} material={shell} />
          <mesh position={[sx * px, 0.024, sz * pz]} rotation={[0, 0, Math.PI / 2]} material={dark} castShadow>
            <cylinderGeometry args={[0.024, 0.024, 0.018, 18]} />
          </mesh>
          <RBox args={[0.028, 0.02, 0.024]} radius={0.006} position={[sx * px, 0.052, sz * pz]} material={dark} />
        </group>
      ))}
      {/* 양 끝 손잡이 */}
      {[-1, 1].map((s) => (
        <Rod key={s} from={[s * px, h, -pz - 0.004]} to={[s * px, h, pz + 0.004]} r={s < 0 ? 0.012 : 0.009} material={s < 0 ? dark : shell} />
      ))}
      {levels.map((y) => (
        <group key={y} position={[0, y, 0]}>
          <RBox args={[w - 0.03, 0.01, d - 0.024]} radius={0.004} material={shell} />
          {[-1, 1].map((s) => (
            <group key={s}>
              <RBox args={[w - 0.03, rim, 0.008]} radius={0.003} position={[0, rim / 2, s * (d / 2 - 0.014)]} material={shell} />
              <RBox args={[0.008, rim, d - 0.03]} radius={0.003} position={[s * (w / 2 - 0.018), rim / 2, 0]} material={shell} />
            </group>
          ))}
        </group>
      ))}
      {/* 1단: 작은 화분과 머그 · 2단: 책 · 3단: 수납 상자 */}
      <group position={[-w * 0.2, levels[2] + 0.005, 0]}>
        <Plant seed={seedOf('trolley')} scale={0.3} potColor="#cfc4b2" />
      </group>
      <Mug position={[w * 0.2, levels[2] + 0.005, d * 0.08]} />
      {books.map((c, i) => (
        <RBox key={c} args={[0.028, 0.19 - i * 0.012, Math.min(0.15, d * 0.5)]} radius={0.002} position={[-w * 0.28 + i * 0.031, levels[1] + 0.1 - i * 0.006, 0]} material={paintMat(c, 0.7)} />
      ))}
      <SoftBox args={[w * 0.4, 0.12, d * 0.6]} radius={0.018} position={[w * 0.17, levels[1] + 0.065, 0]} material={fabricMat('#b9ab95')} />
      <SoftBox args={[w * 0.74, 0.15, d * 0.64]} radius={0.02} position={[0, levels[0] + 0.08, 0]} material={fabricMat('#8d8577')} />
    </>
  );
}

/* ---------- 수납·의류 ---------- */

/** 옷걸이에 걸린 옷: 어깨에서 떨어지는 몸판 + 양 소매. 로컬 x = 어깨 폭, y = 0 이 옷걸이 봉 */
function Garment({ half, len, sleeve, color }: { half: number; len: number; sleeve: number; color: string }) {
  const body = useGeometry(() => {
    const rings: Ring[] = [
      { c: [0, -0.05, 0], a: 0.002, b: 0.002 },
      { c: [0, -0.052, 0], a: 0.05, b: 0.024 },
      { c: [0, -0.07, 0], a: half * 0.5, b: 0.03 },
      { c: [0, -0.095, 0], a: half * 0.84, b: 0.033 },
      { c: [0, -0.13, 0], a: half * 0.92, b: 0.036 },
      { c: [0, -0.22, 0], a: half * 0.84, b: 0.04, fold: 0.04 },
      { c: [0, -len * 0.6, 0], a: half * 0.82, b: 0.042, fold: 0.16 },
      { c: [0, -len, 0], a: half * 0.88, b: 0.048, fold: 0.3 },
      { c: [0, -len + 0.004, 0], a: 0.002, b: 0.002 },
    ];
    return loftGeometry(rings);
  }, [half, len]);
  const arm = useGeometry(
    () =>
      loftGeometry(
        [
          { c: [half * 0.8, -0.092, 0], a: 0.004, b: 0.004 },
          { c: [half * 0.86, -0.11, 0], a: 0.036, b: 0.03 },
          { c: [half * 0.93, -0.18, 0.002], a: 0.042, b: 0.032 },
          { c: [half * 0.98, -sleeve * 0.62, 0.005], a: 0.038, b: 0.03, fold: 0.08 },
          { c: [half * 0.97, -sleeve, 0.012], a: 0.033, b: 0.026, fold: 0.05 },
          { c: [half * 0.97, -sleeve + 0.003, 0.012], a: 0.002, b: 0.002 },
        ],
        14,
        3,
      ),
    [half, sleeve],
  );
  const cloth = fabricMat(color);
  return (
    <>
      <mesh geometry={body} material={cloth} castShadow receiveShadow />
      {sleeve > 0 && [0, Math.PI].map((r) => <mesh key={r} geometry={arm} rotation={[0, r, 0]} material={cloth} castShadow receiveShadow />)}
    </>
  );
}

/** 원목 옷걸이. 로컬 x = 어깨 폭, 고리 안쪽이 봉에 걸림 */
function CoatHanger({ half }: { half: number }) {
  const wood = woodMat('#c9a878');
  return (
    <>
      <mesh position={[0, 0.004, 0]} rotation={[0, 0, -0.5]} material={metalMat('#b9bcc1')}>
        <torusGeometry args={[0.018, 0.0022, 6, 18, Math.PI * 1.35]} />
      </mesh>
      <Rod from={[0, -0.05, 0]} to={[0, -0.012, 0]} r={0.0022} seg={6} material={metalMat('#b9bcc1')} />
      {[-1, 1].map((s) => (
        <Rod key={s} from={[0, -0.05, 0]} to={[s * half * 0.86, -0.096, 0]} r={0.009} r2={0.006} seg={10} material={wood} />
      ))}
      <Rod from={[-half * 0.8, -0.1, 0]} to={[half * 0.8, -0.1, 0]} r={0.004} seg={8} material={wood} />
    </>
  );
}

/** 운동화 한 짝. 앞코 = +z */
function Sneaker({ len, position }: { len: number; position: V3 }) {
  const upper = fabricMat('#6f7f8c');
  return (
    <group position={position}>
      <RBox args={[0.088, 0.026, len]} radius={0.012} position={[0, 0.013, 0]} material={paintMat('#f1efe9', 0.7)} />
      <SoftBox args={[0.08, 0.05, len * 0.93]} radius={0.024} puff={0.008} position={[0, 0.046, -len * 0.01]} material={upper} />
      <SoftBox args={[0.076, 0.062, len * 0.52]} radius={0.022} position={[0, 0.074, -len * 0.2]} rotation={[0.16, 0, 0]} material={upper} />
      <RBox args={[0.046, 0.012, len * 0.3]} radius={0.005} position={[0, 0.103, -len * 0.23]} rotation={[0.16, 0, 0]} material={paintMat('#33383f', 0.9)} castShadow={false} />
      <RBox args={[0.036, 0.006, len * 0.2]} radius={0.002} position={[0, 0.078, len * 0.13]} rotation={[0.42, 0, 0]} material={paintMat('#f1efe9', 0.7)} castShadow={false} />
    </group>
  );
}

const CLOTHES = [
  { color: '#e7e1d6', len: 0.66, sleeve: 0.54 },
  { color: '#5d6d7e', len: 0.98, sleeve: 0.58 },
  { color: '#b0835a', len: 0.6, sleeve: 0.55 },
  { color: '#3a424b', len: 0.72, sleeve: 0.56 },
  { color: '#8c9a84', len: 0.9, sleeve: 0 },
  { color: '#c9b8a4', len: 0.64, sleeve: 0.54 },
];

function ClothesRack({ w, d, h, tint }: PieceProps) {
  const pipe = metalMat(tint ?? FURNITURE_CATALOG.hanger.color);
  const wood = woodMat(FURNITURE_CATALOG.hanger.accent);
  const px = w / 2 - 0.04;
  const pz = d / 2 - 0.02;
  const rodY = h - 0.05;
  const shelfY = 0.16;
  const half = clampNum(d / 2 - 0.015, 0.13, 0.215);
  // 옷은 왼쪽부터 3~6벌, 나머지 자리에는 빈 옷걸이
  const n = clampNum(Math.round(w / 0.27), 3, CLOTHES.length);
  const room = rodY - shelfY - 0.12;
  const span = w - 0.2;
  const gap = Math.min(0.13, (span * 0.72) / n);
  const spare = Math.max(1, Math.min(4, Math.floor((span - gap * n) / 0.055)));

  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * px, 0, 0]}>
          <Rod from={[0, 0.02, 0]} to={[0, h, 0]} r={0.013} seg={16} material={pipe} />
          <Rod from={[0, 0.016, -pz]} to={[0, 0.016, pz]} r={0.014} seg={16} material={pipe} />
          {[-1, 1].map((z) => (
            <Rod key={z} from={[0, 0, z * (pz - 0.02)]} to={[0, 0.012, z * (pz - 0.02)]} r={0.017} material={plasticMat('#1f2328', 0.6)} />
          ))}
          <mesh position={[0, h, 0]} material={pipe} castShadow>
            <sphereGeometry args={[0.016, 16, 10]} />
          </mesh>
        </group>
      ))}
      <Rod from={[-px, rodY, 0]} to={[px, rodY, 0]} r={0.012} seg={16} material={pipe} />
      {/* 하단 선반: 봉 위에 얹은 원목 살대 + 상자와 신발 */}
      {[-1, 1].map((z) => (
        <Rod key={z} from={[-px, shelfY - 0.018, z * (pz - 0.05)]} to={[px, shelfY - 0.018, z * (pz - 0.05)]} r={0.007} material={pipe} />
      ))}
      {[-0.36, -0.12, 0.12, 0.36].map((k) => (
        <RBox key={k} args={[px * 2 - 0.02, 0.014, d * 0.19]} radius={0.004} position={[0, shelfY - 0.004, k * (d - 0.06)]} material={wood} />
      ))}
      <SoftBox args={[Math.min(0.34, w * 0.34), 0.2, d * 0.72]} radius={0.02} position={[-w * 0.24, shelfY + 0.103, 0]} material={fabricMat('#b9ab95')} />
      {[-1, 1].map((s) => (
        <Sneaker key={s} len={Math.min(0.27, d * 0.72)} position={[w * 0.22 + s * 0.056, shelfY + 0.003, 0]} />
      ))}
      {Array.from({ length: n }, (_, i) => {
        const c = CLOTHES[i];
        return (
          <group key={i} position={[-span / 2 + gap * (i + 0.5), rodY, 0]} rotation={[0, Math.PI / 2 + (i % 2 ? 0.07 : -0.09), 0]}>
            <CoatHanger half={half} />
            <Garment half={half} len={Math.min(c.len, room)} sleeve={Math.min(c.sleeve, room * 0.85)} color={c.color} />
          </group>
        );
      })}
      {Array.from({ length: spare }, (_, i) => (
        <group key={i} position={[span / 2 - 0.02 - i * 0.055, rodY, 0]} rotation={[0, Math.PI / 2 + (i % 2 ? 0.16 : -0.05), 0]}>
          <CoatHanger half={half} />
        </group>
      ))}
    </>
  );
}

function Drawers({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.drawers.color;
  const wood = woodMat(color);
  const legH = 0.08;
  const topT = 0.022;
  const bodyH = h - legH - topT;
  const rows = drawerRows(h * 100);
  const cols = drawerColumns(w * 100);
  const cw = (w - 0.034 - (cols - 1) * 0.008) / cols;
  const rh = (bodyH - 0.024 - (rows - 1) * 0.008) / rows;
  const front = woodMat(toneColor(color, 0.14));
  const knobs = cw > 0.5 ? [-0.27, 0.27] : [0];

  return (
    <>
      <TaperLegs x={w / 2 - 0.06} z={d / 2 - 0.06} h={legH} r={0.02} splay={0.01} color={tint ? toneColor(tint, -0.3) : FURNITURE_CATALOG.drawers.accent} />
      <RBox args={[w - 0.008, bodyH, d - 0.018]} radius={0.008} position={[0, legH + bodyH / 2, -0.009]} material={wood} />
      <RBox args={[w, topT, d]} radius={0.007} position={[0, h - topT / 2, 0]} material={wood} />
      <mesh position={[0, legH + bodyH / 2, d / 2 - 0.0172]} material={gapMat()}>
        <planeGeometry args={[w - 0.024, bodyH - 0.014]} />
      </mesh>
      {Array.from({ length: rows * cols }, (_, i) => {
        const x = -w / 2 + 0.017 + cw / 2 + (i % cols) * (cw + 0.008);
        const y = legH + 0.012 + rh / 2 + Math.floor(i / cols) * (rh + 0.008);
        return (
          <group key={i} position={[x, y, d / 2 - 0.01]}>
            <RBox args={[cw, rh, 0.018]} radius={0.004} material={front} />
            {knobs.map((k) => (
              <mesh key={k} position={[k * cw, 0, 0.019]} rotation={[Math.PI / 2, 0, 0]} material={metalMat('#b08d57')} castShadow>
                <cylinderGeometry args={[0.012, 0.008, 0.02, 16]} />
              </mesh>
            ))}
          </group>
        );
      })}
      {/* 위에 올린 책과 작은 화병 */}
      <RBox args={[0.2, 0.026, 0.14]} radius={0.003} position={[-w * 0.24, h + 0.013, 0]} rotation={[0, 0.12, 0]} material={paintMat('#2f4858', 0.65)} />
      <RBox args={[0.17, 0.022, 0.12]} radius={0.003} position={[-w * 0.235, h + 0.037, 0]} rotation={[0, -0.1, 0]} material={paintMat('#e8dccb', 0.7)} />
      <Turned profile={[[0, 0], [0.034, 0], [0.036, 0.004], [0.05, 0.05], [0.044, 0.1], [0.02, 0.14], [0.024, 0.165], [0.018, 0.165], [0.014, 0.14], [0, 0.12]]} position={[w * 0.28, h, -0.02]} material={ceramicMat('#d8cfc2')} />
    </>
  );
}

/* ---------- 거실·식사 ---------- */

function CafeTable({ w, h, tint }: PieceProps) {
  const r = w / 2;
  const post = steelMat(FURNITURE_CATALOG.cafeTable.accent);
  return (
    <>
      <Turned profile={discProfile(r, h - 0.026, h, 0.006)} seg={56} material={woodMat(tint ?? FURNITURE_CATALOG.cafeTable.color)} />
      <Turned profile={[[0, h - 0.05], [0.05, h - 0.05], [Math.min(0.16, r * 0.45), h - 0.027], [0, h - 0.027]]} material={post} />
      {/* 가운데 기둥이 아래로 넓게 퍼지는 원형 받침 */}
      <Turned
        profile={[[0, 0], [r * 0.56, 0], [r * 0.565, 0.006], [r * 0.55, 0.012], [r * 0.3, 0.022], [r * 0.12, 0.05], [0.032, 0.13], [0.026, 0.22], [0.026, h - 0.04], [0, h - 0.04]]}
        seg={44}
        material={post}
      />
      <Mug position={[r * 0.34, h, r * 0.12]} />
      <Turned profile={[[0, 0], [0.05, 0], [0.088, 0.012], [0.086, 0.015], [0.048, 0.005], [0, 0.005]]} position={[-r * 0.3, h, -r * 0.1]} material={ceramicMat('#f2efe8')} />
    </>
  );
}

function FloorTable({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.floorTable.color;
  return (
    <>
      <Slab size={[w, d, 0.028]} corner={0.08} position={[0, h - 0.014, 0]} material={woodMat(color)} />
      <TaperLegs x={w / 2 - 0.1} z={d / 2 - 0.1} h={h - 0.026} r={0.021} splay={0.018} color={tint ? toneColor(tint, -0.2) : FURNITURE_CATALOG.floorTable.accent} />
      <RBox args={[0.15, 0.014, 0.21]} radius={0.003} position={[-w * 0.2, h + 0.007, 0.01]} rotation={[0, 0.22, 0]} material={paintMat('#c2573a', 0.65)} />
      <Turned profile={[[0, 0], [0.035, 0], [0.04, 0.004], [0.075, 0.045], [0.08, 0.06], [0.075, 0.06], [0.04, 0.014], [0, 0.01]]} position={[w * 0.2, h, -0.02]} material={ceramicMat('#7a8b6f')} />
    </>
  );
}

function TvStand({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.tvStand.color;
  const wood = woodMat(color);
  const legH = Math.min(0.12, h * 0.28);
  const bodyH = h - legH;
  const t = 0.02;
  const third = w / 3;
  const doorH = bodyH - t * 2 - 0.008;
  const tv = M(tvWidth(w * 100));
  const tvH = tv * 0.57;
  const tvZ = -d / 2 + 0.07;

  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <RBox key={`${sx}${sz}`} args={[0.022, legH, 0.022]} radius={0.004} position={[sx * (w / 2 - 0.07), legH / 2, sz * (d / 2 - 0.05)]} material={metalMat(FURNITURE_CATALOG.tvStand.accent)} />
      ))}
      {/* 가운데 칸만 트인 낮은 장: 위·아래판 + 옆판 + 칸막이 + 뒤판 */}
      {[legH + t / 2, h - t / 2].map((y) => (
        <RBox key={y} args={[w, t, d]} radius={0.005} position={[0, y, 0]} material={wood} />
      ))}
      {[-w / 2 + t / 2, -third / 2, third / 2, w / 2 - t / 2].map((x) => (
        <RBox key={x} args={[t, bodyH - t * 2, d - 0.024]} radius={0.003} position={[x, legH + bodyH / 2, -0.01]} material={woodMat(color, true)} />
      ))}
      <RBox args={[w - t, bodyH - t, 0.008]} radius={0.002} position={[0, legH + bodyH / 2, -d / 2 + 0.012]} material={woodMat(toneColor(color, -0.25))} castShadow={false} />
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (third + t / 4), legH + bodyH / 2, d / 2 - 0.011]}>
          <RBox args={[third - t * 0.5 - 0.008, doorH, 0.018]} radius={0.004} material={woodMat(toneColor(color, 0.1))} />
          <RBox args={[0.09, 0.008, 0.012]} radius={0.003} position={[0, doorH / 2 - 0.03, 0.013]} material={metalMat(FURNITURE_CATALOG.tvStand.accent)} />
        </group>
      ))}
      {/* 가운데 칸: 스피커 */}
      <RBox args={[third * 0.66, Math.min(0.09, bodyH * 0.4), d * 0.4]} radius={0.012} position={[0, legH + t + Math.min(0.09, bodyH * 0.4) / 2, 0.03]} material={plasticMat('#2b2f36', 0.6)} />
      {/* TV: 두 발 + 얇은 화면 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <RBox args={[0.018, 0.012, 0.2]} radius={0.004} position={[s * tv * 0.34, h + 0.006, tvZ + 0.03]} material={metalMat('#2b2f36')} />
          <RBox args={[0.018, 0.07, 0.02]} radius={0.004} position={[s * tv * 0.34, h + 0.04, tvZ]} material={metalMat('#2b2f36')} />
        </group>
      ))}
      <RBox args={[tv, tvH, 0.032]} radius={0.006} position={[0, h + 0.065 + tvH / 2, tvZ]} material={plasticMat('#15181c', 0.4)} />
      <mesh position={[0, h + 0.069 + tvH / 2, tvZ + 0.0166]} material={plasticMat('#0c0f13', 0.14)}>
        <planeGeometry args={[tv - 0.014, tvH - 0.022]} />
      </mesh>
    </>
  );
}

/* ---------- 가전·데코 ---------- */

function Fridge({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.fridge.color;
  const shell = steelMat(color);
  const base = 0.05;
  const doorT = 0.055;
  const gap = 0.008;
  const all = h - base - 0.006;
  // 미니 냉장고는 문 하나, 그보다 크면 위 냉동실 문이 전체의 30% 안팎 (26~55cm)
  const single = h < 1;
  const upper = clampNum(all * 0.3, 0.26, 0.55);
  const lower = all - upper - gap;
  const z = d / 2 - doorT / 2;
  const doors = single ? [{ y: base + all / 2, h: all, grip: all / 2 - 0.2 }] : [
    { y: base + lower / 2, h: lower, grip: lower / 2 - 0.2 },
    { y: base + lower + gap + upper / 2, h: upper, grip: -upper / 2 + 0.13 },
  ];

  return (
    <>
      {/* 몸통 + 하단 통풍구 */}
      <RBox args={[w, h - base, d - doorT - 0.008]} radius={0.012} position={[0, base + (h - base) / 2, -(doorT + 0.008) / 2]} material={steelMat(toneColor(color, -0.1))} />
      <RBox args={[w - 0.03, base, d - 0.08]} radius={0.004} position={[0, base / 2, -0.02]} material={plasticMat('#33383f', 0.7)} />
      <mesh position={[0, base + all / 2, d / 2 - doorT - 0.0072]} material={gapMat()}>
        <planeGeometry args={[w - 0.012, all - 0.01]} />
      </mesh>
      {doors.map((door) => (
        <group key={door.y} position={[0, door.y, z]}>
          <RBox args={[w, door.h, doorT]} radius={0.014} material={shell} />
          {/* 문 옆면에 숨은 세로 손잡이: 얕은 홈 + 문과 같은 색의 얇은 입술 (경첩은 오른쪽) */}
          <RBox args={[0.02, 0.24, 0.004]} radius={0.0015} position={[-w / 2 + 0.05, door.grip, doorT / 2 + 0.0005]} material={gapMat()} castShadow={false} />
          <RBox args={[0.012, 0.25, 0.01]} radius={0.004} position={[-w / 2 + 0.066, door.grip, doorT / 2 - 0.0025]} material={steelMat(toneColor(color, -0.16))} />
          <RBox args={[0.004, Math.min(0.24, door.h - 0.04), 0.03]} radius={0.0015} position={[-w / 2 + 0.0008, door.grip, 0]} material={gapMat()} castShadow={false} />
        </group>
      ))}
    </>
  );
}

/** 전자레인지: 어두운 유리문 + 오른쪽 조작부 */
function Microwave({ w, position }: { w: number; position: V3 }) {
  const [h, d] = [0.27, 0.33];
  const door = w * 0.72;
  return (
    <group position={[position[0], position[1] + h / 2 + 0.008, position[2]]}>
      <RBox args={[w, h, d]} radius={0.01} material={plasticMat('#e4e6e8', 0.42)} />
      <RBox args={[door, h - 0.03, 0.014]} radius={0.004} position={[-(w - door) / 2 + 0.012, 0, d / 2 + 0.004]} material={plasticMat('#1b1f24', 0.2)} />
      <RBox args={[0.012, h - 0.09, 0.016]} radius={0.005} position={[-(w - door) / 2 + door / 2 - 0.014, 0, d / 2 + 0.024]} material={metalMat('#c3c7cc')} />
      {[0.055, -0.03].map((y) => (
        <mesh key={y} position={[w / 2 - (w - door) / 2 + 0.006, y, d / 2 + 0.008]} rotation={[Math.PI / 2, 0, 0]} material={metalMat('#9aa1a9')} castShadow>
          <cylinderGeometry args={[0.019, 0.021, 0.018, 20]} />
        </mesh>
      ))}
      {CORNERS.map(([sx, sz]) => (
        <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.05), -h / 2 - 0.004, sz * (d / 2 - 0.05)]} material={plasticMat('#22262b', 0.7)}>
          <cylinderGeometry args={[0.012, 0.012, 0.01, 12]} />
        </mesh>
      ))}
    </group>
  );
}

function MicrowaveRack({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.microwaveRack.color;
  const side = woodMat(color, true);
  const board = woodMat(color);
  const t = 0.02;
  const plinth = 0.05;
  const counter = clampNum(h * 0.36, 0.34, 0.5);
  const shelf = counter + 0.36;
  const cafe = w >= 0.72;
  const mw = Math.min(0.46, w - 0.08);
  const mx = cafe ? -w / 2 + 0.28 : 0;
  const drawers = counter - plinth > 0.36 ? 2 : 1;
  const zone = counter - t - plinth;
  const dh = zone / drawers - 0.006;
  // 위 칸이 높으면 선반을 한 단 더
  const shelves = [counter, shelf, ...(h - shelf > 0.5 ? [shelf + (h - shelf) / 2] : [])];
  const innerW = w - t * 2;

  return (
    <>
      {[-1, 1].map((s) => (
        <RBox key={s} args={[t, h, d]} radius={0.004} position={[s * (w / 2 - t / 2), h / 2, 0]} material={side} />
      ))}
      <RBox args={[w, t, d]} radius={0.004} position={[0, h - t / 2, 0]} material={board} />
      {shelves.map((y) => (
        <RBox key={y} args={[innerW, t, d - 0.01]} radius={0.003} position={[0, y - t / 2, 0]} material={board} />
      ))}
      <RBox args={[innerW, h - plinth, 0.008]} radius={0.002} position={[0, plinth + (h - plinth) / 2, -d / 2 + 0.008]} material={woodMat(toneColor(color, -0.14), true)} />
      <RBox args={[innerW, plinth, d - 0.05]} radius={0.003} position={[0, plinth / 2, -0.02]} material={paintMat(toneColor(color, -0.5), 0.8)} />
      <mesh position={[0, plinth + zone / 2, d / 2 - 0.0212]} material={gapMat()}>
        <planeGeometry args={[innerW, zone]} />
      </mesh>
      {Array.from({ length: drawers }, (_, i) => (
        <group key={i} position={[0, plinth + dh / 2 + 0.003 + i * (dh + 0.006), d / 2 - 0.012]}>
          <RBox args={[innerW - 0.006, dh, 0.018]} radius={0.004} material={woodMat(toneColor(color, 0.12))} />
          <RBox args={[Math.min(0.18, w * 0.3), 0.01, 0.014]} radius={0.004} position={[0, dh / 2 - 0.035, 0.014]} material={metalMat(FURNITURE_CATALOG.microwaveRack.accent)} />
        </group>
      ))}
      <Microwave w={mw} position={[mx, counter, 0.02]} />
      {cafe && (
        // 홈카페: 커피 머신
        <group position={[w / 2 - 0.13, counter, -0.01]}>
          <RBox args={[0.17, 0.03, 0.26]} radius={0.008} position={[0, 0.015, 0]} material={plasticMat('#2b2f36', 0.45)} />
          <RBox args={[0.17, 0.29, 0.13]} radius={0.012} position={[0, 0.145, -0.065]} material={plasticMat('#2b2f36', 0.45)} />
          <RBox args={[0.17, 0.09, 0.25]} radius={0.014} position={[0, 0.265, -0.005]} material={metalMat('#c3c7cc')} />
          <Rod from={[0, 0.17, 0.05]} to={[0, 0.225, 0.05]} r={0.024} material={metalMat('#9aa1a9')} />
          <Mug position={[0, 0.03, 0.055]} color="#d9825b" />
        </group>
      )}
      {/* 상단 수납: 그릇과 유리병 */}
      {[-1, 1].map((s, i) => (
        <group key={s} position={[s * innerW * 0.25, shelf, 0.02]}>
          {[0, 1, 2].map((k) => (
            <Turned key={k} profile={[[0, 0], [0.035, 0], [0.07 - i * 0.012, 0.04], [0.066 - i * 0.012, 0.042], [0.032, 0.006], [0, 0.006]]} seg={24} position={[0, k * 0.018, 0]} material={ceramicMat(i ? '#c9d2d6' : '#f2efe8')} />
          ))}
        </group>
      ))}
      <mesh position={[0, shelf + 0.065, -d * 0.12]} material={ceramicMat('#b98b5e')} castShadow receiveShadow>
        <cylinderGeometry args={[0.04, 0.04, 0.13, 24]} />
      </mesh>
    </>
  );
}

function Vanity({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.vanity.color;
  const body = boardMat(color);
  const brass = metalMat(FURNITURE_CATALOG.vanity.accent);
  const table = M(vanityTop(h * 100));
  const boxH = 0.13;
  const mirrorH = h - table - 0.012;
  const mw = M(vanityMirror(w * 100, h * 100));
  const mz = -d / 2 + 0.04;

  return (
    <>
      <TaperLegs x={w / 2 - 0.045} z={d / 2 - 0.045} h={table - boxH - 0.018} r={0.019} color={tint ? toneColor(tint, -0.22) : '#b98f63'} />
      <RBox args={[w - 0.016, boxH, d - 0.02]} radius={0.008} position={[0, table - 0.02 - boxH / 2, -0.004]} material={body} />
      <Slab size={[w, d, 0.022]} corner={0.03} position={[0, table - 0.011, 0]} material={body} />
      <RBox args={[w * 0.8, boxH - 0.036, 0.014]} radius={0.004} position={[0, table - 0.02 - boxH / 2, d / 2 - 0.012]} material={boardMat(toneColor(color, tint ? 0.12 : 0.4))} />
      <mesh position={[0, table - 0.02 - boxH / 2, d / 2 + 0.004]} rotation={[Math.PI / 2, 0, 0]} material={brass} castShadow>
        <cylinderGeometry args={[0.012, 0.008, 0.02, 18]} />
      </mesh>
      {/* 위가 둥근 거울: 테두리 + 살짝 앞으로 나온 거울면 */}
      <group position={[0, table + 0.012 + mirrorH / 2, mz]}>
        <Slab upright size={[mw, mirrorH, 0.018]} corner={0.02} top={mw / 2} material={brass} />
        <Slab upright size={[mw - 0.028, mirrorH - 0.028, 0.006]} corner={0.01} top={mw / 2} position={[0, 0, 0.0085]} material={mirrorMat()} castShadow={false} />
      </group>
      <RBox args={[mw * 0.7, 0.014, 0.07]} radius={0.004} position={[0, table + 0.007, mz + 0.012]} material={brass} />
      {/* 화장품: 향수병·크림·립스틱 */}
      <RBox args={[0.045, 0.06, 0.03]} radius={0.005} position={[w * 0.28, table + 0.03, -0.02]} material={ceramicMat('#d9a08a')} />
      <Rod from={[w * 0.28, table + 0.06, -0.02]} to={[w * 0.28, table + 0.082, -0.02]} r={0.009} material={brass} />
      <mesh position={[w * 0.37, table + 0.019, 0.02]} material={ceramicMat('#f2efe8')} castShadow receiveShadow>
        <cylinderGeometry args={[0.028, 0.028, 0.038, 24]} />
      </mesh>
      <Rod from={[-w * 0.32, table, 0.0]} to={[-w * 0.32, table + 0.07, 0.0]} r={0.009} material={paintMat('#8d3b3b', 0.35)} />
      <Rod from={[-w * 0.28, table, 0.03]} to={[-w * 0.28, table + 0.055, 0.03]} r={0.009} material={paintMat('#27272a', 0.35)} />
    </>
  );
}

const Mirror = (p: PieceProps) => (mirrorLeans(p.d * 100) ? <LeaningMirror {...p} /> : <StandingMirror {...p} />);

function StandingMirror({ w, d, h, tint }: PieceProps) {
  const frame = boardMat(tint ?? FURNITURE_CATALOG.mirror.color, true);
  const bar = 0.034;
  // 아래는 앞쪽에 두고 위를 뒤로 8cm 눕힘
  const lean = Math.asin(0.08 / h);
  const len = h / Math.cos(lean) - 0.01;
  const front = d / 2 - 0.045;
  const hinge = len * 0.72;
  const hz = front - Math.sin(lean) * hinge - 0.02;

  return (
    <>
      <group position={[0, 0.005, front]} rotation={[-lean, 0, 0]}>
        {[-1, 1].map((s) => (
          <RBox key={s} args={[bar, len, 0.028]} radius={0.008} position={[s * (w / 2 - bar / 2), len / 2, 0]} material={frame} />
        ))}
        {[bar / 2, len - bar / 2].map((y) => (
          <RBox key={y} args={[w - bar * 2 + 0.006, bar, 0.026]} radius={0.006} position={[0, y, 0]} material={frame} />
        ))}
        <RBox args={[w - bar * 2 + 0.01, len - bar * 2 + 0.01, 0.008]} radius={0.002} position={[0, len / 2, -0.008]} material={paintMat('#6b5b49', 0.85)} />
        <Slab upright size={[w - bar * 2 + 0.004, len - bar * 2 + 0.004, 0.004]} corner={0.002} position={[0, len / 2, -0.0015]} material={mirrorMat()} castShadow={false} />
      </group>
      {/* 뒤 받침 다리 + 가로대 */}
      {[-1, 1].map((s) => (
        <Rod key={s} from={[s * (w / 2 - 0.07), 0, -d / 2 + 0.03]} to={[s * (w / 2 - 0.045), hinge, hz]} r={0.011} material={frame} />
      ))}
      <Rod from={[-w / 2 + 0.065, hinge * 0.32, -d / 2 + 0.03 + (hz + d / 2 - 0.03) * 0.32]} to={[w / 2 - 0.065, hinge * 0.32, -d / 2 + 0.03 + (hz + d / 2 - 0.03) * 0.32]} r={0.008} material={frame} />
    </>
  );
}

function DryingRack({ w, d, h, tint }: PieceProps) {
  const pipe = metalMat(tint ?? FURNITURE_CATALOG.dryingRack.color);
  const dark = plasticMat(FURNITURE_CATALOG.dryingRack.accent, 0.5);
  const top = h - 0.012;
  const pz = d / 2 - 0.02;
  // 가운데 몸체 + 양옆으로 펴지는 날개 (2D 심볼과 같은 비율)
  const cx = w / 2 - w * 0.24;
  const hx = w / 2 - 0.01;
  const rods = Math.max(5, Math.round((d * 100) / 8));
  const zs = Array.from({ length: rods }, (_, i) => -d / 2 + (d * (i + 0.5)) / rods);
  const cloths = [
    { row: 1, x: -cx * 0.45, w: Math.min(0.34, w * 0.32), drop: 0.46, color: '#e9e4da' },
    { row: Math.floor(rods / 2), x: cx * 0.42, w: Math.min(0.4, w * 0.36), drop: 0.38, color: '#8fa3b3' },
    { row: rods - 2, x: -cx * 0.2, w: Math.min(0.3, w * 0.28), drop: 0.3, color: '#d8a48f' },
  ].map((c) => ({ ...c, drop: Math.min(c.drop, h - 0.3) }));

  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* 앞뒤 X 자 다리 */}
          <Rod from={[-s * cx, 0.012, s * pz * 0.96]} to={[s * cx, top - 0.01, s * pz * 0.96]} r={0.0095} material={pipe} />
          <Rod from={[s * cx, 0.012, s * pz * 0.92]} to={[-s * cx, top - 0.01, s * pz * 0.92]} r={0.0095} material={pipe} />
          {/* 발 가로대 + 날개 받침대 */}
          <Rod from={[s * cx, 0.012, -pz]} to={[s * cx, 0.012, pz]} r={0.0095} material={pipe} />
          <Rod from={[s * cx, top, -pz]} to={[s * cx, top, pz]} r={0.0095} material={pipe} />
          <Rod from={[s * hx, top + 0.004, -pz]} to={[s * hx, top + 0.004, pz]} r={0.0085} material={pipe} />
          {[-1, 1].map((z) => (
            <group key={z}>
              <Rod from={[s * cx, top, z * pz]} to={[s * hx, top + 0.004, z * pz]} r={0.0085} material={pipe} />
              <Rod from={[s * cx * 0.72, h * 0.8, z * pz * 0.94]} to={[s * (cx + (hx - cx) * 0.62), top, z * pz * 0.94]} r={0.005} seg={8} material={pipe} />
              <RBox args={[0.03, 0.026, 0.026]} radius={0.007} position={[s * cx, 0.013, z * pz]} material={dark} />
            </group>
          ))}
        </group>
      ))}
      {[-1, 1].map((z) => (
        <mesh key={z} position={[0, h / 2, z * pz * 0.94]} rotation={[Math.PI / 2, 0, 0]} material={dark}>
          <cylinderGeometry args={[0.014, 0.014, 0.04, 14]} />
        </mesh>
      ))}
      {zs.map((z) => (
        <Rod key={z} from={[-hx, top + 0.003, z]} to={[hx, top + 0.003, z]} r={0.0045} seg={8} material={pipe} />
      ))}
      {/* 널어 둔 빨래: 봉을 넘어 앞뒤로 늘어짐 */}
      {cloths.map((c, i) => (
        <group key={i} position={[c.x, top + 0.006, zs[c.row]]}>
          <mesh rotation={[0, 0, Math.PI / 2]} material={fabricMat(c.color)} castShadow receiveShadow>
            <cylinderGeometry args={[0.013, 0.013, c.w, 16]} />
          </mesh>
          {[-1, 1].map((s) => {
            const drop = c.drop * (s > 0 ? 1 : 0.78);
            return <SoftBox key={s} args={[c.w, drop, 0.011]} radius={0.005} drape={0.012} seed={i * 2 + s} position={[0, -drop / 2 + 0.003, s * 0.009]} material={fabricMat(c.color)} />;
          })}
        </group>
      ))}
    </>
  );
}

/** 장스탠드: 원형 받침 + 가는 기둥 + 패브릭 드럼 갓. 밤이 되면(또는 [스탠드 켜기]) 갓과 전구가 2700K 로 빛남 */
function FloorLamp({ w, h, tint }: PieceProps) {
  const metal = metalMat(tint ?? FURNITURE_CATALOG.floorLamp.color);
  const shade = floorLampShade(w, h);
  // 켜질 때 혼자 밝아지므로 공유 재질이 아닌 이 스탠드만의 재질을 씀 (재질 구성은 책상 스탠드와 같아 셰이더는 공유)
  const own = useMemo(() => {
    const map = createTexture(lampShadeTexture());
    const emissive = new Color(LAMP_COLOR);
    return {
      map,
      cloth: new MeshStandardMaterial({ color: FURNITURE_CATALOG.floorLamp.accent, emissive, emissiveMap: map, roughness: 0.95, side: DoubleSide, userData: { trace: 'shade' satisfies TraceTag } }),
      bulb: new MeshStandardMaterial({ color: '#fff6e8', emissive, userData: { trace: 'bulb' satisfies TraceTag } }),
    };
  }, []);
  useEffect(() => () => Object.values(own).forEach((o) => o.dispose()), [own]);
  useDaylight(
    ({ lamp }) => {
      own.cloth.emissiveIntensity = 1.5 * lamp;
      own.bulb.emissiveIntensity = 4 * lamp;
    },
    [own],
  );

  return (
    <>
      <Turned profile={[[0, 0], [w * 0.42, 0], [w * 0.425, 0.006], [w * 0.41, 0.014], [w * 0.1, 0.024], [0.014, 0.04], [0, 0.04]]} material={metal} />
      <Rod from={[0, 0.02, 0]} to={[0, shade.y + shade.height * 0.3, 0]} r={0.0105} seg={16} material={metal} />
      <mesh position={[0, shade.y, 0]} material={own.bulb}>
        <sphereGeometry args={[0.034, 18, 12]} />
      </mesh>
      <mesh position={[0, shade.y, 0]} material={own.cloth} castShadow>
        <cylinderGeometry args={[shade.top, shade.bottom, shade.height, 48, 1, true]} />
      </mesh>
      {/* 갓 위·아래 테두리 + 갓을 잡는 살 */}
      {[
        [shade.y + shade.height / 2, shade.top],
        [shade.y - shade.height / 2, shade.bottom],
      ].map(([y, r]) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={metal}>
          <torusGeometry args={[r, 0.0026, 6, 48]} />
        </mesh>
      ))}
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        const y = shade.y + shade.height * 0.3;
        return <Rod key={i} from={[0, y, 0]} to={[Math.cos(a) * shade.top * 1.06, y, Math.sin(a) * shade.top * 1.06]} r={0.002} seg={6} material={metal} />;
      })}
    </>
  );
}

const PlantModel = ({ w, h, tint, plantStyle }: PieceProps) => <PottedPlant w={w} h={h} pot={tint ?? FURNITURE_CATALOG.plant.color} plantStyle={plantStyle ?? 'medium'} />;

/** 러그(Rug3D)와 내부 벽(InnerWall3D), 화장실(Bathroom3D)은 따로 그림 */
const NoModel = () => null;

export const CATALOG_MODELS: Record<Exclude<FurnitureType, 'bed' | 'desk' | 'chair' | 'wardrobe' | 'nightstand' | 'bookshelf'>, (p: PieceProps) => JSX.Element | null> = {
  mattress: LowMattress,
  deskLamp: DeskLamp,
  sofabed: SofaBed,
  cornerDesk: CornerDesk,
  trolley: Trolley,
  hanger: ClothesRack,
  drawers: Drawers,
  sofa: Sofa,
  armchair: Armchair,
  beanbag: Beanbag,
  diningChair: DiningChair,
  roundStool: RoundStool,
  squareStool: SquareStool,
  cafeTable: CafeTable,
  floorTable: FloorTable,
  tvStand: TvStand,
  fridge: Fridge,
  microwaveRack: MicrowaveRack,
  vanity: Vanity,
  mirror: Mirror,
  dryingRack: DryingRack,
  floorLamp: FloorLamp,
  rug: NoModel,
  plant: PlantModel,
  slatPartition: SlatPartition,
  flutedPartition: FlutedPartition,
  sink: Sink,
  diningTable: DiningTable,
  mobileTv: MobileTv,
  washer: Washer,
  standAC: StandAC,
  wallAC: WallAC,
  shoeRack: ShoeRack,
  innerWall: NoModel,
  bathroom: NoModel,
};
