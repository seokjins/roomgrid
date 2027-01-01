import type { BufferGeometry, Material } from 'three';
import { mixColor } from '../../lib/colors';
import { useSharedGeometry } from './geometryPool';
import { beddingMat, fabricMat } from './materials';
import { Pillow } from './cushions';
import { Skin, chain, clamp01, dice, ease, lerp, noise, ticks, type Vert } from './skin';

/**
 * 침구 한 벌 (침대·저상형 매트리스 공통): 모서리가 둥근 매트리스 → 시트 → 이불 → 한 번 접어 넘긴 안감 → 발치 블랭킷.
 * 천은 모두 "평평하게 편 천의 자리 (p, q)"로 짜고 같은 식(lay)으로 매트리스 위에 걸친다. 윗면에서는 눕고, 가장자리에서 둥글게 꺾여,
 * 옆과 발치로 늘어진다. 위에 겹친 천은 아래 천의 주름에 두께만 더하므로 서로 파고들지 않는다. 치수는 모두 m.
 */

/** 천이 놓이는 매트리스. 원점 = 매트리스 한가운데의 바닥, 머리맡 = -z, top = 윗면 높이 */
interface Block {
  w: number;
  d: number;
  top: number;
  thick: number;
}

/** 위에서 본 매트리스 귀의 둥글기 · 윗면에서 옆면으로 넘어가는 둥글기 */
const CORNER = 0.07;
const BEND = 0.045;
const FLAT = CORNER - BEND;
const TURN = (BEND * Math.PI) / 2;

/** 천의 한 점이 매트리스에 걸쳐진 자리 */
interface Spot {
  /** 매트리스 겉면 위의 자리와 바깥 방향 */
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  /** 윗면(0)에서 옆면(1)으로 꺾인 정도 · 옆으로 늘어진 길이 · 늘어진 면을 따라 잰 자리 */
  over: number;
  hang: number;
  along: number;
}

function lay({ w, d, top }: Block, p: number, q: number): Spot {
  const [cx, cz] = [w / 2 - CORNER, d / 2 - CORNER];
  const a = Math.abs(p) > cx ? p - Math.sign(p) * cx : 0;
  const b = Math.abs(q) > cz ? q - Math.sign(q) * cz : 0;
  const reach = Math.hypot(a, b) || 1;
  const [ox, oz] = [a / reach, b / reach];
  // 귀에서는 가로·세로로 남은 천이 겹쳐 아래로 조금 더 늘어짐
  const s = (Math.abs(a) ** 5 + Math.abs(b) ** 5) ** (1 / 5);
  const tilt = Math.min(Math.PI / 2, Math.max(0, s - FLAT) / BEND);
  const hang = Math.max(0, s - FLAT - TURN);
  const out = Math.min(s, FLAT) + BEND * Math.sin(tilt);
  const [x, z] = [p - a + ox * out, q - b + oz * out];
  return { x, y: top - BEND * (1 - Math.cos(tilt)) - hang, z, nx: ox * Math.sin(tilt), ny: Math.cos(tilt), nz: oz * Math.sin(tilt), over: Math.min(1, s / (FLAT + TURN)), hang, along: z * ox + x * oz };
}

/* ---------- 주름 ---------- */

/** 당겨진 천에 생기는 긴 주름 한 줄: 볼록한 줄과 그 옆의 골 */
interface Crease {
  x: number;
  z: number;
  c: number;
  s: number;
  len: number;
  wide: number;
  deep: number;
  bow: number;
}

/** 주름의 자리. 방 안의 크기(m)로 정해 두므로 침대 크기를 바꿔도 주름이 늘어나거나 자리를 옮기지 않음 */
const CREASES: Crease[] = (() => {
  const roll = dice(11.7);
  const out: Crease[] = [];
  for (let x = -1.05; x < 1.1; x += 0.3) {
    for (let z = -1; z < 1.15; z += 0.36) {
      if (roll() < 0.22) continue;
      const at = x + (roll() - 0.5) * 0.28;
      // 대부분 발치로 갈수록 바깥으로 벌어지고, 넷 중 하나는 가로지름
      const angle = roll() < 0.24 ? 1.2 + roll() * 0.7 : -Math.sign(at || 1) * (0.14 + roll() * 0.62);
      out.push({ x: at, z: z + (roll() - 0.5) * 0.3, c: Math.cos(angle), s: Math.sin(angle), len: 0.15 + roll() * 0.24, wide: 0.021 + roll() * 0.015, deep: 0.007 + roll() * 0.01, bow: (roll() - 0.5) * 1.5 });
    }
  }
  return out;
})();

function crumple(x: number, z: number): number {
  let h = 0;
  for (const k of CREASES) {
    const [dx, dz] = [x - k.x, z - k.z];
    const along = dx * k.s + dz * k.c;
    const t = along / k.len;
    if (t > 1 || t < -1) continue;
    const across = (dx * k.c - dz * k.s + k.bow * along * along) / k.wide;
    if (across > 4.5 || across < -3) continue;
    h += k.deep * (1 - t * t) ** 2 * (Math.exp(-across * across) - 0.62 * Math.exp(-(((across - 1.9) / 1.3) ** 2)));
  }
  return h;
}

/** 늘어진 천의 세로 주름 (0 ~ 1). 폭과 깊이가 자리마다 다름 */
const flutes = (c: number, seed: number) => (0.5 + 0.5 * Math.sin(c * 31 + 3.4 * noise(c * 3.3, seed, 31) + 1.3 * Math.sin(c * 9.1 + seed) + seed)) * clamp01(0.55 + 0.9 * noise(c * 3.7, seed, 8));

/** 옆으로 늘어진 천 안쪽의 침대 옆판까지 (매트리스 겉면에서). 끝단은 늘 이 바깥에 걸림 */
const CLEAR = 0.036;

/** 이불 겉면이 매트리스에서 떠 있는 높이: 윗면은 솜이 부풀고 주름이 지며, 옆은 얇게 꺾였다가 아래로 갈수록 바깥으로 벌어져 옆판을 덮음 */
function duvet(s: Spot): number {
  const loft = 0.039 + 0.012 * noise(s.x * 2.3 + 4, s.z * 1.9, 3) + 0.007 * noise(s.x * 5.1, s.z * 4.4 + 7, 5) + crumple(s.x, s.z);
  const side = lerp(0.019, CLEAR + 0.007, ease(0, 0.1, s.hang)) + 0.01 * ease(0.01, 0.12, s.hang) * flutes(s.along, 2.1) + 0.014 * (4 * (s.nx * s.nz) ** 2) * ease(-0.01, 0.08, s.hang);
  return lerp(loft, side, ease(0.3, 1, s.over));
}

/** 이불 골의 그늘 */
const inFold = (s: Spot) => 0.26 * clamp01(-crumple(s.x, s.z) / 0.007) * (1 - s.over) + 0.3 * ease(0.02, 0.12, s.hang) * (1 - flutes(s.along, 2.1)) ** 2;

/** 천 끝의 도톰한 단: 가장자리에서 r 안쪽까지 둥글게 말려 아래에 닿음 */
const hem = (edge: number, r: number) => Math.sqrt(1 - (1 - Math.min(1, edge / r)) ** 2);
/** 끝단이 가라앉는 높이: 윗면에서는 아래 천 속으로 살짝, 옆에서는 옆판에 걸칠 만큼만 */
const sunk = (s: Spot, lift: number, round: number) => lerp(lerp(lift * 0.35, CLEAR, ease(0.4, 1, s.over) * ease(0, 0.06, s.hang)), lift, round);

/** 천의 가로 눈금: 끝단 → 늘어진 옆 → 꺾이는 모서리 → 윗면 → 반대쪽. left·right = 옆으로 늘어진 길이 */
function across(w: number, left: number, right: number, cell: number, roll: number) {
  const cx = w / 2 - CORNER;
  const side = (hang: number) => {
    const end = cx + FLAT + TURN + hang;
    return [...[0, 0.28, 1].map((k) => end - roll * k), ...ticks(end - roll, cx + FLAT + TURN, 0.035).slice(1), ...ticks(cx + FLAT + TURN, cx + FLAT, 0.024).slice(1)];
  };
  return chain(side(left).map((v) => -v), ticks(-cx - FLAT, cx + FLAT, Math.max(cell, w / 46)), side(right).reverse());
}

/** 천 위의 한 점을 겉면에서 lift 만큼 띄움 */
const raise = (s: Spot, lift: number, drop = 0): [number, number, number] => [s.x + s.nx * lift, s.y + s.ny * lift - drop, s.z + s.nz * lift];

/* ---------- 겹마다의 형상 ---------- */

/** 네 귀가 둥근 네모 둘레의 점과 바깥 방향 (+x → +z → -x → -z 순서). 곧은 변은 cell 간격으로 나눔 */
function outline(w: number, d: number, r: number, seg: number, cell: number): [x: number, z: number, nx: number, nz: number][] {
  const out: [number, number, number, number][] = [];
  ([[1, -1], [1, 1], [-1, 1], [-1, -1]] as const).forEach(([sx, sz], i) => {
    for (let j = 0; j <= seg; j++) {
      const a = ((i - 1 + j / seg) * Math.PI) / 2;
      out.push([sx * (w / 2 - r) + Math.cos(a) * r, sz * (d / 2 - r) + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
    }
    // 다음 귀까지의 곧은 변
    const [x, z, nx, nz] = out[out.length - 1];
    const len = (i % 2 ? w : d) - r * 2;
    const n = Math.max(1, Math.round(len / cell));
    for (let j = 1; j < n; j++) out.push([x - nz * ((len * j) / n), z + nx * ((len * j) / n), nx, nz]);
  });
  return [...out, out[0]];
}

/** 매트리스 몸통: 위아래 둘레가 둥글고 옆면이 살짝 부푼 통. 윗면은 시트와 이불에 덮이므로 둘레만 만듦 */
function mattress({ w, d, top, thick }: Block) {
  const loop = outline(w, d, CORNER, 4, 0.5);
  const r = BEND;
  const bottom = top - thick;
  // [안으로 들어온 거리, 높이]
  const rows: [number, number][] = [
    [r + 0.1, top],
    ...[1, 2, 3].map((k): [number, number] => [r - Math.sin((k * Math.PI) / 6) * r, top - r + Math.cos((k * Math.PI) / 6) * r]),
    [-0.003, (top + bottom) / 2],
    ...[3, 1].map((k): [number, number] => [0.03 - Math.sin((k * Math.PI) / 6) * 0.03, bottom + 0.03 - Math.cos((k * Math.PI) / 6) * 0.03]),
    [0.05, bottom],
    // 밑면까지 막아, 침대 밑으로 햇빛이 새지 않게
    [1, bottom],
  ];
  let around = 0;
  const along = loop.map((p, i) => (around += i ? Math.hypot(p[0] - loop[i - 1][0], p[1] - loop[i - 1][1]) : 0));
  return new Skin().grid(loop.length - 1, rows.length - 1, (i, j) => {
    const [x, z, nx, nz] = loop[i];
    const [inset, y] = rows[j];
    if (inset === 1) return [0, y, 0, 0, 0, 0.5];
    return [x - nx * inset, y, z - nz * inset, along[i], y, 0.5 * (1 - ease(bottom, bottom + 0.07, y))];
  }, true);
}

/** 둥근 네모로 남는 그늘 (베개가 눌러앉은 자리 등) */
export interface Mark {
  x: number;
  z: number;
  w: number;
  d: number;
  deep: number;
}
const pressed = (x: number, z: number, marks: readonly Mark[]) =>
  marks.reduce((most, m) => Math.max(most, m.deep * (1 - ease(0.72, 1.25, (Math.abs((x - m.x) / (m.w / 2)) ** 4 + Math.abs((z - m.z) / (m.d / 2)) ** 4) ** 0.25))), 0);

/** 이불을 접은 선의 자리 (q). 한쪽을 더 넉넉하게 젖혀 살짝 비스듬함 */
interface Turndown {
  /** 접힌 모서리와, 접어 넘긴 단의 폭 */
  q: number;
  deep: number;
  skew: number;
}
const foldAt = (f: Turndown, p: number) => f.q + f.skew * 0.35 * p + 0.006 * Math.sin(p * 6.1 + 1);
const hemAt = (f: Turndown, p: number) => foldAt(f, p) + f.deep + f.skew * p + 0.007 * Math.sin(p * 8.7);

/** 매트리스를 감싼 시트: 이불이 덮지 않는 머리맡만. 네 귀를 당긴 잔주름이 짐 */
function sheet(b: Block, fold: Turndown, marks: readonly Mark[]) {
  const ps = across(b.w, b.thick - BEND - 0.02, b.thick - BEND - 0.02, 0.075, 0.004);
  // 머리맡 쪽으로도 매트리스 밑까지 감싸 내려감: 늘어진 면 → 꺾이는 모서리 → 윗면
  const edge = b.d / 2 - CORNER + FLAT;
  const wrap = chain(ticks(-edge - TURN - (b.thick - BEND - 0.02), -edge - TURN, 0.12), ticks(-edge - TURN, -edge, 0.024));
  const ts = [0.14, 0.28, 0.42, 0.56, 0.7, 0.82, 0.92, 1];
  return new Skin().grid(ps.length - 1, wrap.length + ts.length - 1, (i, j) => {
    const p = ps[i];
    const q = j < wrap.length ? wrap[j] : lerp(-edge, foldAt(fold, p) + 0.05, ts[j - wrap.length]);
    const s = lay(b, p, q);
    // 네 귀에서는 천이 겹쳐 조금 더 떠 있음
    const wave = 0.0045 + 0.0035 * noise(s.x * 9, s.z * 6, 9) * (1 - s.over) + 0.002 * ease(0, 0.05, s.hang) * Math.sin(s.along * 47) + 0.032 * (s.nx * s.nz) ** 2;
    const shade = 1 - (1 - pressed(s.x, s.z, marks)) * (1 - 0.5 * ease(0.12, 0, foldAt(fold, p) - q - 0.02)) * (1 - 0.35 * ease(0.05, b.thick, s.hang));
    const [x, y, z] = raise(s, wave);
    return [x, Math.max(y, b.top - b.thick + 0.016), z, p, q, shade] as Vert;
  });
}

/** 이불 겉감: 접힌 단 아래에서 발치까지. 세로 눈금은 접힌 단의 선을 따라가다가 발치로 갈수록 곧아짐 */
function quilt(b: Block, fold: Turndown, hang: number, cell: number) {
  const ps = across(b.w, hang, hang, cell, 0.02);
  const end = b.d / 2 - CORNER + FLAT + TURN + hang;
  const start = fold.q + fold.deep;
  const line = [...chain([-0.05, -0.012, 0.004, 0.02], ticks(0.02, b.d / 2 - CORNER + FLAT - start, cell), ticks(b.d / 2 - CORNER + FLAT - start, b.d / 2 - CORNER + FLAT + TURN - start, 0.024), ticks(b.d / 2 - CORNER + FLAT + TURN - start, end - start - 0.02, 0.035)), end - start - 0.0056, end - start];
  const last = end - start;
  return new Skin().grid(ps.length - 1, line.length - 1, (i, j) => {
    const p = ps[i];
    const t = line[j];
    const q = start + t + (hemAt(fold, p) - start) * (1 - ease(0.05, 0.75, t));
    const s = lay(b, p, q);
    const edge = Math.min(ps[ps.length - 1] - p, p - ps[0], last - t);
    const lift = sunk(s, duvet(s), hem(edge, 0.02));
    // 단의 높이가 자리마다 조금씩 다름
    const drop = 0.01 * ease(0.03, hang, s.hang) * noise(s.along * 3.4, 1, 4);
    const under = 0.55 * (1 - ease(-0.01, 0.045, t));
    return [...raise(s, lift, drop), p, q, 1 - (1 - under) * (1 - inFold(s)) * (1 - 0.3 * (1 - hem(edge, 0.02)))] as Vert;
  });
}

/** 머리맡에서 한 번 접어 넘긴 이불: 통통하게 말린 모서리 → 안감이 보이는 윗겹 → 이불 위에 얹힌 끝단 */
function turndown(b: Block, fold: Turndown, hang: number, cell: number) {
  const ps = across(b.w, hang - 0.006, hang - 0.006, cell, 0.014);
  const extra = (s: Spot) => lerp(0.02 + 0.006 * noise(s.x * 4.3, s.z * 5 + 2, 13), 0.0075, ease(0.3, 1, s.over));
  const roll = 7;
  const flat = 7;
  const close = [0.6, 0.25, 0];
  return new Skin().grid(ps.length - 1, roll + flat + close.length, (i, j) => {
    const p = ps[i];
    const edge = Math.min(ps[ps.length - 1] - p, p - ps[0]);
    const thin = hem(edge, 0.014);
    const [q0, q1] = [foldAt(fold, p), hemAt(fold, p)];
    const along = lay(b, p, q0 + 0.05);
    const full = sunk(along, duvet(along) + extra(along), thin);
    if (j <= roll) {
      // 말린 모서리: 아래(시트에 닿는 곳)에서 앞으로 돌아 윗면까지 반원
      const a = (j / roll) * Math.PI;
      const q = q0 + (full / 2) * (1 - Math.sin(a) * 1.15);
      const s = lay(b, p, q);
      const lift = lerp(0.004, full, (1 - Math.cos(a)) / 2);
      return [...raise(s, lift), p, q0 - full * (1 - j / roll), 0.5 * (1 - ease(0, 0.55, j / roll)) + inFold(along) * 0.4] as Vert;
    }
    const k = j - roll;
    const q = k <= flat ? lerp(q0 + full / 2, q1 - 0.016, k / flat) : q1 - 0.016 * close[k - flat - 1];
    const s = lay(b, p, q);
    const gone = k <= flat ? 1 : hem(0.016 * close[k - flat - 1], 0.016);
    const lift = sunk(s, duvet(s) + extra(s) * gone - (1 - gone) * 0.004, thin);
    return [...raise(s, lift), p, q, inFold(s) * 0.7 + 0.3 * (1 - gone)] as Vert;
  });
}

interface Throw {
  q: number;
  wide: number;
  /** 비뚤게 놓인 정도 */
  turn: number;
  /** 양옆으로 늘어진 길이 */
  left: number;
  right: number;
}

/** 블랭킷 양쪽 단에 짜 넣은 줄무늬의 자리 (가장자리에서 m) */
const STRIPES: readonly [number, number][] = [[0.05, 0.064]];

/** 발치에 걸쳐 둔 얇은 블랭킷. 살짝 비뚤게 놓이고 양쪽이 다른 길이로 늘어지며, 끝에 술이 달림 */
function throwOver(b: Block, { q, wide, turn, left, right }: Throw, cell: number) {
  const ps = across(b.w, left, right, cell, 0.01);
  const edgeMarks = [0, 0.0028, 0.01, ...STRIPES.flatMap(([from, to]) => [from - 0.002, from, to, to + 0.002])];
  const inner = edgeMarks[edgeMarks.length - 1];
  const ts = chain(edgeMarks, ticks(inner, wide - inner, cell), edgeMarks.map((v) => wide - v).reverse());
  const spot = (p: number, t: number) => {
    const at = q + (t - wide / 2) * (1 + 0.1 * noise(p * 2.2, 3, 21)) + turn * p + 0.01 * Math.sin(p * 5.3);
    return { at, s: lay(b, p, at) };
  };
  const skin = new Skin().grid(ps.length - 1, ts.length - 1, (i, j) => {
    const [p, t] = [ps[i], ts[j]];
    const { at, s } = spot(p, t);
    const edge = Math.min(ps[ps.length - 1] - p, p - ps[0], t, wide - t);
    const ripple = 0.004 * noise(s.x * 9 + 3, s.z * 7, 17) * (1 - s.over);
    const far = Math.min(t, wide - t);
    const stripe = STRIPES.some(([from, to]) => far > from - 1e-6 && far < to + 1e-6) ? 0.42 : 0;
    return [...raise(s, sunk(s, duvet(s) + lerp(0.004, 0.0125 + ripple, hem(edge, 0.01)), edge > 0 ? 1 : 0.4)), p, at, 1 - (1 - stripe) * (1 - inFold(s) * 0.8) * (1 - 0.22 * (1 - hem(edge, 0.01)))] as Vert;
  });
  // 술: 늘어진 양 끝에 매단 실타래
  const roll = dice(5.1);
  const n = Math.round(wide / 0.021);
  for (const end of [ps[0], ps[ps.length - 1]]) {
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n) * wide;
      const { s } = spot(end, t);
      const [x, y, z] = raise(s, duvet(s) + 0.004);
      const [len, sway] = [0.034 + roll() * 0.01, (roll() - 0.5) * 0.012];
      skin.grid(3, 2, (i, j): Vert => {
        const a = (i / 3) * Math.PI * 2;
        const r = [0.0028, 0.0056, 0.003][j];
        const down = [0, 0.55, 1][j];
        // 옆면을 따라 늘어지므로 아래 = -y
        return [x + Math.cos(a) * r * s.nz + Math.sin(a) * r * s.nx, y - len * down + 0.003, z + Math.cos(a) * r * s.nx + Math.sin(a) * r * s.nz + sway * down, i * 0.004, len * down, 0.1 + 0.15 * (1 - down)];
      }, end > 0);
    }
  }
  return skin;
}

/* ---------- 한 벌 ---------- */

const LINEN = '#f4f1ea';

interface BeddingProps {
  /** 매트리스 크기와 윗면 높이 · 두께. 머리맡 = -z, 가운데 원점 */
  w: number;
  d: number;
  top: number;
  thick: number;
  /** 이불 색과, 이불에 맞춘 블랭킷·쿠션 색 */
  duvet: string;
  throwColor: string;
  cushion: string;
  /** 기댈 헤드보드의 앞면에서 매트리스 머리맡 끝까지의 거리. 없으면(저상형) 베개를 눕힘 */
  board?: number;
}

export function Bedding({ w, d, top, thick, duvet: color, throwColor, cushion, board }: BeddingProps) {
  const block: Block = { w, d, top, thick };
  const key = `${w}|${d}|${top}|${thick}`;
  const back = -d / 2;
  // 이불은 매트리스 옆면을 거의 다 덮고 프레임 바로 위까지 내려옴
  const hang = Math.max(0.03, Math.min(0.26, thick - BEND - 0.012));
  const cell = 0.036;
  const wide = w >= 1.15;
  const lean = board !== undefined;
  const fold: Turndown = { q: back + Math.min(lean ? 0.56 : 0.64, d * 0.34), deep: 0.25, skew: 0.07 };
  const pw = Math.min(0.66, wide ? (w - 0.06) / 2 : w - 0.2);
  const pd = 0.43;
  // 헤드보드가 있으면 세워 기대고, 없으면 눕혀 둠. 퀸(115cm 이상)은 나란히, 싱글은 포갬
  const pillows = lean
    ? wide
      ? [-1, 1].map((s) => ({ x: s * (pw / 2 + 0.012), y: 0.17, z: back + 0.155, tilt: 0.98, turn: s * -0.035 }))
      : [
          { x: -0.02, y: 0.185, z: back + 0.12, tilt: 1.1, turn: 0.02 },
          { x: 0.03, y: 0.15, z: back + 0.255, tilt: 0.84, turn: -0.055 },
        ]
    : wide
      ? [-1, 1].map((s) => ({ x: s * (pw / 2 + 0.012), y: 0.034, z: back + 0.26, tilt: 0.045, turn: s * -0.035 }))
      : [
          { x: -0.02, y: 0.034, z: back + 0.24, tilt: 0.03, turn: 0.02 },
          { x: 0.03, y: 0.148, z: back + 0.228, tilt: 0.06, turn: -0.055 },
        ];
  const marks: Mark[] = pillows.map((p) => ({ x: p.x, z: lean ? back + 0.16 : p.z, w: pw, d: lean ? 0.34 : pd, deep: 0.55 }));
  const small = wide ? 0.42 : 0.38;
  // 눕힌 베개에 기댄 쿠션은 밑변을 접힌 단 앞에 두고, 나란한 베개 위로는 더 눕고 포갠 베개 앞에서는 더 섬
  const rest = wide ? 0.6 : 0.86;
  const accent = { x: w * (wide ? 0.13 : 0.16), y: lean ? 0.155 : small * 0.5 * Math.sin(rest) + 0.01, z: back + (lean ? (wide ? 0.335 : 0.42) : (wide ? 0.655 : 0.668) - small * 0.5 * Math.cos(rest)), tilt: lean ? 0.9 : rest, turn: -0.2 };
  const cover = beddingMat(color);
  const lining = beddingMat(mixColor(color, LINEN, 0.8));
  const base = useSharedGeometry(`mattress|${key}`, () => mattress(block).build());
  const under = useSharedGeometry(`sheet|${key}|${JSON.stringify([fold, marks])}`, () => sheet(block, fold, marks).build());
  const main = useSharedGeometry(`quilt|${key}|${hang}|${JSON.stringify(fold)}`, () => quilt(block, fold, hang, cell).build());
  const turned = useSharedGeometry(`turndown|${key}|${hang}|${JSON.stringify(fold)}`, () => turndown(block, fold, hang, cell).build());
  const runner = { q: d / 2 - Math.min(0.42, d * 0.22), wide: 0.42, turn: -0.055, left: Math.min(hang * 0.94, hang - 0.03), right: hang * 0.62 };
  const across = useSharedGeometry(`throw|${key}|${hang}|${JSON.stringify(runner)}`, () => throwOver(block, runner, 0.042).build());
  return (
    <>
      <Cloth geometry={base} material={beddingMat('#ebe6dc')} />
      <Cloth geometry={under} material={beddingMat('#fbfaf6')} />
      <Cloth geometry={main} material={cover} />
      <Cloth geometry={turned} material={lining} />
      <Cloth geometry={across} material={fabricMat(throwColor)} />
      {pillows.map((p, i) => (
        <Pillow key={i} w={pw} d={pd} t={lean ? 0.17 : 0.15} below={lean ? 0.5 : 0.3} flange={0.022} pinch={0.05} seed={i * 2.7 + 1} position={[p.x, top + p.y, p.z]} rotation={[p.tilt, p.turn, 0]} material={i && !wide ? lining : beddingMat('#fbfaf6')} />
      ))}
      <Pillow w={small} d={small} t={0.15} pinch={0.08} chop={0.02} seed={6.3} position={[accent.x, top + accent.y, accent.z]} rotation={[accent.tilt, accent.turn, 0]} material={fabricMat(cushion)} welt={fabricMat(cushion)} />
    </>
  );
}

const Cloth = (p: { geometry: BufferGeometry; material: Material }) => <mesh {...p} castShadow receiveShadow />;
