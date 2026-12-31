import { memo, useEffect, useMemo } from 'react';
import { ClampToEdgeWrapping, MeshBasicMaterial, type Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { mixColor, toneColor } from '../../lib/colors';
import { bookshelfColumns, wardrobeDoorCount } from '../../lib/furnitureSize';
import { createTexture, edgeFadeTexture, rng, seedOf } from '../../lib/textures';
import type { Sides } from '../../lib/treatments';
import type { Furniture, FurnitureType, PlantStyle } from '../../types/layout';
import { CATALOG_MODELS } from './CatalogModels';
import { M } from './coords';
import { useSharedGeometry } from './geometryPool';
import { Apron, BarPull, CORNERS, Fronts, Glide, Knob, Plinth, REVEAL, TaperLegs, brass } from './joinery';
import { alloyMat, boardMat, boucleMat, ceramicMat, fabricMat, gapMat, metalMat, paintMat, plasticMat, screenMat, woodMat } from './materials';
import { Merged } from './Merged';
import { RBox, type V3 } from './parts';
import { Bedding, ChannelPad, Cyl, Flat, Keyboard, Monitor, Mug, Rod, Slab, Turned, Vase, discProfile } from './pieces';
import { PLANT_HEIGHT, PLANT_REACH, Plant } from './Plant';
import { SoftBox, softBoxGeometry } from './soft';

/**
 * 가구 상세 모델. 로컬 좌표: 중심 바닥 원점, 폭 = x, 깊이 = z, 앞(사용자 쪽) = +z.
 * 책상·의자에 앉은 사람은 -z 를 바라보고, 침대 머리맡은 -z.
 */

interface SizeProps {
  w: number;
  d: number;
  h: number;
  /** 직접 고른 색. 없으면 종류별 기본 색. 무늬(나뭇결·직조)와 요철은 그대로 두고 색만 곱함 */
  tint?: string;
}

interface ModelProps extends Pick<Furniture, 'isOn' | 'lightTone'> {
  type: FurnitureType;
  w: number;
  d: number;
  h: number;
  seed: string;
  color?: string;
  plantStyle?: PlantStyle;
  /** 창가 커튼이 윗면을 지나가는 깊이 (cm) */
  curtain: Sides;
}

/* ---------- 침대 ---------- */
function Bed({ w, d, h, tint }: SizeProps) {
  const { color } = FURNITURE_CATALOG.bed;
  const wood = woodMat(color);
  const legH = 0.05;
  const top = h; // 매트리스 윗면
  // 높이를 바꿔도 매트리스는 12~30cm 두께로 유지하고, 나머지는 프레임이 흡수
  const mThick = Math.min(0.3, Math.max(0.12, top - 0.22));
  const mBottom = top - mThick;
  const frameH = Math.max(0.08, mBottom + 0.03 - legH);
  const headH = top + 0.47; // 매트리스 위로 47cm 올라오는 헤드보드
  const padT = 0.055;

  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <RBox key={`${sx}${sz}`} args={[0.055, legH + 0.01, 0.055]} radius={0.01} position={[sx * (w / 2 - 0.08), (legH + 0.01) / 2, sz * (d / 2 - 0.08)]} material={woodMat('#7d5f42', true)} />
      ))}
      {/* 하단 프레임 + 매트리스가 얹히는 안쪽 턱 그늘 */}
      <RBox args={[w, frameH, d]} radius={0.024} position={[0, legH + frameH / 2, 0]} material={wood} />
      <RBox args={[w - 0.038, 0.012, d - 0.058]} radius={0.004} position={[0, legH + frameH + 0.002, 0.02]} material={gapMat()} />
      {/* 원목 테두리 안에 세로로 골을 낸 쿠션을 채운 헤드보드 */}
      <RBox args={[w + 0.03, headH, 0.045]} radius={0.018} position={[0, headH / 2, -d / 2 + 0.0225]} material={wood} />
      <ChannelPad w={w - 0.03} h={0.5} t={padT} position={[0, top + 0.19, -d / 2 + 0.044]} material={boucleMat(tint ? mixColor(tint, '#d9cfbf', 0.6) : '#d9cfbf')} />
      <Bedding w={w} d={d} top={top} thick={mThick} duvet={tint} runner board={0.044 + padT} />
    </>
  );
}

/* ---------- 책상 ---------- */
function Desk({ w, d, h, tint, curtain }: SizeProps & { curtain: Sides }) {
  const { accent, color: base } = FURNITURE_CATALOG.desk;
  const color = tint ?? base;
  const frame = metalMat(accent);
  const topT = 0.028;
  const under = h - topT;
  const lx = w / 2 - 0.05;
  const lz = d / 2 - 0.06;
  const y0 = h;
  // 커튼이 지나가는 자리를 뺀 윗면: 소품은 이 안에 놓음
  const [back, right, front, left] = curtain.map(M);
  const top = { w: w - left - right, d: d - back - front, x: (left - right) / 2, z: (back - front) / 2 };
  const padX = Math.min(0.33, top.w / 2 - 0.15);
  const pencils = ['#f2c94c', '#3b82f6', '#1f2937', '#e05d44'];
  // 상판 크기에 맞춰 소품 구성: 넓은(게이밍·와이드) 책상은 모니터+키보드, 좁은 책상은 겹치는 소품 생략
  const monitor = w >= 1.4 && d >= 0.6;
  const monW = Math.min(0.7, w * 0.42);
  const monZ = -d / 2 + Math.max(0.14, back + 0.1);
  const showPad = top.w >= 0.85;
  const showMug = top.w >= 0.75;
  const showCup = top.d >= 0.58 && top.w >= 0.8;
  const showNotes = top.w >= 0.9;

  return (
    <>
      <Slab size={[w, d, topT]} corner={0.022} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      {/* 슬림 철제 틀: 상판 아래 보강틀 + 양옆 썰매형 다리 + 바닥 캡 */}
      <Apron x={lx} z={lz} y={under - 0.001} h={0.034} t={0.02} material={frame} />
      {[-1, 1].map((s) => (
        <group key={s} position={[s * lx, 0, 0]}>
          {[-1, 1].map((z) => (
            <RBox key={z} args={[0.028, under - 0.008, 0.028]} radius={0.005} position={[0, under / 2 + 0.004, z * lz]} material={frame} />
          ))}
          <RBox args={[0.028, 0.024, d - 0.08]} radius={0.005} position={[0, 0.017, 0]} material={frame} />
          {[-1, 1].map((z) => (
            <Glide key={z} x={0} z={z * (d / 2 - 0.075)} r={0.015} />
          ))}
        </group>
      ))}

      {monitor && (
        <>
          <Monitor w={monW} position={[top.x, y0, monZ]} />
          <Keyboard position={[top.x - 0.04, y0, Math.max(Math.min(0.08, d / 2 - 0.08), Math.min(d / 2 - 0.08, monZ + 0.2))]} />
        </>
      )}

      {/* 랩톱: 본체 + 키보드 + 살짝 열린 화면(은은한 발광) */}
      {!monitor && (
        <group position={[top.x - 0.02, y0, top.z + 0.03]}>
          <RBox args={[0.32, 0.014, 0.22]} radius={0.006} position={[0, 0.007, 0]} material={alloyMat('#c3c7cc')} />
          {/* 자판 여섯 줄 + 터치패드 */}
          {Array.from({ length: 6 }, (_, i) => (
            <RBox key={i} args={[0.28, 0.0024, i ? 0.0155 : 0.009]} radius={0.0008} position={[0, 0.0145, (i ? -0.069 : -0.0675 - 0.0045) + i * 0.0178]} material={plasticMat('#2b2f36', 0.6)} castShadow={false} />
          ))}
          <RBox args={[0.1, 0.0015, 0.06]} radius={0.0006} position={[0, 0.0142, 0.071]} material={alloyMat('#b4b8be')} castShadow={false} />
          <group position={[0, 0.014, -0.11]} rotation={[-0.3, 0, 0]}>
            <RBox args={[0.32, 0.21, 0.008]} radius={0.004} position={[0, 0.105, -0.004]} material={alloyMat('#c3c7cc')} />
            <Flat w={0.296} h={0.188} position={[0, 0.107, 0.0006]} material={screenMat()} />
          </group>
        </group>
      )}
      {/* 마우스패드 + 마우스 */}
      {showPad && (
        <>
          <RBox args={[0.24, 0.004, 0.2]} radius={0.002} position={[top.x + padX, y0 + 0.002, top.z + 0.05]} material={fabricMat('#2f3640')} />
          <RBox args={[0.06, 0.026, 0.1]} radius={0.013} position={[top.x + padX + 0.03, y0 + 0.017, top.z + 0.07]} material={plasticMat('#e5e7eb', 0.35)} />
        </>
      )}
      {showMug && <Mug position={[top.x + top.w / 2 - 0.09, y0, top.z - Math.min(0.13, top.d / 2 - 0.06)]} />}
      {/* 연필꽂이 */}
      {showCup && (
        <group position={[top.x + top.w / 2 - 0.08, y0, top.z - top.d / 2 + 0.08]}>
          <Turned seg={22} profile={[[0, 0], [0.032, 0], [0.034, 0.002], [0.034, 0.099], [0.033, 0.1], [0.0315, 0.099], [0.0315, 0.006], [0, 0.006]]} material={metalMat('#5b6470')} />
          {pencils.map((c, i) => {
            const a = (i / pencils.length) * Math.PI * 2;
            return (
              <Cyl key={c} r={0.0038} h={0.17} seg={6} position={[Math.cos(a) * 0.014, 0.09, Math.sin(a) * 0.014]} rotation={[Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18]} material={paintMat(c, 0.5)} />
            );
          })}
        </group>
      )}
      {/* 노트 두 권 */}
      {showNotes && (
        <>
          <RBox args={[0.15, 0.012, 0.21]} radius={0.003} position={[top.x - top.w / 2 + 0.17, y0 + 0.006, top.z + 0.08]} rotation={[0, 0.12, 0]} material={paintMat('#c2573a', 0.6)} />
          <RBox args={[0.15, 0.01, 0.21]} radius={0.003} position={[top.x - top.w / 2 + 0.18, y0 + 0.017, top.z + 0.07]} rotation={[0, -0.06, 0]} material={paintMat('#e8dccb', 0.7)} />
        </>
      )}
    </>
  );
}

/* ---------- 의자 ---------- */

/** 인체공학 등받이: 양옆이 앞으로(-z) 감싸고 허리가 볼록하며, 어깨로 갈수록 살짝 좁아지는 곡면 쿠션 */
function CurvedBack({ w, h, t, bend, lumbar, material, position }: { w: number; h: number; t: number; bend: number; lumbar: number; material: Material; position?: V3 }) {
  const geo = useSharedGeometry(`back|${w}|${h}|${t}|${bend}|${lumbar}`, () =>
    softBoxGeometry(w, h, t, { radius: t * 0.46, cell: 0.036 }, (x, y, z) => {
      const ny = y / (h / 2);
      const nx = x / (w / 2);
      return [x * (1 - 0.15 * Math.abs(ny) ** 6 - 0.05 * Math.max(0, ny)), y * (1 - 0.05 * Math.abs(nx) ** 4), z - bend * nx * nx - lumbar * Math.exp(-(((y + h * 0.18) / (h * 0.3)) ** 2))];
    }),
  );
  return <mesh geometry={geo} position={position} material={material} castShadow receiveShadow />;
}

/** 엉덩이 자리가 살짝 오목하고, 앞끝(-z)이 둥글게 흘러내리는 좌판 */
function ContourSeat({ w, t, d, material, position }: { w: number; t: number; d: number; material: Material; position: V3 }) {
  const geo = useSharedGeometry(`seat|${w}|${t}|${d}`, () =>
    softBoxGeometry(w, t, d, { radius: t * 0.46, plump: 0.006, cell: 0.036 }, (x, y, z) => {
      const nx = x / (w / 2);
      const nz = z / (d / 2);
      const front = Math.max(0, -nz - 0.45) / 0.55;
      const dish = 0.012 * (nx * nx - 0.7) * (1 - Math.max(0, -nz) ** 3);
      return [x * (1 - 0.07 * Math.abs(nz) ** 5), y + (y > 0 ? dish : dish * 0.3) - 0.024 * front * front, z * (1 - 0.05 * Math.abs(nx) ** 5)];
    }),
  );
  return <mesh geometry={geo} position={position} material={material} castShadow receiveShadow />;
}

function Chair({ w, d, h, tint }: SizeProps) {
  const { accent } = FURNITURE_CATALOG.chair;
  const color = tint ?? FURNITURE_CATALOG.chair.color;
  const base = metalMat('#33383f');
  const shell = plasticMat(accent, 0.48);
  const chrome = metalMat('#d0d3d8');
  const reach = Math.min(w, d) / 2 - 0.015;
  // 의자가 커져도 좌판·등받이는 사람 체형 크기(폭 56·깊이 52cm)를 넘지 않고, 다리(5발)만 넓어짐
  // 팔걸이가 양옆에 서므로 좌판은 그만큼 좁게
  const seatW = Math.min(w * 0.84, 0.5);
  const seatD = Math.min(d * 0.92, 0.52);
  const armX = seatW / 2 + 0.024;
  // 좌판 높이는 전체 높이에 비례하되 40~50cm 사이
  const seatY = Math.min(0.5, Math.max(0.4, h * 0.52));
  const backBottom = seatY + 0.09;
  // 키 큰 의자는 등받이 위에 목 받침을 따로 둠
  const head = h >= 1.08 ? 0.15 : 0;
  const backH = Math.max(0.25, h - backBottom - (head ? head + 0.025 : 0));
  const backW = Math.min(w * 0.84, 0.5);
  const backZ = seatD / 2 - 0.032;
  const cylTop = seatY - 0.05;

  return (
    <>
      {/* 5발 하부 + 바퀴 */}
      {Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2 + Math.PI / 10;
        const cx = Math.sin(a);
        const cz = Math.cos(a);
        return (
          <group key={i}>
            {/* 허브에서 바퀴 쪽으로 살짝 내려가며 가늘어지는 다리 */}
            <Rod from={[cx * 0.03, 0.084, cz * 0.03]} to={[cx * (reach - 0.026), 0.062, cz * (reach - 0.026)]} r={0.0185} r2={0.0115} seg={12} material={base} />
            {/* 두 바퀴 캐스터: 저마다 조금씩 다른 쪽을 봄 */}
            <group position={[cx * (reach - 0.026), 0, cz * (reach - 0.026)]} rotation={[0, a + (i % 2 ? 0.7 : -0.5), 0]}>
              {[-1, 1].map((s) => (
                <Turned key={s} seg={18} profile={discProfile(0.024, -0.0055, 0.0055, 0.002)} position={[s * 0.0095, 0.024, 0]} rotation={[0, 0, Math.PI / 2]} material={plasticMat('#15181d', 0.5)} />
              ))}
              <RBox args={[0.007, 0.03, 0.03]} radius={0.003} position={[0, 0.033, 0]} material={plasticMat('#2b3038', 0.6)} />
              <Cyl r={0.0055} h={0.016} seg={10} position={[0, 0.053, 0]} material={chrome} castShadow={false} />
            </group>
          </group>
        );
      })}
      <Turned seg={20} profile={[[0, 0.052], [0.04, 0.052], [0.046, 0.06], [0.044, 0.086], [0.034, 0.1], [0, 0.1]]} material={base} />
      {/* 가스 실린더 (좌판 높이에 맞춰 길이 조정) + 겉 커버 */}
      <Cyl r={0.017} h={cylTop - 0.09} seg={16} position={[0, (0.09 + cylTop) / 2, 0]} material={chrome} />
      <Cyl r={0.031} r2={0.028} h={0.11} seg={18} position={[0, 0.15, 0]} material={plasticMat('#1f2937', 0.5)} />
      {/* 좌판 아래 틸트 장치 + 높이 조절 손잡이 */}
      <RBox args={[0.17, 0.036, 0.23]} radius={0.01} position={[0, seatY - 0.064, 0.01]} material={base} />
      <Rod from={[0.06, seatY - 0.066, -0.05]} to={[seatW / 2 - 0.03, seatY - 0.072, -0.05]} r={0.0045} seg={8} material={base} />
      <RBox args={[0.05, 0.007, 0.02]} radius={0.003} position={[seatW / 2 - 0.035, seatY - 0.073, -0.05]} material={plasticMat('#2b3038', 0.6)} />
      {/* 좌판 */}
      <RBox args={[seatW - 0.05, 0.022, seatD - 0.06]} radius={0.01} position={[0, seatY - 0.04, 0.004]} material={shell} />
      <ContourSeat w={seatW} t={0.075} d={seatD} position={[0, seatY + 0.004, -0.01]} material={fabricMat(color)} />
      {/* 팔걸이: 좌판 밑에서 뻗은 받침 + 푹신한 패드 */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * armX, seatY, 0.02]}>
          <RBox args={[0.1, 0.014, 0.045]} radius={0.004} position={[-s * 0.041, -0.043, 0]} material={base} />
          <RBox args={[0.014, 0.215, 0.045]} radius={0.004} position={[0, 0.057, 0]} material={base} />
          <SoftBox args={[0.046, 0.03, 0.25]} radius={0.014} puff={0.002} position={[0, 0.176, -0.01]} material={plasticMat('#2b3038', 0.7)} />
        </group>
      ))}
      {/* 등받이 지지대 */}
      <RBox args={[0.05, 0.3, 0.022]} radius={0.008} position={[0, seatY + 0.1, backZ + 0.018]} rotation={[0.12, 0, 0]} material={base} />
      {/* 곡면 등받이: 쿠션 + 뒤쪽 셸 */}
      <group position={[0, backBottom + backH / 2, backZ]} rotation={[0.13, 0, 0]}>
        <CurvedBack w={backW} h={backH} t={0.056} bend={0.05} lumbar={0.02} material={fabricMat(color)} />
        <CurvedBack w={backW + 0.008} h={backH + 0.008} t={0.022} bend={0.05} lumbar={0.02} position={[0, 0, 0.026]} material={shell} />
        {head > 0 && (
          <>
            {[-1, 1].map((s) => (
              <Rod key={s} from={[s * 0.05, backH / 2 - 0.06, 0.026]} to={[s * 0.05, backH / 2 + 0.08, 0.02]} r={0.006} seg={10} material={base} />
            ))}
            <CurvedBack w={Math.min(0.3, backW * 0.66)} h={head} t={0.056} bend={0.026} lumbar={0} position={[0, backH / 2 + 0.018 + head / 2, 0]} material={fabricMat(color)} />
          </>
        )}
      </group>
    </>
  );
}

/* ---------- 옷장 ---------- */

/**
 * 붙박이장처럼 평평한 민무늬 옷장: 옆판 사이에 문짝을 틈을 두고 나란히 달고, 위는 얇은 상판, 아래는 안으로 들어간 걸레받이.
 * 장식 대신 틈의 그늘선과 모서리의 가는 하이라이트로 문짝을 나눔
 */
function Wardrobe({ w, d, h, tint }: SizeProps) {
  const { color, accent } = FURNITURE_CATALOG.wardrobe;
  const body = boardMat(tint ?? color, true);
  const steel = metalMat(accent);
  const [topT, kick, doorT] = [0.024, 0.07, 0.02];
  const front = d / 2 - doorT - 0.004;
  const dh = h - topT - kick - REVEAL * 2;
  // 세로 슬림 손잡이: 문 높이에 비례하되 45~90cm
  const barH = Math.min(0.9, Math.max(0.45, dh * 0.42));
  // 폭에 따라 1~3문. 문짝 폭은 늘 실제 비율 유지
  const n = wardrobeDoorCount(w * 100);

  return (
    <>
      <Plinth w={w} d={d} h={kick} inset={0.075} material={paintMat(tint ? toneColor(tint, -0.4) : '#8b857c', 0.8)} />
      <RBox args={[w, h - kick - topT, d / 2 + front]} radius={0.004} position={[0, kick + (h - kick - topT) / 2, (front - d / 2) / 2]} material={body} />
      <RBox args={[w, topT, d]} radius={0.006} position={[0, h - topT / 2, 0]} material={boardMat(tint ?? color)} />
      <Fronts overlay w={w - 0.006} h={dh} cols={n} y={kick + REVEAL + dh / 2} z={d / 2} t={doorT} material={body}>
        {/* 손잡이는 이웃 문과 맞닿는 쪽 (1문은 오른쪽) */}
        {({ col, w: dw }) => <BarPull upright len={barH} position={[(col === n - 1 && n > 1 ? -1 : 1) * (dw / 2 - 0.045), 0]} reach={0.024} material={steel} />}
      </Fronts>
    </>
  );
}

/* ---------- 협탁 ---------- */
function Nightstand({ w, d, h, tint }: SizeProps) {
  const color = tint ?? FURNITURE_CATALOG.nightstand.color;
  const accent = tint ? toneColor(tint, 0.3) : FURNITURE_CATALOG.nightstand.accent;
  const legH = 0.09;
  const topT = 0.022;
  const bodyH = h - legH - topT;
  // 높이에 따라 서랍 1~3단 (서랍 한 칸은 늘 10~22cm 정도)
  const drawers = bodyH < 0.2 ? 1 : bodyH > 0.48 ? 3 : 2;
  const zone = bodyH - 0.026;

  return (
    <>
      <TaperLegs x={w / 2 - 0.05} z={d / 2 - 0.05} h={legH + 0.004} r={0.017} splay={0.008} color="#7a5534" />
      {/* 옆판·밑판이 서랍을 1cm 폭으로 두른 상자 */}
      <RBox args={[w - 0.004, bodyH, d - 0.018]} radius={0.007} position={[0, legH + bodyH / 2, -0.009]} material={woodMat(color, true)} />
      <RBox args={[w, topT, d]} radius={0.0095} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      <Fronts w={w - 0.032} h={zone} rows={drawers} y={legH + 0.013 + zone / 2} z={d / 2 - 0.004} t={0.016} material={woodMat(accent)}>
        {() => <Knob r={0.013} material={brass()} />}
      </Fronts>
      {/* 협탁 위 작은 책 (상판이 충분히 넓을 때만) */}
      {w >= 0.36 && d >= 0.34 && (
        <RBox args={[0.12, 0.022, 0.16]} radius={0.003} position={[w * 0.2, h + 0.011, d * 0.12]} rotation={[0, -0.25, 0]} material={paintMat('#2f4858', 0.6)} />
      )}
    </>
  );
}

/** 책등 색: 채도를 낮춘 베이지·테라코타·세이지·네이비·아이보리 */
const BOOK_COLORS = ['#d8c6aa', '#c17f61', '#93a28a', '#38475f', '#efe7d8', '#b99f80', '#6f7f73', '#d6ab92', '#5a6b83', '#e2d6c0', '#9d6d55', '#aab5b1'];
const PAPER = '#f3ecdd';

interface BookPiece {
  kind: 'book';
  /** 책 가운데 */
  pos: V3;
  /** 두께 · 키 · 책등에서 책배까지 */
  size: V3;
  /** 기댄 각도. 눕힌 책은 90° */
  lean: number;
  color: string;
  /** 책등의 제목 띠 색 */
  band?: string;
}
interface DecoPiece {
  kind: 'vase' | 'bowl' | 'plant';
  pos: V3;
  color: string;
  seed: number;
  /** 소품이 놓이는 빈칸의 폭 */
  room: number;
}

const mm = (v: number, step = 2) => Math.round((v * 1000) / step) * (step / 1000);

/** 양장본 한 권: 모서리를 깎은 표지 + 윗면에 보이는 속지 + 책등의 띠 */
function Book({ pos, size: [t, h, d], lean, color, band }: BookPiece) {
  return (
    <group position={pos} rotation={[0, 0, lean]}>
      <RBox args={[t, h, d]} radius={0.0018} material={paintMat(color, 0.72)} />
      <Flat w={t - 0.005} h={d - 0.007} position={[0, h / 2 + 0.0008, 0]} rotation={[-Math.PI / 2, 0, 0]} material={paintMat(PAPER, 0.9)} receiveShadow />
      {band && <Flat w={t - 0.0036} h={0.014} position={[0, h * 0.27, d / 2 + 0.0007]} material={paintMat(band, 0.6)} receiveShadow />}
    </group>
  );
}

/* ---------- 책장 ---------- */
function Bookshelf({ w, d, h, tint, seed }: SizeProps & { seed: string }) {
  const color = tint ?? FURNITURE_CATALOG.bookshelf.color;
  const side = 0.022;
  const shelfT = 0.022;
  const baseH = 0.06;
  const topT = 0.025;
  const innerW = w - side * 2;
  const gaps = Math.max(3, Math.round((h - baseH - topT) / 0.34));
  const gap = (h - baseH - topT) / gaps;
  // 넓은 책장은 약 70cm마다 세로 칸막이 (선반이 한 판으로 길게 늘어나 처져 보이지 않게)
  const cols = bookshelfColumns(w * 100);
  const colW = (innerW - (cols - 1) * side) / cols;

  const pieces = useMemo(() => {
    const rand = rng(seedOf(seed));
    const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
    const out: (BookPiece | DecoPiece)[] = [];
    const front = d / 2 - 0.022;
    const clear = gap - shelfT;
    /** 책 한 권의 두께·키·깊이와 색. 책마다 다르고, 가끔 같은 전집이 이어짐 */
    const make = (): Pick<BookPiece, 'size' | 'color' | 'band'> => ({
      size: [mm(0.014 + rand() ** 1.6 * 0.03), mm(clear * (0.56 + rand() * 0.34), 5), mm(d * (0.58 + rand() * 0.2), 5)],
      color: pick(BOOK_COLORS),
      band: rand() > 0.55 ? pick(['#efe7d8', '#c9a86a', '#38475f']) : undefined,
    });
    for (let c = 0; c < cols; c++) {
      const L = -w / 2 + side + c * (colW + side);
      for (let k = 0; k < gaps; k++) {
        const y0 = baseH + k * gap + shelfT;
        // 책은 한쪽 벽에 붙여 꽂고, 반대쪽은 비워 소품을 둠. dir = 책이 늘어서는 쪽
        const dir = rand() > 0.5 ? 1 : -1;
        const from = dir > 0 ? L + 0.004 : L + colW - 0.004;
        const fill = colW * (0.46 + rand() * 0.24);
        let run = 0;
        let left = 0;
        let book = make();
        while (run < fill) {
          if (left <= 0) {
            book = make();
            left = rand() > 0.78 ? 2 + Math.floor(rand() * 3) : 1;
          }
          left--;
          const [t, bh, bd] = book.size;
          if (run + t > colW - 0.02) break;
          // 앞줄은 가지런하되 책마다 조금씩 들고 남
          out.push({ kind: 'book', ...book, lean: 0, pos: [from + dir * (run + t / 2), y0 + bh / 2, front - bd / 2 - mm(rand() * 0.008)] });
          run += t + 0.0012;
        }
        // 끝의 한두 권은 옆 책에 비스듬히 기댐: 윗모서리가 옆 책에 닿고 아랫모서리(foot)가 선반을 디딤
        const leaning = rand() > 0.3 ? (rand() > 0.6 ? 2 : 1) : 0;
        const a = 0.15 + rand() * 0.1;
        const [sin, cos] = [Math.sin(a), Math.cos(a)];
        let foot = 0;
        for (let i = 0; i < leaning; i++) {
          const b = make();
          const [t, , bd] = b.size;
          const bh = Math.min(b.size[1], mm(clear * 0.76, 5));
          if (!i) foot = run + bh * sin;
          if (foot + t * cos > colW - 0.03) break;
          out.push({ kind: 'book', ...b, size: [t, bh, bd], lean: dir * a, pos: [from + dir * (foot + (t * cos - bh * sin) / 2), y0 + (bh * cos + t * sin) / 2, front - bd / 2] });
          run = foot + t * cos;
          foot += t / cos + 0.001;
        }
        const free = colW - run - 0.03;
        if (free < 0.1) continue;
        const cx = from + dir * (run + 0.015 + free / 2);
        const seedOfPiece = Math.floor(rand() * 1e6);
        // 빈 쪽: 눕혀 쌓은 책 위의 작은 그릇, 또는 화병·화분
        if (free > 0.17 && rand() > 0.5) {
          let y = y0;
          const n = 2 + Math.floor(rand() * 2);
          const long = Math.min(0.2, free - 0.01);
          for (let i = 0; i < n; i++) {
            const t = mm(0.02 + rand() * 0.014);
            const len = mm(long * (1 - i * 0.07), 5);
            out.push({ kind: 'book', color: pick(BOOK_COLORS), size: [t, len, mm(d * (0.62 - i * 0.05), 5)], lean: Math.PI / 2, pos: [cx + (rand() - 0.5) * 0.008, y + t / 2, front - d * 0.34] });
            y += t;
          }
          if (clear - (y - y0) > 0.09) out.push({ kind: 'bowl', pos: [cx, y, front - d * 0.34], color: pick(['#e9e4dc', '#c58b5a', '#93a28a']), seed: seedOfPiece, room: free });
        } else {
          // 화분은 잎이 옆판을 뚫지 않을 만큼 넓은 칸에만
          out.push({ kind: clear > 0.24 && rand() > 0.45 && free > 0.17 ? 'plant' : 'vase', pos: [cx, y0, 0], color: pick(['#e9e4dc', '#c17f61', '#93a28a', '#38475f']), seed: seedOfPiece, room: free });
        }
      }
    }
    return out;
  }, [seed, gaps, gap, cols, colW, w, d]);

  const wood = woodMat(color, true);
  // 선반 안쪽 깊이 음영: 위 선반 바로 아래와 양옆 구석이 가장 어둡게
  const shade = useMemo(() => {
    const map = createTexture(edgeFadeTexture());
    map.wrapT = ClampToEdgeWrapping;
    const [back, side] = [0.75, 0.4].map((opacity) => {
      const m = new MeshBasicMaterial({ color: '#140e08', alphaMap: map, transparent: true, opacity, depthWrite: false });
      m.userData.merge = true; // 칸마다 떨어져 있어 한꺼번에 그려도 순서 문제가 없음
      return m;
    });
    return { map, back, side };
  }, []);
  useEffect(() => () => Object.values(shade).forEach((o) => o.dispose()), [shade]);
  const cells = Array.from({ length: cols * gaps }, (_, i) => ({
    x: -w / 2 + side + (i % cols) * (colW + side) + colW / 2,
    y: baseH + Math.floor(i / cols) * gap + shelfT,
  }));
  const clear = gap - shelfT;
  const backZ = -d / 2 + 0.0095;
  const innerD = d - 0.02;
  return (
    <>
      {[-1, 1].map((s) => (
        <RBox key={s} args={[side, h - topT, d - 0.004]} radius={0.004} position={[s * (w / 2 - side / 2), (h - topT) / 2, -0.002]} material={wood} />
      ))}
      <RBox args={[w, topT, d]} radius={0.007} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      {/* 안으로 들어간 걸레받이 */}
      <RBox args={[innerW, baseH, d - 0.04]} radius={0.004} position={[0, baseH / 2, -0.018]} material={woodMat(tint ? toneColor(tint, -0.18) : '#b39d7d')} />
      <RBox args={[innerW, h - baseH - topT, 0.008]} radius={0.003} position={[0, baseH + (h - baseH - topT) / 2, -d / 2 + 0.004]} material={woodMat(tint ? toneColor(tint, -0.08) : '#c9b593', true)} />
      {Array.from({ length: gaps }, (_, k) => (
        <RBox key={k} args={[innerW, shelfT, d - 0.012]} radius={0.004} position={[0, baseH + k * gap + shelfT / 2, 0]} material={woodMat(color)} />
      ))}
      {Array.from({ length: cols - 1 }, (_, c) => (
        <RBox
          key={`div${c}`}
          args={[side, h - baseH - topT, d - 0.012]}
          radius={0.004}
          position={[-w / 2 + side + (c + 1) * (colW + side) - side / 2, baseH + (h - baseH - topT) / 2, 0]}
          material={wood}
        />
      ))}
      {cells.map(({ x, y }, i) => (
        <group key={`shade${i}`} position={[x, y, 0]}>
          <Flat w={colW} h={clear} position={[0, clear / 2, backZ]} material={shade.back} renderOrder={1} />
          {[-1, 1].map((s) => (
            <Flat key={s} w={clear} h={innerD} position={[s * (colW / 2 - 0.0008), clear / 2, 0]} rotation={[0, (-s * Math.PI) / 2, (s * Math.PI) / 2]} material={shade.side} renderOrder={1} />
          ))}
        </group>
      ))}
      {pieces.map((p, i) => {
        if (p.kind === 'book') return <Book key={i} {...p} />;
        if (p.kind === 'plant')
          return (
            <group key={i} position={p.pos}>
              <Plant seed={p.seed} scale={Math.min(0.36, clear / (PLANT_HEIGHT + 0.08), (p.room / 2 + 0.012) / PLANT_REACH, d / 2 / PLANT_REACH)} potColor={p.color} />
            </group>
          );
        if (p.kind === 'vase') return <Vase key={i} body={[[0.028, 0], [0.0445, 0.045], [0.035, 0.092], [0.017, 0.122], [0.021, 0.144]]} position={p.pos} material={ceramicMat(p.color)} />;
        return <Turned key={i} profile={[[0, 0], [0.018, 0], [0.02, 0.005], [0.038, 0.022], [0.045, 0.043], [0.0425, 0.043], [0.035, 0.024], [0.016, 0.0085], [0, 0.007]]} position={p.pos} material={ceramicMat(p.color)} />;
      })}
    </>
  );
}

/** 타입별 모델. 종류·크기·색이 같으면 다시 만들지 않아 드래그 중에도 가볍다. */
export const FurnitureModel = memo(function FurnitureModel({ type, w, d, h, seed, color, plantStyle, isOn, lightTone, curtain }: ModelProps) {
  const size = { w: M(w), d: M(d), h: M(h), tint: color };
  return <Merged>{modelOf(type, size, seed, { curtain, plantStyle, isOn, lightTone })}</Merged>;
});

function modelOf(type: FurnitureType, size: SizeProps, seed: string, more: Pick<ModelProps, 'curtain' | 'plantStyle' | 'isOn' | 'lightTone'>) {
  switch (type) {
    case 'bed':
      return <Bed {...size} />;
    case 'desk':
      return <Desk {...size} curtain={more.curtain} />;
    case 'chair':
      return <Chair {...size} />;
    case 'wardrobe':
      return <Wardrobe {...size} />;
    case 'nightstand':
      return <Nightstand {...size} />;
    case 'bookshelf':
      return <Bookshelf {...size} seed={seed} />;
    default: {
      const Model = CATALOG_MODELS[type];
      return <Model {...size} {...more} />;
    }
  }
}
