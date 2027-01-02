import { CATALOG_ORDER, furnitureName, isBuilt, isFloorDecor, isRoundType, planName } from '../../data/furnitureCatalog';
import type { Furniture, Room, WallFrame } from '../../types/layout';
import { SIZE_PRESETS, activePresetId, isRoundRug } from '../furnitureSize';
import { tiltNote, wallFrame } from '../geometry';

/** 치수 도면의 번호 하나: 도면의 번호 배지와 아래 치수표의 한 줄이 같은 번호를 씀 */
export interface DrawingItem {
  no: number;
  furniture?: Furniture;
  frame?: WallFrame;
  /** 도면 안에 적는 짧은 이름 · 치수 */
  short: string;
  shortSize: string;
  /** 치수표에 적는 이름 · 치수 */
  name: string;
  size: string;
}

/** 크기 이름 가운데 옮길 때 도움이 되는 것만: 침대 크기, 옷장 문짝 수, 서랍 단수, TV 인치, 냉장고 문 수. '표준'·'와이드' 같은 이름은 뺌 */
const TELLING = /^(싱글|슈퍼싱글|퀸|\d+(문|단|인치|도어))$/;

function kindOf(f: Furniture): string {
  const id = activePresetId(f);
  const word = SIZE_PRESETS[f.type].find((p) => p.id === id)?.label.split(' ')[0] ?? '';
  return TELLING.test(word) ? ` (${word})` : '';
}

const isRound = (f: Furniture) => isRoundType(f.type) || (f.type === 'rug' && isRoundRug(f));

/** 가로 × 깊이 × 높이. 둥근 것은 지름 × 높이, 러그는 두께를 적지 않음 */
function sizeOf(f: Furniture): string {
  const plan = isRound(f) ? `지름 ${f.w}` : `${f.w} × ${f.d}`;
  return `${plan}${isFloorDecor(f.type) ? '' : ` × ${f.h}`} cm${tiltNote(f)}`;
}

/**
 * 옮길 것 모두에 번호를 매김. 카탈로그 순서(침실 → 책상 → 수납 → 거실 → 주방 → 가전)로 모으고, 같은 종류끼리는 도면의 위에서 아래, 왼쪽에서 오른쪽 순.
 * 화장실과 내부 벽은 옮기는 물건이 아니므로 빼고, 벽걸이 액자는 맨 뒤에
 */
export function numberItems(room: Room, furniture: readonly Furniture[], frames: readonly WallFrame[]): DrawingItem[] {
  const order = (f: Furniture) => CATALOG_ORDER.indexOf(f.type);
  const goods = furniture.filter((f) => !isBuilt(f.type)).sort((a, b) => order(a) - order(b) || a.y - b.y || a.x - b.x);
  const at = (w: WallFrame) => {
    const { origin, dir } = wallFrame(w.wall, room);
    return { x: origin.x + dir.x * (w.offset + w.width / 2), y: origin.y + dir.y * (w.offset + w.width / 2) };
  };
  const pictures = [...frames].sort((a, b) => at(a).y - at(b).y || at(a).x - at(b).x);
  return [
    ...goods.map((f) => ({ furniture: f, short: planName(f), shortSize: isRound(f) ? `Ø${f.w}` : `${f.w}×${f.d}${tiltNote(f)}`, name: furnitureName(f) + kindOf(f), size: sizeOf(f) })),
    ...pictures.map((w) => ({ frame: w, short: '액자', shortSize: `${w.width}×${w.height}`, name: '벽걸이 액자', size: `${w.width} × ${w.height} cm` })),
  ].map((item, i) => ({ no: i + 1, ...item }));
}
