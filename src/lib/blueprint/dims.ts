import { isBathroom } from '../../data/furnitureCatalog';
import type { Furniture, Opening, Point, Room, Veranda, Wall } from '../../types/layout';
import { alongWall } from '../bathroom';
import { wallFrame } from '../geometry';
import { WALLS, isHorizontalWall, wallLength } from '../openings';
import { VERANDA_GAP } from '../veranda';
import type { Pen } from './pen';
import { FAINT, INK, LINE, SLATE } from './style';

/** 벽 바깥의 치수선 한 줄 */
interface Row {
  parts: Part[];
  /** 벽 전체 길이를 적는 굵은 줄 */
  total: boolean;
}

interface Part {
  /** 벽 시작점에서부터의 구간 (cm) */
  from: number;
  to: number;
  /** 무엇의 치수인지 (창문·현관문·화장실·베란다). 없으면 그 사이의 벽 */
  name?: string;
}

const SIZE = { total: 52, part: 38, small: 28 };
/** 벽 바깥면에서 첫 치수선까지 · 가로 치수선끼리의 간격 (숫자가 선 위에 놓이므로 큰 숫자일수록 넓게) */
const FIRST = { part: 62, total: 80 };
const STEP = { part: 76, total: 92 };
/** 세로 치수선과 숫자 사이 · 숫자와 다음 치수선 사이 */
const SIDE = { near: 20, far: 40 };
const TICK = 13;

export type DimRows = Record<Wall, Row[]>;

const valueOf = ({ from, to }: Part) => String(Math.round(to - from));
const overlaps = (a: Part, b: Part) => a.from < b.to - 0.5 && b.from < a.to - 0.5;

/** 이름 붙은 구간들 사이를 벽 구간으로 채워 처음부터 끝까지 이어진 한 줄로 */
function chain(named: Part[], L: number): Part[] {
  const out: Part[] = [];
  let at = 0;
  for (const p of [...named].sort((a, b) => a.from - b.from)) {
    if (p.from - at > 0.5) out.push({ from: at, to: p.from });
    out.push(p);
    at = p.to;
  }
  if (L - at > 0.5) out.push({ from: at, to: L });
  return out;
}

/** 벽마다 적을 치수선: 창문·문·화장실의 폭과 그 사이 벽, 바깥쪽에 벽 전체 길이. 화장실이 창문과 겹치는 벽이면 화장실을 따로 한 줄로 */
export function dimRows(room: Room, openings: Opening[], furniture: readonly Furniture[], veranda: Veranda | null): DimRows {
  const doors = openings.filter((o) => o.kind === 'door');
  const bath = furniture.find((f) => isBathroom(f.type));
  const rows = {} as DimRows;
  for (const wall of WALLS) {
    const L = wallLength(wall, room);
    // 베란다가 붙은 벽은 바깥 창문의 치수를. 안쪽 중문은 도면 안에 적음
    const outer = openings.flatMap((o) => (o.wall !== wall ? [] : o.kind === 'window' && o.veranda ? o.veranda.outer : [o]));
    const named: Part[] = outer.map((o) => ({ from: o.offset, to: o.offset + o.width, name: o.kind === 'window' ? '창문' : doors.length === 1 ? '현관문' : '문' }));
    const span = bath && veranda?.wall !== wall ? alongWall(bath, wall, room) : null;
    const block: Part | null = span && { from: span.from, to: span.to, name: '화장실' };
    const joins = block && !named.some((p) => overlaps(p, block));
    const first = joins ? [...named, block] : named;
    const total: Part[] = [{ from: 0, to: L }];
    // 베란다 깊이는 옆으로 이어지는 왼쪽(위쪽) 벽의 전체 길이와 같은 줄에
    if (veranda && wall === (isHorizontalWall(veranda.wall) ? 'W' : 'N')) {
      const far = veranda.wall === 'S' || veranda.wall === 'E';
      total.push(far ? { from: L + VERANDA_GAP, to: L + VERANDA_GAP + veranda.depth, name: '베란다' } : { from: -VERANDA_GAP - veranda.depth, to: -VERANDA_GAP, name: '베란다' });
    }
    rows[wall] = [...(first.length ? [{ parts: chain(first, L), total: false }] : []), ...(block && !joins ? [{ parts: chain([block], L), total: false }] : []), { parts: total, total: true }];
  }
  return rows;
}

/** 세로 치수선 옆에는 이름과 숫자를 두 줄로 적어 도면이 좁아지지 않게 */
const stacked = (p: Part) => (p.name ? [p.name, valueOf(p)] : [valueOf(p)]);
const label = (p: Part) => (p.name ? `${p.name} ${valueOf(p)}` : valueOf(p));
const fontOf = (row: Row, p: Part) => (row.total && !p.name ? { size: SIZE.total, weight: 700 } : { size: SIZE.part, weight: p.name ? 700 : 500 });

/** 벽 바깥면에서 치수선마다의 거리와, 숫자까지 모두 차지하는 길이 (px). 세로 벽은 가로로 적은 숫자의 폭만큼 더 필요함 */
export function dimReach(wall: Wall, rows: Row[], pen: Pen): { lines: number[]; end: number } {
  let at = rows[0].total ? FIRST.total : FIRST.part;
  const lines: number[] = [];
  rows.forEach((row, i) => {
    if (i) at += isHorizontalWall(wall) ? (row.total ? STEP.total : STEP.part) : 0;
    lines.push(at);
    if (isHorizontalWall(wall)) return;
    at += SIDE.near + Math.max(...row.parts.flatMap((p) => stacked(p).map((t) => pen.measure(t, fontOf(row, p).size, fontOf(row, p).weight)))) + SIDE.far;
  });
  return { lines, end: isHorizontalWall(wall) ? at + 62 : at - SIDE.far + 8 };
}

/** 한 벽의 치수선을 그림. px(p) 는 방 좌표(cm)를 캔버스로, base 는 벽 안쪽 면에서 치수를 재기 시작하는 바깥면까지(px) */
export function drawDims(pen: Pen, wall: Wall, rows: Row[], room: Room, px: (p: Point) => Point, scale: number, base: number) {
  const { origin, dir, normal } = wallFrame(wall, room);
  const o = px(origin);
  const flat = isHorizontalWall(wall);
  const at = (a: number, out: number): Point => ({ x: o.x + dir.x * a * scale - normal.x * (base + out), y: o.y + dir.y * a * scale - normal.y * (base + out) });
  const { lines } = dimReach(wall, rows, pen);
  rows.forEach((row, i) => {
    const out = lines[i];
    const stops = [...new Set(row.parts.flatMap((p) => [p.from, p.to]))];
    for (const s of stops) pen.line(at(s, i && row.total ? lines[i - 1] + 20 : 14), at(s, out + 14), 1.6, FAINT);
    for (const p of row.parts) pen.line(at(p.from, out), at(p.to, out), row.total ? 3 : 2.2, LINE);
    for (const s of stops) {
      const c = at(s, out);
      pen.line({ x: c.x - TICK, y: c.y + TICK }, { x: c.x + TICK, y: c.y - TICK }, row.total ? 6 : 4.5, INK);
    }
    drawNumbers(pen, row, scale, flat, (a) => at(a, out), wall);
  });
}

function drawNumbers(pen: Pen, row: Row, scale: number, flat: boolean, at: (a: number) => Point, wall: Wall) {
  /** 벽을 따라 숫자가 차지한 구간 (px) */
  const used: [number, number][] = [];
  const put = (p: Part, must: boolean) => {
    const { size, weight } = fontOf(row, p);
    const len = (p.to - p.from) * scale;
    const mid = ((p.from + p.to) / 2) * scale;
    const ways = p.name ? [flat ? [label(p)] : stacked(p), [valueOf(p)]] : [[valueOf(p)]];
    const tries = ways.flatMap((text) => (row.total && !p.name ? [size] : [size, 32, SIZE.small]).map((s) => ({ text, s })));
    /** 벽을 따라 잰 글자의 길이 */
    const span = (t: { text: string[]; s: number }) => (flat ? pen.measure(t.text[0], t.s, weight) : t.s * 1.12 * t.text.length);
    const clear = (t: { text: string[]; s: number }) => !used.some(([a, b]) => mid - span(t) / 2 - 8 < b && mid + span(t) / 2 + 8 > a);
    const pick = tries.find((t) => span(t) <= len - 14 && clear(t)) ?? (must || len > SIZE.small * 0.7 ? tries.slice(-1).find(clear) : undefined);
    if (!pick) return;
    used.push([mid - span(pick) / 2, mid + span(pick) / 2]);
    const c = at((p.from + p.to) / 2);
    const style = { size: pick.s, weight, color: p.name ? SLATE : INK };
    if (flat) return pen.text(pick.text[0], c.x, c.y - 12 - pick.s * 0.42, { ...style, align: 'center' });
    const side = wall === 'W' ? -1 : 1;
    pick.text.forEach((t, i) => pen.text(t, c.x + SIDE.near * side, c.y + (i - (pick.text.length - 1) / 2) * pick.s * 1.12, { ...style, align: side < 0 ? 'right' : 'left' }));
  };
  // 창문·문처럼 이름이 있는 치수가 먼저. 좁은 벽 구간은 자리가 남을 때만 (눈금은 그대로 있음)
  for (const p of row.parts) if (p.name || row.total) put(p, true);
  for (const p of row.parts) if (!p.name && !row.total) put(p, false);
}
