import { CATALOG_ORDER, FURNITURE_CATALOG, inCategory, isBathroom, isRoundType, type CategoryId } from '../data/furnitureCatalog';
import { EXTRA_KEYWORDS, PLACE_WORDS, SEARCH_KEYWORDS } from '../data/searchKeywords';
import { useCloudStore } from '../store/cloudStore';
import { useLayoutStore } from '../store/layoutStore';
import type { FurnitureType } from '../types/layout';
import { addOpeningOrExplain } from './openingActions';
import { DOOR_DEFAULT, WINDOW_DEFAULT } from './openings';
import { createSearch } from './search';
import { MAX_FURNITURE } from './snapshot';
import { VERANDA_DEPTH } from './veranda';
import { addBathroomOrExplain, addEntrywayOrExplain, addVerandaOrExplain } from './verandaActions';
import { FRAME_DEFAULT } from './wallFrames';

function addFurnitureOrExplain(type: FurnitureType) {
  if (isBathroom(type)) return addBathroomOrExplain();
  if (!useLayoutStore.getState().addFurniture(type)) useCloudStore.getState().showToast('info', `가구는 방 하나에 ${MAX_FURNITURE}개까지 놓을 수 있어요`);
}

function addFrameOrExplain() {
  if (!useLayoutStore.getState().addWallFrame()) useCloudStore.getState().showToast('info', '네 벽 모두 액자를 걸 빈자리가 없어요');
}

/** 목록의 한 칸. 분류 탭과 검색 결과가 같은 것을 쓰므로 어디서 눌러도 같은 동작 */
export interface CatalogEntry {
  key: string;
  label: string;
  size: string;
  fill: string;
  round?: boolean;
  /** 이 탭에 보이는지 */
  shownIn: (tab: CategoryId | 'all') => boolean;
  keywords: readonly string[];
  places?: readonly string[];
  add: () => void;
}

const only = (id: CategoryId) => (tab: CategoryId | 'all') => tab === 'all' || tab === id;

export const CATALOG_ENTRIES: CatalogEntry[] = [
  ...CATALOG_ORDER.map((type): CatalogEntry => {
    const { label, w, d, h, fill, category, also = [] } = FURNITURE_CATALOG[type];
    const round = isRoundType(type);
    return {
      key: type,
      label,
      size: round ? `Ø${w} · H${h}` : `${w}×${d} cm`,
      fill,
      round,
      shownIn: (tab) => inCategory(type, tab),
      keywords: SEARCH_KEYWORDS[type],
      places: [category, ...also].flatMap((c) => PLACE_WORDS[c] ?? []),
      add: () => addFurnitureOrExplain(type),
    };
  }),
  { key: 'veranda', label: '베란다', size: `깊이 ${VERANDA_DEPTH.min}~${VERANDA_DEPTH.max} cm`, fill: '#dfe3e7', shownIn: only('structure'), keywords: EXTRA_KEYWORDS.veranda, places: PLACE_WORDS.structure, add: addVerandaOrExplain },
  { key: 'entryway', label: '현관 구역', size: '문 앞 타일·단차', fill: '#b9bdc1', shownIn: only('structure'), keywords: EXTRA_KEYWORDS.entryway, places: PLACE_WORDS.structure, add: addEntrywayOrExplain },
  { key: 'frame', label: '벽걸이 액자', size: `${FRAME_DEFAULT.width}×${FRAME_DEFAULT.height} cm`, fill: '#d6d3cd', shownIn: only('appliance'), keywords: EXTRA_KEYWORDS.frame, add: addFrameOrExplain },
  // 목록에서는 위쪽 [문 추가]·[창문 추가] 버튼으로 있으므로 검색할 때만 칸으로 보임
  { key: 'door', label: '문', size: `${DOOR_DEFAULT.width}×${DOOR_DEFAULT.height} cm`, fill: '#e3d2bb', shownIn: () => false, keywords: EXTRA_KEYWORDS.door, places: PLACE_WORDS.structure, add: () => addOpeningOrExplain('door') },
  { key: 'window', label: '창문', size: `${WINDOW_DEFAULT.width}×${WINDOW_DEFAULT.height} cm`, fill: '#cfe6f5', shownIn: () => false, keywords: EXTRA_KEYWORDS.window, places: PLACE_WORDS.structure, add: () => addOpeningOrExplain('window') },
];

/** 고른 분류와 상관없이 모든 가구·공간에서 찾음 */
export const searchCatalog = createSearch(CATALOG_ENTRIES.map((e) => ({ value: e, label: e.label, keywords: e.keywords, places: e.places })));
