import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { sinkDoors, sinkLayout } from '../../lib/furnitureSize';
import { BOARD, Recess, behind, boards, divide, even, flat, gable, share, toeKick, type Panel, type Span } from './cabinetry';
import { spun } from './casing';
import type { PieceProps } from './CatalogModels';
import { M } from './coords';
import { BentTube, Part, boardGeometry } from './legs';
import { cabinetMat, faucetMat, gapMat, glossMat, ledMat, metalMat, paintMat, pullMat } from './materials';
import type { V3 } from './parts';
import { Dot, Rod, Slab, WIDE, roundedRect } from './pieces';
import { Skin, ease, lerp } from './skin';
import { loft, type Pt } from './sweep';

/**
 * 싱크대: 3mm 틈을 둔 하부장 + 안으로 들어간 걸레받이 + 인조대리석 상판 + 오목하게 파인 스테인리스 볼 + 거위목 수전 + 2구 인덕션.
 * 상판의 배치(쿡탑 · 볼 · 수전 자리)는 2D 도면과 같은 sinkLayout 을 따른다.
 */

/** 상판 두께 · 걸레받이 높이 · 상판과 문 사이의 손끼움 홈 · 볼의 깊이 */
const TOP = 0.03;
const KICK = 0.1;
const CHANNEL = 0.026;
const DEEP = 0.19;

/** 볼을 이루는 네모 고리: 가장자리에서 안으로 들어간 폭 · 높이 · 그늘. 얇은 테 → 둥글게 꺾인 벽 → 완만하게 오목한 바닥 */
const BASIN = [
  [-0.0125, 0.0002, 0.3],
  [-0.0118, 0.0018, 0],
  [-0.002, 0.0018, 0],
  [0.0008, 0.0004, 0.06],
  [0.002, -0.004, 0.16],
  [0.006, -0.05, 0.3],
  [0.0105, -0.13, 0.46],
  [0.015, 0.024 - DEEP, 0.52],
  [0.024, 0.009 - DEEP, 0.48],
  [0.04, 0.002 - DEEP, 0.38],
  [0.07, -DEEP, 0.28],
] as const;
/** 배수구의 반지름 · 그 둘레로 바닥이 더 내려간 깊이 */
const DRAIN = 0.047;
const FALL = 0.006;

/** 실제로 파인 사각 볼. 바닥은 배수구 쪽으로 물이 흐르게 기욺. 원점 = 상판 윗면의 볼 가운데 */
function basin(w: number, d: number) {
  const loops = BASIN.map(([inset, y, dim]) => roundedRect(w - inset * 2, d - inset * 2, Math.max(0.012, 0.05 - inset), 4).map(([x, z]) => [x, y, z, dim] as const));
  const ring = loops[loops.length - 1].map(([x, , z]) => {
    const k = DRAIN / Math.hypot(x, z);
    return [x * k, -DEEP - FALL, z * k, 0.4] as const;
  });
  const all = [...loops, ring];
  const n = ring.length;
  return new Skin()
    .grid(
      n,
      all.length - 1,
      (i, j) => {
        const [x, y, z, dim] = all[j][i % n];
        // 결: 벽은 아래로, 바닥은 앞뒤로 흐름. 가까이 들여다보는 자리라 다른 쇠보다 세 배 촘촘하게
        return [x, y, z, x * 3, j > 3 && j < 8 ? y : z, dim];
      },
    )
    .build(0.5, false);
}

interface Burner {
  x: number;
  z: number;
  r: number;
}

/** 화구 자리 (m). 2D 심볼이 화구를 하나만 그리는 좁은 쿡탑에는 같은 유리 안에 크고 작은 화구를 앞뒤로 둠 */
function burnerSpots({ cook, burners }: ReturnType<typeof sinkLayout>): Burner[] {
  if (burners.length > 1) return burners.map((b) => ({ x: M(b.x), z: M(b.y), r: M(b.r) }));
  const room = cook.h - 4.4;
  const k = Math.min(1, (room - 3) / 28.4);
  const [big, small] = [7.7 * k, 6.5 * k];
  const gap = (room - (big + small) * 2) / 3;
  const x = M(cook.x + cook.w / 2);
  return [
    { x, z: M(cook.y + gap + small), r: M(small) },
    { x, z: M(cook.y + gap * 2 + small * 2 + big), r: M(big) },
  ];
}

/** 유리 위의 가는 인쇄선: 화구마다 겹친 원 둘과 가운데 십자, 앞쪽의 터치 조절선 */
function printed(list: readonly Burner[], front: number) {
  const skin = new Skin();
  const ring = ({ x, z }: Burner, r: number, t: number) =>
    skin.grid(WIDE, 1, (i, j) => {
      const a = (i / WIDE) * Math.PI * 2;
      const k = j ? r : r - t;
      return [x + Math.cos(a) * k, 0, z + Math.sin(a) * k, i, j];
    }, true);
  const bar = (x: number, z: number, w: number, d: number) => skin.grid(1, 1, (i, j) => [x + (i - 0.5) * w, 0, z + (j - 0.5) * d, i, j]);
  for (const b of list) {
    ring(b, b.r, 0.0016);
    ring(b, b.r * 0.6, 0.001);
    bar(b.x, b.z, 0.016, 0.001);
    bar(b.x, b.z, 0.001, 0.016);
  }
  const [from, to] = [Math.min(...list.map((b) => b.x)), Math.max(...list.map((b) => b.x))];
  for (const x of from === to ? [from] : [from, to]) {
    bar(x, front, 0.1, 0.0012);
    for (const k of [-2, -1, 0, 1, 2]) bar(x + k * 0.022, front, 0.0012, 0.007);
  }
  return skin.build();
}

export function Sink({ w, d, h, tint }: PieceProps) {
  const body = cabinetMat(tint ?? FURNITURE_CATALOG.sink.color);
  const layout = sinkLayout(w * 100, d * 100);
  const { cook, bowl, faucet } = layout;
  const [hw, back] = [w / 2, -d / 2];
  const face = d / 2 - 0.016;
  const front = behind(face);
  const under = h - TOP;
  const lip = under - CHANNEL;
  const inner: Span = [-hw + BOARD, hw - BOARD];
  // 쿡탑 아래 맨 왼쪽 칸은 서랍 셋, 나머지는 문. 좁은 싱크대(두 칸)는 모두 문
  const cols = share([-hw, hw], even(sinkDoors(w * 100)));
  const chest = cols.length > 2;
  const drawers = chest ? divide(cols[0], [KICK, lip], [1], [1, 1.25, 1.7], 'r') : [];
  const doors = divide([cols[chest ? 1 : 0][0], hw], [KICK, lip], even(cols.length - (chest ? 1 : 0)), [1], chest ? 'l' : '');
  const whole = (x: Span, col: number): Panel => ({ col, row: 0, x, y: [KICK, lip], tight: '' });
  const key = `${w}|${d}|${h}`;

  const [bw, bd] = [M(bowl.w), M(bowl.h)];
  const [bx, bz] = [M(bowl.x + bowl.w / 2), M(bowl.y + bowl.h / 2)];
  const [fx, fz] = [M(faucet.x), M(faucet.y)];
  const arch = h + 0.27;
  const reach = Math.min(0.17, bz - fz + 0.01);
  const tap = faucetMat();
  const spots = burnerSpots(layout);
  const [cx, cz, cw, cd] = [M(cook.x + cook.w / 2), M(cook.y + cook.h / 2), M(cook.w), M(cook.h)];
  const glass = h + 0.0062;
  const touch = cz + cd / 2 - 0.021;

  return (
    <>
      <Part
        id={`sink|${key}`}
        make={() =>
          boards([
            gable([-hw, -hw + BOARD], [0, under], back, front, KICK),
            gable([hw - BOARD, hw], [0, under], back, front, KICK),
            { x: inner, y: [KICK, KICK + BOARD], z: [back + 0.012, front], grain: 'x' },
            { x: inner, y: [0, under], z: [back + 0.004, back + 0.012], plain: true },
            toeKick(inner, KICK, face),
            ...drawers.map((p) => flat(p, face, { grain: 'x' })),
            ...doors.map((p) => flat(p, face)),
          ])
        }
        material={body}
      />
      <Recess panels={doors} face={face} />
      {chest && (
        <>
          <Recess panels={drawers} face={face} />
          <Recess panels={[whole(cols[0], 0), whole(cols[1], 1)]} face={face} />
        </>
      )}
      {/* 상판 밑의 손끼움 홈: 안으로 꺾여 들어간 알루미늄 찬넬 */}
      <Part
        id={`sink-channel|${key}`}
        make={() => {
          const line = [[lip + 0.0012, face - 0.001], [lip + 0.0012, face - 0.028], [under, face - 0.028], [under, face - 0.036], [lip - 0.006, face - 0.036], [lip - 0.006, face - 0.001]];
          return loft([0.0006 - hw, hw - 0.0006].map((x) => line.map(([y, z]): V3 => [x, y, z])), { metal: true, crease: 0.9, round: false, shade: ([, y, z]) => (z > face - 0.01 ? 0.1 : lerp(0.55, 0.9, ease(lip, under, y))) });
        }}
        material={pullMat('#aeb3b9')}
      />

      {/* 상판: 볼 자리는 실제로 뚫림 */}
      <Part id={`sink-top|${key}`} make={() => boardGeometry(roundedRect(w, d, 0.005, 2), TOP, { hole: roundedRect(bw, bd, 0.05, 4).map(([x, z]): Pt => [x + bx, z + bz]), bevel: 0.003 })} position={[0, h - TOP / 2, 0]} material={paintMat(FURNITURE_CATALOG.sink.accent, 0.34)} />
      <Part id={`basin|${bw}|${bd}`} make={() => basin(bw, bd)} position={[bx, h, bz]} material={metalMat('#cfd3d7')} />
      {/* 배수구: 테 → 거름망 → 가운데 꼭지 */}
      <group position={[bx, h - DEEP - FALL, bz]}>
        <Part id="drain" make={() => spun([[DRAIN, 0.0002, 0.5], [DRAIN - 0.002, 0.0022], [0.04, 0.0016, 0.1], [0.037, -0.003, 0.6], [0.036, -0.008, 0.72], [0.012, -0.007, 0.5], [0.0105, -0.001, 0.2], [0.009, 0.0008], [0, 0.0012]], 20)} material={tap} />
        {Array.from({ length: 12 }, (_, i) => (
          <Dot key={i} r={0.0032} seg={8} position={[Math.cos((i * Math.PI) / 6) * (i % 2 ? 0.0285 : 0.0205), -0.0068, Math.sin((i * Math.PI) / 6) * (i % 2 ? 0.0285 : 0.0205)]} rotation={[-Math.PI / 2, 0, 0]} material={gapMat()} castShadow receiveShadow />
        ))}
      </group>

      {/* 거위목 수전: 받침 → 곧은 기둥 → 둥글게 휘어 볼로 내려오는 관 → 헤드, 옆에는 가는 레버 */}
      <Part id="tap-foot" make={() => spun([[0.0265, 0, 0.4], [0.0265, 0.005], [0.0245, 0.007], [0.0175, 0.008, 0.2], [0.0168, 0.011], [0.0168, 0.084], [0.0155, 0.0865], [0.0118, 0.087, 0.2]], 20)} position={[fx, h, fz]} material={tap} />
      <BentTube path={[[fx, h + 0.08, fz], [fx, arch, fz], [fx, arch, fz + reach], [fx, arch - 0.085, fz + reach]]} bend={reach / 2 - 0.001} r={0.0112} seg={9} round={14} material={tap} />
      <Part id="tap-head" make={() => spun([[0, -0.052, 0.8], [0.0125, -0.052, 0.5], [0.0148, -0.0505], [0.0152, -0.046], [0.0138, -0.006], [0.0128, -0.0015], [0.0108, 0]], 18)} position={[fx, arch - 0.083, fz + reach]} material={tap} />
      <Rod from={[fx + 0.012, h + 0.055, fz]} to={[fx + 0.036, h + 0.055, fz]} r={0.0118} seg={16} material={tap} />
      <Rod from={[fx + 0.031, h + 0.055, fz]} to={[fx + 0.052, h + 0.125, fz + 0.006]} r={0.0046} r2={0.0036} seg={12} material={tap} />

      {/* 2구 인덕션: 가는 금속 테를 두른 검은 유리 + 화구 원 + 터치 조절선 */}
      <Slab size={[cw + 0.003, cd + 0.003, 0.004]} corner={0.0065} position={[cx, h + 0.002, cz]} material={pullMat('#aeb3b9')} />
      <Slab size={[cw, cd, 0.005]} corner={0.005} position={[cx, glass - 0.0025, cz]} material={glossMat()} />
      <Part id={`cooktop|${key}`} make={() => printed(spots, touch)} position={[0, glass + 0.0003, 0]} material={paintMat('#8f969e', 0.5)} />
      {spots.map((b, i) => (
        <Dot key={i} r={0.0022} seg={10} position={[spots[0].x === spots[1].x ? b.x + (i ? 0.066 : -0.066) : b.x + 0.066, glass + 0.0004, touch]} rotation={[-Math.PI / 2, 0, 0]} material={ledMat('#ff6a52')} />
      ))}
    </>
  );
}
