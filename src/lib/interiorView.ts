import type { Furniture, Opening, Rect, Room, Wall, WindowOpening } from '../types/layout';
import { takesFloor } from '../data/furnitureCatalog';
import { wallFrame } from './geometry';
import { opaqueParts, solidParts } from './innerWalls';
import { treatmentOf } from './openings';
import { mainWindow } from './sun';
import { VERANDA_GAP, beyond, roomItems } from './veranda';

/** 실내뷰(1인칭) 시점 계산 (순수 함수, 단위 m · 방 중심 원점 · +z = 도면 아래쪽) */

/** 사람 눈높이 */
export const EYE = 1.5;
/** 벽에서 이만큼 안쪽까지만 다가갈 수 있음 */
export const WALL_GAP = 0.2;
/** 커튼이 있는 창 쪽 벽은 커튼 폭만큼 더 띄움 */
const CURTAIN_GAP = 0.16;
/** 이보다 높은 가구는 눈앞을 막으므로 안으로 들어가지 못함 (cm) */
const TALL = 130;
const TALL_PAD = 0.14;

const D2R = Math.PI / 180;
/** 상하 각도: 내려다보기 -22° ~ 올려다보기 +18° */
export const PITCH = { min: -22 * D2R, max: 18 * D2R };

export interface InsidePose {
  x: number;
  z: number;
  /** 0 = 도면 위쪽(-z)을 봄, 커질수록 왼쪽으로 돎 (rad) */
  yaw: number;
  /** 음수 = 내려다봄 (rad) */
  pitch: number;
}

export type InsidePreset = 'corner1' | 'corner2' | 'door' | 'window';

/** short: 휴대폰의 한 줄 도구 막대에서 쓰는 이름 */
export const INSIDE_PRESETS: { id: InsidePreset; label: string; short: string }[] = [
  { id: 'corner1', label: '코너 광각 1', short: '광각 1' },
  { id: 'corner2', label: '코너 광각 2', short: '광각 2' },
  { id: 'door', label: '문 앞 첫인상', short: '문 앞' },
  { id: 'window', label: '창가 시점', short: '창가' },
];

/**
 * 고른 화각(세로 기준) → 화면 비율에 맞춘 실제 세로 화각 (도).
 * 아주 긴 화면은 옆이 지나치게 늘어나지 않게 좁히고, 좁은 화면(분할·휴대폰 세로)은 방 폭이 보이도록 위아래를 넓힌다.
 * 위아래로 아주 긴 화면(폭이 높이의 2/3 미만)은 80° 로는 방 폭이 모자라므로, 고른 화각에 따라 94° 까지 더 넓힌다.
 */
export function insideFov(fov: number, aspect: number): number {
  // 화면 크기를 아직 모르면(0) 0 으로 나누게 됨
  if (!(aspect > 0 && aspect < Infinity)) return fov;
  const half = Math.tan((fov * D2R) / 2);
  const t = half * Math.min(1, 1.9 / aspect) * Math.max(1, 1.2 / aspect);
  const tall = Math.min(1, Math.max(0, (0.66 - aspect) / 0.09));
  return Math.min(80 + 14 * tall * Math.min(1, Math.max(0, (fov - 45) / 20)), (2 * Math.atan(t)) / D2R);
}

/** 화면 가로로 보이는 각도의 절반 (rad) */
const halfWidth = (fov: number, aspect: number) => Math.atan(Math.tan((insideFov(fov, aspect) * D2R) / 2) * aspect);

export const forwardOf = (yaw: number): [number, number] => [-Math.sin(yaw), -Math.cos(yaw)];
export const rightOf = (yaw: number): [number, number] => [Math.cos(yaw), -Math.sin(yaw)];
const yawTo = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(-(to.x - from.x), -(to.z - from.z));

/** 가장 가까운 방향으로 도는 각도 차 */
export const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** 끝으로 갈수록 뻑뻑해지는 상하 각도 제한 */
export function softPitch(raw: number): number {
  const limit = raw < 0 ? -PITCH.min : PITCH.max;
  return Math.sign(raw) * limit * Math.tanh(Math.abs(raw) / limit);
}

export interface Walkable {
  /** 다닐 수 있는 범위 */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** 들어갈 수 없는 키 큰 가구 (여백 포함) */
  blocks: Rect[];
}

export function walkable(room: Room, openings: Opening[], furniture: Furniture[]): Walkable {
  const w = room.width / 200;
  const d = room.depth / 200;
  const gap = (wall: Wall) => WALL_GAP + (openings.some((o) => o.kind === 'window' && o.wall === wall && treatmentOf(o) !== 'none') ? CURTAIN_GAP : 0);
  const blocks = furniture
    .filter((f) => f.h >= TALL && takesFloor(f.type))
    .flatMap(solidParts)
    .map((r) => ({
      x: r.x / 100 - w - TALL_PAD,
      y: r.y / 100 - d - TALL_PAD,
      w: r.w / 100 + TALL_PAD * 2,
      h: r.h / 100 + TALL_PAD * 2,
    }));
  return { x0: -w + gap('W'), x1: w - gap('E'), z0: -d + gap('N'), z1: d - gap('S'), blocks };
}

/** 유리 중문의 문선에서 떨어져 지나가는 거리 (m) */
const DOOR_PAD = 0.22;

/** 걸어 다닐 수 있는 범위. 베란다가 있으면 유리 중문을 지나 베란다 끝까지 */
export function roamable(room: Room, openings: Opening[], furniture: Furniture[]): Walkable {
  const a = walkable(room, openings, furniture);
  const door = beyond(openings);
  if (!door) return a;
  const out = (VERANDA_GAP + door.veranda.depth) / 100;
  const [w, d] = [room.width / 200, room.depth / 200];
  const [from, to] = [door.offset / 100 + DOOR_PAD, (door.offset + door.width) / 100 - DOOR_PAD];
  // 방 쪽 여백에서 베란다 쪽 여백까지, 중문 양옆의 벽
  const thick = VERANDA_GAP / 100 + WALL_GAP;
  const far = 30;
  const flat = door.wall === 'N' || door.wall === 'S';
  const depth0 = { N: -d - thick, S: a.z1, W: -w - thick, E: a.x1 }[door.wall];
  const depth1 = { N: a.z0, S: d + thick, W: a.x0, E: w + thick }[door.wall];
  const start = flat ? -w : -d;
  const side = (p: number, q: number): Rect => (flat ? { x: p, y: depth0, w: q - p, h: depth1 - depth0 } : { x: depth0, y: p, w: depth1 - depth0, h: q - p });
  const reach = out - WALL_GAP;
  return {
    x0: door.wall === 'W' ? -w - reach : a.x0,
    x1: door.wall === 'E' ? w + reach : a.x1,
    z0: door.wall === 'N' ? -d - reach : a.z0,
    z1: door.wall === 'S' ? d + reach : a.z1,
    blocks: [...a.blocks, side(start - far, start + from), side(start + to, start + far)],
  };
}

const inBlock = (x: number, z: number, r: Rect) => x > r.x && x < r.x + r.w && z > r.y && z < r.y + r.h;
const clampTo = (a: Walkable, x: number, z: number) => ({ x: Math.min(a.x1, Math.max(a.x0, x)), z: Math.min(a.z1, Math.max(a.z0, z)) });
const isFree = (a: Walkable, x: number, z: number) => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && !a.blocks.some((r) => inBlock(x, z, r));

/** 벽과 키 큰 가구를 뚫지 않는 자리로. 가구 안이면 가장 가까운 바깥 면으로 밀어냄 */
export function keepInside(a: Walkable, x: number, z: number): { x: number; z: number } {
  // 숫자가 아닌 자리는 한 번 들어오면 계속 남아 화면이 비므로 방 가운데로
  if (!Number.isFinite(x + z)) [x, z] = [(a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2];
  let p = clampTo(a, x, z);
  for (let pass = 0; pass < 3; pass++) {
    const r = a.blocks.find((b) => inBlock(p.x, p.z, b));
    if (!r) return p;
    const outs = [
      { x: r.x, z: p.z },
      { x: r.x + r.w, z: p.z },
      { x: p.x, z: r.y },
      { x: p.x, z: r.y + r.h },
    ]
      .map((o) => clampTo(a, o.x, o.z))
      .filter((o) => !inBlock(o.x, o.z, r))
      .sort((o, q) => Math.hypot(o.x - p.x, o.z - p.z) - Math.hypot(q.x - p.x, q.z - p.z));
    if (!outs.length) break;
    p = outs[0];
  }
  return isFree(a, p.x, p.z) ? p : nearestFree(a, x, z);
}

/** 원을 넓혀 가며 찾은 가장 가까운 빈 자리 (가구가 겹겹이 막은 경우) */
function nearestFree(a: Walkable, x: number, z: number) {
  const start = clampTo(a, x, z);
  for (let r = 0.1; r < 6; r += 0.1) {
    for (let i = 0; i < 16; i++) {
      const p = { x: start.x + Math.cos((i / 8) * Math.PI) * r, z: start.z + Math.sin((i / 8) * Math.PI) * r };
      if (isFree(a, p.x, p.z)) return p;
    }
  }
  return start;
}

/** 두 자리 사이를 곧게 지나갈 때 키 큰 가구를 뚫는지 */
export function pathBlocked(a: Walkable, from: { x: number; z: number }, to: { x: number; z: number }): boolean {
  const steps = Math.max(20, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.15));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (a.blocks.some((r) => inBlock(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t, r))) return true;
  }
  return false;
}

/** 벽 위의 한 점(도면 cm)에서 방 안쪽으로 depth(m) 들어온 자리 */
export function offWall(wall: Wall, along: number, depth: number, room: Room) {
  const { origin, dir, normal } = wallFrame(wall, room);
  return {
    x: (origin.x + dir.x * along - room.width / 2) / 100 + normal.x * depth,
    z: (origin.y + dir.y * along - room.depth / 2) / 100 + normal.y * depth,
  };
}

/**
 * 쇼룸 실내뷰에서 고른 가구를 바라보는 시점. 지금 선 자리에서 보이면 고개만 돌리고,
 * 키 큰 가구에 가리거나 너무 가까우면 원탭 구도 자리 중 가장 가까운 곳으로 옮김
 */
export function insideFocus(
  now: InsidePose,
  target: { x: number; y: number; z: number; id: string },
  room: Room,
  openings: Opening[],
  furniture: Furniture[],
  aspect: number,
  fov: number,
): InsidePose {
  const others = walkable(room, openings, furniture.filter((f) => f.id !== target.id));
  const away = (p: { x: number; z: number }) => Math.hypot(target.x - p.x, target.z - p.z);
  const clear = (p: { x: number; z: number }) => away(p) > 1.1 && !pathBlocked(others, p, target);
  const spots = [now, ...INSIDE_PRESETS.map((p) => insidePreset(p.id, room, openings, furniture, aspect, fov)).sort((a, b) => Math.hypot(a.x - now.x, a.z - now.z) - Math.hypot(b.x - now.x, b.z - now.z))];
  const at = spots.find(clear) ?? now;
  const pitch = Math.atan2(target.y - EYE, Math.max(0.5, away(at)));
  return { x: at.x, z: at.z, yaw: yawTo(at, target), pitch: Math.min(PITCH.max, Math.max(PITCH.min, pitch)) * 0.8 };
}

type Spot = { x: number; z: number };

/** 구도를 고를 때 보는 것: 눈높이 근처까지 올라와 시야를 막는 가구와, 화면에 담고 싶은 창 */
interface Scenery {
  room: Room;
  area: Walkable;
  /** 시야를 막는 가구의 실제 자리 (m) */
  screens: Rect[];
  /** 렌즈 앞을 막으면 안 되는 키 큰 가구 */
  near: Rect[];
  windows: { wall: Wall; from: Spot; to: Spot }[];
  /** 화면 가로로 보이는 각도의 절반 */
  half: number;
}

/** 이보다 높은 가구는 뒤를 가림 (cm) */
const SCREEN = 115;
/** 렌즈 바로 앞: 이 거리 안에 키 큰(TALL) 가구가 화면에 걸리는 자리는 피함 (m) */
const LENS_CLEAR = 1.2;
/**
 * 모서리 구도의 내려다보는 각도 (도). 이만큼은 카메라를 거의 기울이지 않고 렌즈만 내려(insideCamera)
 * 벽 모서리는 곧게 선 채로, 마루와 가구 다리까지 화면에 들어온다.
 */
const CORNER_PITCH = -7;
/** 좌우로 훑는 시선 수 */
const RAYS = 25;

function sceneryOf(room: Room, openings: Opening[], furniture: Furniture[], aspect: number, fov: number): Scenery {
  const [w, d] = [room.width / 200, room.depth / 200];
  const box = (f: Furniture): Rect[] => opaqueParts(f).map((r) => ({ x: r.x / 100 - w, y: r.y / 100 - d, w: r.w / 100, h: r.h / 100 }));
  return {
    room,
    area: walkable(room, openings, furniture),
    screens: furniture
      .filter((f) => f.h >= SCREEN && takesFloor(f.type))
      .flatMap(box),
    near: furniture.filter((f) => f.h >= TALL && takesFloor(f.type)).flatMap(box),
    windows: openings
      .filter((o): o is WindowOpening => o.kind === 'window')
      .map((o) => ({ wall: o.wall, from: offWall(o.wall, o.offset, 0, room), to: offWall(o.wall, o.offset + o.width, 0, room) })),
    half: halfWidth(fov, aspect),
  };
}

/** (dx, dz) 방향으로 나아가 상자에 처음 닿는 거리. 안에서 출발하면 나가는 거리 */
function hit(at: Spot, dx: number, dz: number, x0: number, z0: number, x1: number, z1: number): [number, number] {
  const [ax, bx] = [(x0 - at.x) / (dx || 1e-9), (x1 - at.x) / (dx || 1e-9)];
  const [az, bz] = [(z0 - at.z) / (dz || 1e-9), (z1 - at.z) / (dz || 1e-9)];
  return [Math.max(Math.min(ax, bx), Math.min(az, bz)), Math.min(Math.max(ax, bx), Math.max(az, bz))];
}

/**
 * 이 자리에서 이쪽을 볼 때 얼마나 좋은 사진인지 (클수록 좋음).
 * 시야가 깊고 넓게 트이고 창이 화면에 들어오면 높고, 키 큰 가구가 바로 앞을 가리면 크게 깎인다.
 */
function rate(s: Scenery, at: Spot, yaw: number): number {
  const [w, d] = [s.room.width / 200, s.room.depth / 200];
  let score = 0;
  let glass = 0;
  let cramped = 0;
  let covered = 0;
  for (let i = 0; i < RAYS; i++) {
    const t = (i / (RAYS - 1)) * 2 - 1;
    const [dx, dz] = forwardOf(yaw - Math.atan(t * Math.tan(s.half)));
    const [, wall] = hit(at, dx, dz, -w, -d, w, d);
    let far = wall;
    for (const r of s.screens) {
      const [near, exit] = hit(at, dx, dz, r.x, r.y, r.x + r.w, r.y + r.h);
      if (exit > 0 && near < exit) far = Math.min(far, Math.max(0, near));
    }
    score += Math.min(far, 5);
    if (far < wall - 0.35) covered++;
    // 화면 안에서 렌즈 바로 앞에 걸리는 키 큰 가구: 가까울수록 크게 깎음
    let lens = LENS_CLEAR;
    for (const r of s.near) {
      const [near, exit] = hit(at, dx, dz, r.x, r.y, r.x + r.w, r.y + r.h);
      if (exit > 0 && near < exit) lens = Math.min(lens, Math.max(0, near));
    }
    cramped += (LENS_CLEAR - lens) / LENS_CLEAR;
    // 바로 앞을 가리는 가구나 벽은 화면을 통째로 잡아먹음 (가장자리에 살짝 걸치는 것은 덜 나쁨)
    if (far < 1.1) score -= (1.1 - far) * 7 * (1 - 0.45 * Math.abs(t));
    if (far === wall) {
      const p = { x: at.x + dx * wall, z: at.z + dz * wall };
      // 벽을 따라 비스듬히 스치는 창은 창틀만 길게 늘어나 보이므로 세지 않음
      if (s.windows.some((o) => Math.abs(o.from.x === o.to.x ? dx : dz) > 0.42 && Math.min(o.from.x, o.to.x) - 0.02 <= p.x && p.x <= Math.max(o.from.x, o.to.x) + 0.02 && Math.min(o.from.z, o.to.z) - 0.02 <= p.z && p.z <= Math.max(o.from.z, o.to.z) + 0.02)) glass++;
    }
  }
  // 화면 끝에서 잘린 창보다 창틀까지 온전히 들어온 창이 좋은 사진
  const side = (p: Spot) => {
    const a = turnTo(yaw, yawTo(at, p));
    return Math.abs(a) < 1.5 ? Math.tan(a) / Math.tan(s.half) : Math.sign(a) * 9;
  };
  const cut = glass > 0 && s.windows.some((o) => [o.from, o.to].filter((p) => Math.abs(side(p)) < 0.96).length === 1);
  // 키 큰 가구가 화면을 덮는 폭도 줄임 (옷장 정면이 한쪽을 통째로 가리지 않게)
  return score / RAYS + 1.1 * Math.min(1, glass / (RAYS * 0.22)) - 6 * (cramped / RAYS) - (cramped > 0 ? 0.5 : 0) - 1.8 * (covered / RAYS) - (cut ? 0.35 : 0);
}

/** 여러 자리와 방향 가운데 가장 좋은 구도. cost = 그 자리·방향에서 더 깎을 점수 */
function best(s: Scenery, spots: (Spot & { away?: number })[], aim: (at: Spot) => number, turns: number[], cost: (at: Spot, yaw: number) => number = () => 0) {
  let top = { at: spots[0], yaw: aim(spots[0]), score: -Infinity };
  spots.forEach((raw, i) => {
    const at = keepInside(s.area, raw.x, raw.z);
    for (const turn of turns) {
      const yaw = aim(at) + turn * D2R;
      // 비슷하면 원래 의도한 자리와 방향(목록 앞쪽)을 고름
      const score = rate(s, at, yaw) - (raw.away === undefined ? i * 0.012 : raw.away * 0.08) - Math.abs(turn) * 0.006 - cost(at, yaw);
      if (score > top.score) top = { at, yaw, score };
    }
  });
  return top;
}

const found = new Map<InsidePreset, { of: unknown[]; pose: InsidePose }>();

/** 구도 찾기. 같은 배치에서 여러 번 물어도(화면 전환·사진) 한 번만 계산 */
export function insidePreset(preset: InsidePreset, room: Room, openings: Opening[], furniture: Furniture[], aspect = 1.5, fov = 52): InsidePose {
  const of = [room, openings, furniture, aspect, fov];
  const last = found.get(preset);
  if (last && last.of.every((v, k) => v === of[k])) return { ...last.pose };
  const pose = findPreset(preset, room, openings, furniture, aspect, fov);
  found.set(preset, { of, pose });
  return { ...pose };
}

/** 원탭 구도 4개: 방 크기와 문·창문의 실제 위치, 시야를 가리는 가구에 맞춰 매번 다시 계산 */
function findPreset(preset: InsidePreset, room: Room, openings: Opening[], all: Furniture[], aspect: number, fov: number): InsidePose {
  const furniture = roomItems(all, room);
  const s = sceneryOf(room, openings, furniture, aspect, fov);
  const { x0, x1, z0, z1 } = s.area;
  const win = mainWindow(openings);
  const door = openings.find((o) => o.kind === 'door') ?? null;
  const pose = ({ at, yaw }: { at: Spot; yaw: number }, pitch: number): InsidePose => ({ ...at, yaw, pitch: pitch * D2R });

  if (preset === 'corner1' || preset === 'corner2') {
    // 모서리마다 벽을 따라 조금씩 옮겨 본 자리 중 가장 트인 곳. 시선은 대각선 맞은편
    const steps = [0, 0.3, 0.6, 0.9, 1.2];
    const corners = [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => {
        const spots = steps
          .flatMap((a) => steps.map((b) => ({ x: (sx < 0 ? x0 + a : x1 - a), z: sz < 0 ? z0 + b : z1 - b, away: a + b })))
          .filter((p) => p.away < 1.6)
          .sort((p, q) => p.away - q.away);
        return { sx, sz, ...best(s, spots, (p) => yawTo(p, { x: -sx * (room.width / 200) * 0.62, z: -sz * (room.depth / 200) * 0.62 }), [0, -9, 9, -18, 18]) };
      }),
    );
    const first = corners.reduce((a, b) => (b.score > a.score ? b : a));
    if (preset === 'corner1') return pose(first, CORNER_PITCH);
    // 두 번째 컷은 방의 다른 면을 담도록: 대각선 맞은편을 조금 더 쳐주고, 문 앞 구도와 거의 같은 컷은 피함
    const entry = door && insidePreset('door', room, openings, furniture, aspect, fov);
    const rest = corners
      .filter((c) => c !== first)
      .map((c) => {
        const facing = c.sx !== first.sx && c.sz !== first.sz ? 0.5 : 0;
        const same = entry && Math.hypot(entry.x - c.at.x, entry.z - c.at.z) < 1 && Math.abs(turnTo(entry.yaw, c.yaw)) < 0.45 ? 0.9 : 0;
        return { ...c, score: c.score + facing - same };
      });
    return pose(rest.reduce((a, b) => (b.score > a.score ? b : a)), CORNER_PITCH);
  }

  /** 벽에 붙은 자리에서 옆으로 조금씩 비켜 본 자리들 */
  const along = (wall: Wall, center: number, depth: number, slides: number[]) => slides.map((v) => offWall(wall, center + v * 100, depth, room));
  const windowAt = win && offWall(win.wall, win.offset + win.width / 2, 0, room);

  if (preset === 'door' && door) {
    const spots = along(door.wall, door.offset + door.width / 2, 0.36, [0, -0.25, 0.25]);
    // 문을 막 열고 들어선 눈: 창이 있으면 창 쪽, 없으면 방 한가운데
    const target = windowAt && win.wall !== door.wall ? { x: windowAt.x * 0.55, z: windowAt.z * 0.55 } : { x: 0, z: 0 };
    // 문이 모서리에 있으면 '코너 광각 1' 과 같은 사진이 되기 쉬우므로, 창을 더 마주 보는 쪽으로
    const corner = insidePreset('corner1', room, openings, furniture, aspect, fov);
    const same = (at: Spot, yaw: number) => (Math.hypot(at.x - corner.x, at.z - corner.z) < 0.8 ? 1.6 * Math.max(0, 1 - Math.abs(turnTo(corner.yaw, yaw)) / (15 * D2R)) : 0);
    return pose(best(s, spots, (p) => yawTo(p, target), [0, -8, 8, -16, 16, -24, 24], same), -6);
  }
  if (preset === 'door') {
    // 문이 없으면 창 맞은편에서 창을 바라봄
    const at = windowAt ? { x: -windowAt.x, z: -windowAt.z } : { x: 0, z: z1 };
    return pose(best(s, [at], (p) => yawTo(p, windowAt ?? { x: 0, z: 0 }), [0]), -6);
  }

  if (!win || !windowAt) {
    const at = door ? offWall(door.wall, door.offset + door.width / 2, 0, room) : { x: 0, z: z0 };
    return pose(best(s, [{ x: -at.x, z: -at.z }], (p) => yawTo(p, { x: at.x * 0.3, z: at.z * 0.3 }), [0]), -6);
  }
  // 창을 등지고 방 안쪽을 바라봄. 창이 한쪽에 치우쳐 있으면 트인 쪽으로 돌림
  const spots = along(win.wall, win.offset + win.width / 2, treatmentOf(win) === 'none' ? 0.3 : 0.45, [0, -0.35, 0.35]);
  return pose(best(s, spots, (p) => yawTo(p, { x: -windowAt.x * 0.4, z: -windowAt.z * 0.4 }), [0, -10, 10, -20, 20, -30, 30]), -6);
}
