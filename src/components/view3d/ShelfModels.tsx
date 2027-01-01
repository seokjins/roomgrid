import { useMemo } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { bookshelfColumns, tvWidth } from '../../lib/furnitureSize';
import type { PieceProps } from './CatalogModels';
import { bindBooks, stockShelves, type Ornament } from './bookSet';
import { BOARD, BarHandle, EdgePull, Recess, SEAM, boards, divide, even, flat, fluted, length, middle, toeKick, type Board, type Box, type Span } from './cabinetry';
import { M } from './coords';
import { CORNERS } from './joinery';
import { Leg, Part } from './legs';
import { bookMat, boucleMat, cabinetMat, ceramicMat, gapMat, ledMat, metalMat, panelMat, plasticMat, pullMat } from './materials';
import { RBox, type V3 } from './parts';
import { Cyl, Dot, Flat, Hoop, Mug, Rod, Slab, Turned, Vase, roundedRect } from './pieces';
import { between, clamp01, ease, lerp } from './skin';
import { join, loft, oval } from './sweep';

/**
 * 속이 트인 선반 가구: TV 거실장 · 렌지대 · 책장.
 * 2cm 판재(옆판 · 선반 · 뒤판)로 실제처럼 속을 비워 짜고, 칸 안쪽에는 구석으로 갈수록 짙어지는 그늘을 적어 둔다.
 * 색을 바꾸면 몸통과 문만 바뀌고 안에 놓인 책·가전·바구니는 그대로다.
 */

/* ---------- 칸에 놓는 소품 ---------- */

/** 굵은 줄을 감아 올린 수납 바구니. 위가 살짝 벌어지고 속이 비어 보임. 원점 = 바닥 가운데 */
function Basket({ size: [w, h, d], at, color }: { size: V3; at: V3; color: string }) {
  return (
    <group position={at}>
      <Part
        id={`basket|${w}|${h}|${d}`}
        make={() => {
          const coils = Math.max(5, Math.round(h / 0.02));
          const ring = (y: number, inset: number) => roundedRect(w - inset * 2, d - inset * 2, Math.min(w, d) * 0.22 - inset, 3).map(([x, z]): V3 => [x, y, z]);
          const wall = Array.from({ length: coils + 1 }, (_, i) => ring((h * i) / coils, lerp(0.014, 0.002, i / coils) + (i % 2 ? 0 : 0.0022)));
          const outer = loft([...wall, ring(h, 0.009)], { crease: 0.3, open: 'end', shade: ([, y]) => 0.5 * (1 - ease(0, h * 0.3, y)) });
          const inner = loft([ring(h, 0.009), ring(h * 0.7, 0.012), ring(h * 0.3, 0.016)], { crease: 0.3, open: 'start', shade: ([, y]) => lerp(0.9, 0.4, ease(h * 0.3, h, y)) });
          return join([outer, inner]);
        }}
        material={boucleMat(color)}
      />
      {/* 앞쪽의 손잡이 구멍 */}
      <Slab upright size={[Math.min(0.062, w * 0.28), 0.016, 0.003]} corner={0.0078} position={[0, h * 0.77, d / 2 - 0.0026]} material={gapMat()} />
    </group>
  );
}

const CLAY = ['#e9e4dc', '#b98a6c', '#93a28a', '#ddd0bb'];
const VASES: [number, number][][] = [
  [[0.026, 0], [0.043, 0.045], [0.034, 0.092], [0.015, 0.124], [0.019, 0.146]],
  [[0.03, 0], [0.05, 0.04], [0.049, 0.075], [0.03, 0.108], [0.033, 0.118]],
  [[0.024, 0], [0.03, 0.06], [0.036, 0.12], [0.027, 0.165], [0.03, 0.178]],
];

/** 책 옆의 작은 도자기와 바구니. depth = 선반의 깊이 */
function Display({ kind, at, room, tall, tone, depth }: Ornament & { depth: number }) {
  const clay = ceramicMat(CLAY[tone % CLAY.length]);
  if (kind === 'basket') return <Basket size={[Math.min(0.3, room - 0.01), Math.min(0.2, tall * 0.62), Math.min(0.24, depth * 0.84)]} at={at} color={['#c8ab7e', '#b9ab95'][tone % 2]} />;
  if (kind === 'vase') {
    const body = VASES[tone % VASES.length];
    const k = Math.min(1, (tall * 0.74) / body[body.length - 1][1], (room / 2 - 0.004) / 0.05);
    return <Vase body={body.map(([r, y]) => [r * k, y * k])} position={at} material={clay} />;
  }
  if (kind === 'bowl') return <Turned seg={18} profile={[[0, 0], [0.018, 0], [0.02, 0.005], [0.038, 0.022], [0.045, 0.043], [0.0425, 0.043], [0.035, 0.024], [0.016, 0.0085], [0, 0.007]]} position={at} material={clay} />;
  // 받침 위에 세운 고리 모양 오브제
  const r = Math.min(0.044, room * 0.3, tall * 0.26);
  return (
    <group position={at}>
      <RBox args={[r * 1.5, 0.016, 0.042]} radius={0.003} position={[0, 0.008, 0]} material={clay} />
      <Hoop r={r} tube={0.0105} seg={20} round={8} position={[0, r + 0.022, 0]} rotation={[0, 0.35, 0]} material={clay} />
    </group>
  );
}

/* ---------- 책장 ---------- */

/** 옆판 · 선반 · 뒤판으로 짠 책장. 칸마다 책 10여 권과 도자기·바구니 하나 */
export function Bookshelf({ w, d, h, tint, seed }: PieceProps & { seed: string }) {
  const t = BOARD;
  const [hw, back, front] = [w / 2, -d / 2, d / 2];
  const [base, top] = [0.06, h - 0.022];
  const lip = front - 0.004;
  const gaps = Math.max(3, Math.round((h - 0.085) / 0.34));
  const gap = (top - base) / gaps;
  // 넓은 책장은 약 70cm마다 세로 칸막이
  const cols = bookshelfColumns(w * 100);
  const wide = (w - t * (cols + 1)) / cols;
  const inner: Span = [-hw + t, hw - t];
  const plan = useMemo(() => {
    const cells = Array.from({ length: gaps * cols }, (_, i) => ({ x: -hw + t + (i % cols) * (wide + t), y: base + Math.floor(i / cols) * gap + t }));
    return { cells, ...stockShelves({ seed, cells, wide, clear: gap - t, front: front - 0.022, depth: d - 0.04 }) };
  }, [seed, gaps, gap, cols, wide, hw, front, d, t]);
  const key = `${w}|${d}|${h}`;

  return (
    <>
      <Part
        id={`bookshelf|${key}`}
        make={() => {
          const bays = plan.cells.map(({ x, y }): Box => ({ x: [x, x + wide], y: [y, y + gap - t], z: [back + 0.012, lip] }));
          return boards(
            [
              { x: [-hw, -hw + t], y: [0, top], z: [back, front] },
              { x: [hw - t, hw], y: [0, top], z: [back, front] },
              { x: [-hw, hw], y: [top, h], z: [back, front], grain: 'x' },
              { x: inner, y: [base, top], z: [back + 0.004, back + 0.012] },
              ...Array.from({ length: gaps }, (_, k): Board => ({ x: inner, y: [base + k * gap, base + k * gap + t], z: [back + 0.011, lip], grain: 'x' })),
              ...Array.from({ length: cols - 1 }, (_, c): Board => {
                const x = -hw + t + (c + 1) * (wide + t) - t;
                return { x: [x, x + t], y: [base + t, top], z: [back + 0.011, lip - 0.001] };
              }),
              toeKick(inner, base, front, 0.04),
            ],
            { bays },
          );
        }}
        material={cabinetMat(tint ?? FURNITURE_CATALOG.bookshelf.color)}
      />
      <Part id={`books|${key}|${seed}`} make={() => bindBooks(plan.books)} material={bookMat()} />
      {plan.ornaments.map((o, i) => (
        <Display key={i} {...o} depth={d - 0.04} />
      ))}
    </>
  );
}

/* ---------- TV 거실장 ---------- */

/** 낮고 긴 거실장: 양옆은 세로 골이 진 템바 문, 가운데는 셋톱박스와 바구니를 넣는 오픈 칸 */
export function TvStand({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.tvStand;
  const body = cabinetMat(tint ?? color);
  const t = BOARD;
  const [hw, back] = [w / 2, -d / 2];
  const reach = 0.016;
  const face = d / 2 - reach;
  const frame = face - 0.004;
  const legH = Math.min(0.13, h * 0.29);
  const [low, high] = [legH + t, h - t];
  // 2D 심볼과 같은 세 등분
  const post = w / 6;
  const bay: Span = [-post + t / 2, post - t / 2];
  const split = high - low > 0.19 ? low + (high - low) * 0.48 : null;
  const doors = ([[-hw + t, -post - t / 2], [post + t / 2, hw - t]] as const).map((x) => divide([x[0] + SEAM, x[1] - SEAM], [low + SEAM, high - SEAM], even(length(x) > 0.55 ? 2 : 1), [1], 'lrtb'));
  const box = Math.min(0.24, length(bay) * 0.66);
  const [x, z] = [hw - 0.075, d / 2 - 0.065];
  const legs = [...CORNERS, ...(w >= 1.7 ? ([[0, -1], [0, 1]] as const) : [])];
  const tv = M(tvWidth(w * 100));
  const tvH = tv * 0.57;
  const tvZ = back + 0.07;
  // 가장 좁은 규격에서도 화면 옆의 책상 스탠드와 겹치지 않는 발의 자리
  const tvFoot = Math.min(tv * 0.34, hw - 0.208);
  const key = `${w}|${d}|${h}`;

  return (
    <>
      {legs.map(([sx, sz]) => (
        <Leg key={`${sx}${sz}`} h={legH + 0.002} r={0.0145} foot={0.008} out={[sx * 0.013, sz * 0.013]} x={sx * x} z={sz * z - 0.008} cap={0.022} dusk={0.05} material={metalMat(accent)} />
      ))}
      <Part
        id={`tvstand|${key}`}
        make={() => {
          const inner: Span = [-hw + t, hw - t];
          const bays: Box[] = (split ? [[low, split], [split + 0.016, high]] : [[low, high]]).map(([a, b]) => ({ x: bay, y: [a, b], z: [back + 0.012, frame] }));
          return join([
            boards(
              [
                { x: [-hw, hw], y: [high, h], z: [back, frame + 0.006], grain: 'x', bevel: 0.0025 },
                { x: [-hw, hw], y: [legH, low], z: [back, frame], grain: 'x' },
                { x: [-hw, -hw + t], y: [low, high], z: [back, frame] },
                { x: [hw - t, hw], y: [low, high], z: [back, frame] },
                { x: [-post - t / 2, bay[0]], y: [low, high], z: [back + 0.011, frame] },
                { x: [bay[1], post + t / 2], y: [low, high], z: [back + 0.011, frame] },
                { x: inner, y: [low, high], z: [back + 0.004, back + 0.012], grain: 'x' },
                ...(split ? [{ x: bay, y: [split, split + 0.016], z: [back + 0.011, frame - 0.02], grain: 'x' } as Board] : []),
              ],
              { bays },
            ),
            // 넓은 장은 살을 굵게
            ...doors.flat().map((p) => fluted(p, face, { pitch: between(w * 0.0175, 0.021, 0.032) })),
          ]);
        }}
        material={body}
      />
      {doors.map((list, i) => (
        <group key={i}>
          <Recess panels={list} face={face} sunk={0.0085} frame />
          {list.map((p) => (
            <EdgePull key={p.col} len={Math.min(0.14, length(p.x) * 0.4)} reach={reach} at={[middle(p.x), p.y[1], face]} material={pullMat('#b08d57')} />
          ))}
        </group>
      ))}
      {/* 오픈 칸: 위에는 얇은 셋톱박스, 아래에는 수납 바구니. 뒤판에는 전선 구멍 */}
      <group position={[0, split ? split + 0.016 : low, 0]}>
        <RBox args={[box, 0.034, box * 0.6]} radius={0.005} position={[-length(bay) * 0.08, 0.02, frame - 0.05 - box * 0.3]} material={plasticMat('#1a1d21', 0.5)} />
        <Flat w={0.02} h={0.004} position={[-length(bay) * 0.08 + box * 0.32, 0.021, frame - 0.05 + 0.0004]} material={ledMat('#8fd8ea')} />
        <Dot r={0.02} seg={16} position={[length(bay) * 0.3, 0.05, back + 0.0125]} material={gapMat()} castShadow receiveShadow />
      </group>
      {split && <Basket size={[Math.min(0.36, length(bay) * 0.78), (split - low) * 0.72, Math.min(0.26, d * 0.62)]} at={[0, low, frame - 0.03 - Math.min(0.26, d * 0.62) / 2]} color="#b9ab95" />}
      {/* TV: 두 발 + 얇은 화면 + 뒤쪽 볼록한 본체 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <RBox args={[0.018, 0.01, 0.2]} radius={0.004} position={[s * tvFoot, h + 0.005, tvZ + 0.03]} material={metalMat(accent)} />
          <RBox args={[0.016, 0.07, 0.018]} radius={0.004} position={[s * tvFoot, h + 0.04, tvZ]} material={metalMat(accent)} />
        </group>
      ))}
      <RBox args={[tv, tvH, 0.024]} radius={0.005} position={[0, h + 0.065 + tvH / 2, tvZ + 0.004]} material={metalMat(accent)} />
      <RBox args={[tv * 0.72, tvH * 0.56, 0.026]} radius={0.01} position={[0, h + 0.06 + tvH * 0.36, tvZ - 0.014]} material={plasticMat('#1a1d21', 0.5)} />
      <Flat w={tv - 0.01} h={tvH - 0.014} position={[0, h + 0.067 + tvH / 2, tvZ + 0.0165]} material={panelMat()} />
    </>
  );
}

/* ---------- 렌지대 ---------- */

/** 가전과 문 손잡이가 함께 쓰는 금속 · 어두운 플라스틱 (재질을 나눠 써서 한 번에 그림) */
const STEEL = '#bcc0c5';
const DARK = '#2b2f36';

/** 전자레인지: 어두운 유리문 + 오른쪽 조작부. 원점 = 놓이는 면의 가운데 */
function Microwave({ w, d, at }: { w: number; d: number; at: V3 }) {
  const h = 0.26;
  const door = w * 0.72;
  const side = w / 2 - (w - door) / 2 + 0.006;
  return (
    <group position={[at[0], at[1] + h / 2 + 0.008, at[2]]}>
      <RBox args={[w, h, d]} radius={0.012} material={plasticMat('#e4e6e8', 0.42)} />
      <RBox args={[door, h - 0.03, 0.014]} radius={0.005} position={[-(w - door) / 2 + 0.012, 0, d / 2 + 0.004]} material={panelMat('#14181d')} />
      <RBox args={[0.012, h - 0.09, 0.016]} radius={0.005} position={[-(w - door) / 2 + door / 2 - 0.014, 0, d / 2 + 0.024]} material={pullMat(STEEL)} />
      <Flat w={0.05} h={0.016} position={[side, h * 0.32, d / 2 + 0.0008]} material={ledMat('#8fd8ea')} />
      {[0.02, -0.055].map((y) => (
        <Cyl key={y} r={0.02} r2={0.0185} h={0.018} seg={16} position={[side, y, d / 2 + 0.008]} rotation={[Math.PI / 2, 0, 0]} material={pullMat(STEEL)} />
      ))}
      {CORNERS.map(([sx, sz]) => (
        <Cyl key={`${sx}${sz}`} r={0.012} h={0.01} seg={10} position={[sx * (w / 2 - 0.05), -h / 2 - 0.004, sz * (d / 2 - 0.05)]} material={plasticMat(DARK, 0.45)} />
      ))}
    </group>
  );
}

/** 전기밥솥: 둥글게 부푼 몸통 + 뚜껑 이음선 + 앞쪽 조작부. 원점 = 놓이는 면의 가운데 */
function RiceCooker({ at, k = 1 }: { at: V3; k?: number }) {
  return (
    <group position={at} scale={k}>
      <Part
        id="ricecooker"
        make={() => {
          const rings = [[0, 0.82], [0.008, 0.9], [0.045, 0.97], [0.09, 1], [0.138, 0.985], [0.1395, 0.955], [0.145, 0.955], [0.1465, 0.98], [0.168, 0.935], [0.187, 0.8], [0.198, 0.56], [0.2, 0.3]].map(([y, s]) => oval(0.12 * s, 0.136 * s, 20, 2.35).map(([x, z]): V3 => [x, y, z]));
          return loft(rings, { crease: 0.4, shade: ([, y]) => (y > 0.1385 && y < 0.1465 ? 0.8 : 0.5 * (1 - ease(0, 0.04, y))) });
        }}
        material={plasticMat('#ece8e0', 0.36)}
      />
      <Slab upright size={[0.092, 0.046, 0.012]} corner={0.012} position={[0, 0.094, 0.1325]} rotation={[-0.04, 0, 0]} material={panelMat('#14181d')} />
      <Flat w={0.038} h={0.012} position={[0, 0.101, 0.139]} rotation={[-0.04, 0, 0]} material={ledMat('#8fd8ea')} />
      <RBox args={[0.046, 0.013, 0.02]} radius={0.005} position={[0, 0.155, 0.128]} material={pullMat(STEEL)} />
      <Cyl r={0.019} h={0.008} seg={16} position={[0, 0.2, -0.045]} material={plasticMat(DARK, 0.45)} />
    </group>
  );
}

/** 홈카페의 커피 머신. 원점 = 놓이는 면의 가운데 */
function CoffeeMachine({ at }: { at: V3 }) {
  const dark = plasticMat(DARK, 0.45);
  return (
    <group position={at}>
      <RBox args={[0.17, 0.03, 0.26]} radius={0.008} position={[0, 0.015, 0]} material={dark} />
      <RBox args={[0.17, 0.27, 0.13]} radius={0.012} position={[0, 0.135, -0.065]} material={dark} />
      <RBox args={[0.17, 0.085, 0.25]} radius={0.014} position={[0, 0.25, -0.005]} material={pullMat(STEEL)} />
      <Rod from={[0, 0.16, 0.05]} to={[0, 0.212, 0.05]} r={0.024} seg={16} material={pullMat(STEEL)} />
      <Mug position={[0, 0.03, 0.055]} color="#d9825b" />
    </group>
  );
}

/** 여러 장 포갠 접시나 그릇 */
const STACKS: Record<'plate' | 'bowl', { profile: [number, number][]; rise: number }> = {
  plate: { profile: [[0, 0], [0.05, 0], [0.092, 0.012], [0.09, 0.0145], [0.048, 0.004], [0, 0.004]], rise: 0.007 },
  bowl: { profile: [[0, 0], [0.03, 0], [0.058, 0.04], [0.0545, 0.042], [0.028, 0.007], [0, 0.007]], rise: 0.016 },
};

/**
 * 렌지대: 아래는 여닫이 수납장, 그 위로 밥솥을 올리는 슬라이드 선반과 전자레인지 칸이 깊게 트여 있음.
 * 높은 규격은 위쪽 칸을 더 나눔
 */
export function MicrowaveRack({ w, d, h, tint }: PieceProps) {
  const t = BOARD;
  const [hw, back] = [w / 2, -d / 2];
  const reach = 0.022;
  const face = d / 2 - reach;
  const frame = face - 0.004;
  const [kick, top] = [0.055, h - t];
  const inner: Span = [-hw + t, hw - t];
  const wide = length(inner);
  const cafe = w >= 0.72;
  // 아래부터: 수납장 윗판 → 슬라이드 선반 칸 → 전자레인지 칸 → 남는 높이를 30cm 안팎으로 나눈 칸
  const counter = between(h * 0.335, 0.3, 0.5);
  const oven = counter + 0.265 + t;
  const over = oven + (cafe ? 0.33 : 0.305) + t;
  const rest = top - over;
  const more = rest < 0.1 ? 0 : Math.max(1, Math.round(rest / 0.34));
  // 선반의 윗면 높이
  const levels = [counter, oven, ...Array.from({ length: more }, (_, i) => over + (i * (rest + t)) / more)];
  const bays = levels.map((y, i): Box => ({ x: inner, y: [y, i + 1 < levels.length ? levels[i + 1] - t : top], z: [back + 0.012, frame] }));
  const doors = divide([inner[0] + SEAM, inner[1] - SEAM], [kick + SEAM, counter - t - SEAM], even(Math.max(1, Math.round(w / 0.32))), [1], 'lrtb');
  const n = doors.length;
  const tray: Span = [inner[0] + 0.014, inner[1] - 0.014];
  const deep = (back + 0.012 + frame) / 2;
  const mw = Math.min(0.46, wide - 0.05);
  // 얕은 규격에서도 손잡이가 선반 밖으로 나오지 않는 깊이와 자리
  const md = Math.min(0.33, d - 0.085);
  const mz = Math.min(deep + 0.04, frame - 0.038 - md / 2);
  const mx = cafe ? -hw + 0.28 : 0;
  const key = `${w}|${d}|${h}`;
  const steel = pullMat(STEEL);

  return (
    <>
      <Part
        id={`rack|${key}`}
        make={() =>
          boards(
            [
              { x: [-hw, -hw + t], y: [0, top], z: [back, frame] },
              { x: [hw - t, hw], y: [0, top], z: [back, frame] },
              { x: [-hw, hw], y: [top, h], z: [back, frame + 0.004], grain: 'x' },
              { x: inner, y: [kick, top], z: [back + 0.004, back + 0.012] },
              { x: inner, y: [kick - t, kick], z: [back + 0.011, frame], grain: 'x' },
              ...levels.map((y): Board => ({ x: inner, y: [y - t, y], z: [back + 0.011, frame], grain: 'x' })),
              toeKick(inner, kick - t, face),
              // 슬라이드 선반: 레일에 얹혀 앞으로 조금 나온 얇은 판과 앞턱
              { x: tray, y: [counter + 0.014, counter + 0.028], z: [back + 0.05, face + 0.008], grain: 'x' },
              { x: tray, y: [counter + 0.004, counter + 0.05], z: [face + 0.004, face + 0.02], grain: 'x', bevel: 0.002 },
              ...doors.map((p) => flat(p, face, { dusk: [0.2, 0.02] })),
            ],
            { bays },
          )
        }
        material={cabinetMat(tint ?? FURNITURE_CATALOG.microwaveRack.color)}
      />
      <Recess panels={doors} face={face} sunk={0.007} frame />
      {/* 선반 양옆의 금속 레일 */}
      <Part
        id={`rackrail|${key}`}
        make={() => boards(([[inner[0], tray[0] - 0.001], [tray[1] + 0.001, inner[1]]] as const).map((x) => ({ x, y: [counter + 0.01, counter + 0.032], z: [back + 0.05, frame - 0.004], grain: 'z', bevel: 0.001, shade: (p) => lerp(0.1, 0.6, clamp01((frame - p[2]) / 0.3)) })))}
        material={steel}
      />
      {/* 손잡이는 마주 보는 문의 안쪽 위 */}
      {doors.map(({ col, x, y }) => (
        <BarHandle key={col} upright len={Math.min(0.13, length(y) * 0.5)} reach={reach} at={[n > 1 && (col % 2 || col === n - 1) ? x[0] + 0.026 : x[1] - 0.026, y[1] - 0.03 - Math.min(0.13, length(y) * 0.5) / 2, face]} material={steel} />
      ))}
      <RiceCooker at={[cafe ? -hw + 0.24 : 0, counter + 0.028, deep + 0.03]} />
      {cafe && <Turned seg={18} profile={[[0, 0], [0.044, 0], [0.046, 0.002], [0.046, 0.12], [0.04, 0.126], [0.04, 0.142], [0, 0.142]]} position={[hw - 0.16, counter + 0.028, deep]} material={ceramicMat('#f2efe8')} />}
      <Microwave w={mw} d={md} at={[mx, oven, mz]} />
      {cafe && <CoffeeMachine at={[hw - 0.13, oven, deep - 0.01]} />}
      {/* 맨 위 칸: 접시와 그릇 */}
      {more > 0 &&
        (['plate', 'bowl'] as const).map((kind, i) => (
          <group key={kind} position={[wide * (i ? 0.26 : -0.2), levels[2], deep + 0.01]}>
            {Array.from({ length: 4 - i }, (_, k) => (
              <Turned key={k} seg={18} profile={STACKS[kind].profile} position={[0, k * STACKS[kind].rise, 0]} material={ceramicMat(i ? '#c9d2d6' : '#f2efe8')} />
            ))}
          </group>
        ))}
      {more > 1 && <Basket size={[wide * 0.62, Math.min(0.18, (rest / more) * 0.55), d * 0.55]} at={[0, levels[3], deep]} color="#c8ab7e" />}
    </>
  );
}
