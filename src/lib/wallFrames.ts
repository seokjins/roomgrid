import type { ArtStyle, Furniture, Opening, Room, Wall, WallFrame } from '../types/layout';
import { isWallMounted } from '../data/furnitureCatalog';
import { normalizeColor } from './colors';
import { clamp, footprint } from './geometry';
import { wallSpot } from './wallUnits';
import { HEAD_MARGIN, WALLS, WALL_PLAN_LABEL, wallLength, type NumRange } from './openings';

/** 벽걸이 액자 배치 규칙 (순수 함수). 위치 기준은 문·창문과 같은 벽 시작점 offset(cm) */

export const FRAME_LIMITS = { width: { min: 30, max: 160 }, height: { min: 30, max: 120 }, mountHeight: { min: 80, max: 200 } } as const;
export const FRAME_DEFAULT = { width: 50, height: 70, mountHeight: 125, artStyle: 'abstract' as ArtStyle };

/** 벽 모서리 여백 · 문·창 몰딩과의 간격 · 액자끼리의 간격 */
const EDGE = 5;
const OPENING_CLEAR = 8;
const FRAME_CLEAR = 3;

export const FRAME_PRESETS = [
  { id: 'a3', label: 'A3 소형', width: 35, height: 45 },
  { id: 'poster', label: '포스터 표준', width: 50, height: 70 },
  { id: 'gallery', label: '와이드 갤러리', width: 100, height: 70 },
  { id: 'square', label: '정사각', width: 60, height: 60 },
] as const;

export const ART_STYLES: { id: ArtStyle; label: string }[] = [
  { id: 'abstract', label: '미니멀 추상' },
  { id: 'botanical', label: '보태니컬 라인' },
  { id: 'architecture', label: '건축 그리드' },
  { id: 'landscape', label: '모노톤 풍경' },
];

export type FramePatch = Partial<Pick<WallFrame, 'width' | 'height' | 'mountHeight' | 'artStyle'>>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ceiling = (room: Room) => room.wallHeight - HEAD_MARGIN;

export function frameWidthRange(wall: Wall, room: Room): NumRange {
  const space = wallLength(wall, room) - EDGE * 2;
  return { min: FRAME_LIMITS.width.min, max: Math.min(FRAME_LIMITS.width.max, space), byRoom: space < FRAME_LIMITS.width.max };
}

export function frameHeightRange(room: Room): NumRange {
  const space = ceiling(room) - FRAME_LIMITS.mountHeight.min;
  return { min: FRAME_LIMITS.height.min, max: Math.min(FRAME_LIMITS.height.max, space), byRoom: space < FRAME_LIMITS.height.max };
}

export function mountRange(height: number, room: Room): NumRange {
  const space = ceiling(room) - height;
  return { min: FRAME_LIMITS.mountHeight.min, max: Math.min(FRAME_LIMITS.mountHeight.max, space), byRoom: space < FRAME_LIMITS.mountHeight.max };
}

export function frameOffsetRange(f: Pick<WallFrame, 'width'>, wall: Wall, room: Room): NumRange {
  return { min: EDGE, max: Math.max(EDGE, wallLength(wall, room) - EDGE - f.width), byRoom: true };
}

const within = (v: number, r: NumRange) => clamp(Math.round(v), r.min, r.max);

/** 치수·설치 높이·위치를 방 안으로. 액자가 천장에 닿으면 설치 높이를 먼저 낮춤 */
export function clampFrame(f: WallFrame, room: Room): WallFrame {
  const width = within(f.width, frameWidthRange(f.wall, room));
  const height = within(f.height, frameHeightRange(room));
  const mountHeight = within(f.mountHeight, mountRange(height, room));
  const offset = clamp(f.offset, EDGE, frameOffsetRange({ width }, f.wall, room).max);
  return width === f.width && height === f.height && mountHeight === f.mountHeight && offset === f.offset ? f : { ...f, width, height, mountHeight, offset };
}

/** 개구부의 세로 구간 [아래, 위] */
const openingSpan = (o: Opening): [number, number] => (o.kind === 'door' ? [0, o.height] : [o.sillHeight, o.sillHeight + o.height]);
const meets = (a: [number, number], b: [number, number], gap = 0) => a[0] < b[1] + gap - 0.01 && b[0] < a[1] + gap - 0.01;
const vertical = (f: WallFrame): [number, number] => [f.mountHeight, f.mountHeight + f.height];
const horizontal = (f: Pick<WallFrame, 'offset' | 'width'>): [number, number] => [f.offset, f.offset + f.width];

/** 이 액자와 같은 벽에서 실제로 겹치는 문·창문 */
export const frameOpeningOverlaps = (f: WallFrame, openings: Opening[]) =>
  openings.filter((o) => o.wall === f.wall && meets(horizontal(f), horizontal(o)) && meets(vertical(f), openingSpan(o)));

export const framesOverlap = (a: WallFrame, b: WallFrame) => a.wall === b.wall && meets(horizontal(a), horizontal(b)) && meets(vertical(a), vertical(b));

/**
 * 벽 위 원하는 위치에 놓되 같은 벽의 문·창문·다른 액자와 겹치지 않는 가장 가까운 자리로 보정.
 * 높이가 겹치지 않으면(문 위, 위아래로 건 액자) 같은 자리를 쓸 수 있다. 자리가 없으면 null.
 * avoid = 그 밖에 피할 벽 구간 (cm)
 */
export function placeFrame(f: WallFrame, wall: Wall, desired: number, room: Room, openings: Opening[], frames: WallFrame[], avoid: [number, number][] = []): WallFrame | null {
  const sized = clampFrame({ ...f, wall }, room);
  const v = vertical(sized);
  const blocked: [number, number][] = [
    ...avoid,
    ...openings.filter((o) => o.wall === wall && meets(v, openingSpan(o), OPENING_CLEAR)).map((o): [number, number] => [o.offset - OPENING_CLEAR, o.offset + o.width + OPENING_CLEAR]),
    ...frames.filter((o) => o.id !== f.id && o.wall === wall && meets(v, vertical(o), FRAME_CLEAR)).map((o): [number, number] => [o.offset - FRAME_CLEAR, o.offset + o.width + FRAME_CLEAR]),
  ];
  const { min, max } = frameOffsetRange(sized, wall, room);
  const want = clamp(Math.round(desired), min, max);
  let best: number | null = null;
  for (const c of [want, ...blocked.flatMap(([a, b]) => [a - sized.width, b])]) {
    if (c < min - 0.01 || c > max + 0.01) continue;
    if (blocked.some((b) => meets([c, c + sized.width], b))) continue;
    if (best === null || Math.abs(c - want) < Math.abs(best - want)) best = c;
  }
  return best === null ? null : { ...sized, offset: best };
}

/** 벽 바로 앞에 서서 이 높이의 액자를 가리는 키 큰 가구(책장·옷장·냉장고)와 벽걸이 에어컨의 벽 구간 */
function hiddenSpans(f: WallFrame, wall: Wall, room: Room, furniture: Furniture[]): [number, number][] {
  return furniture.flatMap((item) => {
    if (isWallMounted(item.type)) {
      const u = wallSpot(item, room);
      return u.wall === wall && meets(vertical(f), vertical(u)) ? [horizontal(u)] : [];
    }
    const r = footprint(item);
    const gap = { N: r.y, S: room.depth - r.y - r.h, W: r.x, E: room.width - r.x - r.w }[wall];
    if (item.h <= f.mountHeight || gap > 40) return [];
    return [wall === 'N' || wall === 'S' ? [r.x, r.x + r.w] : [r.y, r.y + r.h]] as [number, number][];
  });
}

/** 새 액자 자리: 키 큰 가구에 가리지 않는 벽 가운데부터, 그런 자리가 없으면 가구 뒤라도 빈 벽 */
export function findFrameSpot(f: WallFrame, room: Room, openings: Opening[], frames: WallFrame[], furniture: Furniture[]): WallFrame | null {
  for (const items of [furniture, []]) {
    for (const wall of ['N', 'W', 'E', 'S'] as Wall[]) {
      const spot = placeFrame(f, wall, (wallLength(wall, room) - f.width) / 2, room, openings, frames, hiddenSpans(f, wall, room, items));
      if (spot) return spot;
    }
  }
  return null;
}

/** 폭을 바꿀 때 가운데를 유지하되, 모서리에 붙어 있던 쪽은 그대로 */
export function resizedFrameOffset(f: WallFrame, width: number, room: Room): number {
  const { min, max } = frameOffsetRange(f, f.wall, room);
  if (f.offset <= min + 0.5) return f.offset;
  if (f.offset >= max - 0.5) return f.offset + f.width - width;
  return f.offset + (f.width - width) / 2;
}

/** 저장본 검사: 배열이 없거나 값이 깨진 액자는 버리고 빠진 속성은 기본값으로 */
export function sanitizeFrames(v: unknown): WallFrame[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  return v.flatMap((raw: unknown) => {
    if (typeof raw !== 'object' || raw === null) return [];
    const o = raw as Record<string, unknown>;
    if (typeof o.id !== 'string' || seen.has(o.id) || !WALLS.includes(o.wall as Wall) || !isNum(o.offset)) return [];
    seen.add(o.id);
    const color = normalizeColor(o.color);
    return [
      {
        id: o.id,
        wall: o.wall as Wall,
        offset: o.offset,
        width: isNum(o.width) ? o.width : FRAME_DEFAULT.width,
        height: isNum(o.height) ? o.height : FRAME_DEFAULT.height,
        mountHeight: isNum(o.mountHeight) ? o.mountHeight : FRAME_DEFAULT.mountHeight,
        artStyle: ART_STYLES.some((a) => a.id === o.artStyle) ? (o.artStyle as ArtStyle) : FRAME_DEFAULT.artStyle,
        ...(color && { color }),
      },
    ];
  });
}

/** 방 크기 변경: 가운데 있던 액자는 가운데, 모서리에 가까웠던 액자는 그 모서리와의 거리를 유지 */
export function fitFrames(frames: WallFrame[], from: Room, to: Room, openings: Opening[]): WallFrame[] {
  const same = from.width === to.width && from.depth === to.depth && from.wallHeight === to.wallHeight;
  const out: WallFrame[] = [];
  for (const f of frames) {
    if (same) {
      out.push(clampFrame(f, to));
      continue;
    }
    const before = wallLength(f.wall, from);
    const after = wallLength(f.wall, to);
    const end = before - f.offset - f.width;
    const offset = Math.abs(f.offset - end) <= 10 ? (after - f.width) / 2 : f.offset < end ? f.offset : after - f.width - end;
    out.push(placeFrame(f, f.wall, offset, to, openings, out) ?? clampFrame({ ...f, offset }, to));
  }
  return out;
}

export const frameSummary = (f: WallFrame) => `${f.width}×${f.height}cm · 설치 ${f.mountHeight} · ${WALL_PLAN_LABEL[f.wall]}`;
