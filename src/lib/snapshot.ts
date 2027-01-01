import { Capacitor } from '@capacitor/core';
import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import type { Furniture, LayoutSnapshot, PlantStyle, WallFinish } from '../types/layout';
import { normalizeColor } from './colors';
import { sanitizeDoor } from './innerDoor';
import { lockField } from './lock';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isFurniture(v: unknown): boolean {
  if (!isObj(v)) return false;
  return (
    typeof v.id === 'string' &&
    typeof v.type === 'string' &&
    Object.prototype.hasOwnProperty.call(FURNITURE_CATALOG, v.type) &&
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

/** 방 하나에 둘 수 있는 가구 수. 이보다 많으면 겹침 검사와 3D 가 느려져 화면이 멈출 수 있음 */
export const MAX_FURNITURE = 200;
const MAX_ON_WALLS = 100;

/** 공유 링크로 받은 방이 화면을 멈출 만큼 큰지. 이 기기에서 만든 방에는 쓰지 않음 */
export const isTooBig = (s: LayoutSnapshot) => s.furniture.length > MAX_FURNITURE || s.openings.length + (Array.isArray(s.wallFrames) ? s.wallFrames.length : 0) > MAX_ON_WALLS;

const PLANT_STYLES: PlantStyle[] = ['mini', 'medium', 'large'];
/** 방 벽지(room)는 기본값이라 저장하지 않음 */
const WALL_FINISHES: WallFinish[] = ['white', 'wood'];

/** 책상 스탠드의 전원·빛 색. 기본값(켜짐·전구색)은 비워 둠 */
export const lampFields = ({ isOn, lightTone }: Pick<Furniture, 'isOn' | 'lightTone'>): Pick<Furniture, 'isOn' | 'lightTone'> => ({
  ...(isOn === false && { isOn }),
  ...(lightTone === 'cool' && { lightTone }),
});

/** 이전 저장본에 없는 색·화분 종류는 비워 두고(기본값으로 그려짐), 잘못된 값은 버림 */
export function sanitizeFurniture(f: Furniture): Furniture {
  const { color: rawColor, plantStyle: rawStyle, finish: rawFinish, door: rawDoor, bath: _bath, isOn, lightTone, locked, ...rest } = f;
  const color = normalizeColor(rawColor);
  const plantStyle = f.type === 'plant' && PLANT_STYLES.includes(rawStyle as PlantStyle) ? rawStyle : undefined;
  const finish = f.type === 'innerWall' && WALL_FINISHES.includes(rawFinish as WallFinish) ? rawFinish : undefined;
  const door = f.type === 'innerWall' ? sanitizeDoor(rawDoor) : undefined;
  return { ...rest, ...(color && { color }), ...(plantStyle && { plantStyle }), ...(finish && { finish }), ...(door && { door }), ...(f.type === 'deskLamp' && lampFields({ isOn, lightTone })), ...lockField(locked) };
}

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
 * 다른 기기에서도 열리는 앱 주소 (끝에 / 없음). VITE_PUBLIC_APP_URL(연결한 도메인)이 있으면 그 주소를, 없으면 지금 열린 주소를 씀.
 * 안드로이드 앱(Capacitor) 안에서는 지금 주소가 https://localhost 이므로 웹 주소를 대신 씀.
 */
export const appUrl = () => (import.meta.env.VITE_PUBLIC_APP_URL || (Capacitor.isNativePlatform() ? 'https://roomgrid.kr' : window.location.origin)).replace(/\/+$/, '');

/** 공유 주소 */
export function shareUrl(id: string): string {
  return `${appUrl()}/?id=${id}`;
}

/** 주소창의 ?id= (공유 링크로 연 방) */
export function urlLayoutId(): string | null {
  return extractLayoutId(new URLSearchParams(window.location.search).get('id') ?? '');
}

/** 새로고침 시 같은 레이아웃을 다시 불러오도록 주소창의 ?id= 갱신 */
export function setUrlLayoutId(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('id', id);
  else url.searchParams.delete('id');
  window.history.replaceState(null, '', url);
}
