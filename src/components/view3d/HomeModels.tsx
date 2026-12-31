import { BAR_TABLE_H, FURNITURE_CATALOG, WASHER_TOWER_H } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { shoeRackDoors, sinkDoors, sinkLayout } from '../../lib/furnitureSize';
import type { PieceProps } from './CatalogModels';
import { M } from './coords';
import { Apron, BarPull, CORNERS, Fronts, Glide, Plinth, REVEAL, TaperLegs, gripSide } from './joinery';
import { boardMat, ceramicMat, chromeMat, drumMat, gapMat, ledMat, metalMat, mirrorMat, paintMat, panelMat, plasticMat, steelMat, tvScreenMat, woodMat } from './materials';
import { RBox } from './parts';
import { Ball, BowlInset, CutTop, Cyl, Dot, Flat, Mug, Rod, Slab, Turned, Vase, WIDE, discProfile, roundedRect } from './pieces';

/**
 * 주방·가전·현관 가구의 상세 모델 (좌표 기준은 CatalogModels 와 같음: 중심 바닥 원점, 앞 = +z).
 * 이미 쓰는 재질만 나눠 쓰고 부재는 Merged 가 재질별로 합쳐 그리므로, 하나 더 놓아도 그리기 호출은 몇 번만 늘어난다.
 */

/** 하부장 + 상판(싱크볼 자리는 실제로 뚫림) + 스테인리스 볼 + ㄱ자 수전 + 인덕션 */
export function Sink({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.sink.color;
  const { cook, bowl, burners, faucet } = sinkLayout(w * 100, d * 100);
  const [topT, kick, deep] = [0.03, 0.1, 0.18];
  const steel = metalMat('#cfd3d7');
  const bodyH = h - topT - kick;
  const groove = 0.024;
  const doorH = bodyH - groove - REVEAL;
  const [bw, bd] = [M(bowl.w), M(bowl.h)];
  const [bx, bz] = [M(bowl.x + bowl.w / 2), M(bowl.y + bowl.h / 2)];
  const [fx, fz] = [M(faucet.x), M(faucet.y)];
  const spout = h + 0.27;

  return (
    <>
      <Plinth w={w} d={d} h={kick} inset={0.08} material={plasticMat('#33383f', 0.7)} />
      {/* 옆판·밑판·뒤판: 볼이 들어가는 속은 비워 둠 */}
      {[-1, 1].map((s) => (
        <RBox key={s} args={[0.018, bodyH, d - 0.03]} radius={0.003} position={[s * (w / 2 - 0.009), kick + bodyH / 2, -0.013]} material={boardMat(color, true)} />
      ))}
      <RBox args={[w - 0.03, 0.018, d - 0.04]} radius={0.003} position={[0, kick + 0.009, -0.013]} material={boardMat(color)} />
      <RBox args={[w - 0.03, bodyH, 0.01]} radius={0.003} position={[0, kick + bodyH / 2, -d / 2 + 0.012]} material={boardMat(color)} castShadow={false} />
      {/* 손잡이 대신 문 위쪽의 손끼움 홈 */}
      <Fronts overlay w={w - 0.004} h={doorH} cols={sinkDoors(w * 100)} y={kick + REVEAL + doorH / 2} z={d / 2 - 0.007} material={boardMat(color, true)} />
      <Flat w={w - 0.012} h={groove + 0.01} position={[0, kick + bodyH - groove / 2, d / 2 - 0.022]} material={gapMat()} />

      <CutTop
        id={`sink${w}x${d}`}
        points={() => roundedRect(w, d, 0.006, 2)}
        hole={() => roundedRect(bw, bd, 0.04, 4).map(([x, z]) => [x + bx, z + bz])}
        t={topT}
        position={[0, h - topT / 2, 0]}
        material={paintMat(FURNITURE_CATALOG.sink.accent, 0.34)}
      />
      <BowlInset w={bw} d={bd} deep={deep} r={0.04} position={[bx, h, bz]} material={steel} />
      <Turned profile={[[0, 0.001], [0.022, 0.001], [0.026, 0.003], [0.042, 0.003], [0.044, 0]]} seg={24} position={[bx, h - deep - 0.003, bz - bd * 0.05]} material={chromeMat()} />

      {/* ㄱ자 수전: 곧게 섰다가 볼 쪽으로 직각으로 꺾이는 관 + 옆 레버 */}
      <Turned profile={discProfile(0.027, h, h + 0.01, 0.003)} seg={24} position={[fx, 0, fz]} material={steel} />
      <Rod from={[fx, h, fz]} to={[fx, spout, fz]} r={0.0125} seg={18} material={steel} />
      <Ball r={0.0127} position={[fx, spout, fz]} material={steel} />
      <Rod from={[fx, spout, fz]} to={[fx, spout, fz + 0.19]} r={0.0115} seg={18} material={steel} />
      <Rod from={[fx, spout + 0.004, fz + 0.178]} to={[fx, spout - 0.03, fz + 0.178]} r={0.0105} r2={0.0125} seg={18} material={steel} />
      <Rod from={[fx + 0.008, h + 0.075, fz]} to={[fx + 0.034, h + 0.075, fz]} r={0.0135} seg={18} material={steel} />
      <Rod from={[fx + 0.03, h + 0.075, fz]} to={[fx + 0.044, h + 0.135, fz]} r={0.0055} r2={0.0045} seg={10} material={steel} />

      {/* 인덕션: 검은 유리 + 화구 원 + 터치 표시 */}
      <RBox args={[M(cook.w), 0.008, M(cook.h)]} radius={0.003} position={[M(cook.x + cook.w / 2), h + 0.003, M(cook.y + cook.h / 2)]} material={panelMat('#101317')} />
      {burners.map((b) => (
        <group key={b.x} position={[M(b.x), h + 0.0074, M(b.y)]} rotation={[-Math.PI / 2, 0, 0]}>
          {[1, 0.55].map((k) => (
            <mesh key={k} material={paintMat('#a9b0b8', 0.5)}>
              <ringGeometry args={[M(b.r) * k - 0.0022, M(b.r) * k, WIDE]} />
            </mesh>
          ))}
          <mesh position={[0, -M(cook.y + cook.h - 2.6 - b.y), 0]} material={ledMat('#ff6a52')}>
            <circleGeometry args={[0.0045, 12]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** 식탁(원목 다리) · 바 테이블(가는 철제 틀 + 발받침) */
export function DiningTable({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.diningTable.color;
  const bar = h * 100 >= BAR_TABLE_H;
  const topT = bar ? 0.032 : 0.028;
  const under = h - topT;
  const x = w / 2 - (bar ? 0.04 : 0.065);
  const z = d / 2 - (bar ? 0.04 : 0.065);
  const frame = metalMat(FURNITURE_CATALOG.diningTable.accent);
  const leg = tint ? toneColor(tint, -0.16) : '#b58d60';

  return (
    <>
      <Slab size={[w, d, topT]} corner={bar ? 0.012 : 0.035} position={[0, h - topT / 2, 0]} material={boardMat(color)} />
      {bar ? (
        <>
          {CORNERS.map(([sx, sz]) => (
            <group key={`${sx}${sz}`}>
              <RBox args={[0.026, under - 0.004, 0.026]} radius={0.004} position={[sx * x, under / 2 + 0.002, sz * z]} material={frame} />
              <Glide x={sx * x} z={sz * z} r={0.015} />
            </group>
          ))}
          <Apron x={x} z={z} y={under - 0.001} h={0.024} material={frame} />
          {/* 발을 올리는 틀 */}
          <Apron x={x} z={z} y={0.25} h={0.022} material={frame} />
          <Mug position={[-w * 0.24, h, 0.02]} />
          <Mug position={[w * 0.22, h, -0.03]} color="#7a8b6f" />
        </>
      ) : (
        <>
          <Apron x={x} z={z} y={under - 0.001} h={0.058} material={boardMat(leg)} />
          <TaperLegs x={x} z={z} h={under} r={0.024} splay={0.012} color={leg} />
          {[-1, 1].map((s) => (
            <Turned key={s} profile={[[0, 0], [0.06, 0], [0.105, 0.014], [0.103, 0.017], [0.058, 0.005], [0, 0.005]]} position={[s * w * 0.24, h, 0]} material={ceramicMat(s < 0 ? '#f2efe8' : '#c9d2d6')} />
          ))}
        </>
      )}
    </>
  );
}

/** 이동식 TV: 원형 받침 + 가는 기둥 + 살짝 뒤로 젖힌 얇은 화면 */
export function MobileTv({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.mobileTv.color;
  const shell = steelMat(color);
  const r = Math.min(w, d) / 2 - 0.01;
  const tilt = 0.12;
  const sh = w * 0.585;
  const y = h - (sh / 2) * Math.cos(tilt) - 0.002;
  const poleZ = -0.05;

  return (
    <>
      {/* 바닥에서 살짝 뜬 원형 받침 (아래 바퀴는 그늘로) */}
      <Turned profile={[[0, 0], [r * 0.82, 0], [r * 0.82, 0.018], [0, 0.018]]} material={plasticMat('#22262b', 0.7)} />
      <Turned seg={WIDE} profile={discProfile(r, 0.016, 0.042, 0.008)} material={shell} />
      <Rod from={[0, 0.04, poleZ]} to={[0, y, poleZ]} r={0.016} seg={18} material={shell} />
      <RBox args={[0.1, 0.1, 0.03]} radius={0.01} position={[0, y, poleZ + 0.018]} material={shell} />
      <group position={[0, y, 0]} rotation={[-tilt, 0, 0]}>
        <RBox args={[w, sh, 0.024]} radius={0.01} material={shell} />
        <RBox args={[w - 0.014, sh - 0.014, 0.004]} radius={0.0018} position={[0, 0, 0.0125]} material={panelMat('#14171b')} castShadow={false} />
        <Flat w={w - 0.032} h={sh - 0.032} position={[0, 0, 0.0152]} material={tvScreenMat()} />
      </group>
    </>
  );
}

/** 둥근 유리문: 브러시드 테 + 검은 고무 테 + 안쪽 드럼이 비치는 볼록 유리 */
function RoundDoor({ y, z, r }: { y: number; z: number; r: number }) {
  return (
    <group position={[0, y, z]} rotation={[Math.PI / 2, 0, 0]}>
      <Turned seg={WIDE} profile={[[0, 0], [r, 0], [r, 0.01], [r * 0.985, 0.017], [r * 0.94, 0.0225], [r * 0.86, 0.0245], [r * 0.82, 0.023], [r * 0.8, 0.017], [0, 0.017]]} material={metalMat('#c3c7cc')} />
      <Turned seg={WIDE} profile={[[r * 0.72, 0.016], [r * 0.745, 0.0215], [r * 0.79, 0.0215], [r * 0.81, 0.016]]} material={plasticMat('#15181c', 0.6)} castShadow={false} />
      <Turned seg={WIDE} profile={[[r * 0.75, 0.0165], [r * 0.7, 0.0245], [r * 0.56, 0.0335], [r * 0.36, 0.0395], [r * 0.16, 0.0418], [0, 0.042]]} material={drumMat()} castShadow={false} />
      {/* 문 손잡이 홈 */}
      <RBox args={[0.012, 0.009, 0.1]} radius={0.004} position={[-r * 0.9, 0.0225, 0]} material={plasticMat('#33383f', 0.5)} castShadow={false} />
    </group>
  );
}

/** 조작부: 어두운 유리 띠 + 다이얼 + 은은한 표시창 */
function ControlPanel({ w, h, y, z }: { w: number; h: number; y: number; z: number }) {
  const r = Math.min(0.028, h * 0.36);
  return (
    <group position={[0, y, z]}>
      <RBox args={[w - 0.03, h, 0.008]} radius={0.003} material={panelMat('#14181d')} castShadow={false} />
      {/* 둘레에 홈이 있는 금속 다이얼 */}
      <Turned profile={[[0, 0], [r * 1.12, 0], [r * 1.12, 0.004], [r * 1.02, 0.0055], [r, 0.014], [r * 0.93, 0.0168], [r * 0.86, 0.0168], [r * 0.8, 0.0155], [0, 0.0155]]} position={[0, 0, 0.0035]} rotation={[Math.PI / 2, 0, 0]} material={metalMat('#cfd3d7')} />
      <Flat w={w * 0.15} h={h * 0.26} position={[w * 0.25, 0, 0.0045]} material={ledMat('#8fd8ea')} />
      {[0, 1, 2, 3].map((i) => (
        <Dot key={i} r={0.0038} seg={12} position={[-w * 0.36 + i * 0.03, 0, 0.0045]} material={ledMat(i ? '#9aa7b5' : '#8fd8ea')} />
      ))}
    </group>
  );
}

/** 드럼 세탁기. 높으면 건조기를 위에 올린 타워: 둥근 문 둘 + 가운데 조작부 */
export function Washer({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.washer.color;
  const shell = steelMat(color);
  const line = steelMat(toneColor(color, -0.1));
  const tower = h * 100 >= WASHER_TOWER_H;
  const foot = 0.022;
  // 문이 볼록하게 나오는 만큼 몸체를 뒤로
  const bd = d - 0.045;
  const face = d / 2 - 0.045;
  const cz = -0.0225;
  const r = Math.min(w * 0.36, 0.25);
  const panel = tower ? 0.13 : 0.1;
  const unit = tower ? (h - foot - panel) / 2 : h - foot;

  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <Cyl key={`${sx}${sz}`} r={0.022} h={foot} seg={14} position={[sx * (w / 2 - 0.06), foot / 2, cz + sz * (bd / 2 - 0.06)]} material={plasticMat('#22262b', 0.7)} />
      ))}
      {tower ? (
        <>
          <RBox args={[w, unit, bd]} radius={0.018} position={[0, foot + unit / 2, cz]} material={shell} />
          <RBox args={[w - 0.012, panel + 0.012, bd - 0.012]} radius={0.004} position={[0, foot + unit + panel / 2, cz]} material={line} />
          <RBox args={[w, unit, bd]} radius={0.018} position={[0, foot + unit + panel + unit / 2, cz]} material={shell} />
          <ControlPanel w={w} h={panel - 0.03} y={foot + unit + panel / 2} z={face - 0.002} />
          <RoundDoor y={foot + unit * 0.52} z={face} r={r} />
          <RoundDoor y={foot + unit + panel + unit * 0.5} z={face} r={r} />
        </>
      ) : (
        <>
          <RBox args={[w, unit, bd]} radius={0.018} position={[0, foot + unit / 2, cz]} material={shell} />
          <ControlPanel w={w} h={panel - 0.03} y={h - panel / 2 - 0.008} z={face} />
          {/* 조작부 아래 이음선 */}
          <RBox args={[w - 0.03, 0.003, 0.003]} radius={0.001} position={[0, h - panel - 0.012, face]} material={gapMat()} castShadow={false} />
          <RoundDoor y={foot + (unit - panel) * 0.51} z={face} r={r} />
        </>
      )}
      {/* 아래 배수 필터 뚜껑 */}
      <RBox args={[0.1, 0.05, 0.004]} radius={0.0015} position={[w / 2 - 0.1, foot + 0.05, face]} material={line} castShadow={false} />
    </>
  );
}

/** 스탠드 에어컨: 모서리가 둥근 기둥 + 위쪽 송풍구 날개 */
export function StandAC({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.standAC.color;
  const shell = paintMat(color, 0.42);
  const base = 0.045;
  const vent = { w: w * 0.62, h: h * 0.24, y: h * 0.78 };
  const fins = 9;
  const front = d / 2 - 0.012;

  return (
    <>
      <RBox args={[w * 0.92, base, d * 0.92]} radius={0.02} position={[0, base / 2, 0]} material={plasticMat('#3a3f46', 0.6)} />
      <RBox args={[w, h - base, d - 0.024]} radius={Math.min(w, d) * 0.2} position={[0, base + (h - base) / 2, 0]} material={shell} />
      {/* 앞판: 몸체보다 한 단 나온 평평한 면 */}
      <RBox args={[w * 0.74, h - base - 0.12, 0.02]} radius={0.008} position={[0, base + (h - base) / 2, front - 0.004]} material={paintMat(toneColor(color, 0.3), 0.36)} />
      <RBox args={[vent.w, vent.h, 0.004]} radius={0.0015} position={[0, vent.y, front + 0.0055]} material={plasticMat('#363b42', 0.7)} castShadow={false} />
      {Array.from({ length: fins }, (_, i) => (
        <RBox key={i} args={[vent.w - 0.008, 0.008, 0.014]} radius={0.002} position={[0, vent.y - vent.h / 2 + (vent.h * (i + 0.5)) / fins, front + 0.006]} rotation={[0.5, 0, 0]} material={shell} castShadow={false} />
      ))}
      {/* 표시창 + 아래쪽 장식 띠 */}
      <RBox args={[0.085, 0.03, 0.002]} radius={0.0009} position={[0, vent.y - vent.h / 2 - 0.07, front + 0.0066]} material={panelMat('#14181d')} castShadow={false} />
      <Flat w={0.042} h={0.012} position={[0, vent.y - vent.h / 2 - 0.07, front + 0.0079]} material={ledMat('#8fd8ea')} />
      <RBox args={[w * 0.74, 0.006, 0.004]} radius={0.0015} position={[0, h * 0.34, front + 0.0065]} material={metalMat(FURNITURE_CATALOG.standAC.accent)} castShadow={false} />
    </>
  );
}

/** 벽걸이 에어컨 본체 (원점 = 아랫면 가운데, 등 = -z). 벽 위 자리는 WallUnit3D 가 정함 */
export function WallAC({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.wallAC.color;
  const shell = paintMat(color, 0.36);
  const slot = Math.min(0.07, h * 0.25);
  const front = d / 2;

  return (
    <>
      <RBox args={[w, h - slot * 0.5, d]} radius={Math.min(0.045, h * 0.16)} position={[0, slot * 0.5 + (h - slot * 0.5) / 2, 0]} material={shell} />
      {/* 아래 앞쪽 송풍구: 어두운 홈 + 비스듬히 열린 날개 */}
      <RBox args={[w - 0.1, slot, d * 0.72]} radius={0.012} position={[0, slot / 2 + 0.004, -d * 0.06]} material={plasticMat('#2b2f36', 0.6)} />
      <RBox args={[w - 0.11, 0.008, slot * 1.15]} radius={0.003} position={[0, slot * 0.36, front - slot * 0.62]} rotation={[0.62, 0, 0]} material={shell} />
      <Flat w={w - 0.1} h={0.0025} position={[0, h * 0.52, front + 0.0006]} material={paintMat(toneColor(color, -0.2), 0.5)} />
      <Flat w={0.03} h={0.008} position={[w / 2 - 0.09, h * 0.42, front + 0.0008]} material={ledMat('#8fd8ea')} />
      {/* 윗면 흡입구 */}
      {[-0.22, 0, 0.22].map((k) => (
        <RBox key={k} args={[w - 0.1, 0.003, 0.014]} radius={0.001} position={[0, h + 0.0005, k * d]} material={gapMat()} castShadow={false} />
      ))}
    </>
  );
}

/** 신발장: 바닥에서 띄운 몸통 + 문짝 + 원목 상판 선반 */
export function ShoeRack({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.shoeRack.color;
  const lift = Math.min(0.13, h * 0.14);
  const topT = 0.024;
  const bodyH = h - lift - topT;
  const n = shoeRackDoors(w * 100);
  const doorH = bodyH - REVEAL * 2;

  return (
    <>
      {/* 뒤로 물러난 받침: 앞에서는 떠 보이고 아래에 신발을 넣을 수 있음 */}
      <RBox args={[w - 0.08, lift + 0.004, d * 0.4]} radius={0.004} position={[0, lift / 2 + 0.002, -d * 0.26]} material={paintMat(toneColor(color, -0.45), 0.8)} />
      <RBox args={[w - 0.006, bodyH, d - 0.034]} radius={0.005} position={[0, lift + bodyH / 2, -0.017]} material={boardMat(color, true)} />
      {/* 두 짝씩 마주 보는 손잡이 */}
      <Fronts overlay w={w - 0.012} h={doorH} cols={n} y={lift + REVEAL + doorH / 2} z={d / 2 - 0.012} material={boardMat(color, true)}>
        {(c) => <BarPull upright len={0.16} position={[gripSide(c.col, n) * (c.w / 2 - 0.032), bodyH * 0.12]} reach={0.021} material={metalMat('#8d9299')} />}
      </Fronts>
      <RBox args={[w, topT, d]} radius={0.0095} position={[0, h - topT / 2, 0]} material={woodMat(FURNITURE_CATALOG.shoeRack.accent)} />
      {/* 상판 위: 열쇠 접시와 작은 화병 */}
      <Turned profile={[[0, 0], [0.05, 0], [0.075, 0.014], [0.072, 0.017], [0.046, 0.006], [0, 0.006]]} position={[-w * 0.26, h, 0.02]} material={ceramicMat('#c9d2d6')} />
      <Vase body={[[0.03, 0], [0.042, 0.05], [0.036, 0.1], [0.0175, 0.133], [0.02, 0.155]]} position={[w * 0.3, h, -0.02]} material={ceramicMat('#b98b5e')} />
    </>
  );
}

/** 벽에 기댄 슬림 전신거울: 받침 다리 없이 두께(d) 안에서 살짝 기울임 */
export function LeaningMirror({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.mirror.color;
  const frame = boardMat(color, true);
  const [bar, thick] = [0.022, 0.024];
  const lean = Math.asin(Math.max(0.004, d - 0.032) / h);
  const len = h / Math.cos(lean) - 0.006;
  return (
    <group position={[0, 0.003, d / 2 - 0.014]} rotation={[-lean, 0, 0]}>
      {[-1, 1].map((s) => (
        <RBox key={s} args={[bar, len, thick]} radius={0.005} position={[s * (w / 2 - bar / 2), len / 2, 0]} material={frame} />
      ))}
      {[bar / 2, len - bar / 2].map((y) => (
        <RBox key={y} args={[w - bar * 2 + 0.004, bar, thick - 0.002]} radius={0.004} position={[0, y, 0]} material={boardMat(color)} />
      ))}
      <RBox args={[w - bar * 2 + 0.008, len - bar * 2 + 0.008, 0.008]} radius={0.002} position={[0, len / 2, -0.005]} material={paintMat('#6b5b49', 0.85)} />
      <Slab upright size={[w - bar * 2 + 0.004, len - bar * 2 + 0.004, 0.004]} corner={0.002} position={[0, len / 2, 0.002]} material={mirrorMat()} castShadow={false} />
    </group>
  );
}
