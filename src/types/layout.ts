/** 모든 2D 좌표/치수 단위는 cm. 방 원점은 좌상단(북서쪽 모서리), x→동쪽, y→남쪽. */

export type FurnitureType =
  | 'bed'
  | 'desk'
  | 'chair'
  | 'roundStool'
  | 'squareStool'
  | 'diningChair'
  | 'wardrobe'
  | 'nightstand'
  | 'bookshelf'
  | 'mattress'
  | 'sofabed'
  | 'cornerDesk'
  | 'trolley'
  | 'hanger'
  | 'drawers'
  | 'sofa'
  | 'armchair'
  | 'beanbag'
  | 'cafeTable'
  | 'floorTable'
  | 'tvStand'
  | 'fridge'
  | 'microwaveRack'
  | 'vanity'
  | 'mirror'
  | 'dryingRack'
  | 'floorLamp'
  | 'deskLamp'
  | 'rug'
  | 'plant'
  | 'slatPartition'
  | 'flutedPartition'
  | 'sink'
  | 'diningTable'
  | 'mobileTv'
  | 'washer'
  | 'standAC'
  | 'wallAC'
  | 'shoeRack'
  | 'innerWall'
  | 'bathroom';

/** 책상 스탠드의 빛 색: 전구색(따뜻한 빛) · 주백색(하얀 공부빛) */
export type LightTone = 'warm' | 'cool';

/** 화분 종류: 미니(테이블·선반형) · 중형(몬스테라·고무나무) · 대형(여인초·올리브) */
export type PlantStyle = 'mini' | 'medium' | 'large';

/** 내부 벽 마감: 방 벽지 그대로 · 화이트 도장 · 우드 패널 */
export type WallFinish = 'room' | 'white' | 'wood';

/** 내부 벽에 낸 통로: 오픈 개구부 · 여닫이 방문 · 슬라이딩 중문 */
export type InnerDoorType = 'open' | 'swing' | 'slide';
/** 통로 자리. 회전 전 내부 벽의 왼쪽(-x) · 가운데 · 오른쪽 */
export type InnerDoorSpot = 'left' | 'center' | 'right';

/** 내부 벽의 방문·개구부. 기본값인 항목은 비워 둠 (lib/innerDoor) */
export interface InnerDoor {
  type: InnerDoorType;
  /** 폭 (cm) */
  width: number;
  at: InnerDoorSpot;
  /** 여닫이는 경첩이 있는 쪽, 슬라이딩은 문짝이 모이는 쪽 (회전 전 기준). 없으면 왼쪽 */
  hinge?: 'right';
  /** 여닫이가 벽의 뒤쪽(-y)으로 열리면 back. 없으면 앞쪽 */
  side?: 'back';
  /** 문짝을 닫아 둔 모습. 없으면 열린 모습 */
  closed?: true;
  /** 슬라이딩 중문의 투명 유리. 없으면 반투명 */
  glass?: 'clear';
}

/** 화장실 문의 자리: 도면에서 왼쪽(세운 벽면은 위쪽) · 가운데 · 오른쪽(아래쪽) */
export type BathDoorAlign = 'left' | 'center' | 'right';

/** 화장실 문. 기본값인 항목은 비워 둠 (lib/bathroom) */
export interface BathDoor {
  /** 문이 난 벽면 (도면 기준). S = 앞면(아래) · N = 뒷면(위) · W = 왼쪽 · E = 오른쪽 */
  side: Wall;
  align: BathDoorAlign;
  /** 폭 (cm) */
  width: number;
  /** 방 쪽으로 열리는 외여닫이. 없으면 화장실 안쪽으로 열림 */
  outward?: true;
  /** 방에서 문을 바라볼 때 경첩이 오른쪽. 없으면 왼쪽 */
  hinge?: 'right';
}

/** 시계 방향 회전 각도: 0~359 의 정수 (lib/geometry 의 normalizeAngle) */
export type Rotation = number;
/** 벽에 맞춰 놓는 것(내부 벽·화장실·벽걸이 에어컨)이 쓰는 각도 */
export type RightAngle = 0 | 90 | 180 | 270;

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
  /**
   * 저장본에만 있는 값: 90° 단위로 적은 rotation 에서 더 돌아간 각도 (-45~45, 없으면 0).
   * 0·90·180·270 이 아닌 rotation 을 만나면 방 전체를 열지 못하는 이전 버전(1.0.2)에서도 방이 열리게 나눠 적음 (lib/snapshot)
   */
  turn?: number;
  /** 직접 고른 색 (#rrggbb). 없으면 가구 기본 색 */
  color?: string;
  /** 화분 종류 (type 이 plant 일 때만). 없으면 중형 */
  plantStyle?: PlantStyle;
  /** 내부 벽 마감 (type 이 innerWall 일 때만). 없으면 방 벽지 */
  finish?: WallFinish;
  /** 내부 벽의 방문·개구부 (type 이 innerWall 일 때만). 없으면 막힌 벽 */
  door?: InnerDoor;
  /** 전원 (type 이 deskLamp 일 때만). 없으면 켜짐 */
  isOn?: boolean;
  /** 빛 색 (type 이 deskLamp 일 때만). 없으면 전구색 */
  lightTone?: LightTone;
  /** 화장실 문 (type 이 bathroom 일 때만) */
  bath?: BathDoor;
  /** 잠금: 켜면 옮기기·회전·크기 변경·삭제를 막음. 없으면 잠그지 않은 것 (이전 저장본) */
  locked?: boolean;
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

/** 창문 스타일: 없음 · 쉬폰 커튼 · 암막 커튼 · 이중 커튼(쉬폰 + 암막) · 우드 블라인드 · 화이트 롤스크린 */
export type WindowTreatment = 'none' | 'chiffon' | 'blackout' | 'double' | 'blind' | 'roller';

/** 커튼 개폐: 열림(양옆 모음) · 반열림 · 닫힘 */
export type CurtainState = 'open' | 'half' | 'closed';

/** 창에 단 커튼·블라인드. 셋 모두 이전 저장본에는 없을 수 있음 */
export interface WindowDressing {
  /** 없으면 없음(none)으로 봄 */
  treatment?: WindowTreatment;
  /** 암막 커튼의 색 (#RRGGBB). 없으면 웜 베이지 */
  curtainColor?: string;
  /** 없으면 열림 */
  curtainState?: CurtainState;
}

export interface WindowOpening extends OpeningBase, WindowDressing {
  kind: 'window';
  /** 바닥에서 창문 하단까지 높이 (cm). 10cm 이하면 바닥까지 닿는 통창 */
  sillHeight: number;
  /** 창 높이 (cm) */
  height: number;
  /** 베란다와 방 사이의 유리 중문이면 그 너머의 베란다. 화면을 그릴 때만 계산해 붙이고 저장하지 않음 (lib/veranda) */
  veranda?: BeyondDoor;
}

/** 유리 중문 너머의 베란다 */
export interface BeyondDoor {
  /** 베란다 안쪽 깊이 (cm) */
  depth: number;
  /** 베란다 바깥벽에 난 창들. 자리(offset)는 방 벽을 따라 잰 값 그대로 */
  outer: WindowOpening[];
  /** 폭을 직접 정한 중문의 유리 문짝 수. 없으면 창문과 같은 규칙 */
  panes?: number;
}

/** 경첩 방향: 방 안에서 문을 바라볼 때 왼쪽/오른쪽 */
export type DoorHinge = 'left' | 'right';
/** 열림 방향: 방 안쪽으로 / 바깥쪽으로 */
export type DoorSwingDir = 'inward' | 'outward';

export interface DoorOpening extends OpeningBase {
  kind: 'door';
  hinge: DoorHinge;
  swing: DoorSwingDir;
  /** 문 높이 (cm) */
  height: number;
}

export type Opening = WindowOpening | DoorOpening;

export type ArtStyle = 'abstract' | 'botanical' | 'architecture' | 'landscape';

/** 벽걸이 액자. 문·창문처럼 벽 위 위치(offset)로 다룬다 */
export interface WallFrame extends OpeningBase {
  /** 액자 높이 (cm) */
  height: number;
  /** 바닥에서 액자 아랫변까지 (cm) */
  mountHeight: number;
  /** 프레임 색 (#rrggbb). 없으면 매트 차콜 */
  color?: string;
  artStyle: ArtStyle;
}

export interface Room {
  width: number;
  depth: number;
  wallHeight: number;
}

/** 중문 자리: 벽 시작점(N/S 벽은 서쪽, E/W 벽은 북쪽) 쪽이 left */
export type VerandaDoorAlign = 'left' | 'center' | 'right';

export type VerandaFloor = 'lightGray' | 'beige' | 'terrazzo' | 'deck' | 'grass' | 'slate';

/** 외벽 바깥에 붙는 베란다. 방마다 하나 */
/** 커튼 값은 창문이 없는 벽에 붙인 베란다의 중문에만 씀. 창문이 있으면 중문이 그 창문의 커튼을 따름 */
export interface Veranda extends WindowDressing {
  /** 선택할 때 가구·창문과 같은 방식으로 쓰는 고정 id */
  id: 'veranda';
  /** 붙은 벽 */
  wall: Wall;
  /** 안쪽 깊이 (cm, 60~250 의 정수) */
  depth: number;
  /** 바닥재 (lib/verandaFloors). 이전 저장본에는 없음 → 라이트 그레이 타일 */
  floorMaterial?: VerandaFloor;
  /** 유리 중문의 가로 길이 (cm, 80~벽 길이의 정수). 없으면 창문을 품는 기본 폭 */
  doorWidth?: number;
  /** 유리 중문의 자리. 없으면 가운데 (둘 다 없는 이전 저장본은 창문 자리에 맞춤) */
  doorAlign?: VerandaDoorAlign;
  /** 잠금: 켜면 옮기기·회전·크기 변경·삭제를 막음. 없으면 잠그지 않은 것 (이전 저장본) */
  locked?: boolean;
}

export type EntrywayTile = 'gray' | 'white' | 'beige' | 'charcoal';

/** 문 앞 현관 구역. 방마다 하나, 자리는 문을 따라감 (lib/entryway) */
export interface Entryway {
  /** 선택할 때 쓰는 고정 id */
  id: 'entryway';
  /** 어느 문 앞인지. 없거나 지워진 문이면 첫 번째 문 */
  door?: string;
  /** 벽을 따라 잰 폭 · 문에서 방 안쪽으로 깊이 (cm) */
  width: number;
  depth: number;
  /** 방바닥보다 낮은 정도 (cm). 0 이면 단차 없음 */
  step: number;
  tile: EntrywayTile;
  /** 잠금: 켜면 옮기기·회전·크기 변경·삭제를 막음. 없으면 잠그지 않은 것 (이전 저장본) */
  locked?: boolean;
}

/**
 * 방 안쪽 모서리에 두는 화장실. 방마다 하나.
 * 편집하는 동안에는 가구 목록의 'bathroom' 하나로 다뤄 선택·이동·진단을 그대로 쓰고, 저장할 때만 이 모양으로 떼어 놓는다.
 * 가구 목록에 넣어 저장하면 화장실을 모르는 이전 버전의 앱에서 방 전체가 열리지 않는다.
 */
export interface Bathroom {
  id: 'bathroom';
  /** 중심점 (cm) */
  x: number;
  y: number;
  /** 바깥 치수: 도면의 가로 · 세로 (cm) */
  w: number;
  d: number;
  door: BathDoor;
  /** 잠금: 켜면 옮기기·회전·크기 변경·삭제를 막음. 없으면 잠그지 않은 것 (이전 저장본) */
  locked?: boolean;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * 방의 방위: 평면 아래쪽 벽('S' 벽)이 실제로 바라보는 방위.
 * (이전 버전은 창문이 항상 아래쪽 벽에 있어 '창문 방위'와 같은 값 → 저장본 그대로 호환)
 * 각 창문의 실제 방위는 창이 놓인 벽과 이 값으로 계산한다.
 */
export type Facing = 'S' | 'E' | 'W' | 'N';

/** 포인트월: 한 면에만 다른 마감재·색 */
export interface AccentWall {
  wall: Wall;
  wallId: string;
  /** 직접 고른 색 (#rrggbb). 없으면 마감재 기본 색 */
  color?: string;
}

/** 천장 조명: 매입등(다운라이트) · 슬림 라인등 */
export type CeilingLightType = 'downlight' | 'linear';
/** 천장 조명 전원: 자동은 19시~06시에 켜짐 */
export type LightPower = 'auto' | 'on' | 'off';

/** 인테리어 서치 패널에서 고른 마감재·조명 */
export interface InteriorSettings {
  floorId: string;
  wallId: string;
  /** 조명 색온도 */
  lightId: string;
  ceilingLight: CeilingLightType;
  lightPower: LightPower;
  /** 커튼박스 간접조명. 천장 조명이 켜질 때 함께 켜짐 */
  coveOn: boolean;
  /** 장스탠드 조명 (책상 스탠드는 저마다 전원이 있음) */
  lampOn: boolean;
  /** 직접 고른 바닥·벽 색 (#rrggbb). 없으면 마감재 기본 색 */
  floorColor?: string;
  wallColor?: string;
  /** null 이면 네 벽 동일 */
  accentWall: AccentWall | null;
}

/** Supabase layouts.room_data 에 저장되는 JSON (interior/facing 은 이전 저장본 호환을 위해 선택 항목) */
export interface LayoutSnapshot {
  version: 1;
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  /** 벽걸이 액자 (이전 저장본에는 없음) */
  wallFrames?: WallFrame[];
  /** 색·포인트월·천장 조명은 이전 저장본에 없음 → normalizeInterior 가 기본값으로 채움 */
  interior?: Partial<InteriorSettings>;
  facing?: Facing;
  /** 보던 시각 6~24. 이전 저장본에는 없음 → 열 때 보던 시각을 그대로 둠 */
  hour?: number;
  /** 베란다가 있을 때만. 없던 저장본은 베란다 없는 방으로 열림 */
  veranda?: Veranda;
  /** 현관 구역이 있을 때만 */
  entryway?: Entryway;
  /** 화장실이 있을 때만 */
  bathroom?: Bathroom;
}

/** 좌상단 기준 사각형 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * 90° 단위가 아니게 돌아간 가구의 실제 네 꼭짓점 (뒤왼쪽 → 뒤오른쪽 → 앞오른쪽 → 앞왼쪽). 이때 x·y·w·h 는 꼭짓점을 감싸는 사각형.
   * 겹침·거리는 rectsOverlap·rectGap 처럼 꼭짓점까지 보는 함수로 잰다. 자리를 옮길 때는 꼭짓점도 함께 옮길 것 (geometry 의 shiftBox)
   */
  corners?: readonly Point[];
}
