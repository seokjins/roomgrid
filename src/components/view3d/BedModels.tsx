import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { mixColor } from '../../lib/colors';
import { Bedding } from './bedding';
import { ArchFrame, ArchPanel, ChannelPad, RailFrame, SplayLeg } from './frames';
import { fabricMat, gapMat, woodMat } from './materials';
import { RBox } from './parts';
import { between, ticks } from './skin';
import { partner } from './tones';

/** 침대·저상형 매트리스. 좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점, 머리맡 = -z, h = 매트리스 윗면 높이 */

interface BedProps {
  w: number;
  d: number;
  h: number;
  /** 직접 고른 색 = 이불 색. 원목 골조는 그대로 두고, 블랭킷·쿠션·헤드보드 천은 이 색에 맞춰 따라감 */
  tint?: string;
}

/** 판재 두께 */
const BOARD = 0.022;
/** 이불이 늘어질 자리를 남기고 매트리스·옆판을 안으로 들인 거리. 이불까지 더해도 가구의 가로·세로를 넘지 않음 */
const BED_IN = 0.065;
const RAIL_IN = 0.026;

/** 원목 침대: 둥글게 휜 나무 틀 헤드보드 + 얇은 옆판 + 살대 + 벌어진 다리. 침대 밑은 실제로 비어 있음 */
export function Bed({ w, d, h, tint }: BedProps) {
  const { color, tint: blue } = FURNITURE_CATALOG.bed;
  const wood = woodMat(color);
  const fabric = tint ?? (blue as string);
  // 매트리스는 14~28cm 두께를 지키고, 높이가 바뀌면 다리가 길어지고 짧아짐
  const thick = between(h * 0.48, 0.14, 0.28);
  const under = h - thick;
  const sink = Math.min(0.045, thick * 0.25);
  const railTop = under + sink;
  const railH = between(h * 0.25, 0.085, 0.13);
  const legH = railTop - railH;
  const headH = h + 0.47;
  const depth = 0.04;
  const headR = 0.17;
  const pad = 0.036;
  const face = depth - 0.012 + pad;
  const [z0, z1] = [-d / 2 + depth, d / 2 - RAIL_IN];
  const mid = (z0 + z1) / 2;
  const railW = w - RAIL_IN * 2;
  const inner = railW - BOARD * 2;
  const bed = { d: d - face - BED_IN - 0.012, z: (face + 0.012 - BED_IN) / 2 };
  const slats = ticks(z0 + 0.09, z1 - 0.08, 0.17);
  const legs = { x: railW / 2 - 0.06, z: z1 - 0.06, out: [0.022, 0.022] as const };
  return (
    <>
      {/* 헤드보드: 바닥에서 올라가 어깨를 돌아 내려오는 나무 틀 한 줄 + 그 안의 골 쿠션 */}
      <ArchFrame w={w} h={headH} r={headR} band={0.024} t={depth} position={[0, 0, -d / 2 + depth / 2]} material={wood} />
      <group position={[0, legH, -d / 2]}>
        <ArchPanel w={w - 0.044} h={headH - legH - 0.022} r={headR - 0.022} t={0.012} position={[0, 0, 0.018]} material={woodMat(color, true)} />
        <ChannelPad w={w - 0.05} h={headH - legH - 0.026} r={headR - 0.025} t={pad} hide={h - legH} position={[0, 0, 0.024]} material={fabricMat(tint ? mixColor(tint, '#d9cfbf', 0.62) : '#d9cfbf')} />
      </group>
      {/* 옆판 · 발치판: 두께 2.2cm 판재를 앞 귀만 둥글게 돌린 테두리 */}
      <RailFrame w={railW} d={z1 - z0} h={railH} band={BOARD} front={0.085} position={[0, railTop, mid]} material={wood} />
      {/* 매트리스와 옆판 사이의 어두운 틈 */}
      <RBox args={[inner - 0.002, 0.004, z1 - z0 - BOARD * 2]} radius={0.001} position={[0, under + 0.006, mid]} material={gapMat()} castShadow={false} />
      {slats.map((z) => (
        <RBox key={z} args={[inner, 0.018, 0.075]} radius={0.004} position={[0, under - 0.009, z]} material={wood} />
      ))}
      <RBox args={[BOARD, under - 0.018 - legH, z1 - z0 - BOARD * 2]} radius={0.004} position={[0, (under - 0.018 + legH) / 2, mid]} material={wood} />
      {[-1, 1].map((s) => (
        <SplayLeg key={s} h={legH + 0.01} r={0.021} out={[s * legs.out[0], legs.out[1]]} x={s * legs.x} z={legs.z} material={woodMat(color, true)} />
      ))}
      {w >= 1.35 && <SplayLeg h={legH + 0.004} r={0.018} out={[0, 0]} x={0} z={mid + d * 0.12} material={woodMat(color, true)} />}
      <group position={[0, 0, bed.z]}>
        <Bedding w={w - BED_IN * 2} d={bed.d} top={h} thick={thick} duvet={fabric} throwColor={partner(fabric, 0.3)} cushion={tint ? partner(tint, 0.2) : '#bb8a62'} board={0.012} />
      </group>
    </>
  );
}

/** 저상형 매트리스: 바닥에 낮게 깐 살판(폭 9cm 판재를 1.2cm 씩 띄움) 위의 두툼한 매트리스 */
export function LowMattress({ w, d, h, tint }: BedProps) {
  const fabric = tint ?? FURNITURE_CATALOG.mattress.color;
  const base = between(h * 0.25, 0.036, 0.075);
  const deck = Math.min(0.02, base * 0.5);
  const wood = woodMat('#b39169');
  const pitch = 0.102;
  const n = Math.round(d / pitch);
  const board = d / n - 0.012;
  const back = 0.03;
  const bed = { d: d - BED_IN - back, z: (back - BED_IN) / 2 };
  return (
    <>
      {/* 살판 밑의 받침목: 안으로 들여 바닥에서 떠 보이게 */}
      {[-1, 0, 1].map((s) => (
        <RBox key={s} args={[0.045, base - deck, d - 0.16]} radius={0.004} position={[s * (w / 2 - 0.13), (base - deck) / 2, 0]} material={woodMat('#8d7051')} />
      ))}
      {Array.from({ length: n }, (_, i) => (
        <RBox key={i} args={[w, deck, board]} radius={0.004} position={[0, base - deck / 2, -d / 2 + (d / n) * (i + 0.5)]} material={wood} />
      ))}
      <RBox args={[w - BED_IN * 2 - 0.07, 0.003, bed.d - 0.07]} radius={0.001} position={[0, base + 0.002, bed.z]} material={gapMat()} castShadow={false} />
      <group position={[0, 0, bed.z]}>
        <Bedding w={w - BED_IN * 2} d={bed.d} top={h} thick={h - base} duvet={fabric} throwColor={partner(fabric, 0.3)} cushion={partner(fabric, 0.2)} />
      </group>
    </>
  );
}
