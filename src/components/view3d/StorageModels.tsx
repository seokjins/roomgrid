import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { drawerColumns, drawerRows, shoeRackDoors, wardrobeDoorCount } from '../../lib/furnitureSize';
import { BOARD, BarHandle, Recess, RoundKnob, SEAM, behind, boards, divide, even, flat, gable, length, middle, shaker, toeKick, type Board, type Box, type Panel, type Span } from './cabinetry';
import type { PieceProps } from './CatalogModels';
import { CORNERS, gripSide } from './joinery';
import { Leg, Part } from './legs';
import { cabinetMat, paintMat, pullMat, woodMat } from './materials';
import { RBox } from './parts';
import { between } from './skin';
import { join } from './sweep';

/**
 * 문과 서랍이 달린 수납장: 옷장 · 서랍장 · 협탁 · 신발장.
 * 손잡이까지 모두 가구의 규격(w × d × h) 안에 들어오고, 상판의 윗면은 정확히 h 라 책상 스탠드가 그대로 얹힌다.
 * 색을 바꾸면 몸통·문짝·서랍만 바뀌고 손잡이와 다리는 그대로다.
 */

/** 벽 쪽을 막는 얇은 뒤판. 옆판보다 살짝 안으로 */
const backing = (x: Span, y: Span, back: number): Board => ({ x, y, z: [back + 0.004, back + 0.012], plain: true });

/* ---------- 옷장 ---------- */

/** 바닥까지 내려온 옆판과 상판 사이에 슬림 셰이커 문이 본체를 덮고, 문 아래는 5cm 안으로 들어간 걸레받이 */
export function Wardrobe({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.wardrobe;
  const body = cabinetMat(tint ?? color);
  const [hw, back] = [w / 2, -d / 2];
  const reach = 0.026;
  const face = d / 2 - reach;
  const [kick, top] = [0.06, h - 0.024];
  const front = behind(face);
  const n = wardrobeDoorCount(w * 100);
  const doors = divide([-hw, hw], [kick, top - SEAM], even(n), [1], 't');
  const inner: Span = [-hw + BOARD, hw - BOARD];
  // 손잡이는 선 사람의 손 높이에: 문 높이에 비례하되 40~80cm
  const len = between(length(doors[0].y) * 0.38, 0.4, 0.8);
  const grip = between(1.06, kick + len * 0.6, top - len * 0.6);

  return (
    <>
      <Part
        id={`wardrobe|${w}|${d}|${h}`}
        make={() =>
          join([
            boards([
              gable([-hw, -hw + BOARD], [0, top], back, front, kick),
              gable([hw - BOARD, hw], [0, top], back, front, kick),
              { x: [-hw, hw], y: [top, h], z: [back, face + 0.003], grain: 'x' },
              { x: inner, y: [kick, kick + BOARD], z: [back + 0.012, front], grain: 'x' },
              backing(inner, [0, top], back),
              toeKick(inner, kick, face),
            ]),
            ...doors.map((p) => shaker(p, face)),
          ])
        }
        material={body}
      />
      <Recess panels={doors} face={face} />
      {/* 손잡이는 이웃 문과 맞닿는 쪽 울거미에 (1문은 오른쪽) */}
      {doors.map(({ col, x }) => (
        <BarHandle key={col} upright len={len} reach={reach} at={[col === n - 1 && n > 1 ? x[0] + 0.028 : x[1] - 0.028, grip, face]} material={pullMat(accent)} />
      ))}
    </>
  );
}

/* ---------- 서랍장 ---------- */

/** 옆판과 상판이 두른 틀 안에서 서랍 앞판이 4mm 튀어나온 서랍장. 아래 서랍일수록 조금씩 깊음 */
export function Drawers({ w, d, h, tint }: PieceProps) {
  const body = cabinetMat(tint ?? FURNITURE_CATALOG.drawers.color);
  const [hw, back] = [w / 2, -d / 2];
  const reach = 0.022;
  const face = d / 2 - reach;
  const frame = face - 0.004;
  const [kick, top] = [0.055, h - 0.022];
  const rows = drawerRows(h * 100);
  const inner: Span = [-hw + BOARD, hw - BOARD];
  const fronts = divide([inner[0] + SEAM, inner[1] - SEAM], [kick + SEAM, top - SEAM], even(drawerColumns(w * 100)), Array.from({ length: rows }, (_, i) => 1 + i * 0.1), 'lrtb');
  const len = between(length(fronts[0].x) * 0.3, 0.1, 0.24);

  return (
    <>
      <Part
        id={`drawers|${w}|${d}|${h}`}
        make={() =>
          boards([
            { x: [-hw, -hw + BOARD], y: [0, top], z: [back, frame] },
            { x: [hw - BOARD, hw], y: [0, top], z: [back, frame] },
            { x: [-hw, hw], y: [top, h], z: [back, frame + 0.012], grain: 'x', bevel: 0.0025 },
            { x: inner, y: [kick - BOARD, kick], z: [back + 0.012, frame], grain: 'x' },
            backing(inner, [0, top], back),
            toeKick(inner, kick - BOARD, face),
            ...fronts.map((p) => flat(p, face, { grain: 'x', dusk: p.row ? undefined : [0.34, 0.035] })),
          ])
        }
        material={body}
      />
      <Recess panels={fronts} face={face} sunk={0.007} frame />
      {fronts.map(({ col, row, x, y }) =>
        (length(x) > 0.9 ? [0.25, 0.75] : [0.5]).map((k) => <BarHandle key={`${col}${row}${k}`} len={len} reach={reach} at={[x[0] + length(x) * k, middle(y), face]} material={pullMat('#b08d57')} />),
      )}
    </>
  );
}

/* ---------- 협탁 ---------- */

/** 끝이 가는 나무 다리 위의 작은 장: 위는 손이 바로 닿는 오픈 칸, 아래는 서랍 */
export function Nightstand({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.nightstand;
  const t = 0.018;
  const [hw, back] = [w / 2, -d / 2];
  const reach = 0.021;
  const face = d / 2 - reach;
  const frame = face - 0.004;
  const legH = between(h * 0.27, 0.1, 0.17);
  const [low, high] = [legH + t, h - t];
  const inner: Span = [-hw + t, hw - t];
  // 오픈 칸을 낼 만큼 높으면 위쪽에 한 칸을 비움
  const open = high - low > 0.24 ? between((high - low) * 0.34, 0.095, 0.15) : 0;
  const lid = open ? high - open - t : high;
  const fronts = divide([inner[0] + SEAM, inner[1] - SEAM], [low + SEAM, lid - SEAM], [1], even(lid - low > 0.3 ? 2 : 1), 'lrtb');
  const bay: Box = { x: inner, y: [high - open, high], z: [back + 0.012, frame] };
  const [x, z] = [hw - 0.045, d / 2 - 0.05];

  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <Leg key={`${sx}${sz}`} h={legH + 0.002} r={0.0155} foot={0.0085} out={[sx * 0.014, sz * 0.014]} x={sx * x} z={sz * z - 0.008} dusk={0.05} material={woodMat('#7a5534', true)} />
      ))}
      <Part
        id={`nightstand|${w}|${d}|${h}`}
        make={() =>
          boards(
            [
              { x: [-hw, hw], y: [high, h], z: [back, frame + 0.004], grain: 'x', bevel: 0.003 },
              { x: [-hw, -hw + t], y: [low, high], z: [back, frame] },
              { x: [hw - t, hw], y: [low, high], z: [back, frame] },
              { x: [-hw, hw], y: [legH, low], z: [back, frame], grain: 'x' },
              ...(open ? [{ x: inner, y: [lid, high - open], z: [back + 0.012, frame], grain: 'x' } as Board] : []),
              { x: inner, y: [low, high], z: [back + 0.004, back + 0.012] },
            ],
            { bays: open ? [bay] : [] },
          )
        }
        material={cabinetMat(tint ?? color)}
      />
      <Part
        id={`nightstandfront|${w}|${d}|${h}`}
        make={() => boards(fronts.map((p) => flat(p, face, { grain: 'x', dusk: p.row || open ? undefined : [0.3, 0.03] })))}
        material={cabinetMat(tint ? toneColor(tint, 0.3) : accent)}
      />
      <Recess panels={fronts} face={face} sunk={0.007} frame />
      {fronts.map((p) => (
        <RoundKnob key={p.row} at={[0, middle(p.y), face]} reach={reach} material={pullMat('#b08d57')} />
      ))}
      {/* 오픈 칸에 눕혀 둔 책 두 권 */}
      {open > 0 && w >= 0.34 && (
        <>
          <RBox args={[0.13, 0.022, 0.18]} radius={0.002} position={[-hw + 0.115, high - open + 0.011, -0.01]} rotation={[0, 0.1, 0]} material={paintMat('#38475f', 0.66)} />
          <RBox args={[0.115, 0.016, 0.165]} radius={0.002} position={[-hw + 0.115, high - open + 0.03, -0.006]} rotation={[0, -0.08, 0]} material={paintMat('#e2d6c0', 0.7)} />
        </>
      )}
    </>
  );
}

/* ---------- 신발장 ---------- */

/** 손잡이 홈을 내느라 문짝을 덜어 낸 폭 · 홈 가장자리로 나온 금속 날개의 폭 */
const GROOVE = 0.012;
const LIP = 0.0026;

/** 신발장: 손잡이 대신 문짝 사이에 손가락이 들어가는 금속 홈을 낸 도장 문 + 원목 상판. 문 아래쪽에는 통풍구 */
export function ShoeRack({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.shoeRack;
  const [hw, back] = [w / 2, -d / 2];
  const face = d / 2 - 0.006;
  const front = behind(face);
  const [kick, top] = [0.06, h - 0.022];
  const inner: Span = [-hw + BOARD, hw - BOARD];
  const n = shoeRackDoors(w * 100);
  const grips = Array.from({ length: n }, (_, i) => gripSide(i, n));
  const doors = divide([-hw + 0.003, hw - 0.003], [kick, top - SEAM], even(n), [1], 't').map((p): Panel => ({ ...p, x: grips[p.col] > 0 ? [p.x[0], p.x[1] - GROOVE] : [p.x[0] + GROOVE, p.x[1]] }));
  /** 두 문 사이가 손잡이 홈인지 */
  const grooves = doors.slice(1).map((p, i) => ({ x: [doors[i].x[1], p.x[0]] as Span, open: grips[i] > 0 || grips[i + 1] < 0 }));
  // 홈으로 끊긴 자리마다 나눈 문짝 묶음
  const groups = doors.reduce<Panel[][]>((all, p, i) => {
    if (i && !grooves[i - 1].open) all[all.length - 1].push(p);
    else all.push([p]);
    return all;
  }, []);
  // 문 아래쪽의 통풍구: 문과 같은 색의 파인 홈
  const vent = doors.flatMap(({ x }) => [0, 1, 2].map((k): Board => ({ x: [middle(x) - length(x) * 0.26, middle(x) + length(x) * 0.26], y: [kick + 0.05 + k * 0.016, kick + 0.055 + k * 0.016], z: [face - 0.004, face + 0.0003], bevel: 0, shade: () => 0.74 })));
  const grip = grooves.filter((g) => g.open);

  return (
    <>
      <Part
        id={`shoerack|${w}|${d}|${h}`}
        make={() =>
          boards([
            gable([-hw + 0.003, -hw + BOARD], [0, top], back, front, kick),
            gable([hw - BOARD, hw - 0.003], [0, top], back, front, kick),
            { x: inner, y: [kick, kick + BOARD], z: [back + 0.012, front], grain: 'x' },
            backing(inner, [0, top], back),
            toeKick(inner, kick, face),
            ...doors.map((p) => flat(p, face, { dusk: [0.3, 0.03] })),
            ...vent,
          ])
        }
        material={cabinetMat(tint ?? color)}
      />
      {groups.map((list) => (
        <Recess key={list[0].col} panels={list} face={face} />
      ))}
      {/* 문 사이의 홈: 앞으로 얇은 날개가 나온 ㄷ자 금속 */}
      <Part
        id={`shoerackgrip|${w}|${d}|${h}`}
        make={() =>
          boards(
            grip.flatMap(({ x: [a, b] }): Board[] => [
              { x: [a - 0.001, a + LIP], y: doors[0].y, z: [front, face + 0.0006], bevel: 0.0005 },
              { x: [b - LIP, b + 0.001], y: doors[0].y, z: [front, face + 0.0006], bevel: 0.0005 },
              { x: [a, b], y: doors[0].y, z: [front, face - 0.014], bevel: 0 },
            ]),
            { bays: grip.map(({ x }) => ({ x: [x[0] + LIP, x[1] - LIP], y: doors[0].y, z: [face - 0.014, face] })), deep: 0.7 },
          )
        }
        material={pullMat('#c2a878')}
      />
      <Part id={`shoeracktop|${w}|${d}|${h}`} make={() => boards([{ x: [-hw, hw], y: [top, h], z: [back, d / 2], grain: 'x', bevel: 0.0025 }])} material={cabinetMat(accent)} />
    </>
  );
}
