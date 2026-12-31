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
import { Apron, BarPull, CORNERS, Fronts, Glide, Knob, Plinth, REVEAL, TaperLegs, brass } from './joinery';
import { alloyMat, boardMat, boucleMat, ceramicMat, fabricMat, gapMat, glazeMat, ledMat, metalMat, mirrorMat, paintMat, panelMat, plasticMat, steelMat, woodMat } from './materials';
import { DiningTable, LeaningMirror, MobileTv, ShoeRack, Sink, StandAC, WallAC, Washer } from './HomeModels';
import { FlutedPartition, SlatPartition } from './Partitions';
import { RBox, type V3 } from './parts';
import { Ball, Bedding, CutTop, Cyl, Flat, Hoop, Keyboard, Monitor, Mug, Rod, Slab, Turned, Vase, WIDE, Welt, loftGeometry, roundedRect, useGeometry, type Ring } from './pieces';
import { PLANT_REACH, Plant } from './Plant';
import { PottedPlant } from './PottedPlant';
import { LAMP_COLOR } from './lampColor';
import { LampShade } from './LampShade';
import { Armchair, Beanbag, DiningChair, RoundStool, SquareStool } from './SeatModels';
import { SoftBox } from './soft';
import { Cushion, SEAM } from './upholstery';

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
  const cloth = (bed ? fabricMat : boucleMat)(fabric);
  const welt = fabricMat(toneColor(fabric, -0.16));
  const legH = bed ? 0.05 : 0.1;
  const pad = 0.165;
  const seatY = clampNum(h * 0.56, 0.34, 0.46);
  const back = Math.min(0.2, d * 0.24);
  const baseTop = seatY - pad + 0.012;
  const baseH = baseTop - legH;
  const inner = w - arm * 2;
  const sw = inner / seats;
  const seatD = d - back * 0.66 - 0.012;
  const backH = h - seatY + 0.005;
  const armH = Math.min(h - 0.05, seatY + 0.17) - legH - 0.012;
  const armR = Math.min(0.076, arm * 0.45);
  const pillow = Math.min(0.4, sw * 0.62);
  // 등쿠션은 뒤로 7° 기대고, 던져 둔 쿠션은 그 앞에 비스듬히 기댐
  const lean = 0.125;
  const backZ = -d / 2 + back * 0.62 + 0.068;

  return (
    <>
      {bed ? (
        CORNERS.map(([sx, sz]) => <Cyl key={`${sx}${sz}`} r={0.02} r2={0.023} h={legH + 0.01} position={[sx * (w / 2 - 0.09), (legH + 0.01) / 2, sz * (d / 2 - 0.09)]} material={plasticMat('#22262b', 0.5)} />)
      ) : (
        <TaperLegs x={w / 2 - 0.09} z={d / 2 - 0.09} h={legH + 0.02} r={0.022} splay={0.014} color={FURNITURE_CATALOG.sofa.accent} />
      )}
      {/* 하부 프레임 + 위가 둥근 뒤판 */}
      <SoftBox args={[w - arm * 0.6, baseH, d - 0.016]} radius={0.034} plump={bed ? 0 : 0.006} position={[0, legH + baseH / 2, 0]} material={cloth} />
      <SoftBox args={[inner + 0.03, h - legH - 0.035, back * 0.62]} radius={0.056} plump={0.004} position={[0, legH + (h - legH - 0.035) / 2, -d / 2 + back * 0.31]} material={cloth} />
      {/* 위가 통통하게 둥근 팔걸이 + 앞면 테두리의 파이핑 */}
      {arm > 0 &&
        [-1, 1].map((s) => (
          <group key={s} position={[s * (w / 2 - arm / 2), legH + armH / 2, 0]}>
            <SoftBox args={[arm, armH, d]} radius={armR} puff={0.012} plump={0.006} material={cloth} />
            <Welt w={arm - 0.012 - armR * SEAM * 2} d={armH - armR * SEAM * 2} r={armR * (1 - SEAM)} position={[0, 0, d / 2 - 0.004 - armR * SEAM]} rotation={[Math.PI / 2, 0, 0]} material={welt} />
          </group>
        ))}
      {bed && (
        <>
          {/* 앞으로 당겨 펴는 침대 칸: 가로 이음새 + 당김 끈 */}
          <Flat w={w - 0.05} h={0.006} position={[0, legH + baseH * 0.54, d / 2 - 0.0074]} material={gapMat()} />
          {[-1, 1].map((s) => (
            <RBox key={s} args={[0.05, 0.075, 0.006]} radius={0.002} position={[s * w * 0.24, legH + baseH * 0.44, d / 2 - 0.004]} material={fabricMat(FURNITURE_CATALOG.sofabed.accent)} />
          ))}
        </>
      )}
      {Array.from({ length: seats }, (_, i) => {
        const x = -inner / 2 + sw * (i + 0.5);
        return (
          <group key={i}>
            <Cushion args={[sw - 0.006, pad, seatD]} radius={0.055} puff={0.02} plump={0.012} wrinkle={0.003} seed={i * 1.9 + 1} position={[x, seatY - pad / 2, d / 2 - 0.006 - seatD / 2]} material={cloth} welt={welt} />
            {/* 등쿠션: 눕힌 쿠션을 세워 볼록한 면이 앞을 보게 하고 뒤로 살짝 기댐 */}
            <Cushion args={[sw - 0.014, 0.15, backH]} radius={0.06} puff={0.032} plump={0.01} wrinkle={0.004} seed={i * 2.3 + 4} position={[x, seatY + backH / 2 - 0.008, backZ]} rotation={[Math.PI / 2 - lean, 0, 0]} material={cloth} welt={welt} />
          </group>
        );
      })}
      {/* 던져 둔 포인트 쿠션 */}
      <SoftBox args={[pillow, 0.16, pillow]} radius={0.055} pillow wrinkle={0.006} cell={0.035} seed={8.2} position={[-inner / 2 + pillow * 0.56, seatY + pillow * 0.46, backZ + 0.145]} rotation={[Math.PI / 2 - 0.36, 0.16, 0]} material={fabricMat(toneColor(fabric, 0.45))} />
      {seats > 1 && (
        <SoftBox args={[pillow * 0.9, 0.15, pillow * 0.9]} radius={0.055} pillow wrinkle={0.006} cell={0.035} seed={3.1} position={[inner / 2 - pillow * 0.52, seatY + pillow * 0.41, backZ + 0.14]} rotation={[Math.PI / 2 - 0.36, -0.2, 0]} material={boucleMat(toneColor(fabric, -0.32))} />
      )}
    </>
  );
}

const Sofa = (p: PieceProps) => <Couch {...p} fabric={p.tint ?? FURNITURE_CATALOG.sofa.color} arm={Math.min(0.17, p.w * 0.12)} seats={sofaSeats(p.w * 100)} />;
const SofaBed = (p: PieceProps) => <Couch {...p} fabric={p.tint ?? FURNITURE_CATALOG.sofabed.color} arm={0} seats={p.w < 1.3 ? 1 : 2} bed />;

/* ---------- 책상·작업 ---------- */

/** ㄱ자 상판의 외곽 (cm 도면 그대로): 바깥 귀는 살짝, 앉는 안쪽 귀는 더 둥글게 */
function cornerTop(main: Rect, side: Rect): [number, number][] {
  const [x0, x1, y0, y1] = [main.x, main.x + main.w, main.y, side.y + side.h].map(M);
  const [ix, iy] = [side.x, main.y + main.h].map(M);
  const [r, inner] = [0.018, 0.045];
  const arc = (cx: number, cy: number, k: number, from: number, to: number): [number, number][] =>
    Array.from({ length: 6 }, (_, i) => {
      const a = ((from + ((to - from) * i) / 5) * Math.PI) / 180;
      return [cx + Math.cos(a) * k, cy + Math.sin(a) * k];
    });
  return [
    ...arc(x0 + r, y0 + r, r, 180, 270),
    ...arc(x1 - r, y0 + r, r, 270, 360),
    ...arc(x1 - r, y1 - r, r, 0, 90),
    ...arc(ix + r, y1 - r, r, 90, 180),
    ...arc(ix - inner, iy + inner, inner, 0, -90),
    ...arc(x0 + r, iy - r, r, 90, 180),
  ];
}

function CornerDesk({ w, d, h, tint, curtain }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.cornerDesk.color;
  const metal = metalMat(FURNITURE_CATALOG.cornerDesk.accent);
  const topT = 0.028;
  const legH = h - topT;
  // 상판의 자리는 2D 도면·충돌 판정과 같은 식을 씀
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
    return <RBox key={`${a}-${b}`} args={along ? [len, 0.03, 0.018] : [0.018, 0.03, len]} radius={0.005} position={[(a[0] + b[0]) / 2, legH - 0.015, (a[1] + b[1]) / 2]} material={metal} />;
  };
  // 모니터는 앉는 자리(안쪽 모서리) 쪽을 바라봄
  const [over, overSide] = curtain.map(M);
  const monX = -side.w / 2 - overSide / 2;
  const monZ = -d / 2 + Math.max(0.14, over + 0.1);
  const keysZ = Math.min(main.z + main.d / 2 - 0.12, monZ + 0.22);

  return (
    <>
      {/* 이음매 없는 ㄱ자 상판 한 장 */}
      <CutTop id={`corner${w}x${d}`} points={() => cornerTop(parts.main, parts.side)} t={topT} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      {legs.map(([x, z]) => (
        <group key={`${x}${z}`}>
          <RBox args={[0.03, legH - 0.004, 0.03]} radius={0.006} position={[x, legH / 2 + 0.002, z]} material={metal} />
          <Glide x={x} z={z} r={0.0165} />
        </group>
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
  const top = h - 0.15;
  const levels = [0.11, (0.11 + top) / 2, top];
  const rim = 0.07;
  const [tw, td] = [w - 0.026, d - 0.02];
  // 화분은 잎이 트롤리 밖으로 크게 나가지 않는 크기로
  const plant = Math.min(0.33, (w * 0.3 + 0.012) / PLANT_REACH, d / 2 / PLANT_REACH);
  const books = ['#c17f61', '#38475f', '#d8c6aa', '#93a28a'];

  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <group key={`${sx}${sz}`}>
          <Rod from={[sx * px, 0.055, sz * pz]} to={[sx * px, h, sz * pz]} r={0.009} seg={14} material={shell} />
          {/* 바퀴: 두 짝 캐스터 */}
          {[-1, 1].map((s) => (
            <Cyl key={s} r={0.024} h={0.009} seg={18} position={[sx * px + s * 0.0085, 0.024, sz * pz]} rotation={[0, 0, Math.PI / 2]} material={dark} />
          ))}
          <RBox args={[0.03, 0.022, 0.026]} radius={0.007} position={[sx * px, 0.05, sz * pz]} material={dark} />
        </group>
      ))}
      {/* 양 끝 손잡이 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <Rod from={[s * px, h, -pz]} to={[s * px, h, pz]} r={s < 0 ? 0.012 : 0.009} seg={14} material={s < 0 ? dark : shell} />
          {[-1, 1].map((z) => (
            <Ball key={z} r={s < 0 ? 0.012 : 0.009} seg={14} position={[s * px, h, z * pz]} material={s < 0 ? dark : shell} />
          ))}
        </group>
      ))}
      {/* 네 귀가 둥근 철제 바구니 세 단 */}
      {levels.map((y) => (
        <group key={y} position={[0, y, 0]}>
          <Slab size={[tw - 0.006, td - 0.006, 0.008]} corner={0.028} material={shell} />
          <CutTop id={`tray${tw}x${td}`} points={() => roundedRect(tw, td, 0.03, 4)} hole={() => roundedRect(tw - 0.012, td - 0.012, 0.025, 4)} t={rim} position={[0, rim / 2 - 0.004, 0]} material={shell} />
        </group>
      ))}
      {/* 1단: 작은 화분과 머그 · 2단: 책 · 3단: 수납 상자 */}
      <group position={[-w * 0.2, levels[2] + 0.004, 0]}>
        <Plant seed={seedOf('trolley')} scale={plant} potColor="#c17f61" />
      </group>
      <Mug position={[w * 0.2, levels[2] + 0.004, d * 0.08]} />
      {books.map((c, i) => (
        <RBox key={c} args={[0.028, 0.19 - i * 0.012, Math.min(0.15, d * 0.5)]} radius={0.002} position={[-w * 0.28 + i * 0.031, levels[1] + 0.099 - i * 0.006, 0]} material={paintMat(c, 0.7)} />
      ))}
      <SoftBox args={[w * 0.4, 0.12, d * 0.6]} radius={0.022} position={[w * 0.17, levels[1] + 0.064, 0]} material={fabricMat('#b9ab95')} />
      <SoftBox args={[w * 0.74, 0.15, d * 0.64]} radius={0.024} position={[0, levels[0] + 0.079, 0]} material={fabricMat('#8d8577')} />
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
      <Hoop r={0.018} tube={0.0022} arc={Math.PI * 1.35} seg={18} position={[0, 0.004, 0]} rotation={[0, 0, -0.5]} material={metalMat('#b9bcc1')} castShadow={false} />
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
          <Ball r={0.016} position={[0, h, 0]} material={pipe} />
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
  const legH = 0.09;
  const topT = 0.024;
  const bodyH = h - legH - topT;
  const cols = drawerColumns(w * 100);
  const zone = bodyH - 0.024;

  return (
    <>
      <TaperLegs x={w / 2 - 0.06} z={d / 2 - 0.06} h={legH + 0.004} r={0.02} splay={0.01} color={tint ? toneColor(tint, -0.3) : FURNITURE_CATALOG.drawers.accent} />
      <RBox args={[w - 0.006, bodyH, d - 0.02]} radius={0.007} position={[0, legH + bodyH / 2, -0.01]} material={woodMat(color, true)} />
      <RBox args={[w, topT, d]} radius={0.0095} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      <Fronts w={w - 0.036} h={zone} cols={cols} rows={drawerRows(h * 100)} y={legH + 0.012 + zone / 2} z={d / 2 - 0.004} material={woodMat(toneColor(color, 0.14))}>
        {(c) => (c.w > 0.5 ? [-0.27, 0.27] : [0]).map((k) => <Knob key={k} x={k * c.w} r={0.0135} material={brass()} />)}
      </Fronts>
      {/* 위에 올린 책과 작은 화병 */}
      <RBox args={[0.2, 0.026, 0.14]} radius={0.003} position={[-w * 0.24, h + 0.013, 0]} rotation={[0, 0.12, 0]} material={paintMat('#2f4858', 0.65)} />
      <RBox args={[0.17, 0.022, 0.12]} radius={0.003} position={[-w * 0.235, h + 0.037, 0]} rotation={[0, -0.1, 0]} material={paintMat('#e8dccb', 0.7)} />
      <Vase body={[[0.034, 0], [0.05, 0.05], [0.043, 0.1], [0.0205, 0.137], [0.024, 0.165]]} position={[w * 0.28, h, -0.02]} material={ceramicMat('#d8cfc2')} />
    </>
  );
}

/* ---------- 거실·식사 ---------- */

function CafeTable({ w, h, tint }: PieceProps) {
  const r = w / 2;
  const post = steelMat(FURNITURE_CATALOG.cafeTable.accent);
  return (
    <>
      {/* 가장자리 아래를 안으로 깎아 얇아 보이는 상판 */}
      <Turned
        seg={WIDE}
        profile={[[0, h - 0.03], [r - 0.03, h - 0.03], [r - 0.012, h - 0.022], [r - 0.002, h - 0.013], [r, h - 0.009], [r - 0.0015, h - 0.004], [r - 0.006, h - 0.0008], [r - 0.012, h], [0, h]]}
        material={woodMat(tint ?? FURNITURE_CATALOG.cafeTable.color)}
      />
      <Turned profile={[[0, h - 0.05], [0.05, h - 0.05], [Math.min(0.16, r * 0.45), h - 0.031], [0, h - 0.031]]} material={post} />
      {/* 가운데 기둥이 아래로 넓게 퍼지는 원형 받침 */}
      <Turned profile={[[0, 0], [r * 0.54, 0], [r * 0.54, 0.004], [0, 0.004]]} material={plasticMat('#22262b', 0.8)} />
      <Turned
        seg={WIDE}
        profile={[[0, 0.003], [r * 0.555, 0.003], [r * 0.565, 0.008], [r * 0.555, 0.014], [r * 0.3, 0.024], [r * 0.12, 0.052], [0.032, 0.13], [0.026, 0.22], [0.026, h - 0.04], [0, h - 0.04]]}
        material={post}
      />
      <Mug position={[r * 0.34, h, r * 0.12]} />
      <Turned profile={[[0, 0], [0.05, 0], [0.088, 0.012], [0.086, 0.015], [0.048, 0.005], [0, 0.005]]} position={[-r * 0.3, h, -r * 0.1]} material={ceramicMat('#f2efe8')} />
    </>
  );
}

function FloorTable({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.floorTable.color;
  const leg = tint ? toneColor(tint, -0.2) : FURNITURE_CATALOG.floorTable.accent;
  const [x, z] = [w / 2 - 0.09, d / 2 - 0.09];
  return (
    <>
      <Slab size={[w, d, 0.026]} corner={0.08} position={[0, h - 0.013, 0]} material={woodMat(color)} />
      <Apron x={x} z={z} y={h - 0.025} h={Math.min(0.04, h * 0.14)} material={woodMat(leg)} />
      <TaperLegs x={x} z={z} h={h - 0.026} r={0.021} splay={0.014} color={leg} />
      <RBox args={[0.15, 0.014, 0.21]} radius={0.003} position={[-w * 0.2, h + 0.007, 0.01]} rotation={[0, 0.22, 0]} material={paintMat('#c2573a', 0.65)} />
      <Turned profile={[[0, 0], [0.035, 0], [0.04, 0.004], [0.075, 0.045], [0.08, 0.06], [0.075, 0.06], [0.04, 0.014], [0, 0.01]]} position={[w * 0.2, h, -0.02]} material={ceramicMat('#7a8b6f')} />
    </>
  );
}

function TvStand({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.tvStand.color;
  const wood = woodMat(color);
  const dark = metalMat(FURNITURE_CATALOG.tvStand.accent);
  const legH = Math.min(0.12, h * 0.28);
  const bodyH = h - legH;
  const t = 0.02;
  const third = w / 3;
  const inside = bodyH - t * 2;
  // 문짝은 옆판과 칸막이의 앞면을 반쯤 덮음
  const doorW = third - REVEAL / 2;
  const tv = M(tvWidth(w * 100));
  const tvH = tv * 0.57;
  const tvZ = -d / 2 + 0.07;

  return (
    <>
      {/* 안으로 들어간 철제 받침틀 */}
      {CORNERS.map(([sx, sz]) => (
        <group key={`${sx}${sz}`}>
          <RBox args={[0.022, legH - 0.004, 0.022]} radius={0.004} position={[sx * (w / 2 - 0.07), legH / 2 + 0.002, sz * (d / 2 - 0.05)]} material={dark} />
          <Glide x={sx * (w / 2 - 0.07)} z={sz * (d / 2 - 0.05)} r={0.013} />
        </group>
      ))}
      <Apron x={w / 2 - 0.07} z={d / 2 - 0.05} y={legH} h={0.018} t={0.016} material={dark} />
      {/* 가운데 칸만 트인 낮은 장: 위·아래판 + 옆판 + 칸막이 + 뒤판 */}
      {[legH + t / 2, h - t / 2].map((y) => (
        <RBox key={y} args={[w, t, d]} radius={0.006} position={[0, y, 0]} material={wood} />
      ))}
      {[-w / 2 + t / 2, -third / 2, third / 2, w / 2 - t / 2].map((x) => (
        <RBox key={x} args={[t, inside, d - 0.026]} radius={0.003} position={[x, legH + bodyH / 2, -0.012]} material={woodMat(color, true)} />
      ))}
      <RBox args={[w - t, bodyH - t, 0.008]} radius={0.002} position={[0, legH + bodyH / 2, -d / 2 + 0.012]} material={woodMat(toneColor(color, -0.25))} castShadow={false} />
      {[-1, 1].map((s) => (
        <Fronts key={s} overlay w={doorW} h={inside - REVEAL * 2} x={s * (third / 2 + doorW / 2)} y={legH + bodyH / 2} z={d / 2 - 0.008} material={woodMat(toneColor(color, 0.1))}>
          {(c) => <BarPull len={0.11} position={[0, c.h / 2 - 0.03]} reach={0.015} material={dark} />}
        </Fronts>
      ))}
      {/* 가운데 칸: 사운드바와 셋톱박스 */}
      <RBox args={[third * 0.8, Math.min(0.055, inside * 0.3), d * 0.26]} radius={0.014} position={[0, legH + t + Math.min(0.055, inside * 0.3) / 2, d * 0.18]} material={fabricMat('#31363d')} />
      {/* TV: 두 발 + 얇은 화면 + 뒤쪽 볼록한 본체 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <RBox args={[0.018, 0.01, 0.2]} radius={0.004} position={[s * tv * 0.34, h + 0.005, tvZ + 0.03]} material={metalMat('#2b2f36')} />
          <RBox args={[0.016, 0.07, 0.018]} radius={0.004} position={[s * tv * 0.34, h + 0.04, tvZ]} material={metalMat('#2b2f36')} />
        </group>
      ))}
      <RBox args={[tv, tvH, 0.024]} radius={0.005} position={[0, h + 0.065 + tvH / 2, tvZ + 0.004]} material={metalMat('#1d2126')} />
      <RBox args={[tv * 0.72, tvH * 0.56, 0.026]} radius={0.01} position={[0, h + 0.06 + tvH * 0.36, tvZ - 0.014]} material={plasticMat('#1a1d21', 0.5)} />
      <Flat w={tv - 0.01} h={tvH - 0.014} position={[0, h + 0.067 + tvH / 2, tvZ + 0.0165]} material={panelMat()} />
    </>
  );
}

/* ---------- 가전·데코 ---------- */

/** 냉장고: 모서리가 둥근 문 + 문 사이의 틈 + 문 옆으로 파인 세로 손잡이 + 은은한 온도 표시창 */
function Fridge({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.fridge.color;
  const shell = steelMat(color);
  const recess = steelMat(toneColor(color, -0.42));
  const base = 0.05;
  const doorT = 0.055;
  const gap = 0.008;
  const all = h - base - 0.004;
  // 미니 냉장고는 문 하나, 그보다 크면 위 냉동실 문이 전체의 30% 안팎 (26~55cm)
  const single = h < 1;
  const upper = clampNum(all * 0.3, 0.26, 0.55);
  const lower = all - upper - gap;
  const z = d / 2 - doorT / 2;
  const doors = single ? [{ y: base + all / 2, h: all, grip: all / 2 - 0.21 }] : [
    { y: base + lower / 2, h: lower, grip: lower / 2 - 0.23 },
    { y: base + lower + gap + upper / 2, h: upper, grip: -upper / 2 + 0.17 },
  ];
  const panel = doors[doors.length - 1];

  return (
    <>
      {/* 몸통 + 하단 통풍구 */}
      <RBox args={[w, h - base, d - doorT - 0.008]} radius={0.014} position={[0, base + (h - base) / 2, -(doorT + 0.008) / 2]} material={steelMat(toneColor(color, -0.08))} />
      <RBox args={[w - 0.03, base, d - 0.08]} radius={0.004} position={[0, base / 2, -0.02]} material={plasticMat('#33383f', 0.7)} />
      {[0.014, 0.024, 0.034].map((y) => (
        <RBox key={y} args={[w - 0.09, 0.004, 0.003]} radius={0.001} position={[0, y, d / 2 - 0.0595]} material={gapMat()} castShadow={false} />
      ))}
      <Flat w={w - 0.012} h={all - 0.01} position={[0, base + all / 2, d / 2 - doorT - 0.0072]} material={gapMat()} />
      {doors.map((door) => (
        <group key={door.y} position={[0, door.y, z]}>
          <RBox args={[w, door.h, doorT]} radius={0.017} material={shell} />
          {/* 세로 손잡이: 문보다 짙은 얕은 홈 + 손끝이 걸리는 얇은 입술 (경첩은 오른쪽) */}
          <RBox args={[0.026, 0.27, 0.003]} radius={0.0012} position={[-w / 2 + 0.052, door.grip, doorT / 2 + 0.0002]} material={recess} castShadow={false} />
          <RBox args={[0.009, 0.27, 0.007]} radius={0.003} position={[-w / 2 + 0.067, door.grip, doorT / 2 - 0.0012]} material={shell} />
        </group>
      ))}
      {/* 온도 표시창 */}
      <group position={[0, panel.y + panel.h / 2 - (single ? 0.085 : 0.12), d / 2]}>
        <RBox args={[0.092, 0.03, 0.002]} radius={0.0009} position={[0, 0, 0.0002]} material={panelMat('#14181d')} castShadow={false} />
        {[-0.022, 0.022].map((x) => (
          <Flat key={x} w={0.02} h={0.0095} position={[x, 0, 0.0014]} material={ledMat('#8fd8ea')} />
        ))}
      </group>
      {/* 윗면 앞쪽의 경첩 덮개 */}
      <RBox args={[0.085, 0.012, 0.06]} radius={0.004} position={[w / 2 - 0.06, h - 0.0055, d / 2 - doorT - 0.02]} material={plasticMat('#8b9096', 0.5)} castShadow={false} />
    </>
  );
}

/** 전자레인지: 어두운 유리문 + 오른쪽 조작부 */
function Microwave({ w, position }: { w: number; position: V3 }) {
  const [h, d] = [0.27, 0.33];
  const door = w * 0.72;
  const side = w / 2 - (w - door) / 2 + 0.006;
  return (
    <group position={[position[0], position[1] + h / 2 + 0.008, position[2]]}>
      <RBox args={[w, h, d]} radius={0.012} material={plasticMat('#e4e6e8', 0.42)} />
      <RBox args={[door, h - 0.03, 0.014]} radius={0.005} position={[-(w - door) / 2 + 0.012, 0, d / 2 + 0.004]} material={panelMat('#14181d')} />
      <RBox args={[0.012, h - 0.09, 0.016]} radius={0.005} position={[-(w - door) / 2 + door / 2 - 0.014, 0, d / 2 + 0.024]} material={metalMat('#c3c7cc')} />
      <Flat w={0.05} h={0.016} position={[side, h * 0.32, d / 2 + 0.0008]} material={ledMat('#8fd8ea')} />
      {[0.02, -0.055].map((y) => (
        <Cyl key={y} r={0.02} r2={0.0185} h={0.018} seg={20} position={[side, y, d / 2 + 0.008]} rotation={[Math.PI / 2, 0, 0]} material={metalMat('#9aa1a9')} />
      ))}
      {CORNERS.map(([sx, sz]) => (
        <Cyl key={`${sx}${sz}`} r={0.012} h={0.01} seg={12} position={[sx * (w / 2 - 0.05), -h / 2 - 0.004, sz * (d / 2 - 0.05)]} material={plasticMat('#22262b', 0.7)} />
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
  // 위 칸이 높으면 선반을 한 단 더
  const shelves = [counter, shelf, ...(h - shelf > 0.5 ? [shelf + (h - shelf) / 2] : [])];
  const innerW = w - t * 2;

  return (
    <>
      {[-1, 1].map((s) => (
        <RBox key={s} args={[t, h - 0.001, d]} radius={0.005} position={[s * (w / 2 - t / 2), h / 2, 0]} material={side} />
      ))}
      <RBox args={[w, t, d]} radius={0.006} position={[0, h - t / 2, 0]} material={board} />
      {shelves.map((y) => (
        <RBox key={y} args={[innerW, t, d - 0.01]} radius={0.004} position={[0, y - t / 2, 0]} material={board} />
      ))}
      <RBox args={[innerW, h - plinth, 0.008]} radius={0.002} position={[0, plinth + (h - plinth) / 2, -d / 2 + 0.008]} material={woodMat(toneColor(color, -0.14), true)} />
      <Plinth w={innerW + 0.014} d={d} h={plinth} material={paintMat(toneColor(color, -0.5), 0.8)} />
      <Fronts w={innerW - REVEAL * 2} h={zone - REVEAL * 2} rows={drawers} y={plinth + zone / 2} z={d / 2 - 0.004} material={woodMat(toneColor(color, 0.12))}>
        {(c) => <BarPull len={Math.min(0.2, w * 0.32)} position={[0, c.h / 2 - 0.036]} reach={0.013} material={metalMat(FURNITURE_CATALOG.microwaveRack.accent)} />}
      </Fronts>
      <Microwave w={mw} position={[mx, counter, 0.02]} />
      {cafe && (
        // 홈카페: 커피 머신
        <group position={[w / 2 - 0.13, counter, -0.01]}>
          <RBox args={[0.17, 0.03, 0.26]} radius={0.008} position={[0, 0.015, 0]} material={plasticMat('#2b2f36', 0.45)} />
          <RBox args={[0.17, 0.29, 0.13]} radius={0.012} position={[0, 0.145, -0.065]} material={plasticMat('#2b2f36', 0.45)} />
          <RBox args={[0.17, 0.09, 0.25]} radius={0.014} position={[0, 0.265, -0.005]} material={alloyMat('#c3c7cc')} />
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
      <Cyl r={0.04} h={0.13} seg={24} position={[0, shelf + 0.065, -d * 0.12]} material={ceramicMat('#b98b5e')} />
    </>
  );
}

function Vanity({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.vanity.color;
  const body = boardMat(color);
  const gold = metalMat(FURNITURE_CATALOG.vanity.accent);
  const table = M(vanityTop(h * 100));
  const [topT, boxH] = [0.022, 0.13];
  const boxY = table - topT - boxH / 2;
  const mirrorH = h - table - 0.012;
  const mw = M(vanityMirror(w * 100, h * 100));
  const mz = -d / 2 + 0.04;
  const frame = 0.016;

  return (
    <>
      <TaperLegs x={w / 2 - 0.045} z={d / 2 - 0.045} h={table - topT - boxH + 0.004} r={0.019} color={tint ? toneColor(tint, -0.22) : '#b98f63'} />
      <RBox args={[w - 0.014, boxH, d - 0.024]} radius={0.007} position={[0, boxY, -0.006]} material={body} />
      <Slab size={[w, d, topT]} corner={0.03} position={[0, table - topT / 2, 0]} material={body} />
      <Fronts w={w - 0.05} h={boxH - 0.026} cols={w >= 0.85 ? 2 : 1} y={boxY - 0.002} z={d / 2 - 0.008} t={0.014} material={boardMat(toneColor(color, tint ? 0.12 : 0.4))}>
        {() => <Knob r={0.0125} material={gold} />}
      </Fronts>
      {/* 위가 둥근 거울: 도톰한 테두리 안으로 살짝 들어간 거울면 */}
      <group position={[0, table + 0.012 + mirrorH / 2, mz]}>
        <Slab upright size={[mw, mirrorH, 0.022]} corner={0.024} top={mw / 2} material={gold} />
        <Slab upright size={[mw - frame * 2, mirrorH - frame * 2, 0.006]} corner={0.012} top={mw / 2} position={[0, 0, 0.0095]} material={mirrorMat()} castShadow={false} />
      </group>
      {/* 거울을 받치는 선반: 앞에 턱이 있는 얕은 받침 */}
      <RBox args={[mw * 0.86, 0.013, 0.09]} radius={0.004} position={[0, table + 0.0065, mz + 0.02]} material={gold} />
      <RBox args={[mw * 0.86, 0.02, 0.006]} radius={0.002} position={[0, table + 0.01, mz + 0.063]} material={gold} />
      {/* 화장품: 향수병·크림·립스틱 */}
      <RBox args={[0.045, 0.06, 0.03]} radius={0.007} position={[w * 0.28, table + 0.03, -0.02]} material={glazeMat('#d9a08a')} />
      <Rod from={[w * 0.28, table + 0.06, -0.02]} to={[w * 0.28, table + 0.082, -0.02]} r={0.009} material={gold} />
      <Turned profile={[[0, 0], [0.027, 0], [0.028, 0.002], [0.028, 0.022], [0.0285, 0.024], [0.0285, 0.036], [0.027, 0.038], [0, 0.038]]} seg={24} position={[w * 0.37, table, 0.02]} material={ceramicMat('#f2efe8')} />
      <Rod from={[-w * 0.32, table, 0.0]} to={[-w * 0.32, table + 0.07, 0.0]} r={0.009} material={paintMat('#8d3b3b', 0.35)} />
      <Rod from={[-w * 0.28, table, 0.03]} to={[-w * 0.28, table + 0.055, 0.03]} r={0.009} material={paintMat('#27272a', 0.35)} />
    </>
  );
}

const Mirror = (p: PieceProps) => (mirrorLeans(p.d * 100) ? <LeaningMirror {...p} /> : <StandingMirror {...p} />);

function StandingMirror({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.mirror.color;
  const frame = boardMat(color, true);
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
          <RBox key={y} args={[w - bar * 2 + 0.006, bar, 0.026]} radius={0.006} position={[0, y, 0]} material={boardMat(color)} />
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
        <Cyl key={z} r={0.014} h={0.04} seg={14} position={[0, h / 2, z * pz * 0.94]} rotation={[Math.PI / 2, 0, 0]} material={dark} />
      ))}
      {zs.map((z) => (
        <Rod key={z} from={[-hx, top + 0.003, z]} to={[hx, top + 0.003, z]} r={0.0045} seg={8} material={pipe} />
      ))}
      {/* 널어 둔 빨래: 봉을 넘어 앞뒤로 늘어짐 */}
      {cloths.map((c, i) => (
        <group key={i} position={[c.x, top + 0.006, zs[c.row]]}>
          <Cyl r={0.013} h={c.w} rotation={[0, 0, Math.PI / 2]} material={fabricMat(c.color)} />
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

  const [upper, lower] = [shade.y + shade.height / 2, shade.y - shade.height / 2];
  const hold = upper - shade.height * 0.16;

  return (
    <>
      <Turned profile={[[0, 0], [w * 0.415, 0], [w * 0.425, 0.004], [w * 0.42, 0.0105], [w * 0.4, 0.0145], [w * 0.1, 0.021], [0.017, 0.03], [0.0135, 0.052], [0, 0.052]]} material={metal} />
      <Rod from={[0, 0.02, 0]} to={[0, hold, 0]} r={0.0102} r2={0.0085} seg={16} material={metal} />
      {/* 기둥 이음 마디 + 전구 소켓 */}
      <Turned seg={18} profile={[[0, -0.012], [0.0112, -0.012], [0.0142, -0.007], [0.0142, 0.007], [0.0112, 0.012], [0, 0.012]]} position={[0, h * 0.42, 0]} material={metal} />
      <Turned seg={20} profile={[[0, -0.078], [0.014, -0.078], [0.019, -0.071], [0.019, -0.036], [0.015, -0.029], [0, -0.029]]} position={[0, shade.y, 0]} material={metal} />
      <Ball r={0.034} seg={20} position={[0, shade.y, 0]} material={own.bulb} castShadow={false} />
      <LampShade top={shade.top - 0.0018} bottom={shade.bottom - 0.0018} height={shade.height} position={[0, shade.y, 0]} material={own.cloth} />
      {/* 갓을 잡는 살과 가운데 고리 */}
      <Hoop r={0.0125} tube={0.0024} seg={16} position={[0, hold, 0]} rotation={[Math.PI / 2, 0, 0]} material={metal} castShadow={false} />
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        const reach = shade.top + (shade.bottom - shade.top) * 0.16 - 0.006;
        return <Rod key={i} from={[0, hold, 0]} to={[Math.cos(a) * reach, hold, Math.sin(a) * reach]} r={0.002} seg={6} material={metal} />;
      })}
      {/* 갓 아래로 늘어진 당김 줄 */}
      <Rod from={[0.017, shade.y - 0.06, 0.01]} to={[0.02, lower - 0.06, 0.012]} r={0.0011} seg={6} material={metal} />
      <Ball r={0.0056} seg={12} position={[0.02, lower - 0.064, 0.012]} material={metal} />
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
