import { memo, useEffect, useMemo } from 'react';
import { BoxGeometry, ClampToEdgeWrapping, MeshBasicMaterial, type BufferGeometry } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { bookshelfColumns, wardrobeDoorCount } from '../../lib/furnitureSize';
import { createTexture, edgeFadeTexture, rng, seedOf } from '../../lib/textures';
import type { FurnitureType } from '../../types/layout';
import { M } from './coords';
import { beddingMat, ceramicMat, fabricMat, gapMat, metalMat, paintMat, plasticMat, screenMat, woodMat } from './materials';
import { Merged } from './Merged';
import { RBox, type V3 } from './parts';
import { Plant } from './Plant';
import { SoftBox } from './soft';

/**
 * 가구 상세 모델. 로컬 좌표: 중심 바닥 원점, 폭 = x, 깊이 = z, 앞(사용자 쪽) = +z.
 * 책상·의자에 앉은 사람은 -z 를 바라보고, 침대 머리맡은 -z.
 */

interface ModelProps {
  type: FurnitureType;
  w: number;
  d: number;
  h: number;
  seed: string;
}

/* ---------- 침대 ---------- */
function Bed({ w, d, h }: { w: number; d: number; h: number }) {
  const { color, accent } = FURNITURE_CATALOG.bed;
  const wood = woodMat(color);
  const legH = 0.05;
  const top = h; // 매트리스 윗면
  // 높이를 바꿔도 매트리스는 12~30cm 두께로 유지하고, 나머지는 프레임이 흡수
  const mThick = Math.min(0.3, Math.max(0.12, top - 0.22));
  const mBottom = top - mThick;
  const frameH = Math.max(0.08, mBottom + 0.03 - legH);
  const headH = top + 0.47; // 매트리스 위로 47cm 올라오는 헤드보드
  const mW = w - 0.05;
  const mD = d - 0.07;
  // 이불은 베개 아래에서 시작해 발치까지 (침대 길이에 맞춰 늘어남, 접힌 폭·늘어지는 길이는 실제 치수 유지)
  const duvetColor = '#c3cfda';
  const duvetStart = -d / 2 + 0.56;
  const duvetEnd = d / 2 + 0.012;
  const duvetLen = duvetEnd - duvetStart;
  const drape = Math.min(0.2, mThick + 0.02);
  const duvetW = w + 0.03;
  const loft = 0.045;
  const runnerDrape = Math.min(0.15, drape - 0.02);
  // 싱글·슈퍼싱글은 베개 1개, 퀸(125cm 이상)부터 2개. 베개 자체는 실제 크기(최대 66cm)를 넘지 않음
  const pillows = w >= 1.25 ? 2 : 1;
  const pw = Math.min(0.66, (w - 0.14) / pillows - 0.03);

  return (
    <>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <RBox key={`${sx}${sz}`} args={[0.055, legH + 0.01, 0.055]} radius={0.01} position={[sx * (w / 2 - 0.08), legH / 2, sz * (d / 2 - 0.08)]} material={woodMat('#7d5f42')} />
        )),
      )}
      {/* 하단 프레임 + 매트리스가 얹히는 안쪽 턱 그늘 */}
      <RBox args={[w, frameH, d]} radius={0.024} position={[0, legH + frameH / 2, 0]} material={wood} />
      <RBox args={[mW + 0.012, 0.012, mD + 0.012]} radius={0.004} position={[0, legH + frameH + 0.002, 0.02]} material={gapMat()} />
      {/* 원목 헤드보드 + 세로로 나뉜 패브릭 쿠션 패널 */}
      <RBox args={[w + 0.03, headH, 0.05]} radius={0.022} position={[0, headH / 2, -d / 2 + 0.025]} material={wood} />
      {Array.from({ length: pillows + 1 }, (_, i) => {
        const cw = (w - 0.08) / (pillows + 1);
        return (
          <SoftBox
            key={i}
            args={[cw - 0.006, 0.4, 0.05]}
            radius={0.024}
            position={[-(w - 0.08) / 2 + cw * (i + 0.5), top + 0.21, -d / 2 + 0.07]}
            material={fabricMat('#d9cfbf')}
          />
        );
      })}
      {/* 둥근 매트리스 + 둘레 파이핑 */}
      <SoftBox args={[mW, mThick, mD]} radius={0.055} puff={0.006} position={[0, mBottom + mThick / 2, 0.02]} material={beddingMat(accent)} />
      {[0.028, mThick - 0.028].map((y) => (
        <RBox key={y} args={[mW + 0.006, 0.008, mD + 0.006]} radius={0.0035} position={[0, mBottom + y, 0.02]} material={beddingMat('#e3ddd2')} castShadow={false} />
      ))}
      {/* 베개: 가운데가 볼록하고 네 귀가 얇은 솜 베개 */}
      {Array.from({ length: pillows }, (_, i) => {
        const side = pillows === 1 ? 0 : i === 0 ? -1 : 1;
        return (
          <SoftBox
            key={i}
            args={[pw, 0.17, 0.42]}
            radius={0.06}
            pillow
            wrinkle={0.005}
            seed={i * 2.7 + 1}
            position={[side * (pw / 2 + 0.02), top + 0.075, -d / 2 + 0.31]}
            rotation={[0.2, side * -0.04, 0]}
            material={beddingMat('#fbfaf6')}
          />
        );
      })}
      {/* 이불: 매트리스를 감싸며 양옆·발치로 늘어지고, 끝단은 잔잔하게 물결침 */}
      <SoftBox
        args={[duvetW, drape + loft, duvetLen]}
        radius={0.05}
        puff={0.018}
        wrinkle={0.011}
        drape={0.009}
        seed={2.4}
        position={[0, top + loft - (drape + loft) / 2, (duvetStart + duvetEnd) / 2]}
        material={beddingMat(duvetColor)}
      />
      {/* 머리맡에서 한 번 접어 넘긴 이불 안감 (두 겹) */}
      <SoftBox args={[duvetW + 0.012, drape * 0.8 + loft, 0.3]} radius={0.03} wrinkle={0.007} drape={0.008} seed={5.1} position={[0, top + loft + 0.012 - (drape * 0.8 + loft) / 2, duvetStart + 0.13]} material={beddingMat('#f4f1ea')} />
      <SoftBox args={[duvetW - 0.03, 0.03, 0.17]} radius={0.014} puff={0.006} wrinkle={0.006} seed={7.7} position={[0, top + loft + 0.014, duvetStart + 0.075]} material={beddingMat('#f4f1ea')} />
      {/* 발치 블랭킷(러너) */}
      <SoftBox args={[duvetW + 0.018, runnerDrape + loft + 0.02, 0.4]} radius={0.03} puff={0.01} wrinkle={0.008} drape={0.008} seed={3.6} position={[0, top + loft + 0.02 - (runnerDrape + loft + 0.02) / 2, d / 2 - 0.36]} material={fabricMat('#bd8256')} />
    </>
  );
}

/* ---------- 책상 ---------- */
function Desk({ w, d, h }: { w: number; d: number; h: number }) {
  const { color, accent } = FURNITURE_CATALOG.desk;
  const frame = metalMat(accent);
  const topT = 0.03;
  const legH = h - topT;
  const lx = w / 2 - 0.05;
  const lz = d / 2 - 0.06;
  const y0 = h;
  const padX = Math.min(0.33, w / 2 - 0.15);
  const pencils = ['#f2c94c', '#3b82f6', '#1f2937', '#e05d44'];
  // 상판 크기에 맞춰 소품 구성: 넓은(게이밍·와이드) 책상은 모니터+키보드, 좁은 책상은 겹치는 소품 생략
  const monitor = w >= 1.4 && d >= 0.6;
  const monW = Math.min(0.7, w * 0.42);
  const showPad = w >= 0.85;
  const showMug = w >= 0.75;
  const showCup = d >= 0.58 && w >= 0.8;
  const showNotes = w >= 0.9;

  return (
    <>
      {/* 상판: 윗면 + 아래쪽이 안으로 깎인 베벨 단 */}
      <RBox args={[w, topT * 0.62, d]} radius={0.007} position={[0, h - topT * 0.31, 0]} material={woodMat(color)} />
      <RBox args={[w - 0.018, topT * 0.5, d - 0.018]} radius={0.007} position={[0, h - topT * 0.75, 0]} material={woodMat(color)} />
      {/* 슬림 철제 프레임: 양옆 썰매형 다리 + 뒤 보강대 */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * lx, 0, 0]}>
          {[-1, 1].map((z) => (
            <RBox key={z} args={[0.028, legH, 0.028]} radius={0.006} position={[0, legH / 2, z * lz]} material={frame} />
          ))}
          <RBox args={[0.03, 0.022, d - 0.08]} radius={0.008} position={[0, 0.011, 0]} material={frame} />
          <RBox args={[0.028, 0.03, d - 0.1]} radius={0.006} position={[0, h - topT - 0.016, 0]} material={frame} />
        </group>
      ))}
      <RBox args={[w - 0.13, 0.03, 0.018]} radius={0.006} position={[0, h - 0.07, -lz]} material={frame} />

      {monitor && (
        <>
          {/* 모니터: 받침 + 목 + 얇은 베젤 화면 */}
          <group position={[0, y0, -d / 2 + 0.14]}>
            <RBox args={[0.24, 0.012, 0.17]} radius={0.005} position={[0, 0.006, 0]} material={metalMat('#2b2f36')} />
            <RBox args={[0.045, 0.2, 0.025]} radius={0.008} position={[0, 0.11, -0.04]} material={metalMat('#2b2f36')} />
            <group position={[0, 0.2 + monW * 0.29, -0.025]} rotation={[-0.06, 0, 0]}>
              <RBox args={[monW, monW * 0.58, 0.022]} radius={0.006} material={plasticMat('#1f2328', 0.45)} />
              <mesh position={[0, 0.006, 0.0115]} material={screenMat()}>
                <planeGeometry args={[monW - 0.02, monW * 0.58 - 0.03]} />
              </mesh>
            </group>
          </group>
          {/* 키보드 */}
          <RBox args={[0.44, 0.02, 0.14]} radius={0.006} position={[-0.04, y0 + 0.01, 0.08]} material={plasticMat('#2b2f36', 0.6)} />
          <mesh position={[-0.04, y0 + 0.0205, 0.08]} material={plasticMat('#4b5563', 0.7)} receiveShadow>
            <boxGeometry args={[0.41, 0.002, 0.11]} />
          </mesh>
        </>
      )}

      {/* 랩톱: 본체 + 키보드 + 살짝 열린 화면(은은한 발광) */}
      {!monitor && (
        <group position={[-0.02, y0, 0.03]}>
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
          <RBox args={[0.24, 0.004, 0.2]} radius={0.002} position={[padX, y0 + 0.002, 0.05]} material={fabricMat('#2f3640')} />
          <RBox args={[0.06, 0.026, 0.1]} radius={0.013} position={[padX + 0.03, y0 + 0.017, 0.07]} material={plasticMat('#e5e7eb', 0.35)} />
        </>
      )}
      {/* 커피 머그 */}
      {showMug && (
        <group position={[w / 2 - 0.09, y0, -0.13]}>
          <mesh position={[0, 0.048, 0]} material={ceramicMat('#ece6dc')} castShadow receiveShadow>
            <cylinderGeometry args={[0.04, 0.037, 0.095, 28]} />
          </mesh>
          <mesh position={[0, 0.0957, 0]} rotation={[-Math.PI / 2, 0, 0]} material={paintMat('#3b2416', 0.25)}>
            <circleGeometry args={[0.034, 24]} />
          </mesh>
          <mesh position={[0.046, 0.05, 0]} material={ceramicMat('#ece6dc')} castShadow>
            <torusGeometry args={[0.022, 0.006, 10, 20]} />
          </mesh>
        </group>
      )}
      {/* 연필꽂이 */}
      {showCup && (
        <group position={[w / 2 - 0.08, y0, -d / 2 + 0.08]}>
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
          <RBox args={[0.15, 0.012, 0.21]} radius={0.003} position={[-w / 2 + 0.17, y0 + 0.006, 0.08]} rotation={[0, 0.12, 0]} material={paintMat('#c2573a', 0.6)} />
          <RBox args={[0.15, 0.01, 0.21]} radius={0.003} position={[-w / 2 + 0.18, y0 + 0.017, 0.07]} rotation={[0, -0.06, 0]} material={paintMat('#e8dccb', 0.7)} />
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
function Chair({ w, d, h }: { w: number; d: number; h: number }) {
  const { color, accent } = FURNITURE_CATALOG.chair;
  const base = metalMat('#33383f');
  const reach = Math.min(w, d) / 2 - 0.015;
  // 의자가 커져도 좌판·등받이는 사람 체형 크기(폭 56·깊이 52cm)를 넘지 않고, 다리(5발)만 넓어짐
  const seatW = Math.min(w * 0.96, 0.56);
  const seatD = Math.min(d * 0.92, 0.52);
  // 좌판 높이는 전체 높이에 비례하되 40~50cm 사이
  const seatY = Math.min(0.5, Math.max(0.4, h * 0.52));
  const backBottom = seatY + 0.09;
  const backH = Math.max(0.25, h - backBottom);
  const backW = Math.min(w * 0.9, 0.54);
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
            <RBox args={[0.034, 0.024, reach]} radius={0.01} position={[cx * reach * 0.5, 0.062, cz * reach * 0.5]} rotation={[0, a, 0]} material={base} />
            <mesh position={[cx * (reach - 0.02), 0.022, cz * (reach - 0.02)]} rotation={[0, a, Math.PI / 2]} material={plasticMat('#111827', 0.45)} castShadow>
              <cylinderGeometry args={[0.022, 0.022, 0.022, 16]} />
            </mesh>
            <mesh position={[cx * (reach - 0.02), 0.046, cz * (reach - 0.02)]} material={plasticMat('#1f2937')} castShadow>
              <boxGeometry args={[0.018, 0.022, 0.03]} />
            </mesh>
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
      <SoftBox args={[seatW, 0.07, seatD]} radius={0.032} puff={0.012} position={[0, seatY + 0.002, -0.01]} material={fabricMat(color)} />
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

/* ---------- 옷장 (슬라이딩 도어) ---------- */
function Wardrobe({ w, d, h }: { w: number; d: number; h: number }) {
  const { color, accent } = FURNITURE_CATALOG.wardrobe;
  const body = paintMat(color, 0.5);
  const groove = paintMat('#7d776e', 0.8);
  const rail = metalMat('#b9bcc1');
  const front = d / 2 - 0.04;
  // 하단 걸레받이 턱(8cm)은 문보다 6cm 안쪽으로 들어가 발끝이 들어가는 그늘을 만듦
  const plinth = 0.08;
  const doorBottom = 0.1;
  const dh = h - 0.19;
  // 세로 슬림 손잡이: 문 높이에 비례하되 60~120cm
  const barH = Math.min(1.2, Math.max(0.6, dh * 0.5));
  // 폭에 따라 1문(여닫이) / 2문·3문(앞뒤 레일에 번갈아 걸린 슬라이딩) — 문짝 폭은 늘 실제 비율 유지
  const n = wardrobeDoorCount(w * 100);
  const sliding = n > 1;
  const dw = sliding ? w / n + 0.006 : w - 0.024;
  const doors = Array.from({ length: n }, (_, i) => {
    const x = sliding ? -w / 2 + dw / 2 + (i * (w - dw)) / (n - 1) : 0;
    const z = sliding ? front + (i % 2 === 0 ? 0.036 : 0.012) : front + 0.012;
    // 손잡이는 이웃 문과 맞닿는 쪽(1문은 오른쪽)
    const handle = sliding && i === n - 1 ? -(dw / 2 - 0.05) : dw / 2 - 0.05;
    return { x, z, handle };
  });

  return (
    <>
      <RBox args={[w - 0.03, plinth, d - 0.09]} radius={0.004} position={[0, plinth / 2, -0.035]} material={paintMat('#8b857c', 0.8)} />
      <RBox args={[w, h - plinth - 0.03, d - 0.04]} radius={0.01} position={[0, plinth + (h - plinth - 0.03) / 2, -0.02]} material={body} />
      {/* 문짝 뒤 어두운 안쪽 면: 문과 문, 문과 몸통 사이 틈새가 그늘로 보임 */}
      <mesh position={[0, doorBottom + dh / 2, front + 0.0012]} material={gapMat()}>
        <planeGeometry args={[w - 0.012, dh + 0.012]} />
      </mesh>
      {/* 상단 몰딩 */}
      <RBox args={[w + 0.03, 0.04, d + 0.005]} radius={0.01} position={[0, h - 0.02, 0]} material={paintMat('#f1ece4', 0.45)} />
      <RBox args={[w + 0.012, 0.016, d - 0.012]} radius={0.005} position={[0, h - 0.048, -0.004]} material={paintMat('#f1ece4', 0.45)} />
      {/* 위·아래 슬라이딩 레일 (두 줄 홈) — 여닫이 1문에는 없음 */}
      {sliding && [doorBottom - 0.012, doorBottom + dh + 0.012].map((y) => (
        <group key={y}>
          <RBox args={[w - 0.016, 0.02, 0.058]} radius={0.004} position={[0, y, front + 0.026]} material={rail} />
          {[0.012, 0.036].map((dz) => (
            <mesh key={dz} position={[0, y + (y < 0.5 ? 0.0101 : -0.0101), front + dz]} material={groove}>
              <boxGeometry args={[w - 0.03, 0.001, 0.004]} />
            </mesh>
          ))}
        </group>
      ))}
      {doors.map((door, i) => (
        <group key={i} position={[door.x, doorBottom + dh / 2, door.z]}>
          <RBox args={[dw, dh, 0.02]} radius={0.004} material={body} />
          {/* 앞 레일 문이 뒤 레일 문에 드리우는 틈새 음영 */}
          {sliding &&
            i % 2 === 1 &&
            [-1, 1]
              .filter((sx) => (sx < 0 ? i > 0 : i < n - 1))
              .map((sx) => (
                <mesh key={sx} position={[sx * (dw / 2 - 0.009), 0, 0.0103]} material={gapMat()}>
                  <planeGeometry args={[0.012, dh]} />
                </mesh>
              ))}
          {/* 세로 슬림 손잡이 바 + 고정 다리 */}
          <RBox args={[0.012, barH, 0.012]} radius={0.004} position={[door.handle, 0, 0.03]} material={metalMat(accent)} />
          {[-1, 1].map((sy) => (
            <mesh key={sy} position={[door.handle, sy * (barH / 2 - 0.05), 0.017]} rotation={[Math.PI / 2, 0, 0]} material={metalMat(accent)}>
              <cylinderGeometry args={[0.004, 0.004, 0.018, 10]} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}

/* ---------- 협탁 ---------- */
function Nightstand({ w, d, h }: { w: number; d: number; h: number }) {
  const { color, accent } = FURNITURE_CATALOG.nightstand;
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
function Bookshelf({ w, d, h, seed }: { w: number; d: number; h: number; seed: string }) {
  const { color } = FURNITURE_CATALOG.bookshelf;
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
      <RBox args={[innerW, baseH, d - 0.03]} radius={0.004} position={[0, baseH / 2, -0.012]} material={woodMat('#b39d7d')} />
      <RBox args={[innerW, h - baseH - topT, 0.008]} radius={0.003} position={[0, baseH + (h - baseH - topT) / 2, -d / 2 + 0.004]} material={woodMat('#c9b593', true)} />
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

/** 타입별 모델. 크기·종류가 같으면 다시 만들지 않아 드래그 중에도 가볍다. */
export const FurnitureModel = memo(function FurnitureModel({ type, w, d, h, seed }: ModelProps) {
  return <Merged>{modelOf(type, M(w), M(d), M(h), seed)}</Merged>;
});

function modelOf(type: FurnitureType, w: number, d: number, h: number, seed: string) {
  switch (type) {
    case 'bed':
      return <Bed w={w} d={d} h={h} />;
    case 'desk':
      return <Desk w={w} d={d} h={h} />;
    case 'chair':
      return <Chair w={w} d={d} h={h} />;
    case 'wardrobe':
      return <Wardrobe w={w} d={d} h={h} />;
    case 'nightstand':
      return <Nightstand w={w} d={d} h={h} />;
    case 'bookshelf':
      return <Bookshelf w={w} d={d} h={h} seed={seed} />;
  }
}
