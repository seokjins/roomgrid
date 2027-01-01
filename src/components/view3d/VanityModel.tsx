import type { Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { vanityMirror, vanityTop } from '../../lib/furnitureSize';
import type { PieceProps } from './CatalogModels';
import { Recess, RoundKnob, SEAM, boards, divide, even, flat, middle, type Board, type Span } from './cabinetry';
import { M } from './coords';
import { CORNERS } from './joinery';
import { Leg, Part, boardGeometry } from './legs';
import { bottleMat, cabinetMat, ceramicMat, glazeMat, mirrorMat, pullMat, woodMat } from './materials';
import { RBox, type V3 } from './parts';
import { Rod, Turned, roundedRect } from './pieces';
import { Skin } from './skin';
import { fillet, loft, type Pt } from './sweep';

/**
 * 화장대: 귀를 굴린 얇은 상판 아래 2~3칸 서랍, 끝이 가는 원목 다리, 가는 금속 테를 두른 아치형 거울.
 * 상판의 윗면은 앉아서 쓰는 높이(vanityTop)에 정확히 맞고, 소품은 거울 오른쪽 구석에만 작게 두어 책상 스탠드 자리를 비운다.
 */

/** 아치의 둘레를 나눈 수 */
const ARC = 18;

/** 위가 반원인 아치의 외곽 (가운데 원점, 아래 두 귀는 살짝 굴림). 안으로 inset 만큼 좁혀도 점의 수가 같음 */
function arch(w: number, h: number, inset: number): Pt[] {
  const [hw, low] = [w / 2 - inset, -h / 2 + inset];
  const centre = h / 2 - w / 2;
  const r = Math.max(0.002, 0.02 - inset);
  const foot = (s: number) => Array.from({ length: 4 }, (_, i): Pt => {
    const a = ((i / 3) * Math.PI) / 2;
    return [s * (hw - r + Math.sin(a) * r), low + r - Math.cos(a) * r];
  });
  const top = Array.from({ length: ARC + 1 }, (_, i): Pt => [Math.cos((i / ARC) * Math.PI) * hw, centre + Math.sin((i / ARC) * Math.PI) * hw]);
  return [...foot(1), ...top, ...foot(-1).reverse()];
}

/** 가는 금속 테의 폭 · 테 안으로 들어간 거울면의 깊이 */
const RIM = 0.0075;
const SINK = 0.004;

/** 아치형 거울. 원점 = 거울 가운데, 앞 = +z */
function ArchMirror({ w, h, at, thick = 0.018 }: { w: number; h: number; at: V3; thick?: number }) {
  const key = `${w}|${h}|${thick}`;
  const front = thick / 2;
  return (
    <group position={at}>
      <Part
        id={`archrim|${key}`}
        make={() => {
          const ring = (inset: number, z: number) => arch(w, h, inset).map(([x, y]): V3 => [x, y, z]);
          return loft([ring(0, -front), ring(0, front - 0.0012), ring(0.0012, front), ring(RIM - 0.0012, front), ring(RIM, front - 0.0012), ring(RIM, front - SINK - 0.0005)], { open: 'end', crease: 0.8, round: false, shade: ([, , z]) => (z < front - SINK + 0.001 && z > 0 ? 0.5 : 0) });
        }}
        material={pullMat(FURNITURE_CATALOG.vanity.accent)}
      />
      {/* 거울면의 무늬(옅은 방의 비침)는 가운데를 기준으로 미터 단위 */}
      <Part
        id={`archglass|${key}`}
        make={() => {
          const line = arch(w, h, RIM - 0.0006);
          return new Skin().grid(line.length, 1, (i, j) => (j ? [0, 0, front - SINK, 0, 0] : [...line[i % line.length], front - SINK, ...line[i % line.length]]), true).build();
        }}
        material={mirrorMat(0.92, 0.08)}
      />
    </group>
  );
}

/** 상판 오른쪽 뒤 구석의 작은 유리 디퓨저와 향수병, 크림통. 원점 = 구석 */
function Toiletries({ at, wood }: { at: V3; wood: Material }) {
  const gold = pullMat('#c9a36a');
  return (
    <group position={at}>
      <group position={[-0.042, 0, 0.044]}>
        <Part
          id="diffuser"
          make={() => {
            const ring = (y: number, r: number, k: number) => fillet([[-r, -r], [r, -r], [r, r], [-r, r]], r * k, 2).map(([x, z]): V3 => [x, y, z]);
            return loft([ring(0, 0.02, 0.35), ring(0.003, 0.0225, 0.35), ring(0.045, 0.0225, 0.35), ring(0.053, 0.017, 0.5), ring(0.056, 0.0085, 1), ring(0.066, 0.0085, 1)], { crease: 0.6, open: 'end' });
          }}
          material={bottleMat()}
        />
        {/* 안에 담긴 향유와 갈대 스틱 */}
        <RBox args={[0.039, 0.024, 0.039]} radius={0.005} position={[0, 0.0155, 0]} material={glazeMat('#d9a08a')} />
        {[[-0.019, -0.008], [0.004, -0.016], [0.02, 0.006], [-0.006, 0.014]].map(([x, z], i) => (
          <Rod key={i} from={[-x * 0.3, 0.012, -z * 0.3]} to={[x, 0.15 - i * 0.006, z]} r={0.0013} seg={5} material={wood} />
        ))}
      </group>
      <group position={[-0.036, 0, 0.098]}>
        <RBox args={[0.032, 0.044, 0.02]} radius={0.004} position={[0, 0.022, 0]} material={glazeMat('#d9a08a')} />
        <Rod from={[0, 0.044, 0]} to={[0, 0.058, 0]} r={0.0068} seg={12} material={gold} />
      </group>
      <Turned seg={16} profile={[[0, 0], [0.0165, 0], [0.0175, 0.0015], [0.0175, 0.016], [0.0182, 0.017], [0.0182, 0.026], [0.017, 0.0272], [0, 0.0272]]} position={[-0.072, 0, 0.084]} material={ceramicMat('#f2efe8')} />
    </group>
  );
}

export function Vanity({ w, d, h, tint }: PieceProps) {
  const body = cabinetMat(tint ?? FURNITURE_CATALOG.vanity.color);
  // 다리와 디퓨저의 갈대 스틱
  const oak = woodMat('#b98f63', true);
  const [hw, back] = [w / 2, -d / 2];
  const reach = 0.02;
  const face = d / 2 - reach;
  const frame = face - 0.004;
  const table = M(vanityTop(h * 100));
  const high = table - 0.02;
  const low = high - 0.125;
  const t = 0.016;
  const side = hw - 0.006;
  const inner: Span = [-side + t, side - t];
  const fronts = divide([inner[0] + SEAM, inner[1] - SEAM], [low + t + SEAM, high - SEAM], even(w >= 0.85 ? 3 : 2), [1], 'lrtb');
  const mirrorW = M(vanityMirror(w * 100, h * 100));
  const mirrorH = h - table - 0.004;
  const mz = back + 0.04;
  const key = `${w}|${d}|${h}`;

  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <Leg key={`${sx}${sz}`} h={low + 0.002} r={0.0175} foot={0.0095} out={[sx * 0.012, sz * 0.01]} x={sx * (hw - 0.05)} z={sz * (d / 2 - 0.05) - 0.008} dusk={0.07} material={oak} />
      ))}
      <Part
        id={`vanity|${key}`}
        make={() =>
          boards([
            { x: [-side, -side + t], y: [low, high], z: [back + 0.006, frame] },
            { x: [side - t, side], y: [low, high], z: [back + 0.006, frame] },
            { x: inner, y: [low, low + t], z: [back + 0.006, frame], grain: 'x' },
            { x: inner, y: [low, high], z: [back + 0.008, back + 0.016], grain: 'x', plain: true },
            ...fronts.map((p): Board => flat(p, face, { grain: 'x', dusk: [0.36, 0.03] })),
          ])
        }
        material={body}
      />
      <Part id={`vanitytop|${key}`} make={() => boardGeometry(fillet([[-hw, back], [hw, back], [hw, d / 2 - 0.003], [-hw, d / 2 - 0.003]], 0.026, 4), 0.02, { grain: 'z' })} position={[0, table - 0.01, 0]} material={body} />
      <Recess panels={fronts} face={face} sunk={0.007} frame />
      {fronts.map((p) => (
        <RoundKnob key={p.col} at={[middle(p.x), middle(p.y), face]} r={0.0125} reach={reach} material={pullMat(FURNITURE_CATALOG.vanity.accent)} />
      ))}
      {/* 거울은 얇은 금속판에 끼워 세움 */}
      <Part
        id={`mirrorbase|${mirrorW}`}
        make={() => {
          const ring = (y: number, k: number) => roundedRect(mirrorW * 0.44 - k, 0.058 - k, 0.029, 5).map(([x, z]): V3 => [x, y, z]);
          return loft([ring(0, 0), ring(0.0048, 0), ring(0.006, 0.0024)], { crease: 0.8, round: false });
        }}
        position={[0, table, mz]}
        material={pullMat(FURNITURE_CATALOG.vanity.accent)}
      />
      <ArchMirror w={mirrorW} h={mirrorH} at={[0, table + 0.004 + mirrorH / 2, mz]} />
      <Toiletries at={[hw, table, back]} wood={oak} />
    </>
  );
}
