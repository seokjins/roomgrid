import { memo, useEffect, useMemo } from 'react';
import { BoxGeometry, ClampToEdgeWrapping, MeshBasicMaterial, type BufferGeometry } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { mixColor, toneColor } from '../../lib/colors';
import { bookshelfColumns, wardrobeDoorCount } from '../../lib/furnitureSize';
import { createTexture, edgeFadeTexture, rng, seedOf } from '../../lib/textures';
import type { Sides } from '../../lib/treatments';
import type { Furniture, FurnitureType, PlantStyle } from '../../types/layout';
import { CATALOG_MODELS } from './CatalogModels';
import { M } from './coords';
import { boardMat, ceramicMat, fabricMat, gapMat, metalMat, paintMat, plasticMat, screenMat, woodMat } from './materials';
import { Merged } from './Merged';
import { RBox, type V3 } from './parts';
import { Bedding, Keyboard, Monitor, Mug } from './pieces';
import { Plant } from './Plant';
import { SoftBox } from './soft';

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
  const panels = w >= 1.25 ? 3 : 2;

  return (
    <>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <RBox key={`${sx}${sz}`} args={[0.055, legH + 0.01, 0.055]} radius={0.01} position={[sx * (w / 2 - 0.08), (legH + 0.01) / 2, sz * (d / 2 - 0.08)]} material={woodMat('#7d5f42')} />
        )),
      )}
      {/* 하단 프레임 + 매트리스가 얹히는 안쪽 턱 그늘 */}
      <RBox args={[w, frameH, d]} radius={0.024} position={[0, legH + frameH / 2, 0]} material={wood} />
      <RBox args={[w - 0.038, 0.012, d - 0.058]} radius={0.004} position={[0, legH + frameH + 0.002, 0.02]} material={gapMat()} />
      {/* 원목 헤드보드 + 세로로 나뉜 패브릭 쿠션 패널 */}
      <RBox args={[w + 0.03, headH, 0.05]} radius={0.022} position={[0, headH / 2, -d / 2 + 0.025]} material={wood} />
      {Array.from({ length: panels }, (_, i) => {
        const cw = (w - 0.08) / panels;
        return (
          <SoftBox
            key={i}
            args={[cw - 0.006, 0.4, 0.05]}
            radius={0.024}
            position={[-(w - 0.08) / 2 + cw * (i + 0.5), top + 0.21, -d / 2 + 0.07]}
            material={fabricMat(tint ? mixColor(tint, '#d9cfbf', 0.6) : '#d9cfbf')}
          />
        );
      })}
      <Bedding w={w} d={d} top={top} thick={mThick} duvet={tint} runner />
    </>
  );
}

/* ---------- 책상 ---------- */
function Desk({ w, d, h, tint, curtain }: SizeProps & { curtain: Sides }) {
  const { accent, color: base } = FURNITURE_CATALOG.desk;
  const color = tint ?? base;
  const frame = metalMat(accent);
  const topT = 0.03;
  const legH = h - topT;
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
      {/* 상판: 윗면 + 아래쪽이 안으로 깎인 베벨 단 */}
      <RBox args={[w, topT * 0.62, d]} radius={0.007} position={[0, h - topT * 0.31, 0]} material={woodMat(color)} />
      <RBox args={[w - 0.018, topT * 0.5, d - 0.018]} radius={0.007} position={[0, h - topT * 0.75, 0]} material={woodMat(color)} />
      {/* 슬림 철제 프레임: 양옆 썰매형 다리 + 뒤 보강대 */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * lx, 0, 0]}>
          {[-1, 1].map((z) => (
            <RBox key={z} args={[0.028, legH - 0.006, 0.028]} radius={0.006} position={[0, legH / 2 + 0.003, z * lz]} material={frame} />
          ))}
          <RBox args={[0.03, 0.022, d - 0.08]} radius={0.008} position={[0, 0.016, 0]} material={frame} />
          {/* 바닥에 닿는 고무 글라이드 */}
          {[-1, 1].map((z) => (
            <mesh key={`g${z}`} position={[0, 0.003, z * (d / 2 - 0.075)]} material={plasticMat('#22262b', 0.85)} castShadow>
              <cylinderGeometry args={[0.013, 0.015, 0.006, 16]} />
            </mesh>
          ))}
          <RBox args={[0.028, 0.03, d - 0.1]} radius={0.006} position={[0, h - topT - 0.016, 0]} material={frame} />
        </group>
      ))}
      <RBox args={[w - 0.13, 0.03, 0.018]} radius={0.006} position={[0, h - 0.07, -lz]} material={frame} />

      {monitor && (
        <>
          <Monitor w={monW} position={[top.x, y0, monZ]} />
          <Keyboard position={[top.x - 0.04, y0, Math.max(Math.min(0.08, d / 2 - 0.08), Math.min(d / 2 - 0.08, monZ + 0.2))]} />
        </>
      )}

      {/* 랩톱: 본체 + 키보드 + 살짝 열린 화면(은은한 발광) */}
      {!monitor && (
        <group position={[top.x - 0.02, y0, top.z + 0.03]}>
          <RBox args={[0.32, 0.014, 0.22]} radius={0.006} position={[0, 0.007, 0]} material={metalMat('#c3c7cc')} />
          <mesh position={[0, 0.0145, -0.02]} material={plasticMat('#2b2f36', 0.6)} receiveShadow>
            <boxGeometry args={[0.28, 0.002, 0.1]} />
          </mesh>
          <mesh position={[0, 0.0145, 0.07]} material={plasticMat('#9ca3af', 0.5)}>
            <boxGeometry args={[0.1, 0.0015, 0.06]} />
          </mesh>
          <group position={[0, 0.014, -0.11]} rotation={[-0.3, 0, 0]}>
            <RBox args={[0.32, 0.21, 0.008]} radius={0.004} position={[0, 0.105, -0.004]} material={metalMat('#c3c7cc')} />
            <mesh position={[0, 0.107, 0.0006]} material={screenMat()}>
              <planeGeometry args={[0.296, 0.188]} />
            </mesh>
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
          <mesh position={[0, 0.05, 0]} material={metalMat('#5b6470')} castShadow receiveShadow>
            <cylinderGeometry args={[0.034, 0.034, 0.1, 24, 1, true]} />
          </mesh>
          <mesh position={[0, 0.002, 0]} material={metalMat('#5b6470')}>
            <cylinderGeometry args={[0.034, 0.034, 0.004, 24]} />
          </mesh>
          {pencils.map((c, i) => {
            const a = (i / pencils.length) * Math.PI * 2;
            return (
              <mesh key={c} position={[Math.cos(a) * 0.014, 0.09, Math.sin(a) * 0.014]} rotation={[Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18]} material={paintMat(c, 0.5)} castShadow>
                <cylinderGeometry args={[0.0038, 0.0038, 0.17, 6]} />
              </mesh>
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

/** 인체공학 등받이: 양옆이 앞으로 감싸고 허리 부분이 볼록한 곡면 패널 */
function useCurvedPanel(w: number, h: number, t: number, bend: number, lumbar: number): BufferGeometry {
  const geo = useMemo(() => {
    const g = new BoxGeometry(w, h, t, 24, 16, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      // 위·아래 모서리를 둥글게, 어깨 쪽은 허리보다 조금 좁게
      const ny = y / (h / 2);
      const corner = 1 - 0.16 * Math.abs(ny) ** 7 - 0.06 * Math.max(0, ny);
      pos.setX(i, pos.getX(i) * corner);
      const nx = pos.getX(i) / (w / 2);
      const bulge = lumbar * Math.exp(-(((y + h * 0.18) / (h * 0.3)) ** 2));
      pos.setZ(i, pos.getZ(i) - bend * nx * nx - bulge);
    }
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    g.computeVertexNormals();
    return g;
  }, [w, h, t, bend, lumbar]);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

/* ---------- 의자 ---------- */
function Chair({ w, d, h, tint }: SizeProps) {
  const { accent } = FURNITURE_CATALOG.chair;
  const color = tint ?? FURNITURE_CATALOG.chair.color;
  const base = metalMat('#33383f');
  const reach = Math.min(w, d) / 2 - 0.015;
  // 의자가 커져도 좌판·등받이는 사람 체형 크기(폭 56·깊이 52cm)를 넘지 않고, 다리(5발)만 넓어짐
  // 팔걸이가 양옆에 서므로 좌판은 그만큼 좁게
  const seatW = Math.min(w * 0.84, 0.5);
  const seatD = Math.min(d * 0.92, 0.52);
  const armX = seatW / 2 + 0.024;
  // 좌판 높이는 전체 높이에 비례하되 40~50cm 사이
  const seatY = Math.min(0.5, Math.max(0.4, h * 0.52));
  const backBottom = seatY + 0.09;
  const backH = Math.max(0.25, h - backBottom);
  const backW = Math.min(w * 0.84, 0.5);
  const backZ = seatD / 2 - 0.032;
  const cylTop = seatY - 0.05;
  const cushion = useCurvedPanel(backW, backH, 0.045, 0.05, 0.018);
  const shell = useCurvedPanel(backW + 0.012, backH + 0.012, 0.018, 0.05, 0.018);

  return (
    <>
      {/* 5발 하부 + 바퀴 */}
      {Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2 + Math.PI / 10;
        const cx = Math.sin(a);
        const cz = Math.cos(a);
        return (
          <group key={i}>
            {/* 허브에서 바퀴 쪽으로 살짝 내려가는 다리 */}
            <group rotation={[0, a, 0]}>
              <RBox args={[0.034, 0.024, reach]} radius={0.01} position={[0, 0.068, reach * 0.5]} rotation={[0.05, 0, 0]} material={base} />
            </group>
            {/* 두 바퀴 캐스터: 저마다 조금씩 다른 쪽을 봄 */}
            <group position={[cx * (reach - 0.026), 0, cz * (reach - 0.026)]} rotation={[0, a + (i % 2 ? 0.7 : -0.5), 0]}>
              {[-1, 1].map((s) => (
                <mesh key={s} position={[s * 0.0095, 0.024, 0]} rotation={[0, 0, Math.PI / 2]} material={plasticMat('#15181d', 0.5)} castShadow>
                  <cylinderGeometry args={[0.024, 0.024, 0.011, 20]} />
                </mesh>
              ))}
              <RBox args={[0.007, 0.03, 0.03]} radius={0.003} position={[0, 0.033, 0]} material={plasticMat('#2b3038', 0.6)} />
              <mesh position={[0, 0.053, 0]} material={metalMat('#d0d3d8')}>
                <cylinderGeometry args={[0.0055, 0.0055, 0.016, 10]} />
              </mesh>
            </group>
          </group>
        );
      })}
      <mesh position={[0, 0.07, 0]} material={base} castShadow>
        <cylinderGeometry args={[0.045, 0.05, 0.04, 20]} />
      </mesh>
      {/* 가스 실린더 (좌판 높이에 맞춰 길이 조정) */}
      <mesh position={[0, (0.09 + cylTop) / 2, 0]} material={metalMat('#d0d3d8')} castShadow>
        <cylinderGeometry args={[0.02, 0.02, cylTop - 0.09, 16]} />
      </mesh>
      <mesh position={[0, 0.15, 0]} material={plasticMat('#1f2937', 0.5)} castShadow>
        <cylinderGeometry args={[0.03, 0.032, 0.11, 16]} />
      </mesh>
      <RBox args={[0.2, 0.03, 0.2]} radius={0.008} position={[0, seatY - 0.06, 0]} material={base} />
      {/* 좌판 */}
      <RBox args={[seatW - 0.03, 0.022, seatD - 0.03]} radius={0.01} position={[0, seatY - 0.034, -0.01]} material={plasticMat(accent, 0.55)} />
      <SoftBox args={[seatW, 0.07, seatD]} radius={0.032} puff={0.014} wrinkle={0.0015} position={[0, seatY + 0.002, -0.01]} material={fabricMat(color)} />
      {/* 팔걸이: 좌판 밑에서 뻗은 받침 + 푹신한 패드 */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * armX, seatY, 0.02]}>
          <RBox args={[0.09, 0.014, 0.045]} radius={0.004} position={[-s * 0.036, -0.043, 0]} material={base} />
          <RBox args={[0.014, 0.215, 0.045]} radius={0.004} position={[0, 0.057, 0]} material={base} />
          <SoftBox args={[0.046, 0.026, 0.24]} radius={0.012} position={[0, 0.176, -0.01]} material={plasticMat('#2b3038', 0.7)} />
        </group>
      ))}
      {/* 등받이 지지대 */}
      <RBox args={[0.05, 0.3, 0.022]} radius={0.008} position={[0, seatY + 0.1, backZ + 0.015]} rotation={[0.12, 0, 0]} material={base} />
      {/* 곡면 등받이: 쿠션 + 뒤쪽 셸 */}
      <group position={[0, backBottom + backH / 2, backZ]} rotation={[0.13, 0, 0]}>
        <mesh geometry={cushion} material={fabricMat(color)} castShadow receiveShadow />
        <mesh geometry={shell} position={[0, 0, 0.03]} material={plasticMat(accent, 0.45)} castShadow receiveShadow />
      </group>
    </>
  );
}

/* ---------- 옷장 ---------- */

/** 문짝 두께 · 문짝 사이 틈 · 걸레받이 높이 (m) */
const DOOR_T = 0.02;
const DOOR_GAP = 0.003;
const PLINTH = 0.07;

/**
 * 붙박이장처럼 평평한 민무늬 옷장: 문짝을 모두 한 평면에 두고 3mm 틈만 남긴다.
 * (문짝의 앞뒤 깊이가 다르면, 창살을 스친 햇빛이 문마다 어긋난 사선 띠로 맺힘)
 */
function Wardrobe({ w, d, h, tint }: SizeProps) {
  const { color, accent } = FURNITURE_CATALOG.wardrobe;
  const body = boardMat(tint ?? color, true);
  const steel = metalMat(accent);
  const topT = 0.022;
  const front = d / 2 - DOOR_T - 0.004;
  // 하단 걸레받이는 문보다 5cm 안쪽으로 들어가 발끝이 들어가는 그늘을 만듦
  const doorBottom = PLINTH + DOOR_GAP;
  const dh = h - topT - DOOR_GAP - doorBottom;
  // 세로 슬림 손잡이: 문 높이에 비례하되 45~90cm
  const barH = Math.min(0.9, Math.max(0.45, dh * 0.42));
  // 폭에 따라 1~3문. 문짝 폭은 늘 실제 비율 유지
  const n = wardrobeDoorCount(w * 100);
  const pitch = w / n;
  const dw = pitch - DOOR_GAP;

  return (
    <>
      <RBox args={[w - 0.012, PLINTH + 0.004, d - 0.075]} radius={0.003} position={[0, PLINTH / 2, -0.0315]} material={paintMat(tint ? toneColor(tint, -0.4) : '#8b857c', 0.8)} />
      <RBox args={[w, h - PLINTH - topT, d / 2 + front]} radius={0.003} position={[0, PLINTH + (h - PLINTH - topT) / 2, (front - d / 2) / 2]} material={body} />
      <RBox args={[w, topT, d]} radius={0.004} position={[0, h - topT / 2, 0]} material={body} />
      {/* 문 앞면에서 5mm 뒤의 어두운 면: 문과 문, 문과 상판 사이 틈새가 비스듬히 봐도 끊기지 않는 가는 그늘로 보임 */}
      <mesh position={[0, doorBottom + dh / 2, d / 2 - 0.005]} material={paintMat(toneColor(tint ?? color, -0.62), 0.95)}>
        <planeGeometry args={[w - 0.008, dh + DOOR_GAP * 2]} />
      </mesh>
      {Array.from({ length: n }, (_, i) => {
        // 손잡이는 이웃 문과 맞닿는 쪽 (1문은 오른쪽)
        const handle = (i === n - 1 && n > 1 ? -1 : 1) * (dw / 2 - 0.045);
        return (
          <group key={i} position={[-w / 2 + pitch * (i + 0.5), doorBottom + dh / 2, front + 0.004 + DOOR_T / 2]}>
            <RBox args={[dw, dh, DOOR_T]} radius={0.003} material={body} />
            {/* 모서리를 깎은 납작한 금속 바 + 고정 다리. 장 깊이를 넘지 않는 만큼만 나옴 */}
            <RBox args={[0.014, barH, 0.009]} radius={0.003} position={[handle, 0, DOOR_T / 2 + 0.02]} material={steel} />
            {[-1, 1].map((sy) => (
              <RBox key={sy} args={[0.009, 0.014, 0.02]} radius={0.002} position={[handle, sy * (barH / 2 - 0.04), DOOR_T / 2 + 0.008]} material={steel} />
            ))}
          </group>
        );
      })}
    </>
  );
}

/* ---------- 협탁 ---------- */
function Nightstand({ w, d, h, tint }: SizeProps) {
  const color = tint ?? FURNITURE_CATALOG.nightstand.color;
  const accent = tint ? toneColor(tint, 0.3) : FURNITURE_CATALOG.nightstand.accent;
  const legH = 0.08;
  const topT = 0.022;
  const bodyH = h - legH - topT;
  const drawerZone = bodyH - 0.03;
  // 높이에 따라 서랍 1~3단 (서랍 한 칸은 늘 10~22cm 정도)
  const drawers = bodyH < 0.2 ? 1 : bodyH > 0.48 ? 3 : 2;
  const drawerH = drawerZone / drawers - 0.006;

  return (
    <>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.045), legH / 2, sz * (d / 2 - 0.045)]} material={woodMat('#7a5534')} castShadow>
            <cylinderGeometry args={[0.016, 0.01, legH, 16]} />
          </mesh>
        )),
      )}
      <RBox args={[w, bodyH, d]} radius={0.014} position={[0, legH + bodyH / 2, 0]} material={woodMat(color)} />
      <RBox args={[w + 0.012, topT, d + 0.012]} radius={0.008} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      {/* 서랍 뒤 어두운 면: 서랍 사이 틈과 상판 아래가 그늘로 보임 */}
      <mesh position={[0, legH + bodyH / 2, d / 2 + 0.0008]} material={gapMat()}>
        <planeGeometry args={[w - 0.022, bodyH - 0.012]} />
      </mesh>
      {Array.from({ length: drawers }, (_, i) => {
        const y = legH + 0.015 + drawerH / 2 + i * (drawerH + 0.012);
        return (
          <group key={i} position={[0, y, d / 2 + 0.004]}>
            <RBox args={[w - 0.03, drawerH, 0.012]} radius={0.004} material={woodMat(accent)} />
            <RBox args={[0.08, 0.011, 0.013]} radius={0.005} position={[0, 0, 0.012]} material={metalMat('#b08d57')} />
          </group>
        );
      })}
      {/* 협탁 위 작은 책 (상판이 충분히 넓을 때만) */}
      {w >= 0.36 && d >= 0.34 && (
        <RBox args={[0.12, 0.022, 0.16]} radius={0.003} position={[w * 0.2, h + 0.011, d * 0.12]} rotation={[0, -0.25, 0]} material={paintMat('#2f4858', 0.6)} />
      )}
    </>
  );
}

const BOOK_COLORS = ['#c2573a', '#2f4858', '#d9a441', '#7a8b6f', '#e8dccb', '#3d405b', '#b5838d', '#577590', '#f2cc8f', '#81b29a', '#8d5a3b', '#f4f1de'];

interface BookPiece {
  kind: 'book';
  pos: V3;
  size: V3;
  rotZ: number;
  color: string;
}
interface DecoPiece {
  kind: 'vase' | 'ball' | 'plant';
  pos: V3;
  color: string;
  seed: number;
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
    const out: (BookPiece | DecoPiece)[] = [];
    for (let c = 0; c < cols; c++) {
      const L = -w / 2 + side + c * (colW + side);
      const R = L + colW;
      for (let k = 0; k < gaps; k++) {
        const floorY = baseH + k * gap + shelfT;
        const clear = gap - shelfT;
        const decoLeft = rand() > 0.5;
        const fill = colW * (0.5 + rand() * 0.3);
        let x = decoLeft ? R - 0.01 - fill : L + 0.01;
        const end = x + fill;
        while (x < end - 0.02) {
          const t = 0.016 + rand() * 0.024;
          const bh = clear * (0.62 + rand() * 0.28);
          const bd = d * (0.62 + rand() * 0.18);
          out.push({ kind: 'book', pos: [x + t / 2, floorY + bh / 2, d / 2 - 0.02 - bd / 2], size: [t, bh, bd], rotZ: 0, color: BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)] });
          x += t + 0.0015;
        }
        // 끝 책 한 권은 비스듬히 기댐
        if (rand() > 0.35) {
          const t = 0.02;
          const bh = clear * 0.72;
          const a = 0.28 * (decoLeft ? -1 : 1);
          const bx = decoLeft ? x - fill - 0.0015 - (bh / 2) * Math.sin(Math.abs(a)) - t / 2 : x + (bh / 2) * Math.sin(Math.abs(a)) + t / 2;
          out.push({ kind: 'book', pos: [bx, floorY + (bh / 2) * Math.cos(a), d / 2 - 0.02 - d * 0.34], size: [t, bh, d * 0.68], rotZ: a, color: BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)] });
        }
        // 빈 쪽에 소품
        const free = colW - fill - 0.13;
        if (free > 0.1) {
          const cx = decoLeft ? L + 0.04 + free / 2 : R - 0.04 - free / 2;
          const kinds: DecoPiece['kind'][] = clear > 0.24 ? ['plant', 'vase', 'ball'] : ['ball', 'vase'];
          out.push({ kind: kinds[Math.floor(rand() * kinds.length)], pos: [cx, floorY, 0.01], color: ['#e9e4dc', '#c58b5a', '#7a8b6f', '#2f4858'][Math.floor(rand() * 4)], seed: Math.floor(rand() * 1e6) });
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
        <RBox key={s} args={[side, h, d]} radius={0.006} position={[s * (w / 2 - side / 2), h / 2, 0]} material={wood} />
      ))}
      <RBox args={[w, topT, d]} radius={0.008} position={[0, h - topT / 2, 0]} material={woodMat(color)} />
      <RBox args={[innerW, baseH, d - 0.03]} radius={0.004} position={[0, baseH / 2, -0.012]} material={woodMat(tint ? toneColor(tint, -0.18) : '#b39d7d')} />
      <RBox args={[innerW, h - baseH - topT, 0.008]} radius={0.003} position={[0, baseH + (h - baseH - topT) / 2, -d / 2 + 0.004]} material={woodMat(tint ? toneColor(tint, -0.08) : '#c9b593', true)} />
      {Array.from({ length: gaps }, (_, k) => (
        <RBox key={k} args={[innerW, shelfT, d - 0.012]} radius={0.005} position={[0, baseH + k * gap + shelfT / 2, 0.004]} material={woodMat(color)} />
      ))}
      {Array.from({ length: cols - 1 }, (_, c) => (
        <RBox
          key={`div${c}`}
          args={[side, h - baseH - topT, d - 0.012]}
          radius={0.005}
          position={[-w / 2 + side + (c + 1) * (colW + side) - side / 2, baseH + (h - baseH - topT) / 2, 0.004]}
          material={wood}
        />
      ))}
      {cells.map(({ x, y }, i) => (
        <group key={`shade${i}`} position={[x, y, 0]}>
          <mesh position={[0, clear / 2, backZ]} material={shade.back} renderOrder={1}>
            <planeGeometry args={[colW, clear]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * (colW / 2 - 0.0008), clear / 2, 0]} rotation={[0, (-s * Math.PI) / 2, (s * Math.PI) / 2]} material={shade.side} renderOrder={1}>
              <planeGeometry args={[clear, innerD]} />
            </mesh>
          ))}
        </group>
      ))}
      {pieces.map((p, i) => {
        if (p.kind === 'book')
          return (
            <mesh key={i} position={p.pos} rotation={[0, 0, p.rotZ]} material={paintMat(p.color, 0.72)} castShadow receiveShadow>
              <boxGeometry args={p.size} />
            </mesh>
          );
        if (p.kind === 'plant')
          return (
            <group key={i} position={p.pos}>
              <Plant seed={p.seed} scale={0.36} potColor={p.color} />
            </group>
          );
        if (p.kind === 'vase')
          return (
            <mesh key={i} position={[p.pos[0], p.pos[1] + 0.07, p.pos[2]]} material={ceramicMat(p.color)} castShadow receiveShadow>
              <cylinderGeometry args={[0.03, 0.045, 0.14, 24]} />
            </mesh>
          );
        return (
          <mesh key={i} position={[p.pos[0], p.pos[1] + 0.035, p.pos[2]]} material={ceramicMat(p.color)} castShadow receiveShadow>
            <sphereGeometry args={[0.035, 24, 16]} />
          </mesh>
        );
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
