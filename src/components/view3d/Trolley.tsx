import type { BufferGeometry } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { seedOf } from '../../lib/textures';
import { bindBooks } from './bookSet';
import type { PieceProps } from './CatalogModels';
import { BentTube, Part } from './legs';
import { bookMat, fabricMat, paintMat, plasticMat, satinMat } from './materials';
import { Caster } from './OfficeChair';
import type { V3 } from './parts';
import { RBox } from './parts';
import { Cyl, Mug, roundedRect } from './pieces';
import { PLANT_HEIGHT, PLANT_REACH, Plant } from './Plant';
import { ease } from './skin';
import { loft } from './sweep';

/** 골조 파이프의 반지름 · 손잡이 고무의 반지름 · 바구니 벽의 높이 (m) */
const PIPE = 0.0088;
const GRIP = 0.0118;
const RIM = 0.064;

/** 철판 한 장을 눌러 만든 바구니: 둥근 귀, 바닥으로 굽어 내려간 벽, 바깥으로 말린 입구. 원점 = 바닥의 밑면 가운데 */
function trayGeometry(w: number, d: number): BufferGeometry {
  const ring = (inset: number, y: number) => roundedRect(w - inset * 2, d - inset * 2, Math.max(0.006, 0.03 - inset), 4).map(([x, z]): V3 => [x, y, z]);
  const rings = [
    ring(0.016, 0), ring(0.008, 0.0012), ring(0.0036, 0.006), ring(0.0026, 0.014),
    // 벽 가운데를 따라 도는 눌림 자국
    ring(0.0026, RIM * 0.46), ring(0.0044, RIM * 0.5), ring(0.0026, RIM * 0.54),
    ring(0.0026, RIM - 0.006), ring(0.0008, RIM - 0.0044), ring(0, RIM - 0.0022), ring(0.0012, RIM), ring(0.0034, RIM), ring(0.0046, RIM - 0.0022),
    ring(0.0046, 0.016), ring(0.0066, 0.0075), ring(0.016, 0.0036),
  ];
  const inside = new Set(rings.slice(-3).flat());
  return loft(rings, {
    crease: 0.6,
    round: false,
    shade: (p) => (inside.has(p) ? 0.5 : p[1] < 0.003 && Math.abs(p[0]) + Math.abs(p[2]) > 0.01 ? 0.45 : p[1] < 0.02 ? 0.16 * (1 - ease(0, 0.02, p[1])) : 0),
  });
}

/** 3단 트롤리: 위로 이어져 손잡이가 되는 파이프 틀, 눌러 만든 철제 바구니 세 개, 두 바퀴 캐스터 */
export function Trolley({ w, d, h, tint }: PieceProps) {
  const shell = satinMat(tint ?? FURNITURE_CATALOG.trolley.color);
  const dark = plasticMat(FURNITURE_CATALOG.trolley.accent, 0.5);
  // 바퀴와 손잡이까지 규격 안에 듦
  const px = w / 2 - 0.0155;
  const pz = d / 2 - 0.0198;
  const top = h - GRIP;
  const levels = [0.1, (0.1 + h - 0.16) / 2, h - 0.16];
  const [tw, td] = [(px - PIPE) * 2 + 0.003, d - 0.004];
  const room = levels[1] - levels[0] - 0.022;
  const floor = 0.0045;
  const book = Math.min(0.2, room);
  const box = Math.min(0.13, room);
  const deep = Math.min(0.15, td - 0.05);
  const books = [0.026, 0.019, 0.031, 0.022].map((t, i) => ({ art: [3, 0, 5, 2][i], t, h: book * [1, 0.9, 0.95, 0.84][i], d: deep * [1, 0.96, 1, 0.94][i], lean: 0 }));
  let x = -tw / 2 + 0.02;
  const shelf = books.map((b) => {
    x += b.t + 0.001;
    return { ...b, at: [x - b.t / 2, 0, deep / 2] as V3 };
  });
  const rest = tw / 2 - 0.016 - x - 0.012;
  const plant = Math.min((h - levels[2] - floor - 0.002) / PLANT_HEIGHT, (w * 0.25) / PLANT_REACH, (td / 2) / PLANT_REACH);

  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <BentTube path={[[s * px, 0.054, -pz], [s * px, top, -pz], [s * px, top, pz], [s * px, 0.054, pz]]} bend={0.038} r={PIPE} material={shell} />
          {[-1, 1].map((z) => (
            <Caster key={z} x={s * px} z={z * pz} turn={z > 0 ? 0 : Math.PI} />
          ))}
        </group>
      ))}
      {/* 미는 쪽 손잡이를 감싼 고무 */}
      <Cyl r={GRIP} h={Math.max(0.06, (pz - 0.05) * 2)} seg={16} position={[-px, top, 0]} rotation={[Math.PI / 2, 0, 0]} material={dark} />
      {levels.map((y) => (
        <group key={y} position={[0, y, 0]}>
          <Part id={`tray|${tw}|${td}`} make={() => trayGeometry(tw, td)} material={shell} />
        </group>
      ))}
      {/* 1단: 작은 화분과 머그 · 2단: 책과 수납 상자 · 3단: 큰 수납 상자 */}
      <group position={[-w * 0.19, levels[2] + floor, 0]}>
        <Plant seed={seedOf('trolley')} scale={plant} potColor="#c17f61" />
      </group>
      <Mug position={[w * 0.2, levels[2] + floor, d * 0.08]} />
      <group position={[0, levels[1] + floor, 0]}>
        <Part id={`trolleybooks|${book}|${deep}|${tw}`} make={() => bindBooks(shelf)} material={bookMat()} />
        {rest > 0.06 && <Bin w={rest} h={box} d={deep} x={tw / 2 - 0.016 - rest / 2} />}
      </group>
      <group position={[0, levels[0] + floor, 0]}>
        <Bin w={tw - 0.05} h={Math.min(0.17, room)} d={td - 0.05} x={0} />
      </group>
    </>
  );
}

/** 뚜껑을 덮은 천 수납 상자 + 가죽 손잡이 */
function Bin({ w, h, d, x }: { w: number; h: number; d: number; x: number }) {
  const cloth = fabricMat('#b9ab95');
  const lid = Math.min(0.034, h * 0.28);
  return (
    <group position={[x, 0, 0]}>
      <RBox args={[w - 0.008, h - 0.004, d - 0.008]} radius={0.007} position={[0, (h - 0.004) / 2, 0]} material={cloth} />
      <RBox args={[w, lid, d]} radius={0.006} position={[0, h - lid / 2, 0]} material={cloth} />
      <RBox args={[Math.min(0.06, w * 0.4), 0.018, 0.003]} radius={0.001} position={[0, h - lid - 0.022, d / 2 - 0.003]} material={paintMat('#7d6246', 0.45)} />
    </group>
  );
}
