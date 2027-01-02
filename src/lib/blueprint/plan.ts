import { labelArea } from '../../components/editor2d/plan/FurnitureSymbol';
import { furnitureName, isBathroom, isBuilt, isFloorDecor, isStructure, isTabletop } from '../../data/furnitureCatalog';
import type { Entryway, Furniture, Opening, Point, Rect, Room, Veranda, Wall, WallFrame } from '../../types/layout';
import { bathPlan } from '../bathroom';
import { entrywayPlace } from '../entryway';
import { footprintParts, placeRect } from '../footprints';
import { isThin } from '../furnitureSize';
import { beam, doorSwing, nearestPair, openingSegment, wallFrame } from '../geometry';
import { doorSpan } from '../innerDoor';
import { innerSwings } from '../innerWalls';
import { WALLS, wallLength } from '../openings';
import { WALL_T } from '../planLayout';
import { VERANDA_GAP, inVeranda, verandaZone } from '../veranda';
import { dimReach, dimRows, drawDims } from './dims';
import type { DrawingItem } from './items';
import { pickLanes } from './lanes';
import type { Pen } from './pen';
import { around, besideSpot, findSpot, hits, inside, middle, shrink } from './place';
import { FAINT, HAIR, INK, LANE, LANE_TEXT, PAPER, SLATE, SUB } from './style';
import { drawSymbols } from './symbols';

export interface PlanInput {
  room: Room;
  /** 방 안에서 본 문·창문 (베란다가 붙은 벽은 유리 중문 하나로) */
  openings: Opening[];
  furniture: Furniture[];
  frames: WallFrame[];
  veranda: Veranda | null;
  entryway: Entryway | null;
  items: DrawingItem[];
}

/** 1cm 를 그리는 가장 큰 크기 (px). 작은 방이 지나치게 커지지 않게 */
const MAX_SCALE = 5.6;
/** 외벽의 가장 굵은 두께 (px) */
const MAX_WALL = 36;
/** 번호 배지의 지름. 좁은 자리에서는 작은 것부터가 아니라 큰 것부터 대 봄 */
const BADGES = [50, 44, 38];
const BADGE = BADGES[0];
/** 이보다 좁은 가구(㎠)는 글자 없이 번호만: 스툴·협탁·화분·의자 */
const SMALL = 2500;
const LABEL_SIZES = [40, 36, 32, 28];
const ALL_AROUND: Record<Wall, number> = { N: 0, E: 0, S: 0, W: 0 };

/** 벽 안쪽 면에서 치수를 재기 시작하는 곳까지 (cm): 벽, 베란다, 밖으로 열리는 문짝 */
function outerReach({ openings, veranda }: PlanInput, wallT: number): Record<Wall, number> {
  const reach = { ...ALL_AROUND };
  for (const wall of WALLS) {
    const leaf = openings.flatMap((o) => (o.wall === wall && o.kind === 'door' && o.swing === 'outward' ? [o.width + 6] : []));
    reach[wall] = Math.max(veranda?.wall === wall ? VERANDA_GAP + veranda.depth + wallT : wallT, ...leaf);
  }
  return reach;
}

/** 도면의 자리와 배율. 폭은 정해져 있고 높이는 방 비율을 따름 */
export interface PlanFrame {
  scale: number;
  wallT: number;
  reach: Record<Wall, number>;
  /** 방 북서쪽 모서리의 자리 (그림 안에서) */
  origin: Point;
  height: number;
  rows: ReturnType<typeof dimRows>;
}

export function framePlan(pen: Pen, input: PlanInput, width: number, maxHeight: number): PlanFrame {
  const { room, openings, furniture, veranda } = input;
  const rows = dimRows(room, openings, furniture, veranda);
  const side = Object.fromEntries(WALLS.map((w) => [w, dimReach(w, rows[w], pen).end])) as Record<Wall, number>;
  const fit = (reach: Record<Wall, number>) =>
    Math.min(MAX_SCALE, (width - side.W - side.E) / (room.width + reach.W + reach.E), (maxHeight - side.N - side.S) / (room.depth + reach.N + reach.S));
  // 벽은 실제 두께로 그리되 큰 배율에서는 더 굵어지지 않게
  const wallT = Math.min(WALL_T, MAX_WALL / fit(outerReach(input, WALL_T)));
  const reach = outerReach(input, wallT);
  const scale = fit(reach);
  const used = (room.width + reach.W + reach.E) * scale + side.W + side.E;
  return {
    scale,
    wallT,
    reach,
    rows,
    origin: { x: (width - used) / 2 + side.W + reach.W * scale, y: side.N + reach.N * scale },
    height: (room.depth + reach.N + reach.S) * scale + side.N + side.S,
  };
}

/** 도면을 그림. left · top 은 도면 자리의 왼쪽 위 (px) */
export function drawPlan(pen: Pen, input: PlanInput, frame: PlanFrame, left: number, top: number) {
  const { room, openings, furniture, veranda } = input;
  const { scale: s, wallT, reach, rows } = frame;
  const o = { x: left + frame.origin.x, y: top + frame.origin.y };
  const px = (p: Point): Point => ({ x: o.x + p.x * s, y: o.y + p.y * s });
  const box = (r: Rect): Rect => ({ x: o.x + r.x * s, y: o.y + r.y * s, w: r.w * s, h: r.h * s, ...(r.corners && { corners: r.corners.map(px) }) });
  const floor = box({ x: 0, y: 0, w: room.width, h: room.depth });
  /** 글자가 벗어나면 안 되는 바닥: 방 안, 베란다에 둔 것이면 베란다 안 */
  const zone = veranda ? verandaZone(room, veranda) : null;
  const outside = zone && box({ x: zone.x, y: zone.y, w: zone.room.width, h: zone.room.depth });
  const groundOf = (f: Point) => (outside && inVeranda(f, room) ? outside : floor);

  // 1) 현관 타일과 베란다
  const entry = entrywayPlace(input.entryway, room, openings);
  if (entry) {
    const r = box(entry.rect);
    pen.box(r, { fill: '#f8fafc' });
    pen.tiles(r, 15 * s, HAIR, 1.4);
    pen.box(r, { stroke: FAINT, width: 2.4 });
  }
  if (outside) {
    pen.box(outside, { fill: '#f8fafc' });
    pen.tiles(outside, 30 * s, HAIR, 1.4);
  }

  // 2) 가구·화장실·내부 벽 심볼
  const area: Rect = { x: -reach.W, y: -reach.N, w: room.width + reach.W + reach.E, h: room.depth + reach.N + reach.S };
  const at = box(area);
  drawSymbols(pen.ctx, { room, openings, furniture }, area, at);

  // 3) 외벽과 문·창문, 액자
  drawWalls(pen, room, veranda, wallT, px, s);
  for (const op of openings) drawOpening(pen, op, room, wallT, px, s);
  if (veranda) for (const op of openings) if (op.kind === 'window' && op.veranda) for (const w of op.veranda.outer) drawGlass(pen, w, room, px, VERANDA_GAP + veranda.depth, wallT, s);

  // 4) 치수선
  for (const wall of WALLS) drawDims(pen, wall, rows[wall], room, px, s, reach[wall] * s);

  // 5) 글자. 자리가 정해진 것부터 놓고, 놓인 자리는 taken 에 모아 다음 글자가 피하게 함
  const taken: Rect[] = [];
  /** 가구마다 차지하는 바닥 */
  const bodies = new Map<string, Rect[]>(furniture.map((f) => [f.id, footprintParts(f).map(box)]));
  const standing = furniture.filter((f) => !isFloorDecor(f.type));
  /** 서 있는 가구들의 자리 (except 는 뺌) */
  const solids = (except?: Furniture) => standing.flatMap((f) => (f === except ? [] : bodies.get(f.id)!));
  const swings = [
    ...openings.flatMap((op) => (op.kind === 'door' && op.swing === 'inward' ? [box(doorSwing(op, room).box)] : [])),
    ...furniture.filter((f) => isBuilt(f.type)).flatMap((f) => innerSwings(f).map((w) => box(w.box))),
  ];

  /** 글자 덩어리를 놓음: 바탕으로 뒤의 선을 가린 뒤 줄마다 가운데로 */
  const write = (r: Rect, lines: Line[]) => {
    taken.push(r);
    pen.mask(r);
    paintLines(pen, lines, r);
  };
  const noteSizes = [34, 30, 26];

  // 화장실 · 현관 · 베란다
  for (const f of furniture.filter((v) => isBathroom(v.type))) {
    const plan = bathPlan(f, room, openings);
    const shift = (r: Rect) => box({ ...r, x: r.x + f.x, y: r.y + f.y });
    const fixtures = [plan.toilet.rect, plan.basin.rect].map(shift);
    const inner = shrink(shift(plan.inner), 6);
    const size = `${f.w}×${f.d}`;
    const ways = [[{ text: `화장실 (${size})`, weight: 700 }], [{ text: '화장실', weight: 700 }, { text: `(${size})`, weight: 500 }]];
    const swing = swingBox(plan.door, f, box);
    place(ways, noteSizes, [inner], [[...fixtures, swing], fixtures, []]);
  }
  if (entry) {
    const r = shrink(box(entry.rect), 8);
    place([[{ text: '현관', weight: 700, color: SUB }]], noteSizes, [r], [[...swings, ...solids()], solids()]);
  }
  if (veranda && outside) {
    place([[{ text: `베란다 (${zone!.room.width}×${zone!.room.depth})`, weight: 700 }], [{ text: '베란다', weight: 700 }, { text: `(${zone!.room.width}×${zone!.room.depth})`, weight: 500 }], [{ text: '베란다', weight: 700 }]], noteSizes, [shrink(outside, 8)], [solids()]);
  }

  /** 여러 줄 모양과 글자 크기를 큰 것부터 대 보고, 가장 먼저 들어가는 자리에 놓음. avoidSets 는 피할 것을 점점 줄인 목록 */
  function place(ways: Line[][], sizes: number[], areas: Rect[], avoidSets: Rect[][], near?: Point): boolean {
    for (const avoid of avoidSets) {
      for (const size of sizes) {
        for (const way of ways) {
          const lines = way.map((l) => ({ ...l, size: l.size ?? size }));
          const { w, h } = blockSize(pen, lines);
          for (const a of areas) {
            const spot = findSpot(a, w, h, [...avoid, ...taken], near ?? middle(a));
            if (spot) {
              write(spot, lines);
              return true;
            }
          }
        }
      }
    }
    return false;
  }
  /** 얇은 것 옆에 적음 */
  function placeBeside(of: Rect, ways: Line[][], sizes: number[], avoid: Rect[], within: Rect, far = 0): boolean {
    for (const size of sizes) {
      for (const way of ways) {
        const lines = way.map((l) => ({ ...l, size: l.size ?? size }));
        const { w, h } = blockSize(pen, lines);
        const spot = besideSpot(of, w, h, [...avoid, ...taken], within, far);
        if (!spot) continue;
        write(spot, lines);
        return true;
      }
    }
    return false;
  }

  // 내부 벽의 길이와 문 너비, 베란다 중문
  for (const f of furniture.filter((v) => isStructure(v.type))) {
    const span = f.door ? doorSpan(f) : null;
    const nearby = [...solids(f), ...swings];
    if (span) {
      const gap = box(placeRect({ x: span.from, y: -f.d / 2, w: span.door.width, h: f.d }, f));
      const name = { open: '개구부', swing: '방문', slide: '중문' }[span.door.type];
      placeBeside(gap, [[{ text: `${name} ${span.door.width}`, weight: 700, color: SLATE }]], noteSizes, nearby, floor, 40);
    }
    // 문으로 나뉜 벽이면 긴 쪽부터. 현관 타일 위는 되도록 비워 둠
    const parts = [...bodies.get(f.id)!].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h));
    const name: Line[] = [{ text: `${furnitureName(f)} ${f.w}`, weight: 600, color: SUB }];
    const open = entry ? [...nearby, box(entry.rect)] : nearby;
    parts.some((part) => placeBeside(part, [name], noteSizes, open, floor, 40)) || parts.some((part) => placeBeside(part, [name], noteSizes, nearby, floor, 40));
  }
  for (const op of openings) {
    if (op.kind !== 'window' || !op.veranda) continue;
    const { start, end } = openingSegment(op, room);
    const [a, b] = [px(start), px(end)];
    placeBeside({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }, [[{ text: `중문 ${Math.round(op.width)}`, weight: 700, color: SLATE }]], noteSizes, solids(), floor);
  }

  // 가구 위의 소품과 액자의 번호
  const numbered = input.items;
  const badgeAt = (no: number, c: Point, size = BADGE) => {
    taken.push(around(c, size, size));
    pen.badge(no, c.x, c.y, size);
  };
  for (const { no, frame: w } of numbered) {
    if (!w) continue;
    const { origin, dir, normal } = wallFrame(w.wall, room);
    const on = (k: number) => px({ x: origin.x + dir.x * (w.offset + w.width * k) - (normal.x * wallT) / 2, y: origin.y + dir.y * (w.offset + w.width * k) - (normal.y * wallT) / 2 });
    drawFrameBar(pen, w, room, px, s);
    const size = 44;
    const k = [0.5, 0.25, 0.75, 0.1, 0.9].find((v) => !taken.some((t) => hits(t, around(on(v), size, size)))) ?? 0.5;
    badgeAt(no, on(k), size);
  }
  // 소품의 번호는 소품 위에. 가구의 번호는 그 옆 빈자리로 감
  for (const { no, furniture: f } of numbered) {
    if (!f || !isTabletop(f.type)) continue;
    const body = bodies.get(f.id)![0];
    const size = Math.max(body.w, body.h) > BADGE * 1.6 ? BADGE : BADGES[1];
    const spot = first([size, BADGES[2]], (d) => findSpot(around(middle(body), Math.max(body.w, d), Math.max(body.h, d)), d, d, taken, middle(body), 1)) ?? besideSpot(body, BADGES[2], BADGES[2], taken, groundOf(f), 24);
    badgeAt(no, middle(spot ?? body), spot?.w);
  }

  // 통로 화살표
  const leaves = openings.flatMap((op) => {
    if (op.kind !== 'door' || op.swing !== 'inward') return [];
    const { hinge, openTip } = doorSwing(op, room);
    return [corners(px(hinge), px(openTip))];
  });
  pickLanes(room, furniture, openings, (lane, tidy) => {
    // 번호와 글자는 늘 피하고, 열린 문짝은 다른 자리가 있으면 피함
    const [a, b] = lane.line ? lane.line.map(px) : lane.across ? [px({ x: lane.from, y: lane.at }), px({ x: lane.to, y: lane.at })] : [px({ x: lane.at, y: lane.from }), px({ x: lane.at, y: lane.to })];
    // 좁은 틈에는 숫자만
    const words = tidy ? [`통로 ${lane.width}`, String(lane.width)] : [`통로 ${lane.width}`];
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    /** 화살표의 방향과, 숫자를 옆에 놓을 때 비키는 방향 */
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const shaft: Rect = lane.line ? beam(a, b, 12, 4) : lane.across ? { x: a.x + 4, y: a.y - 12, w: b.x - a.x - 8, h: 24 } : { x: a.x - 12, y: a.y + 4, w: 24, h: b.y - a.y - 8 };
    if (taken.some((t) => hits(t, shaft)) || (tidy < 2 && leaves.some((t) => hits(t, shaft)))) return false;
    const blocks = solids();
    for (const [text, size] of words.flatMap((t) => [34, 30, 26].map((v) => [t, v] as const))) {
      const [w, h] = [pen.measure(text, size, 700) + 16, size * 1.25];
      // 선 위에 얹거나, 좁으면 선 옆에
      const onLine = len - w * Math.abs(u.x) - h * Math.abs(u.y) > 56;
      if (!tidy && !onLine) continue;
      const off = (w * Math.abs(u.y) + h * Math.abs(u.x)) / 2 + 14;
      const spots = [...(onLine ? [c] : []), ...(tidy ? [off, -off].map((v) => ({ x: c.x + u.y * v, y: c.y - u.x * v })) : [])];
      const pill = spots.map((p) => around(p, w, h)).find((r) => inside(r, floor) && ![...taken, ...blocks].some((t) => hits(t, r, 2)));
      if (!pill) continue;
      drawArrow(pen, a, b);
      pen.mask(pill, 'rgba(255, 255, 255, 0.94)');
      pen.text(text, pill.x + pill.w / 2, pill.y + pill.h / 2, { size, weight: 700, color: LANE_TEXT, align: 'center' });
      taken.push(shaft, pill);
      return true;
    }
    return false;
  });

  // 작은 가구는 번호만
  const isSmall = (f: Furniture) => !isThin(f) && !isFloorDecor(f.type) && f.w * f.d < SMALL;
  const later: DrawingItem[] = [];
  for (const item of numbered) {
    const f = item.furniture;
    if (!f || isTabletop(f.type)) continue;
    if (!isSmall(f)) {
      later.push(item);
      continue;
    }
    const body = bodies.get(f.id)![0];
    // 책상 밑에 넣은 의자처럼 다른 가구와 겹친 자리는 되도록 피함
    // 위에 소품이 있으면 소품의 번호만 피함
    const spot = first([[...solids(f), ...taken], [...standing.filter((v) => v !== f && !isTabletop(v.type)).flatMap((v) => bodies.get(v.id)!), ...taken], taken], (avoid) => first(BADGES, (size) => findSpot(body, size, size, avoid, middle(body), 1)));
    if (spot) badgeAt(item.no, middle(spot), spot.w);
    else leadOut(item.no, body, groundOf(f));
  }
  // 큰 가구는 이름과 치수까지. 러그는 다른 가구에 가리므로 맨 나중에
  later.sort((a, b) => Number(isFloorDecor(a.furniture!.type)) - Number(isFloorDecor(b.furniture!.type)));
  for (const item of later) {
    const f = item.furniture!;
    const parts = bodies.get(f.id)!;
    const name: Line = { text: item.short, weight: 700, no: item.no };
    const size: Line = { text: item.shortSize, weight: 500, color: SUB, ratio: 0.9 };
    const ways: Line[][] = [[name, size], [{ ...name, tail: item.shortSize }], [{ text: '', weight: 700, no: item.no }, { ...name, no: undefined }, size]];
    if (isThin(f)) {
      if (!placeBeside(parts[0], [ways[1], ways[0]], LABEL_SIZES.slice(1), [...solids(f), ...swings], groundOf(f), 24)) leadOut(item.no, parts[0], groundOf(f));
      continue;
    }
    const rug = isFloorDecor(f.type);
    const over = rug ? [...solids(), ...swings] : solids(f);
    const home = placeRect(labelArea(f), f);
    const areas = parts.map((p) => shrink(p, 8)).filter((p) => p.w > 0 && p.h > 0);
    const near = rug ? undefined : px(middle(home));
    if (place(ways, LABEL_SIZES, areas, rug ? [over, solids()] : [over], near)) continue;
    const spot = first([[...over, ...taken], taken], (avoid) => first(areas, (a) => first(BADGES, (size) => findSpot(a, size, size, avoid, near, 1))));
    if (spot) badgeAt(item.no, middle(spot), spot.w);
    else leadOut(item.no, parts[0], groundOf(f));
  }

  /** 안에 번호를 놓을 수 없으면 가까운 빈자리에 두고 선으로 이음. 그래도 없으면 그 자리에 */
  function leadOut(no: number, body: Rect, ground: Rect) {
    const spot = besideSpot(body, BADGE, BADGE, [...solids(), ...taken], ground, 120) ?? besideSpot(body, BADGE, BADGE, taken, ground, 160);
    const c = middle(spot ?? around(middle(body), BADGE, BADGE));
    if (spot) {
      // 가구 안쪽 가장자리까지만 그어, 가운데에 있는 다른 번호를 가리지 않게
      const edge = shrink(body, Math.min(10, body.w / 2, body.h / 2));
      const m = edge.corners ? nearestPair(around(c, 1, 1), edge).to : { x: Math.min(Math.max(c.x, edge.x), edge.x + edge.w), y: Math.min(Math.max(c.y, edge.y), edge.y + edge.h) };
      pen.line(c, m, 2.4, INK);
      pen.ctx.beginPath();
      pen.ctx.arc(m.x, m.y, 5, 0, Math.PI * 2);
      pen.ctx.fillStyle = INK;
      pen.ctx.fill();
    }
    badgeAt(no, c);
  }
}

/** 차례로 대 보고 처음으로 자리가 나온 것 */
function first<T>(list: readonly T[], find: (v: T) => Rect | null): Rect | null {
  for (const v of list) {
    const spot = find(v);
    if (spot) return spot;
  }
  return null;
}

/** 글자 한 줄. no 가 있으면 앞에 번호 배지, tail 은 뒤에 이어 쓰는 치수 */
interface Line {
  text: string;
  weight: number;
  size?: number;
  /** 덩어리의 기준 크기에 곱하는 비율 */
  ratio?: number;
  color?: string;
  no?: number;
  tail?: string;
}

const PAD = { x: 8, y: 4 };
const sizeOfLine = (l: Line) => l.size! * (l.ratio ?? 1);

/** 줄의 조각들의 폭: 배지 · 글자 · 이어 쓰는 치수 */
function lineParts(pen: Pen, l: Line) {
  const size = sizeOfLine(l);
  const badge = l.no ? size * 1.24 : 0;
  const text = l.text ? pen.measure(l.text, size, l.weight) : 0;
  const tail = l.tail ? pen.measure(l.tail, size * 0.9, 500) : 0;
  const gaps = (badge && text ? size * 0.22 : 0) + (tail ? size * 0.28 : 0);
  return { size, badge, text, tail, width: badge + text + tail + gaps };
}

const heightOf = (l: Line) => sizeOfLine(l) * (l.no ? 1.3 : 1.18);

function blockSize(pen: Pen, lines: Line[]) {
  return { w: Math.max(...lines.map((l) => lineParts(pen, l).width)) + PAD.x * 2, h: lines.reduce((sum, l) => sum + heightOf(l), 0) + PAD.y * 2 };
}

function paintLines(pen: Pen, lines: Line[], r: Rect) {
  let y = r.y + PAD.y;
  for (const l of lines) {
    const { size, badge, text, width } = lineParts(pen, l);
    const mid = y + heightOf(l) / 2;
    let x = r.x + (r.w - width) / 2;
    if (l.no) {
      pen.badge(l.no, x + badge / 2, mid, badge);
      x += badge + (text ? size * 0.22 : 0);
    }
    if (l.text) pen.text(l.text, x, mid, { size, weight: l.weight, color: l.color });
    if (l.tail) pen.text(l.tail, x + text + size * 0.28, mid, { size: size * 0.9, weight: 500, color: SUB });
    y += heightOf(l);
  }
}

/** 화장실 문이 도는 네모 (px) */
function swingBox({ hinge, closedTip, openTip }: { hinge: Point; closedTip: Point; openTip: Point }, f: Point, box: (r: Rect) => Rect): Rect {
  const [xs, ys] = [[hinge.x, closedTip.x, openTip.x], [hinge.y, closedTip.y, openTip.y]];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return box({ x: x + f.x, y: y + f.y, w: Math.max(...xs) - x, h: Math.max(...ys) - y });
}

/** 방 외벽(가장 굵은 선)과 베란다의 ㄷ자 벽 */
function drawWalls(pen: Pen, room: Room, veranda: Veranda | null, wallT: number, px: (p: Point) => Point, s: number) {
  if (veranda) {
    const { origin, dir, normal } = wallFrame(veranda.wall, room);
    const L = wallLength(veranda.wall, room);
    const at = (a: number, t: number) => px({ x: origin.x + dir.x * a - normal.x * t, y: origin.y + dir.y * a - normal.y * t });
    const [end, half] = [VERANDA_GAP + veranda.depth, wallT / 2];
    pen.path([at(-half, 0), at(-half, end + half), at(L + half, end + half), at(L + half, 0)], { stroke: INK, width: wallT * s });
    pen.path([at(-half, wallT * 0.4), at(-half, end + half), at(L + half, end + half), at(L + half, wallT * 0.4)], { stroke: '#9ca3af', width: wallT * s - 9 });
  }
  const r = { a: px({ x: -wallT / 2, y: -wallT / 2 }), b: px({ x: room.width + wallT / 2, y: room.depth + wallT / 2 }) };
  pen.box({ x: r.a.x, y: r.a.y, w: r.b.x - r.a.x, h: r.b.y - r.a.y }, { stroke: INK, width: wallT * s });
}

const corners = (p: Point, q: Point): Rect => ({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) });

/** 창문: 벽을 끊은 자리에 유리 두 줄. inner 는 방 안쪽 면에서 벽 시작까지 (베란다 바깥벽) */
function drawGlass(pen: Pen, op: { wall: Wall; offset: number; width: number }, room: Room, px: (p: Point) => Point, inner: number, wallT: number, s: number) {
  const { origin, dir, normal } = wallFrame(op.wall, room);
  const at = (a: number, t: number) => px({ x: origin.x + dir.x * (op.offset + a) - normal.x * t, y: origin.y + dir.y * (op.offset + a) - normal.y * t });
  const T = wallT + 1 / s;
  pen.box(corners(at(0, inner - 1 / s), at(op.width, inner + T)), { fill: PAPER });
  pen.box(corners(at(0, inner), at(op.width, inner + wallT)), { stroke: INK, width: 3.4 });
  for (const k of [0.38, 0.62]) pen.line(at(0, inner + wallT * k), at(op.width, inner + wallT * k), 2.6, SLATE);
}

/** 문: 벽을 끊은 자리, 문짝, 열림 호. 창문은 이중선 */
function drawOpening(pen: Pen, op: Opening, room: Room, wallT: number, px: (p: Point) => Point, s: number) {
  if (op.kind === 'window') return drawGlass(pen, op, room, px, 0, wallT, s);
  const { origin, dir, normal } = wallFrame(op.wall, room);
  const at = (a: number, t: number) => px({ x: origin.x + dir.x * (op.offset + a) - normal.x * t, y: origin.y + dir.y * (op.offset + a) - normal.y * t });
  pen.box(corners(at(0, -1 / s), at(op.width, wallT + 1 / s)), { fill: PAPER });
  for (const a of [0, op.width]) pen.line(at(a, 0), at(a, wallT), 5, INK);
  for (const t of [0, wallT]) pen.line(at(0, t), at(op.width, t), 1.6, FAINT);
  const swing = doorSwing(op, room);
  const [h, c, t] = [px(swing.hinge), px(swing.closedTip), px(swing.openTip)];
  const [from, to] = [Math.atan2(t.y - h.y, t.x - h.x), Math.atan2(c.y - h.y, c.x - h.x)];
  const { ctx } = pen;
  ctx.beginPath();
  // 90° 짧은 쪽으로 돎
  ctx.arc(h.x, h.y, swing.radius * s, from, to, Math.sin(to - from) < 0);
  ctx.strokeStyle = SLATE;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([12, 9]);
  ctx.stroke();
  ctx.setLineDash([]);
  // 문짝 두께는 열린 구멍 쪽으로
  const leaf = { x: t.x + Math.sign(Math.round(c.x - h.x)) * 4 * s, y: t.y + Math.sign(Math.round(c.y - h.y)) * 4 * s };
  pen.box(corners(h, leaf), { fill: PAPER, stroke: SLATE, width: 3.4 });
}

/** 벽걸이 액자: 벽 안쪽 면의 얇은 막대 */
function drawFrameBar(pen: Pen, w: WallFrame, room: Room, px: (p: Point) => Point, s: number) {
  const { origin, dir, normal } = wallFrame(w.wall, room);
  const at = (a: number, t: number) => px({ x: origin.x + dir.x * (w.offset + a) + normal.x * t, y: origin.y + dir.y * (w.offset + a) + normal.y * t });
  pen.box(corners(at(0, 0), at(w.width, 4)), { fill: '#e5e7eb', stroke: INK, width: Math.min(3, s) });
}

function drawArrow(pen: Pen, a: Point, b: Point) {
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
  const [len, half] = [20, 9];
  /** tip 에서 화살표를 따라 along, 옆으로 side 떨어진 점 */
  const at = (tip: Point, along: number, side = 0) => ({ x: tip.x + ux * along - uy * side, y: tip.y + uy * along + ux * side });
  pen.line(at(a, len), at(b, -len), 4, LANE);
  for (const [tip, k] of [[a, 1], [b, -1]] as const) pen.path([tip, at(tip, len * k, -half), at(tip, len * k, half)], { fill: LANE, close: true });
}
