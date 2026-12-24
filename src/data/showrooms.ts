import { createLayoutStore, type LayoutState, type LayoutStore } from '../store/layoutStore';
import type { Furniture, FurnitureType, InteriorSettings, Opening, Room, Rotation, Wall, WallFrame } from '../types/layout';
import { FURNITURE_CATALOG } from './furnitureCatalog';
import { DEFAULT_INTERIOR } from './interiorCatalog';

/**
 * [스타일 쇼룸]의 완성된 방 4개. 앱에 있는 가구·마감재만 쓰는 자체 데이터.
 * 4개를 합치면 쇼핑 상품 27종이 모두 한 번 이상 나온다. 같은 종류를 두 개 놓을 때는 치수와 색을 같게 (상품 하나로 묶임).
 * 전체뷰는 오른쪽 아래에서 내려다보므로 큰 가구와 창·액자는 위쪽(N)·왼쪽(W) 벽에 둔다.
 */

export type ShowroomId = 'natural' | 'minimal' | 'modern' | 'vintage';

export interface Showroom {
  id: ShowroomId;
  name: string;
  description: string;
  layout: Pick<LayoutState, 'room' | 'openings' | 'furniture' | 'wallFrames' | 'interior' | 'facing' | 'hour'>;
}

type Extra = Partial<Pick<Furniture, 'w' | 'd' | 'h' | 'color' | 'plantStyle'>>;

/** x, y = 중심점. 회전 0 은 뒷면이 위쪽 벽, 90 은 오른쪽, 180 은 아래쪽, 270 은 왼쪽 벽을 향함 */
function put(type: FurnitureType, x: number, y: number, rotation: Rotation = 0, extra: Extra = {}): Furniture {
  const { w, d, h } = FURNITURE_CATALOG[type];
  return { id: `${type}-${x}-${y}`, type, x, y, w, d, h, rotation, ...extra };
}

const frame = (wall: Wall, offset: number, artStyle: WallFrame['artStyle'], color: string, size: Partial<WallFrame> = {}): WallFrame => ({
  id: `frame-${wall}-${offset}`,
  wall,
  offset,
  width: 50,
  height: 70,
  mountHeight: 125,
  artStyle,
  color,
  ...size,
});

const windowOn = (wall: Wall, offset: number, width: number, treatment: 'chiffon' | 'blind' | 'roller'): Opening => ({
  id: 'window',
  kind: 'window',
  wall,
  offset,
  width,
  height: 130,
  sillHeight: 90,
  treatment,
});

const doorOnSouth = (offset: number, width = 90): Opening => ({ id: 'door', kind: 'door', wall: 'S', offset, width, height: 210, hinge: 'left', swing: 'inward' });

const size = (width: number, depth: number, wallHeight = 240): Room => ({ width, depth, wallHeight });
const finish = (patch: Partial<InteriorSettings>): InteriorSettings => ({ ...DEFAULT_INTERIOR, ...patch });

export const SHOWROOMS: readonly Showroom[] = [
  {
    id: 'natural',
    name: '내추럴 우드',
    description: '오크 마루와 린넨 벽, 간살 파티션으로 나눈 침실과 작업 공간',
    layout: {
      room: size(360, 320),
      openings: [windowOn('N', 180, 140, 'chiffon'), doorOnSouth(250)],
      furniture: [
        put('nightstand', 20, 20),
        put('bed', 95, 100, 0, { color: '#D8CBB5' }),
        put('slatPartition', 156, 55, 90),
        put('desk', 230, 30),
        put('chair', 230, 85, 0, { color: '#D9C7A8' }),
        put('plant', 330, 30, 0, { w: 45, d: 45, h: 155, plantStyle: 'large', color: '#E8E0D2' }),
        put('bookshelf', 15, 262, 270),
        put('rug', 195, 225, 90, { color: '#E6DAC6' }),
        put('floorTable', 195, 225),
      ],
      wallFrames: [frame('W', 80, 'botanical', '#A47148')],
      interior: finish({ floorId: 'floor-oak', wallId: 'wall-beige', wallColor: '#EFE7DA' }),
      facing: 'N',
      hour: 13,
    },
  },
  {
    id: 'minimal',
    name: '화이트 미니멀',
    description: '낮은 매트리스와 밝은 바닥으로 넓어 보이는 원룸',
    layout: {
      room: size(360, 310),
      openings: [windowOn('W', 35, 140, 'roller'), doorOnSouth(260, 80)],
      furniture: [
        put('mattress', 60, 100, 0, { color: '#E4E2DD' }),
        put('vanity', 180, 20),
        put('chair', 180, 67, 0, { color: '#E9E7E2' }),
        put('drawers', 265, 20, 0, { color: '#EFECE6' }),
        put('mirror', 335, 22, 0, { color: '#D9D6CF' }),
        put('rug', 250, 185, 0, { w: 140, d: 140, color: '#ECE9E3' }),
        put('cafeTable', 250, 185, 0, { w: 60, d: 60, color: '#F2F0EB' }),
        put('chair', 195, 185, 90, { color: '#E9E7E2' }),
        put('hanger', 20, 258, 270, { color: '#E3E1DC' }),
        put('dryingRack', 125, 270, 0, { color: '#E9EBED' }),
        put('plant', 130, 20, 0, { w: 25, d: 25, h: 45, plantStyle: 'mini', color: '#F2F0EB' }),
      ],
      wallFrames: [frame('N', 240, 'abstract', '#E3E1DC')],
      interior: finish({ floorId: 'floor-microcement', floorColor: '#DDD9D2' }),
      facing: 'E',
      hour: 12,
    },
  },
  {
    id: 'modern',
    name: '모던 그레이',
    description: '콘크리트 벽과 라인 조명, 모루유리로 나눈 작업실 겸 거실',
    layout: {
      room: size(430, 350, 250),
      openings: [windowOn('N', 20, 130, 'blind'), doorOnSouth(230)],
      furniture: [
        put('cornerDesk', 60, 70, 270, { color: '#5A5F66' }),
        put('chair', 92, 102, 270, { w: 60, d: 60, h: 115, color: '#2E3136' }),
        put('trolley', 180, 18, 0, { color: '#3A3F46' }),
        put('wardrobe', 252, 30, 0, { color: '#8E9399' }),
        put('flutedPartition', 306, 50, 90),
        put('microwaveRack', 342, 23, 0, { color: '#6B7076' }),
        put('fridge', 402, 30, 0, { color: '#C9CDD1' }),
        put('sofabed', 45, 250, 270, { color: '#6F777F' }),
        put('rug', 170, 250, 0, { color: '#B9BDC1' }),
        put('tvStand', 410, 200, 90, { color: '#4A4F55' }),
      ],
      wallFrames: [frame('W', 215, 'architecture', '#27272A', { width: 100 })],
      interior: finish({ floorId: 'floor-tile', wallColor: '#E3E4E4', ceilingLight: 'linear', accentWall: { wall: 'N', wallId: 'wall-concrete' } }),
      facing: 'N',
      hour: 11,
    },
  },
  {
    id: 'vintage',
    name: '코지 빈티지',
    description: '헤링본 마루와 세이지 그린 벽, 따뜻한 조명의 아늑한 방',
    layout: {
      room: size(390, 340),
      openings: [windowOn('N', 235, 120, 'chiffon'), doorOnSouth(260)],
      furniture: [
        put('floorLamp', 20, 20, 0, { color: '#8A6A45' }),
        put('sofa', 112, 42, 0, { color: '#B0693F' }),
        put('plant', 205, 22, 0, { color: '#A65E45' }),
        put('rug', 112, 145, 0, { w: 160, d: 160, color: '#D9B48F' }),
        put('cafeTable', 112, 145, 0, { w: 60, d: 60, color: '#8A5A38' }),
        put('bookshelf', 15, 165, 270, { color: '#8A5A38' }),
        put('drawers', 20, 265, 270, { color: '#9A6840' }),
        put('bed', 290, 100, 0, { color: '#C9A15F' }),
        put('nightstand', 365, 20, 0, { color: '#8A5A38' }),
      ],
      wallFrames: [frame('N', 55, 'landscape', '#8A5A38'), frame('N', 118, 'landscape', '#8A5A38')],
      interior: finish({
        floorId: 'floor-herringbone',
        wallId: 'wall-stucco',
        wallColor: '#EFE6D6',
        lightId: 'light-3000',
        ceilingLight: 'cove',
        lampOn: true,
        accentWall: { wall: 'N', wallId: 'wall-stucco', color: '#A9B596' },
      }),
      facing: 'N',
      hour: 15,
    },
  },
];

export const getShowroom = (id: ShowroomId): Showroom => SHOWROOMS.find((s) => s.id === id) ?? SHOWROOMS[0];

const stores = new Map<ShowroomId, LayoutStore>();

/** 쇼룸 배치 스토어 (스타일마다 한 번만 만듦). 구경만 하는 방이라 가구를 눌러도 회전하지 않고, 가구·액자만 선택됨 */
export function showroomStore(id: ShowroomId): LayoutStore {
  let store = stores.get(id);
  if (!store) {
    store = createLayoutStore();
    const { layout } = getShowroom(id);
    const items = new Set([...layout.furniture, ...layout.wallFrames].map((f) => f.id));
    const { setState } = store;
    setState({
      ...layout,
      select: (next) => setState({ selectedId: next && items.has(next) ? next : null }),
      rotateFurniture: () => {},
    });
    stores.set(id, store);
  }
  return store;
}
