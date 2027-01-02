import { BATHROOM_ID } from '../lib/bathroom';
import { ENTRYWAY_ID } from '../lib/entryway';
import { createLayoutStore, type LayoutState, type LayoutStore } from '../store/layoutStore';
import type { BathDoor, DoorOpening, Entryway, Furniture, FurnitureType, InteriorSettings, Rotation, Room, Wall, WallFrame, WindowOpening } from '../types/layout';
import { FURNITURE_CATALOG, countItems, isBuilt } from './furnitureCatalog';
import { DEFAULT_INTERIOR } from './interiorCatalog';

/**
 * [원룸 쇼룸]에서 둘러보고 내 방에 불러올 수 있는 인기 원룸 4종. 앱에 있는 가구·규격·마감재만 쓰는 자체 데이터이고, 저장본과 같은 모양이라 불러온 뒤에는 보통 방과 똑같이 고칠 수 있다.
 * 좌표를 고치면 겹침·문 간섭·통로·스탠드 안착을 앱의 진단 함수로 다시 확인할 것 (getConflicts · minPassage · getCoaching · tableUnder).
 * 전체뷰는 오른쪽 아래에서 내려다보므로 창과 큰 가구는 위쪽(N)·왼쪽(W)에, 화장실은 위쪽 모서리에 둔다.
 */

export type TemplateId = 'campus' | 'officetel' | 'corridor' | 'homecafe';

/** 불러올 때 바꾸는 것 전부. hour 는 처음 보이는 시각 */
export type TemplateLayout = Pick<LayoutState, 'room' | 'openings' | 'furniture' | 'wallFrames' | 'interior' | 'facing' | 'veranda' | 'entryway' | 'hour'>;

export interface RoomTemplate {
  id: TemplateId;
  name: string;
  /** 쇼룸 탭에 쓰는 짧은 이름 */
  tab: string;
  /** 휴대폰에서도 한 줄에 들어오는 설명 */
  summary: string;
  layout: TemplateLayout;
}

type Extra = Partial<Pick<Furniture, 'w' | 'd' | 'h' | 'color' | 'plantStyle' | 'isOn' | 'lightTone' | 'door'>>;

/** x, y = 중심점. 회전 0 은 뒷면이 위쪽 벽, 90 은 오른쪽, 180 은 아래쪽, 270 은 왼쪽 벽을 향함 */
function put(type: FurnitureType, x: number, y: number, rotation: Rotation = 0, extra: Extra = {}): Furniture {
  const { w, d, h } = FURNITURE_CATALOG[type];
  return { id: `${type}-${x}-${y}`, type, x, y, w, d, h, rotation, ...extra };
}

const size = (width: number, depth: number): Room => ({ width, depth, wallHeight: 240 });
const finish = (patch: Partial<InteriorSettings>): InteriorSettings => ({ ...DEFAULT_INTERIOR, ...patch });

/** 왼쪽 위 모서리 (x, y) 에서 w × d 인 화장실 */
const bathroom = (x: number, y: number, w: number, d: number, bath: BathDoor): Furniture => ({ id: BATHROOM_ID, type: 'bathroom', x: x + w / 2, y: y + d / 2, w, d, h: 240, rotation: 0, bath });

const window = (wall: Wall, offset: number, width: number, extra: Partial<WindowOpening> = {}): WindowOpening => ({
  id: `window-${wall}`,
  kind: 'window',
  wall,
  offset,
  width,
  height: 150,
  sillHeight: 70,
  treatment: 'chiffon',
  ...extra,
});

/** 우리나라 원룸·오피스텔의 현관문처럼 복도 쪽으로 열림 */
const entrance = (wall: Wall, offset: number): DoorOpening => ({ id: 'door', kind: 'door', wall, offset, width: 90, height: 210, hinge: 'left', swing: 'outward' });
const entry = (tile: Entryway['tile'], depth = 100): Entryway => ({ id: ENTRYWAY_ID, width: 120, depth, step: 5, tile });

const frame = (wall: Wall, offset: number, artStyle: WallFrame['artStyle'], color: string, width = 50, height = 70): WallFrame => ({ id: `frame-${wall}-${offset}`, wall, offset, width, height, mountHeight: 125, artStyle, color });

/** 상판에 올리는 스탠드 2종 (SIZE_PRESETS.deskLamp 와 같은 치수). 전구색으로 켜 둠 */
const MOOD_LAMP: Extra = { w: 20, d: 20, h: 35, isOn: true, lightTone: 'warm' };
const LED_LAMP: Extra = { w: 18, d: 35, h: 45, isOn: true, lightTone: 'warm' };
const SUPER_SINGLE: Extra = { w: 110, d: 200, h: 45 };
const TWO_DOOR: Extra = { w: 100, d: 60, h: 200 };
const LARGE_PLANT: Extra = { w: 45, d: 45, h: 155, plantStyle: 'large' };

const WHITE = '#F4F4F2';
const CREAM = '#E6DCCF';
const OAK = '#C8A27A';
const WALNUT = '#7A5238';
const SAGE = '#7D9783';

export const ROOM_TEMPLATES: readonly RoomTemplate[] = [
  {
    id: 'campus',
    name: '5평 아늑한 대학가 원룸',
    tab: '5평 대학가 원룸',
    summary: '창가 침대와 공부 책상을 나눈 따뜻한 우드 톤',
    layout: {
      room: size(360, 440),
      openings: [window('W', 140, 150), entrance('E', 215)],
      furniture: [
        bathroom(180, 0, 180, 140, { side: 'W', align: 'right', width: 70 }),
        put('wardrobe', 50, 30, 0, { ...TWO_DOOR, color: CREAM }),
        put('fridge', 208, 170, 0, { color: WHITE }),
        put('sink', 297, 170, 0, { color: WHITE }),
        put('plant', 18, 110, 0, { color: CREAM }),
        put('rug', 135, 265, 90, { color: CREAM }),
        put('nightstand', 20, 308, 270, { color: OAK }),
        put('deskLamp', 20, 308, 270, MOOD_LAMP),
        put('bed', 100, 385, 270, { ...SUPER_SINGLE, color: '#D9C6AC' }),
        put('desk', 330, 380, 90, { color: OAK }),
        put('deskLamp', 342, 338, 90, LED_LAMP),
        put('chair', 275, 380, 90, { color: CREAM }),
      ],
      wallFrames: [frame('W', 360, 'botanical', OAK)],
      interior: finish({ floorId: 'floor-oak', floorColor: OAK, wallColor: '#F3E8D2', lightId: 'light-3000' }),
      facing: 'S',
      veranda: null,
      entryway: entry('beige'),
      hour: 16.5,
    },
  },
  {
    id: 'officetel',
    name: '7평 ㄱ자 신축 오피스텔',
    tab: '7평 ㄱ자 오피스텔',
    summary: '침실·라운지·홈카페를 담은 화이트 & 오크',
    layout: {
      room: size(460, 500),
      openings: [window('W', 105, 200), entrance('E', 195)],
      furniture: [
        bathroom(310, 0, 150, 180, { side: 'S', align: 'left', width: 70 }),
        put('sink', 80, 30, 0, { color: WHITE }),
        put('fridge', 171, 30, 0, { color: WHITE }),
        put('wardrobe', 255, 30, 0, { ...TWO_DOOR, color: WHITE }),
        put('diningTable', 30, 205, 270, { color: OAK }),
        put('squareStool', 84, 180, 90, { color: '#E9E4DA' }),
        put('squareStool', 84, 230, 90, { color: '#E9E4DA' }),
        put('mobileTv', 235, 165, 0, { color: WHITE }),
        put('rug', 235, 262, 90, { color: '#E9E6DF' }),
        put('armchair', 235, 325, 180, { color: '#C9CCC8' }),
        put('plant', 18, 322, 0, { color: WHITE }),
        put('nightstand', 20, 368, 270, { color: OAK }),
        put('deskLamp', 20, 368, 270, MOOD_LAMP),
        put('bed', 100, 445, 270, { ...SUPER_SINGLE, color: '#DDE0DF' }),
        put('shoeRack', 442, 340, 90, { w: 60, color: WHITE }),
        put('desk', 430, 438, 90, { color: OAK }),
        put('deskLamp', 442, 396, 90, LED_LAMP),
        put('chair', 375, 438, 90, { color: '#E9E7E2' }),
      ],
      wallFrames: [frame('W', 420, 'abstract', WHITE)],
      interior: finish({ floorId: 'floor-oak', floorColor: '#DFCBB2', wallColor: '#F7F7F5', ceilingLight: 'linear' }),
      facing: 'E',
      veranda: null,
      entryway: entry('white', 80),
      hour: 14,
    },
  },
  {
    id: 'corridor',
    name: '8평 긴 복도형 원룸',
    tab: '8평 긴 복도형',
    summary: '간살 파티션 너머로 생활 공간을 숨긴 배치',
    layout: {
      room: size(360, 740),
      openings: [window('S', 90, 180), entrance('N', 105)],
      furniture: [
        bathroom(210, 0, 150, 180, { side: 'W', align: 'right', width: 70 }),
        put('shoeRack', 17.5, 45, 270, { color: CREAM }),
        put('washer', 32.5, 132, 270, { color: WHITE }),
        put('fridge', 30, 191, 270, { color: WHITE }),
        put('sink', 30, 280, 270, { color: WHITE }),
        put('microwaveRack', 318, 202.5, 0, { w: 80, color: OAK }),
        put('slatPartition', 60, 346, 0, { w: 120, color: OAK }),
        put('bed', 100, 408, 270, { ...SUPER_SINGLE, color: '#C9D1C3' }),
        put('nightstand', 20, 486, 270, { color: OAK }),
        put('deskLamp', 20, 486, 270, MOOD_LAMP),
        put('desk', 35, 580, 270, { w: 140, d: 70, color: OAK }),
        put('deskLamp', 22, 530, 270, LED_LAMP),
        put('chair', 98, 580, 270, { color: '#D9C7A8' }),
        put('plant', 24, 696, 0, { ...LARGE_PLANT, color: CREAM }),
        put('drawers', 340, 440, 90, { color: OAK }),
        put('rug', 200, 590, 0, { w: 150, d: 200, color: CREAM }),
        put('beanbag', 300, 680, 0, { color: SAGE }),
      ],
      wallFrames: [frame('W', 383, 'landscape', OAK)],
      interior: finish({ floorId: 'floor-herringbone', floorColor: '#CDA67A', wallId: 'wall-stucco', wallColor: '#F5F1E9' }),
      facing: 'S',
      veranda: null,
      entryway: entry('gray'),
      hour: 11,
    },
  },
  {
    id: 'homecafe',
    name: '10평 분리형 1.5룸 홈카페',
    tab: '10평 1.5룸 홈카페',
    summary: '유리 방문으로 침실을 나눈 호텔 같은 저녁',
    layout: {
      room: size(520, 640),
      openings: [window('N', 230, 120, { treatment: 'double', curtainColor: '#CDBFA9' }), window('S', 70, 200, { treatment: 'double', curtainColor: '#CDBFA9' }), entrance('S', 380)],
      furniture: [
        bathroom(0, 0, 160, 200, { side: 'S', align: 'center', width: 70 }),
        put('innerWall', 165, 245, 90, { w: 90 }),
        put('innerWall', 340, 285, 0, { w: 360, door: { type: 'slide', width: 160, at: 'right', hinge: 'right', glass: 'clear' } }),
        put('wardrobe', 190, 50, 270, { ...TWO_DOOR, color: WALNUT }),
        put('vanity', 180, 140, 270, { color: CREAM }),
        put('roundStool', 222, 140, 270, { color: CREAM }),
        put('nightstand', 378, 20, 0, { color: WALNUT }),
        put('deskLamp', 378, 20, 0, MOOD_LAMP),
        put('bed', 455, 100, 0, { ...SUPER_SINGLE, color: CREAM }),
        put('fridge', 190, 320, 0, { color: CREAM }),
        put('sink', 280, 320, 0, { color: CREAM }),
        put('microwaveRack', 22.5, 308, 270, { color: WALNUT }),
        put('diningTable', 405, 415, 0, { w: 80, d: 80, color: WALNUT }),
        put('diningChair', 339, 415, 270, { color: WALNUT }),
        put('diningChair', 471, 415, 90, { color: WALNUT }),
        put('floorLamp', 20, 405, 0, { color: '#8A6A45' }),
        put('tvStand', 20, 495, 270, { color: WALNUT }),
        put('plant', 26, 605, 0, { ...LARGE_PLANT, color: WHITE }),
        put('rug', 130, 495, 0, { w: 150, d: 200, color: CREAM }),
        put('sofa', 260, 495, 90, { color: '#CDBFA9' }),
        put('shoeRack', 502.5, 598, 90, { color: WALNUT }),
      ],
      wallFrames: [],
      interior: finish({ floorId: 'floor-walnut', floorColor: '#9A7657', wallId: 'wall-beige', wallColor: '#EFEAE1', lightId: 'light-3000', coveOn: true, lampOn: true }),
      facing: 'W',
      veranda: null,
      entryway: entry('beige'),
      hour: 19.5,
    },
  },
];

/** 1평 = 3.3058㎡ */
const PYEONG = 33058;

/** 예: 4.8평 */
export const templatePyeong = ({ layout: { room } }: RoomTemplate) => `${((room.width * room.depth) / PYEONG).toFixed(1)}평`;
/** 사는 물건만 센 수 (내부 벽·화장실 제외, 액자 포함) */
export const templateCount = ({ layout: { furniture, wallFrames } }: RoomTemplate) => countItems(furniture, wallFrames);

export const getTemplate = (id: TemplateId): RoomTemplate => ROOM_TEMPLATES.find((t) => t.id === id) ?? ROOM_TEMPLATES[0];

const stores = new Map<TemplateId, LayoutStore>();

/** 쇼룸에서 구경하는 배치 (원룸마다 한 번만 만듦). 내 방과 이어져 있지 않고, 눌러도 회전하지 않으며 가구·액자만 선택됨 */
export function showroomStore(id: TemplateId): LayoutStore {
  let store = stores.get(id);
  if (!store) {
    store = createLayoutStore();
    const { layout } = getTemplate(id);
    const items = new Set([...layout.furniture.filter((f) => !isBuilt(f.type)), ...layout.wallFrames].map((f) => f.id));
    const { setState } = store;
    setState({
      ...layout,
      select: (next) => setState({ selectedId: next && items.has(next) ? next : null }),
      rotateFurniture: () => {},
      turnFurniture: () => {},
    });
    stores.set(id, store);
  }
  return store;
}
