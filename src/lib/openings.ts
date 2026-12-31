import { DEFAULT_OPENINGS } from '../data/mockLayout';
import type { CurtainState, DoorHinge, DoorOpening, DoorSwingDir, Opening, Room, Wall, WindowDressing, WindowOpening, WindowTreatment } from '../types/layout';
import { normalizeColor } from './colors';
import { clamp, hingeAtStart, snap } from './geometry';

/**
 * 문·창문(개구부) 배치 규칙 (순수 함수).
 * - 모든 위치는 벽 시작점(위/아래 벽은 왼쪽 끝, 좌/우 벽은 위쪽 끝) 기준 offset(cm)
 * - 벽 모서리에서 10cm 이상 안쪽, 같은 벽 개구부끼리 10cm 이상 간격
 * - 문 높이 ≤ 천장고, 창대 높이 + 창 높이 ≤ 천장고 (천장과 맞닿지 않게 5cm 여유)
 */

/** 위치·크기 버튼 한 번에 바뀌는 양 (cm) */
export const OPENING_STEP = 5;
/** 벽 모서리에서 떨어져야 하는 최소 거리 */
export const EDGE_MARGIN = 10;
/** 같은 벽 개구부 사이 최소 간격 */
export const OPENING_GAP = 10;
/** 개구부 위로 남겨 둘 최소 벽 높이 */
export const HEAD_MARGIN = 5;
/** 창대 높이가 이 이하이면 바닥까지 닿는 통창(베란다 창)으로 표현 */
export const FLOOR_WINDOW_SILL = 10;

export const DOOR_LIMITS = { width: { min: 60, max: 120 }, height: { min: 180, max: 230 } } as const;
export const WINDOW_LIMITS = { width: { min: 60 }, height: { min: 60 }, sillHeight: { min: 0, max: 150 } } as const;

export const DOOR_DEFAULT = { width: 90, height: 210, hinge: 'right' as DoorHinge, swing: 'inward' as DoorSwingDir };
export const WINDOW_DEFAULT = { width: 120, height: 120, sillHeight: 90 };

/**
 * 방 하나에 둘 수 있는 개수. 가장 작은 방(200×200cm)은 벽마다 최소 폭(60cm) 두 개씩, 모두 8개까지 들어가므로
 * 이 안에서는 방을 어떻게 줄여도 서로 겹치지 않는다. 창마다 유리·커튼·햇살을 그리므로 휴대폰 3D 속도도 지켜 줌
 */
export const MAX_OPENINGS: Record<Opening['kind'], number> = { door: 3, window: 5 };

export interface OpeningPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  sillHeight?: number;
}

export const DOOR_PRESETS: OpeningPreset[] = [
  { id: 'slim', label: '슬림', width: 80, height: 210 },
  { id: 'standard', label: '표준', width: 90, height: 210 },
  { id: 'wide', label: '와이드', width: 100, height: 210 },
];

export const WINDOW_PRESETS: OpeningPreset[] = [
  { id: 'standard', label: '표준창', width: 120, height: 120, sillHeight: 90 },
  { id: 'wide', label: '넓은창', width: 180, height: 120, sillHeight: 90 },
  { id: 'floor', label: '통창', width: 200, height: 200, sillHeight: 10 },
];

export const OPENING_LABEL: Record<Opening['kind'], string> = { window: '창문', door: '문' };

export interface NumRange {
  min: number;
  max: number;
  /** 최대값이 종류 한계가 아니라 방 크기(벽 길이·천장고) 때문에 줄어든 경우 */
  byRoom: boolean;
}

export const WALLS: Wall[] = ['N', 'E', 'S', 'W'];

export const wallLength = (wall: Wall, room: Room) => (wall === 'N' || wall === 'S' ? room.width : room.depth);

/** 평면에서 벽 시작점(offset 0)이 왼쪽인 벽: 위·아래 벽 (좌·우 벽은 시작점이 위쪽) */
export const isHorizontalWall = (wall: Wall) => wall === 'N' || wall === 'S';

/** 도면 기준 벽 이름 (평면 위쪽 = N) */
export const WALL_PLAN_LABEL: Record<Wall, string> = { N: '위쪽 벽', E: '오른쪽 벽', S: '아래쪽 벽', W: '왼쪽 벽' };

/** 도면 기준 벽 시작/끝 방향 이름: 위·아래 벽은 왼쪽/오른쪽, 좌·우 벽은 위쪽/아래쪽 */
export const wallEnds = (wall: Wall): [string, string] => (isHorizontalWall(wall) ? ['왼쪽', '오른쪽'] : ['위쪽', '아래쪽']);

export { hingeAtStart };

/** 벽 시작점 쪽에 경첩을 두려면 어느 쪽(left/right)인지 */
export function hingeFor(wall: Wall, atStart: boolean): DoorHinge {
  const startIsLeft = wall === 'N' || wall === 'E';
  return startIsLeft === atStart ? 'left' : 'right';
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const TREATMENTS: WindowTreatment[] = ['none', 'chiffon', 'blackout', 'double', 'blind', 'roller'];
const CURTAIN_STATES: CurtainState[] = ['open', 'half', 'closed'];

/** 창문 스타일 (이전 저장본처럼 값이 없으면 없음) */
export const treatmentOf = (win: Pick<WindowOpening, 'treatment'>): WindowTreatment => win.treatment ?? 'none';

/** 커튼·블라인드 값만 골라 담음. 없는 값은 넣지 않음 */
export const dressingOf = ({ treatment, curtainColor, curtainState }: WindowDressing): WindowDressing => ({ ...(treatment && { treatment }), ...(curtainColor && { curtainColor }), ...(curtainState && { curtainState }) });

/** 저장본의 커튼 값에서 모르는 값과 기본값(열림)을 뺌 */
export const sanitizeDressing = (v: WindowDressing): WindowDressing =>
  dressingOf({ treatment: TREATMENTS.find((t) => t === v.treatment), curtainColor: normalizeColor(v.curtainColor), curtainState: CURTAIN_STATES.find((c) => c === v.curtainState && c !== 'open') });

/**
 * 저장본 호환: 이전 버전에 없던 필드(문 높이·열림 방향, 'start'/'end' 경첩, 창 높이·창대 높이)를 기본값으로 채움.
 * 창문 스타일은 비워 두면 '없음'으로 그리고, 모르는 값은 버린다.
 * 이미 올바른 개구부는 같은 객체를 그대로 돌려준다.
 */
export function sanitizeOpening(op: Opening): Opening {
  const raw = op as unknown as Record<string, unknown>;
  if (op.kind === 'window') {
    const sillHeight = isNum(raw.sillHeight) ? raw.sillHeight : WINDOW_DEFAULT.sillHeight;
    const height = isNum(raw.height) ? raw.height : WINDOW_DEFAULT.height;
    const { treatment, curtainColor, curtainState, ...rest } = op;
    const dressing = sanitizeDressing(op);
    if (sillHeight === op.sillHeight && height === op.height && dressing.treatment === treatment && dressing.curtainColor === curtainColor && dressing.curtainState === curtainState) return op;
    return { ...rest, sillHeight, height, ...dressing } satisfies WindowOpening;
  }
  let hinge: DoorHinge;
  if (raw.hinge === 'left' || raw.hinge === 'right') hinge = raw.hinge;
  else if (raw.hinge === 'start' || raw.hinge === 'end') hinge = hingeFor(op.wall, raw.hinge === 'start');
  else hinge = DOOR_DEFAULT.hinge;
  const swing: DoorSwingDir = raw.swing === 'outward' ? 'outward' : 'inward';
  const height = isNum(raw.height) ? raw.height : DOOR_DEFAULT.height;
  if (hinge === op.hinge && swing === op.swing && height === op.height) return op;
  return { ...op, hinge, swing, height } satisfies DoorOpening;
}

/** 같은 벽의 다른 개구부들 */
const sameWall = (op: Opening, others: Opening[], wall: Wall = op.wall) => others.filter((o) => o.id !== op.id && o.wall === wall);

/** 벽에서 다른 개구부(+간격)와 모서리 여백을 뺀 빈틈들 [시작, 끝] */
function gapsOn(op: Opening, room: Room, openings: Opening[], wall: Wall): [number, number][] {
  const gaps: [number, number][] = [];
  let from = EDGE_MARGIN;
  for (const o of sameWall(op, openings, wall).sort((a, b) => a.offset - b.offset)) {
    gaps.push([from, o.offset - OPENING_GAP]);
    from = Math.max(from, o.offset + o.width + OPENING_GAP);
  }
  gaps.push([from, wallLength(wall, room) - EDGE_MARGIN]);
  return gaps;
}

/**
 * 벽 위 가로 폭 범위: 모서리와 같은 벽의 다른 개구부 사이 빈틈 안에서.
 * here 면 지금 놓인 빈틈(폭을 늘려도 이웃을 넘지 않게), 아니면 그 벽에서 가장 넓은 빈틈
 */
export function widthRange(op: Opening, room: Room, openings: Opening[], here = false): NumRange {
  const gaps = gapsOn(op, room, openings, op.wall);
  const mine = here && gaps.find(([a, b]) => op.offset >= a - 0.5 && op.offset + op.width <= b + 0.5);
  const space = mine ? mine[1] - mine[0] : Math.max(...gaps.map(([a, b]) => b - a));
  const kindMax = op.kind === 'door' ? DOOR_LIMITS.width.max : Infinity;
  const kindMin = op.kind === 'door' ? DOOR_LIMITS.width.min : WINDOW_LIMITS.width.min;
  const max = Math.max(kindMin, Math.floor(Math.min(kindMax, space)));
  return { min: kindMin, max, byRoom: space < kindMax };
}

/** 예전 규칙의 최대 폭: 빈틈이 나뉜 것은 보지 않고 벽 길이에서 이웃들의 폭만 뺌 (예전 방을 열 때만) */
function savedWidthMax(op: Opening, room: Room, openings: Opening[]): number {
  const space = sameWall(op, openings).reduce((left, o) => left - o.width - OPENING_GAP, wallLength(op.wall, room) - EDGE_MARGIN * 2);
  const [min, max] = op.kind === 'door' ? [DOOR_LIMITS.width.min, DOOR_LIMITS.width.max] : [WINDOW_LIMITS.width.min, Infinity];
  return Math.max(min, Math.floor(Math.min(max, space)));
}

/** 높이 범위: 문은 180~230cm, 창은 60cm~(천장고-창대) */
export function heightRange(op: Opening, room: Room): NumRange {
  const top = room.wallHeight - HEAD_MARGIN;
  if (op.kind === 'door') {
    const max = Math.min(DOOR_LIMITS.height.max, top);
    return { min: Math.min(DOOR_LIMITS.height.min, max), max, byRoom: top < DOOR_LIMITS.height.max };
  }
  const max = Math.max(WINDOW_LIMITS.height.min, top - op.sillHeight);
  return { min: WINDOW_LIMITS.height.min, max, byRoom: true };
}

/** 창대 높이 범위: 0~150cm, 창 높이 60cm가 들어갈 만큼만 */
export function sillRange(room: Room): NumRange {
  const roomMax = room.wallHeight - HEAD_MARGIN - WINDOW_LIMITS.height.min;
  const max = Math.min(WINDOW_LIMITS.sillHeight.max, roomMax);
  return { min: WINDOW_LIMITS.sillHeight.min, max, byRoom: roomMax < WINDOW_LIMITS.sillHeight.max };
}

/** 벽 위 위치(offset) 범위 */
export function offsetRange(op: Pick<Opening, 'width'>, wall: Wall, room: Room): NumRange {
  const L = wallLength(wall, room);
  return { min: EDGE_MARGIN, max: Math.max(EDGE_MARGIN, L - EDGE_MARGIN - op.width), byRoom: true };
}

const clampTo = (v: number, r: NumRange) => clamp(Math.round(v), r.min, r.max);

/** 치수(폭·높이·창대)를 방·벽 범위 안으로 (위치는 그대로) */
export function clampOpeningSize<T extends Opening>(op: T, room: Room, openings: Opening[], asSaved = false): T {
  const range = widthRange(op, room, openings);
  const width = clampTo(op.width, asSaved ? { ...range, max: savedWidthMax(op, room, openings) } : range);
  if (op.kind === 'door') {
    const height = clampTo(op.height, heightRange(op, room));
    return width === op.width && height === op.height ? op : { ...op, width, height };
  }
  const sillHeight = clampTo(op.sillHeight, sillRange(room));
  const height = clampTo(op.height, heightRange({ ...op, sillHeight }, room));
  return width === op.width && height === op.height && sillHeight === op.sillHeight ? op : { ...op, width, height, sillHeight };
}

/**
 * 원하는 offset 에서 가장 가까운 빈 자리 (모서리 여백 + 다른 개구부와의 간격 유지).
 * 들어갈 자리가 없으면 null.
 */
export function freeOffset(width: number, desired: number, L: number, blocked: [number, number][]): number | null {
  const lo = EDGE_MARGIN;
  const hi = L - EDGE_MARGIN - width;
  if (hi < lo - 1e-6) return null;
  const fits = (o: number) =>
    o >= lo - 1e-6 &&
    o <= hi + 1e-6 &&
    blocked.every(([a, b]) => o + width + OPENING_GAP <= a + 1e-6 || o >= b + OPENING_GAP - 1e-6);
  const candidates = [clamp(desired, lo, hi)];
  for (const [a, b] of blocked) candidates.push(a - OPENING_GAP - width, b + OPENING_GAP);
  let best: number | null = null;
  for (const c of candidates) {
    if (!fits(c)) continue;
    if (best === null || Math.abs(c - desired) < Math.abs(best - desired)) best = c;
  }
  return best;
}

/**
 * 개구부를 (다른 벽으로 옮기는 경우 포함) 벽 위 원하는 위치에 놓음.
 * 치수를 벽에 맞게 줄이고, 모서리·다른 개구부를 피해 가장 가까운 빈 자리로. 자리가 없으면 null.
 */
export function placeOpening<T extends Opening>(op: T, wall: Wall, desiredOffset: number, room: Room, openings: Opening[], asSaved = false): T | null {
  const moved = { ...op, wall };
  const sized = clampOpeningSize(moved, room, openings, asSaved);
  const blocked = sameWall(sized, openings, wall).map((o) => [o.offset, o.offset + o.width] as [number, number]);
  const offset = freeOffset(sized.width, Math.round(desiredOffset), wallLength(wall, room), blocked);
  if (offset === null) return null;
  return { ...sized, offset };
}

/**
 * 여러 개구부를 차례로 배치하며 겹침·벽 밖 이탈을 해소 (방 크기 변경·저장본 불러오기 후).
 * 자리가 없으면 다른 벽 중 가장 긴 벽의 가운데로 옮기고, 어느 벽에도 없으면 모두 최소 폭으로 다시 줄 세운다.
 * loading: 저장본을 열 때. 문·창문을 더할 수 없던 때의 방(하나씩)은 그때 규칙 그대로 놓아 모습이 달라지지 않게 함
 */
export function fitOpenings(openings: Opening[], room: Room, loading = false): Opening[] {
  const asSaved = loading && openings.length <= 2;
  const placed: Opening[] = [];
  for (const [i, op] of openings.entries()) {
    let next = placeOpening(op, op.wall, op.offset, room, placed, asSaved);
    if (!next) {
      const walls = WALLS.filter((w) => w !== op.wall).sort((a, b) => wallLength(b, room) - wallLength(a, room));
      for (const w of walls) {
        // 그 벽에 원래 있던 것은 밀어내지 않음
        const others = asSaved ? placed : [...placed, ...openings.slice(i + 1).filter((o) => o.wall === w)];
        next = placeOpening(op, w, (wallLength(w, room) - op.width) / 2, room, others, asSaved);
        if (next) break;
      }
    }
    if (!next && !asSaved) return packOpenings(openings, room);
    placed.push(next ?? clampOpeningSize(op, room, placed, true));
  }
  // 바뀐 것이 없으면 같은 배열 유지 (불필요한 렌더·기록 방지)
  return placed.every((p, i) => p === openings[i] || shallowEqual(p, openings[i])) ? openings : placed;
}

/** 빈틈이 흩어져 자리가 나지 않을 때: 되도록 원래 벽에, 최소 폭으로 나란히 놓음 */
function packOpenings(openings: Opening[], room: Room): Opening[] {
  const slim = WINDOW_LIMITS.width.min;
  const room4 = (wall: Wall) => Math.floor((wallLength(wall, room) - EDGE_MARGIN * 2 + OPENING_GAP) / (slim + OPENING_GAP));
  const rows: Record<Wall, Opening[]> = { N: [], E: [], S: [], W: [] };
  for (const op of openings) {
    const wall = [op.wall, ...WALLS].find((w) => rows[w].length < room4(w)) ?? op.wall;
    rows[wall].push(op);
  }
  const spots = new Map<string, { wall: Wall; offset: number }>();
  for (const wall of WALLS) {
    rows[wall].sort((a, b) => a.offset - b.offset).forEach((op, i) => spots.set(op.id, { wall, offset: EDGE_MARGIN + i * (slim + OPENING_GAP) }));
  }
  return openings.map((op) => ({ ...clampOpeningSize(op, room, []), width: slim, ...spots.get(op.id) }));
}

function shallowEqual(a: object, b: object) {
  const ka = Object.keys(a) as (keyof typeof a)[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/** 개구부의 기본 위치·크기 (같은 id 의 초기값, 없으면 종류별 기본 치수를 현재 벽 가운데에). 커튼·블라인드는 그대로 둠 */
export function defaultOpening(op: Opening, room: Room): Opening {
  const base = DEFAULT_OPENINGS.find((o) => o.id === op.id && o.kind === op.kind);
  if (base) return op.kind === 'window' && op.treatment ? ({ ...base, ...dressingOf(op) } as WindowOpening) : base;
  if (op.kind === 'door') {
    return { ...op, ...DOOR_DEFAULT, offset: (wallLength(op.wall, room) - DOOR_DEFAULT.width) / 2 };
  }
  return { ...op, ...WINDOW_DEFAULT, offset: (wallLength(op.wall, room) - WINDOW_DEFAULT.width) / 2 };
}

/**
 * 폭을 바꿀 때 기준 위치: 벽 모서리에 붙어 있던 쪽은 그 모서리를 유지, 아니면 가운데 유지.
 * (+/− 를 반복해도 위치가 조금씩 밀리지 않게)
 */
export function resizedOffset(op: Opening, newWidth: number, room: Room): number {
  const L = wallLength(op.wall, room);
  const atStart = op.offset <= EDGE_MARGIN + 0.5;
  const atEnd = op.offset + op.width >= L - EDGE_MARGIN - 0.5;
  if (atStart && !atEnd) return op.offset;
  if (atEnd && !atStart) return op.offset + op.width - newWidth;
  return op.offset + (op.width - newWidth) / 2;
}

/** 드래그·슬라이더 위치를 5cm 단위로 */
export const snapOffset = (v: number) => snap(v, OPENING_STEP);

/** 바닥까지 닿는 통창인지 */
export const isFloorWindow = (op: Opening): boolean => op.kind === 'window' && op.sillHeight <= FLOOR_WINDOW_SILL;

/** 프리셋과 같은 치수인지 */
export function activeOpeningPreset(op: Opening): string | null {
  const list = op.kind === 'door' ? DOOR_PRESETS : WINDOW_PRESETS;
  const hit = list.find(
    (p) => p.width === op.width && p.height === op.height && (op.kind === 'door' || p.sillHeight === op.sillHeight),
  );
  return hit?.id ?? null;
}
