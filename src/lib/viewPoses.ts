import { PerspectiveCamera, Vector3 } from 'three';
import type { Furniture, Opening, Room } from '../types/layout';
import { isFloorDecor } from '../data/furnitureCatalog';
import { footprint } from './geometry';

/** 3D 시트 캡처용 시점 계산 (월드 좌표 m, 방 중심 원점). 모든 값은 방 크기에 비례해 계산 */

export type ShotKind = 'persp' | 'top' | 'corner';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  /** 세로 시야각 (deg) */
  fov: number;
}

const M = (cm: number) => cm / 100;
/** 벽 두께(RoomShell 과 동일) + 받침 슬래브 여유 */
const SHELL = 0.16;
const BASE_FOV = 42;

/** 방 외곽 상자(벽 두께 포함)의 8개 꼭짓점 */
function roomCorners(room: Room): Vector3[] {
  const hw = M(room.width) / 2 + SHELL;
  const hd = M(room.depth) / 2 + SHELL;
  const H = M(room.wallHeight);
  const pts: Vector3[] = [];
  for (const x of [-hw, hw]) for (const y of [-0.08, H]) for (const z of [-hd, hd]) pts.push(new Vector3(x, y, z));
  return pts;
}

/**
 * 시선 방향(dir: 타깃→카메라)과 시야각이 정해졌을 때, 방 전체가 화면 안에 margin 만큼 여백을 두고
 * 들어오는 가장 가까운 거리를 이분 탐색으로 찾고, 투영된 상자가 화면 중앙에 오도록 타깃을 보정.
 */
function fitPose(room: Room, dir: Vector3, aspect: number, fov: number, margin = 0.86): CameraPose {
  const cam = new PerspectiveCamera(fov, aspect, 0.05, 200);
  const corners = roomCorners(room);
  const target = new Vector3(0, M(room.wallHeight) * 0.3, 0);
  const d = dir.clone().normalize();

  const place = (dist: number) => {
    cam.position.copy(target).addScaledVector(d, dist);
    cam.up.set(0, 1, 0);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
  };
  const bounds = () => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of corners) {
      const p = c.clone().project(cam);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    return { minX, maxX, minY, maxY };
  };
  const fits = (dist: number) => {
    place(dist);
    const b = bounds();
    return b.maxX - b.minX <= margin * 2 && b.maxY - b.minY <= margin * 2;
  };

  let dist = 1;
  for (let pass = 0; pass < 3; pass++) {
    let lo = 0.5;
    let hi = 60;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    dist = hi;
    // 투영된 상자 중심이 화면 중앙에 오도록 타깃을 카메라 평면에서 이동
    place(dist);
    const b = bounds();
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const halfH = Math.tan((fov * Math.PI) / 360) * dist;
    const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    target.addScaledVector(right, cx * halfH * aspect).addScaledVector(up, cy * halfH);
  }
  place(dist);
  return { position: cam.position.toArray() as CameraPose['position'], target: target.toArray() as CameraPose['target'], fov };
}

/** 대각선 투시: 남동쪽 위에서 방 안을 내려다봄 (남·동쪽 벽은 단면 처리되어 안이 보임) */
export function perspectivePose(room: Room, aspect: number): CameraPose {
  const az = (35 * Math.PI) / 180;
  const el = (38 * Math.PI) / 180;
  const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  return fitPose(room, dir, aspect, BASE_FOV, 0.92);
}

/** 탑뷰: 방 정중앙 위에서 수직으로 (화면 위쪽 = 북쪽, 2D 평면도와 같은 방향) */
export function topPose(room: Room, aspect: number): CameraPose {
  return fitPose(room, new Vector3(0, 1, 0.001), aspect, BASE_FOV, 0.9);
}

const CORNER_FOV = 56;
/** 카메라를 벽에서 띄우는 거리 (m) */
const CORNER_INSET = 0.3;
const EYE_HEIGHT = 1.55;
/** 시선 타깃: 반대편 모서리를 방 중심 쪽으로 15% 당긴 지점 */
const TARGET_PULL = 0.85;

type Rect = { x: number; y: number; w: number; h: number };

/** 카메라(cx,cy)에서 (dx,dy) 방향(단위벡터)을 볼 때 사각형이 화면 가로에서 차지하는 비율 (0~1) */
function screenCoverage(cx: number, cy: number, dx: number, dy: number, tanHalf: number, r: Rect): number {
  const pts = [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x, r.y + r.h],
    [r.x + r.w, r.y + r.h],
  ];
  let lo = Infinity;
  let hi = -Infinity;
  let anyFront = false;
  for (const [px, py] of pts) {
    const vx = px - cx;
    const vy = py - cy;
    const fwd = vx * dx + vy * dy;
    const side = -vx * dy + vy * dx;
    // 카메라 뒤쪽 꼭짓점은 해당 방향 화면 끝까지 걸쳐 있다고 봄
    const u = fwd > 1 ? side / fwd / tanHalf : side >= 0 ? Infinity : -Infinity;
    if (fwd > 1) anyFront = true;
    lo = Math.min(lo, u);
    hi = Math.max(hi, u);
  }
  if (!anyFront) return 0;
  const a = Math.max(-1, lo);
  const b = Math.min(1, hi);
  return b > a ? (b - a) / 2 : 0;
}

/** 점에서 사각형까지 최단 거리 */
function distToRect(x: number, y: number, r: Rect): number {
  const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
  const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/**
 * 코너뷰: 방 안쪽 모서리(벽에서 30cm 안쪽, 눈높이 155cm)에서 대각선 반대편을 바라봄.
 * 키 큰 가구(옷장·책장 등) 안에 카메라가 들어가거나 가까이서 화면을 크게 가리는 모서리는 피하고,
 * 창문 반대편 모서리를 우선해 창과 햇빛이 화면에 들어오게 함.
 */
export function cornerPose(room: Room, openings: Opening[], furniture: Furniture[], aspect: number): CameraPose {
  const tanHalf = Math.tan((CORNER_FOV * Math.PI) / 360) * aspect;
  const W = room.width;
  const D = room.depth;
  const insetCm = CORNER_INSET * 100;
  const rects = furniture.filter((f) => !isFloorDecor(f.type)).map((f) => ({ f, r: footprint(f) }));
  const windowWalls = new Set(openings.filter((o) => o.kind === 'window').map((o) => o.wall));
  const eye = Math.min(EYE_HEIGHT, M(room.wallHeight) - 0.35);

  const corners = [
    { x: insetCm, y: insetCm, walls: ['N', 'W'] },
    { x: W - insetCm, y: insetCm, walls: ['N', 'E'] },
    { x: insetCm, y: D - insetCm, walls: ['S', 'W'] },
    { x: W - insetCm, y: D - insetCm, walls: ['S', 'E'] },
  ];

  const segHitsRect = (ax: number, ay: number, bx: number, by: number, r: { x: number; y: number; w: number; h: number }) => {
    // 선분을 촘촘히 샘플링해 사각형 통과 여부 판단 (가구 수가 적어 충분)
    for (let t = 0.08; t <= 0.92; t += 0.04) {
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
    }
    return false;
  };

  let best = corners[0];
  let bestScore = Infinity;
  for (const c of corners) {
    const opp = { x: W - c.x, y: D - c.y };
    // 실제 시선 방향 (아래 반환값의 타깃과 동일하게 계산)
    const tgt = { x: W / 2 + (opp.x - W / 2) * TARGET_PULL, y: D / 2 + (opp.y - D / 2) * TARGET_PULL };
    const len = Math.hypot(tgt.x - c.x, tgt.y - c.y) || 1;
    const dx = (tgt.x - c.x) / len;
    const dy = (tgt.y - c.y) / len;
    let score = 0;
    for (const { f, r } of rects) {
      const pad = 20;
      const inside = c.x > r.x - pad && c.x < r.x + r.w + pad && c.y > r.y - pad && c.y < r.y + r.h + pad;
      // 눈높이보다 높은 가구 안에 카메라가 끼면 탈락 수준 감점
      if (inside && f.h >= 120) score += 100;
      // 키 큰 가구가 시야 한가운데를 가리면 감점
      if (f.h >= 140 && segHitsRect(c.x, c.y, (c.x + opp.x) / 2, (c.y + opp.y) / 2, r)) score += 12;
      // 카메라 가까이 있는 키 큰 가구가 화면 가로의 20% 이상을 가리면 그만큼 감점 (가장자리 살짝 걸치는 건 허용)
      if (f.h >= 120) {
        const near = Math.min(1, Math.max(0, (240 - distToRect(c.x, c.y, r)) / 160));
        if (near > 0) score += Math.max(0, screenCoverage(c.x, c.y, dx, dy, tanHalf, r) - 0.2) * 30 * near;
      }
      // 모서리 근처가 가구로 붐비면 약간 감점 (앞이 트인 모서리 선호)
      if (Math.hypot(c.x - (r.x + r.w / 2), c.y - (r.y + r.h / 2)) < 90) score += 0.5;
    }
    // 창문이 있는 벽 쪽 모서리에서는 창을 등지게 되므로 감점
    if (c.walls.some((w) => windowWalls.has(w as Opening['wall']))) score += 3;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }

  const toWorld = (x: number, y: number): [number, number] => [M(x - W / 2), M(y - D / 2)];
  const [px, pz] = toWorld(best.x, best.y);
  // 반대편 모서리 쪽 바닥 근처를 바라봄 → 가구와 바닥이 화면 중심에 오도록 살짝 내려다봄
  const [tx, tz] = toWorld(W - best.x, D - best.y);
  return { position: [px, eye, pz], target: [tx * TARGET_PULL, 0.75, tz * TARGET_PULL], fov: CORNER_FOV };
}
