import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import type { Furniture, LayoutSnapshot, OptionName, PlantStyle } from '../types/layout';
import { normalizeColor } from './colors';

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

const PLANT_STYLES: PlantStyle[] = ['mini', 'medium', 'large'];

/** 이전 저장본에 없는 색·화분 종류는 비워 두고(기본값으로 그려짐), 잘못된 값은 버림 */
export function sanitizeFurniture(f: Furniture): Furniture {
  const { color: rawColor, plantStyle: rawStyle, ...rest } = f;
  const color = normalizeColor(rawColor);
  const plantStyle = f.type === 'plant' && PLANT_STYLES.includes(rawStyle as PlantStyle) ? rawStyle : undefined;
  return { ...rest, ...(color && { color }), ...(plantStyle && { plantStyle }) };
}

export const toOptionName = (v: unknown): OptionName => (v === 'B' || v === 'C' ? v : 'A');

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** 레이아웃 ID 또는 공유 링크(…?id=UUID)에서 ID 추출 */
export function extractLayoutId(input: string): string | null {
  const m = input.match(UUID_RE);
  return m ? m[0].toLowerCase() : null;
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** 로컬 개발 서버에서 열었는지 (휴대폰에서는 localhost 주소에 접속할 수 없음) */
export const isLocalHost = () => LOCAL_HOSTS.includes(window.location.hostname);

/**
 * 공유용 기본 주소. 배포 환경에서는 현재 주소를 쓰고,
 * 로컬 개발 중에는 VITE_PUBLIC_SITE_URL(배포 주소)이 있으면 그것을 써서 QR·링크가 휴대폰에서도 열리게 함.
 */
export function publicBaseUrl(): string {
  const configured = import.meta.env.VITE_PUBLIC_SITE_URL?.replace(/\/+$/, '');
  if (isLocalHost() && configured) return `${configured}/`;
  return `${window.location.origin}${window.location.pathname}`;
}

export function shareUrl(id?: string | null): string {
  const base = publicBaseUrl();
  return id ? `${base}?id=${id}` : base;
}

/** 새로고침 시 같은 레이아웃을 다시 불러오도록 주소창의 ?id= 갱신 */
export function setUrlLayoutId(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('id', id);
  else url.searchParams.delete('id');
  window.history.replaceState(null, '', url);
}
