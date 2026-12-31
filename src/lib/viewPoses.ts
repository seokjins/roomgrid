import { PerspectiveCamera, Vector3 } from 'three';
import type { Room, Veranda } from '../types/layout';
import { spaceRect } from './veranda';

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
/** 방 전체를 담으려고 물러설 수 있는 가장 먼 거리: 10×10m 방을 아주 좁고 긴 화면에 담을 때까지 */
const FARTHEST = 200;

/** 방에 붙은 베란다. 없으면 null */
type Annex = Pick<Veranda, 'wall' | 'depth'> | null;

/** 방 외곽 상자(벽 두께·베란다 포함)의 8개 꼭짓점 */
function roomCorners(room: Room, annex: Annex): Vector3[] {
  const hw = M(room.width) / 2 + SHELL;
  const hd = M(room.depth) / 2 + SHELL;
  const H = M(room.wallHeight);
  const all = spaceRect(room, annex);
  const xs = [-hw + M(all.x), hw + M(all.x + all.w - room.width)];
  const zs = [-hd + M(all.y), hd + M(all.y + all.h - room.depth)];
  const pts: Vector3[] = [];
  for (const x of xs) for (const y of [-0.08, H]) for (const z of zs) pts.push(new Vector3(x, y, z));
  return pts;
}

/** 방 한가운데에서 가장 먼 모서리까지의 거리 (m). 방이 커지면 카메라가 물러서고 그리는 거리도 함께 늘어나는 기준 */
export const roomReach = (room: Room, annex: Annex = null) => Math.max(...roomCorners(room, annex).map((p) => p.length()));

/**
 * 시선 방향(dir: 타깃→카메라)과 시야각이 정해졌을 때, 방 전체가 화면 안에 margin 만큼 여백을 두고
 * 들어오는 가장 가까운 거리를 이분 탐색으로 찾고, 투영된 상자가 화면 중앙에 오도록 타깃을 보정.
 */
function fitPose(room: Room, annex: Annex, dir: Vector3, aspect: number, fov: number, margin = 0.86): CameraPose {
  const cam = new PerspectiveCamera(fov, aspect, 0.05, FARTHEST * 2);
  const corners = roomCorners(room, annex);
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
    let hi = FARTHEST;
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
export function perspectivePose(room: Room, aspect: number, annex: Annex = null): CameraPose {
  const az = (35 * Math.PI) / 180;
  const el = (38 * Math.PI) / 180;
  const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  return fitPose(room, annex, dir, aspect, BASE_FOV, 0.92);
}

/**
 * 전체뷰: 주어진 방향(dir = 타깃 → 카메라)에서 봤을 때 방 전체가 화면 가운데 띠에 꽉 차는 시점.
 * aspect = 띠의 가로세로비, share = 화면 높이에서 띠가 차지하는 몫 (나머지는 위아래 버튼 자리)
 */
export function filledPose(room: Room, dir: [number, number, number], aspect: number, share: number, margin: number, annex: Annex = null): CameraPose {
  const fov = (Math.atan(Math.tan((BASE_FOV * Math.PI) / 360) * share) * 360) / Math.PI;
  return fitPose(room, annex, new Vector3(...dir), aspect, fov, margin);
}

/** 탑뷰: 방 정중앙 위에서 수직으로 (화면 위쪽 = 북쪽, 2D 평면도와 같은 방향) */
export function topPose(room: Room, aspect: number, annex: Annex = null): CameraPose {
  return fitPose(room, annex, new Vector3(0, 1, 0.001), aspect, BASE_FOV, 0.9);
}
