/** 모든 2D 좌표/치수 단위는 cm. 방 원점은 좌상단(북서쪽 모서리), x→동쪽, y→남쪽. */

export type FurnitureType = 'bed' | 'desk' | 'chair' | 'wardrobe' | 'nightstand' | 'bookshelf';

export type Rotation = 0 | 90 | 180 | 270;

export interface Furniture {
  id: string;
  type: FurnitureType;
  /** 중심점 x (cm) */
  x: number;
  /** 중심점 y (cm) */
  y: number;
  /** 회전 전 가로 (cm) */
  w: number;
  /** 회전 전 세로(깊이) (cm) */
  d: number;
  /** 높이 (cm) */
  h: number;
  /** 시계 방향 회전 각도 */
  rotation: Rotation;
}

export type Wall = 'N' | 'E' | 'S' | 'W';

interface OpeningBase {
  id: string;
  wall: Wall;
  /** 벽 시작점(N/S 벽은 서쪽 끝, E/W 벽은 북쪽 끝)으로부터의 거리 (cm) */
  offset: number;
  /** 개구부 폭 (cm) */
  width: number;
}

export interface WindowOpening extends OpeningBase {
  kind: 'window';
  sillHeight: number;
  height: number;
}

export interface DoorOpening extends OpeningBase {
  kind: 'door';
  /** 경첩 위치: 벽 시작점 쪽(start) 또는 끝 쪽(end) */
  hinge: 'start' | 'end';
  height: number;
}

export type Opening = WindowOpening | DoorOpening;

export interface Room {
  width: number;
  depth: number;
  wallHeight: number;
}

export interface Point {
  x: number;
  y: number;
}

export type OptionName = 'A' | 'B' | 'C';

/** 창문(남쪽 벽)이 실제로 바라보는 방위 */
export type Facing = 'S' | 'E' | 'W' | 'N';

/** 인테리어 서치 패널에서 고른 마감재·조명 */
export interface InteriorSettings {
  floorId: string;
  wallId: string;
  lightId: string;
  lampOn: boolean;
}

/** Supabase layouts.room_data 에 저장되는 JSON (interior/facing 은 이전 저장본 호환을 위해 선택 항목) */
export interface LayoutSnapshot {
  version: 1;
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  interior?: InteriorSettings;
  facing?: Facing;
}

/** 좌상단 기준 사각형 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
