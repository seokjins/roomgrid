import { useEffect, useMemo } from 'react';
import { Color, DoubleSide, MeshStandardMaterial } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { floorLampShade, mirrorLeans } from '../../lib/furnitureSize';
import { createTexture, lampShadeTexture, seedOf } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import type { Furniture, FurnitureType, PlantStyle } from '../../types/layout';
import { useDaylight } from './daylight';
import { Beanbag } from './BeanbagModel';
import { LowMattress } from './BedModels';
import { ClothesRack } from './ClothesRack';
import { DeskLamp } from './DeskLamp';
import { Apron, CORNERS, TaperLegs } from './joinery';
import { boardMat, ceramicMat, fabricMat, gapMat, ledMat, metalMat, mirrorMat, paintMat, panelMat, plasticMat, steelMat, woodMat } from './materials';
import { LeaningMirror, MobileTv, Sink, StandAC, WallAC, Washer } from './HomeModels';
import { FlutedPartition, SlatPartition } from './Partitions';
import { RBox } from './parts';
import { Ball, CutTop, Cyl, Flat, Hoop, Mug, Rod, Slab, Turned, WIDE, roundedRect } from './pieces';
import { PLANT_REACH, Plant } from './Plant';
import { PottedPlant } from './PottedPlant';
import { LAMP_COLOR } from './lampColor';
import { LampShade } from './LampShade';
import { DiningChair, RoundStool, SquareStool } from './SeatModels';
import { Armchair, Sofa, SofaBed } from './SofaModels';
import { SoftBox } from './soft';
import { MicrowaveRack, TvStand } from './ShelfModels';
import { Drawers, ShoeRack } from './StorageModels';
import { CornerDesk, DiningTable } from './TableModels';
import { Vanity } from './VanityModel';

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
}

const clampNum = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/* ---------- 책상·작업 ---------- */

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
