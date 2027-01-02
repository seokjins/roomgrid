import { isMovableSeat, furnitureName, takesFloor } from '../data/furnitureCatalog';
import type { Furniture, Opening, Point, Rect, Room, Wall } from '../types/layout';
import { footprintParts, surfaceUnder } from './footprints';
import { beam, cornersOf, nearestPair, rectsOverlap, spanAt } from './geometry';
import { beyond, roomItems } from './veranda';

/**
 * 최소 통로 폭 (순수 함수).
 * 가구 각 면에서 바깥쪽으로 가장 먼저 닿는 가구·벽까지의 빈 거리를 5cm 간격으로 재고,
 * 사람이 지나갈 수 있는 구간(길이 40cm 이상, 폭 30cm 이상)만 통로로 본다.
 * 비스듬히 놓인 가구는 면끼리 마주 보지 않으므로, 벽이나 다른 가구까지 꼭짓점과 변 사이의 최단 거리로 잰다.
 * 30cm 미만 틈은 붙여 놓은 배치·죽은 공간으로 보고 제외. 의자는 쉽게 옮기므로, 러그는 밟고 지나가므로, 벽걸이 에어컨은 머리 위에 있으므로 장애물에서 제외.
 */

const STEP = 5;
/** 통로로 보는 최소 구간 길이 (사람 어깨 폭 근사) */
const MIN_RUN = 40;
/** 이보다 좁은 틈은 통로가 아님 */
const MIN_GAP = 30;
const EPS = 0.01;

export type PassageLevel = 'roomy' | 'ok' | 'narrow';

export interface Passage {
  /** 최소 통로 폭 (cm) */
  width: number;
  /** 통로 양쪽 대상 (예: '책상', '동쪽 벽') */
  from: string;
  to: string;
  level: PassageLevel;
}

/** 도면 기준 벽 이름 (방 방위를 바꾸면 실제 동서남북과 달라지므로 위·아래·좌·우로 표기) */
const WALL_LABEL: Record<Wall, string> = { N: '위쪽 벽', E: '오른쪽 벽', S: '아래쪽 벽', W: '왼쪽 벽' };

export const PASSAGE_LEVEL_LABEL: Record<PassageLevel, string> = { roomy: '여유', ok: '보통', narrow: '좁음' };

const levelOf = (w: number): PassageLevel => (w >= 75 ? 'roomy' : w >= 60 ? 'ok' : 'narrow');

interface Obstacle {
  rect: Rect;
  label: string;
}

/** 통로로 보는 구간 하나. 자리까지 알려 줘 치수 도면이 같은 값을 화살표로 그림 */
export interface PassageRun extends Passage {
  /** 잰 방향: 가구의 어느 면에서 바깥으로 쟀는지 */
  side: Wall;
  /** 통로가 차지하는 빈 바닥 (cm) */
  area: Rect;
  /** 비스듬한 가구 옆의 통로: 가장 좁은 곳의 양 끝점 */
  line?: readonly [Point, Point];
}

/** 축 하나로 일반화: along = 면을 따라가는 축, out = 면에서 바깥 방향 */
interface Side {
  wall: Wall;
  /** 면의 바깥 좌표 */
  edge: (r: Rect) => number;
  /** 반대편 장애물의 마주보는 좌표 */
  facing: (o: Rect) => number;
  /** 바깥 방향 부호 (+1: 좌표 증가 방향) */
  sign: 1 | -1;
  /** 면을 따라가는 구간 [시작, 끝] */
  span: (r: Rect) => [number, number];
  wallPos: (room: Room) => number;
}

const SIDES: Side[] = [
  { wall: 'E', edge: (r) => r.x + r.w, facing: (o) => o.x, sign: 1, span: (r) => [r.y, r.y + r.h], wallPos: (room) => room.width },
  { wall: 'W', edge: (r) => r.x, facing: (o) => o.x + o.w, sign: -1, span: (r) => [r.y, r.y + r.h], wallPos: () => 0 },
  { wall: 'S', edge: (r) => r.y + r.h, facing: (o) => o.y, sign: 1, span: (r) => [r.x, r.x + r.w], wallPos: (room) => room.depth },
  { wall: 'N', edge: (r) => r.y, facing: (o) => o.y + o.h, sign: -1, span: (r) => [r.x, r.x + r.w], wallPos: () => 0 },
];

/** 통로로 보는 모든 구간 (가구마다 네 면에서 잰 순서대로). openings 를 주면 벽 앞의 통로 가운데 베란다 유리 중문 앞인 것은 이름을 중문으로 알려 줌 (폭 계산은 같음) */
export function passageRuns(room: Room, all: Furniture[], openings: Opening[] = []): PassageRun[] {
  // 베란다는 드나드는 통로가 아니라 물건을 두는 자리라 방 안만 잼
  const furniture = roomItems(all, room);
  const obstacles: Obstacle[] = furniture
    .filter((f) => !isMovableSeat(f.type) && takesFloor(f.type) && !surfaceUnder(f, furniture))
    .flatMap((f) => footprintParts(f).map((rect) => ({ rect, label: furnitureName(f) })));

  const door = beyond(openings);
  /** 벽을 따라 from 부터 len 만큼이 반 넘게 유리 중문 앞인지 */
  const atDoor = (wall: Wall, from: number, len: number) => door?.wall === wall && Math.min(from + len, door.offset + door.width) - Math.max(from, door.offset) > len / 2;

  const runs: PassageRun[] = [];

  for (const ob of obstacles) {
    if (ob.rect.corners) continue;
    for (const side of SIDES) {
      const edge = side.edge(ob.rect);
      const [s0, s1] = side.span(ob.rect);
      // 5cm 간격 샘플마다 가장 가까운 장애물 → 같은 대상이 이어지는 구간으로 묶음
      let runTarget: string | null = null;
      let runGap = 0;
      let runLen = 0;
      let runStart = s0;
      const flush = () => {
        if (runTarget === null || runLen < MIN_RUN || runGap < MIN_GAP) return;
        const from = side.sign > 0 ? edge : edge - runGap;
        runs.push({
          width: runGap,
          from: ob.label,
          to: runTarget === WALL_LABEL[side.wall] && atDoor(side.wall, runStart, runLen) ? '베란다 중문' : runTarget,
          level: levelOf(runGap),
          side: side.wall,
          area: side.wall === 'E' || side.wall === 'W' ? { x: from, y: runStart, w: runGap, h: runLen } : { x: runStart, y: from, w: runLen, h: runGap },
        });
      };

      for (let s = s0; s < s1 - EPS; s += STEP) {
        const mid = Math.min(s + STEP / 2, s1 - EPS);
        let gap = (side.wallPos(room) - edge) * side.sign;
        let target: string | null = WALL_LABEL[side.wall];
        for (const other of obstacles) {
          if (other === ob) continue;
          if (other.rect.corners) {
            // 비스듬한 가구와의 사이는 아래에서 최단 거리로 재므로, 여기서는 시야만 막음
            const hit = spanAt(other.rect, side.wall === 'E' || side.wall === 'W' ? 'y' : 'x', mid);
            const g = hit && (hit[side.sign > 0 ? 0 : 1] - edge) * side.sign;
            if (g !== null && g >= -EPS && g < gap) [gap, target] = [g, null];
            continue;
          }
          const [o0, o1] = side.span(other.rect);
          if (mid <= o0 || mid >= o1) continue;
          const g = (side.facing(other.rect) - edge) * side.sign;
          if (g < -EPS) continue; // 이 면 뒤쪽(또는 겹친) 장애물
          if (g < gap) {
            gap = g;
            target = other.label;
          }
        }
        const len = Math.min(STEP, s1 - s);
        if (target === runTarget && Math.abs(gap - runGap) < EPS) {
          runLen += len;
        } else {
          flush();
          runTarget = target;
          runGap = gap;
          runLen = len;
          runStart = s;
        }
      }
      flush();
    }
  }
  return [...runs, ...slantedRuns(obstacles, room, atDoor)];
}

const WALLS: Wall[] = ['N', 'E', 'S', 'W'];
/** 벽을 방 바깥의 두꺼운 사각형으로 */
const wallRect = (wall: Wall, { width, depth }: Room): Rect =>
  wall === 'N' ? { x: 0, y: -50, w: width, h: 50 } : wall === 'S' ? { x: 0, y: depth, w: width, h: 50 } : wall === 'W' ? { x: -50, y: 0, w: 50, h: depth } : { x: width, y: 0, w: 50, h: depth };

/** 비스듬한 가구와 벽, 비스듬한 가구와 다른 가구 사이의 통로 */
function slantedRuns(obstacles: Obstacle[], room: Room, atDoor: (wall: Wall, from: number, len: number) => boolean): PassageRun[] {
  if (!obstacles.some((o) => o.rect.corners)) return [];
  const runs: PassageRun[] = [];
  const measure = (a: Obstacle, b: Obstacle) => {
    const { gap, from, to } = nearestPair(a.rect, b.rect);
    if (gap < MIN_GAP) return;
    const [ux, uy] = [(to.x - from.x) / gap, (to.y - from.y) / gap];
    // 통로 방향으로 두 가구가 나란한 길이
    const span = (r: Rect) => {
      const v = cornersOf(r).map((p) => p.y * ux - p.x * uy);
      return [Math.min(...v), Math.max(...v)];
    };
    const [p, q] = [span(a.rect), span(b.rect)];
    if (Math.min(p[1], q[1]) - Math.max(p[0], q[0]) < MIN_RUN) return;
    // 사이에 다른 가구가 끼어 있으면 그 가구와의 틈이 통로
    const sight = beam(from, to, 1);
    if (obstacles.some((o) => o !== a && o !== b && rectsOverlap(o.rect, sight))) return;
    runs.push({
      width: gap,
      from: a.label,
      to: b.label,
      level: levelOf(gap),
      side: Math.abs(ux) > Math.abs(uy) ? (ux > 0 ? 'E' : 'W') : uy > 0 ? 'S' : 'N',
      area: { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) },
      line: [from, to],
    });
  };
  obstacles.forEach((a, i) => {
    if (!a.rect.corners) return;
    for (const wall of WALLS) {
      const flat = wall === 'N' || wall === 'S';
      const label = atDoor(wall, flat ? a.rect.x : a.rect.y, flat ? a.rect.w : a.rect.h) ? '베란다 중문' : WALL_LABEL[wall];
      measure(a, { rect: wallRect(wall, room), label });
    }
    obstacles.forEach((b, j) => {
      if (j > i || (j < i && !b.rect.corners)) measure(a, b);
    });
  });
  return runs;
}

/** 가장 좁은 통로. 없으면 null */
export function minPassage(room: Room, all: Furniture[], openings: Opening[] = []): Passage | null {
  let best: Passage | null = null;
  for (const { width, from, to, level } of passageRuns(room, all, openings)) if (!best || width < best.width) best = { width: Math.round(width), from, to, level };
  return best;
}
