import type { Room, Wall } from '../../types/layout';

/** cm → m */
export const M = (cm: number) => cm / 100;

/** 방 바닥 높이 (월드 y): 카메라 타깃보다 살짝 아래 */
export const FLOOR_Y = -0.02;

/** 2D 평면 좌표(cm, 좌상단 원점) → 3D 월드 좌표(m, 방 중심 원점). 2D y는 3D z. */
export function toWorld(x: number, y: number, room: Room): [number, number] {
  return [M(x - room.width / 2), M(y - room.depth / 2)];
}

/** toWorld 의 반대: 3D 월드 좌표(m) → 2D 평면 좌표(cm) */
export function toPlan(x: number, z: number, room: Room): [number, number] {
  return [x * 100 + room.width / 2, z * 100 + room.depth / 2];
}

/**
 * 벽 로컬 좌표계: 로컬 +x = 벽을 따라, 로컬 +y = 위, 로컬 +z = 방 안쪽.
 * flip=true 인 벽은 로컬 u가 2D offset 방향과 반대 → u = L - offset.
 */
export function wallTransform(wall: Wall, room: Room) {
  const W = M(room.width);
  const D = M(room.depth);
  switch (wall) {
    case 'N':
      return { position: [-W / 2, 0, -D / 2] as const, rotationY: 0, length: room.width, flip: false };
    case 'S':
      return { position: [W / 2, 0, D / 2] as const, rotationY: Math.PI, length: room.width, flip: true };
    case 'W':
      return { position: [-W / 2, 0, D / 2] as const, rotationY: Math.PI / 2, length: room.depth, flip: true };
    case 'E':
      return { position: [W / 2, 0, -D / 2] as const, rotationY: -Math.PI / 2, length: room.depth, flip: false };
  }
}

/** 2D offset/width → 벽 로컬 u 구간 (cm) */
export function wallSpan(offset: number, width: number, length: number, flip: boolean): [number, number] {
  return flip ? [length - offset - width, length - offset] : [offset, offset + width];
}
