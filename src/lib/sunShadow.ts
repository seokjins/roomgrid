import { offWall } from './interiorView';
import { sunHitsWall, type SunState } from './sun';
import type { Opening, Room } from '../types/layout';
import { VERANDA_GAP, beyond } from './veranda';

/**
 * 햇빛 그림자 카메라의 범위 (순수 함수, 단위 m · 방 중심 원점).
 * 그림자 맵의 칸 수는 정해져 있으므로, 담는 범위를 꼭 필요한 만큼으로 줄일수록 그림자 한 칸이 작아져 또렷해진다.
 */

/** 해에서 방 중심까지의 가장 짧은 거리 (m) */
const SUN_NEAREST = 10;
/** 범위 둘레에 남기는 그림자 맵 칸 수 (경계를 부드럽게 읽을 때 밖으로 나가지 않게) */
const BORDER = 6;
/** 범위의 크기를 이 단위로 올림 (m). 해가 움직이는 동안 칸 크기가 매 프레임 바뀌지 않게 */
const SPAN = 0.05;

type V = readonly [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface SunFrame {
  left: number;
  right: number;
  bottom: number;
  top: number;
  near: number;
  far: number;
}

/** 해가 보는 화면의 가로·세로·앞뒤 축 (Three.js 그림자 카메라의 lookAt 과 같은 방향) */
function sunAxes(back: V): [V, V, V] {
  const h = Math.hypot(back[0], back[2]) || 1;
  const right: V = [back[2] / h, 0, -back[0] / h];
  const up: V = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
  return [right, up, back];
}

/** 방 상자의 여덟 모서리. grow 만큼 벽 바깥으로 넓히고, 베란다가 있으면 그쪽은 베란다 끝까지 */
function corners(room: Room, openings: Opening[], grow: number): V[] {
  const [w, h, d] = [room.width / 200 + grow, room.wallHeight / 100, room.depth / 200 + grow];
  const door = beyond(openings);
  if (door) {
    const out = (VERANDA_GAP + door.veranda.depth) / 100;
    const [x0, x1, z0, z1] = [door.wall === 'W' ? -w - out : -w, door.wall === 'E' ? w + out : w, door.wall === 'N' ? -d - out : -d, door.wall === 'S' ? d + out : d];
    return [x0, x1].flatMap((x) => [0, h].flatMap((y) => [z0, z1].map((z): V => [x, y, z])));
  }
  return [-w, w].flatMap((x) => [0, h].flatMap((y) => [-d, d].map((z): V => [x, y, z])));
}

/** 해에서 방 중심까지의 거리. 8~10m 방은 가까운 모서리가 해 뒤로 넘어가 그림자가 끊기지 않게 그만큼 더 물러남 */
export const sunDistance = (room: Room, openings: Opening[], wall: number) => Math.max(SUN_NEAREST, Math.max(...corners(room, openings, wall).map((p) => Math.hypot(...p))) + 1);

/** 해가 드는 창마다 벽 두께만큼의 구멍 여덟 모서리 */
function holes(sun: SunState, room: Room, openings: Opening[], wall: number): V[] {
  return openings.flatMap((o) => {
    if (o.kind !== 'window' || !sunHitsWall(sun, o.wall)) return [];
    const hole = (win: Pick<Opening, 'offset' | 'width'> & { sillHeight: number; height: number }, back: number) =>
      [win.offset, win.offset + win.width].flatMap((u) =>
        [-back, -back - wall].flatMap((depth) => {
          const p = offWall(o.wall, u, depth, room);
          return [win.sillHeight / 100, (win.sillHeight + win.height) / 100].map((y): V => [p.x, y, p.z]);
        }),
      );
    if (!o.veranda) return hole(o, 0);
    // 유리 중문과 그 너머 베란다 바깥창
    const back = (VERANDA_GAP + o.veranda.depth) / 100;
    return [...hole(o, 0), ...o.veranda.outer.flatMap((w) => hole(w, back))];
  });
}

/**
 * 실내뷰: 햇살은 창 구멍으로만 들어오므로 해가 드는 창의 구멍에만 꼭 맞춤. 그 밖은 모두 벽과 천장의 그늘이고, 드는 창이 없으면 null.
 * 전체뷰: 바깥 벽까지 보이므로 방 상자의 대각선 경계에 맞춤.
 */
export function sunFrame(sun: SunState, room: Room, openings: Opening[], inside: boolean, wall: number, mapSize: number): SunFrame | null {
  const [right, up, back] = sunAxes(sun.direction);
  const box = corners(room, openings, wall);
  const shape = inside ? holes(sun, room, openings, wall) : box;
  if (!shape.length) return null;
  const range = (points: V[], axis: V) => {
    const at = points.map((p) => dot(p, axis));
    return [Math.min(...at), Math.max(...at)] as const;
  };
  const fit = (axis: V): [number, number] => {
    const [lo, hi] = range(shape, axis);
    const span = Math.ceil((hi - lo) / (1 - (2 * BORDER) / mapSize) / SPAN) * SPAN;
    // 가운데를 그림자 맵의 한 칸 단위로만 옮겨 경계가 자잘하게 떨리지 않게 함
    const texel = span / mapSize;
    const mid = Math.round((lo + hi) / 2 / texel) * texel;
    return [mid - span / 2, mid + span / 2];
  };
  const [l, r] = fit(right);
  const [b, t] = fit(up);
  const front = range(shape, back)[1];
  const rear = range(box, back)[0];
  const away = sunDistance(room, openings, wall);
  return { left: l, right: r, bottom: b, top: t, near: Math.max(0.1, away - front - 0.12), far: away - rear + 0.05 };
}
