import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import type { LayoutSnapshot, OptionName } from '../types/layout';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isFurniture(v: unknown): boolean {
  if (!isObj(v)) return false;
  return (
    typeof v.id === 'string' &&
    typeof v.type === 'string' &&
    v.type in FURNITURE_CATALOG &&
    [v.x, v.y, v.w, v.d, v.h].every(isNum) &&
    [0, 90, 180, 270].includes(v.rotation as number)
  );
}

function isOpening(v: unknown): boolean {
  if (!isObj(v)) return false;
  return (
    typeof v.id === 'string' &&
    (v.kind === 'window' || v.kind === 'door') &&
    ['N', 'E', 'S', 'W'].includes(v.wall as string) &&
    isNum(v.offset) &&
    isNum(v.width)
  );
}

/** 클라우드에서 받은 JSON이 앱에서 쓸 수 있는 형태인지 검사 */
export function isSnapshot(v: unknown): v is LayoutSnapshot {
  if (!isObj(v) || !isObj(v.room)) return false;
  const room = v.room;
  return (
    isNum(room.width) &&
    isNum(room.depth) &&
    isNum(room.wallHeight) &&
    Array.isArray(v.openings) &&
    v.openings.every(isOpening) &&
    Array.isArray(v.furniture) &&
    v.furniture.every(isFurniture)
  );
}

export const toOptionName = (v: unknown): OptionName => (v === 'B' || v === 'C' ? v : 'A');

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** 레이아웃 ID 또는 공유 링크(…?id=UUID)에서 ID 추출 */
export function extractLayoutId(input: string): string | null {
  const m = input.match(UUID_RE);
  return m ? m[0].toLowerCase() : null;
}

export function shareUrl(id: string): string {
  return `${window.location.origin}${window.location.pathname}?id=${id}`;
}

/** 새로고침 시 같은 레이아웃을 다시 불러오도록 주소창의 ?id= 갱신 */
export function setUrlLayoutId(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('id', id);
  else url.searchParams.delete('id');
  window.history.replaceState(null, '', url);
}
