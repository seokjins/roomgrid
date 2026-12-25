import { create } from 'zustand';
import { createMockFurniture, DEFAULT_OPENINGS, DEFAULT_ROOM } from '../data/mockLayout';
import { DEFAULT_INTERIOR } from '../data/interiorCatalog';
import { useLayoutStore } from '../store/layoutStore';
import type { LayoutSnapshot } from '../types/layout';
import { loadLayouts } from './layoutApi';
import { extractLayoutId, isSnapshot } from './snapshot';
import { isSupabaseConfigured } from './supabase';

/** [내 방 저장함]: 이름을 붙여 이 기기(localStorage)에 저장한 방들 */
export interface SavedRoom {
  id: string;
  title: string;
  /** ISO 시각 */
  savedAt: string;
  snapshot: LayoutSnapshot;
}

const KEY = 'roomgrid:my-rooms';
/** 저장하지 않은 작업을 다른 방으로 바꿀 때 맡아 두는 한 칸. 다음에 또 맡기면 바뀜 */
const KEPT_ID = 'kept';
const KEPT_TITLE = '이전 작업 (자동 보관)';

/** 저장함이 생기기 전에 클라우드에 저장한 목록 (id 만 있음)과, 그중 저장함으로 옮긴 id */
const OLD_KEY = 'roomgrid:saved-layouts';
const MOVED_KEY = 'roomgrid:saved-layouts-moved';

function readJson(key: string): unknown[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const isRoom = (v: unknown): v is SavedRoom => {
  const r = v as SavedRoom | null;
  return !!r && typeof r.id === 'string' && typeof r.title === 'string' && typeof r.savedAt === 'string' && isSnapshot(r.snapshot);
};

const readRooms = () => readJson(KEY).filter(isRoom);

interface MyRoomsState {
  /** 최신순 */
  rooms: SavedRoom[];
  /** 예전 클라우드 저장본을 옮기는 중 / 연결이 안 돼 아직 못 옮김 */
  moving: 'idle' | 'busy' | 'offline';
}

export const useMyRooms = create<MyRoomsState>()(() => ({ rooms: readRooms(), moving: 'idle' }));

/** 다른 탭에서 바꾼 내용까지 읽어 고친 뒤 저장. 저장 공간이 막혔거나 가득 차면 false */
function update(change: (rooms: SavedRoom[]) => SavedRoom[]): boolean {
  const rooms = change(readRooms()).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  try {
    localStorage.setItem(KEY, JSON.stringify(rooms));
  } catch {
    return false;
  }
  useMyRooms.setState({ rooms });
  return true;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** 같은 이름이 있으면 뒤에 번호를 붙임 */
function freeTitle(title: string, rooms: SavedRoom[], first = title): string {
  const used = new Set(rooms.map((r) => r.title));
  if (!used.has(first)) return first;
  let n = 2;
  while (used.has(`${title} ${n}`)) n++;
  return `${title} ${n}`;
}

/** 지금 방을 저장함에 추가. 이름을 비우면 방 크기로 이름을 지음 */
export function saveRoom(input: string): boolean {
  const layout = useLayoutStore.getState();
  const snapshot = layout.getSnapshot();
  const name = input.trim();
  const auto = `${snapshot.room.width}×${snapshot.room.depth} 원룸 배치`;
  let title = '';
  const ok = update((rooms) => {
    title = name ? freeTitle(name, rooms) : freeTitle(auto, rooms, `${auto} 1`);
    return [{ id: newId(), title, savedAt: new Date().toISOString(), snapshot }, ...rooms];
  });
  if (ok) layout.setTitle(title);
  return ok;
}

export function openRoom(room: SavedRoom) {
  keepCurrentWork();
  useLayoutStore.getState().applySnapshot(room.snapshot, { id: null, title: room.title });
}

export const removeRoom = (id: string) => update((rooms) => rooms.filter((r) => r.id !== id));

/** 항목 순서와 상관없이 내용이 같으면 같은 글자 */
const contentKey = (v: unknown) =>
  JSON.stringify(v, (_, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );

/**
 * 다른 방을 열거나 초기화하기 직전에 부름: 저장하지 않은 작업이 자동 저장까지 덮여 사라지지 않게 저장함에 맡겨 둠.
 * 기본 방 그대로이거나, 이미 저장했거나, 공유 링크로 연 그대로면 맡기지 않음.
 */
export function keepCurrentWork() {
  const s = useLayoutStore.getState();
  if (s.visiting && !s.dirty) return;
  const snapshot = s.getSnapshot();
  const now = contentKey(snapshot);
  const fresh: LayoutSnapshot = { ...snapshot, room: DEFAULT_ROOM, openings: DEFAULT_OPENINGS, furniture: createMockFurniture(), wallFrames: [], interior: DEFAULT_INTERIOR };
  if (now === contentKey(fresh) || readRooms().some((r) => contentKey(r.snapshot) === now)) return;
  update((rooms) => [{ id: KEPT_ID, title: KEPT_TITLE, savedAt: new Date().toISOString(), snapshot }, ...rooms.filter((r) => r.id !== KEPT_ID)]);
}

/** 예전에 클라우드에 저장한 방을 한 번만 받아 저장함으로 옮김. 연결이 안 되면 다음에 저장함을 열 때 다시 */
export async function moveOldRooms() {
  const moved = new Set(readJson(MOVED_KEY));
  const ids = readJson(OLD_KEY)
    .map((h) => (h as { id?: unknown } | null)?.id)
    .map((id) => (typeof id === 'string' ? extractLayoutId(id) : null))
    .filter((id): id is string => id !== null && !moved.has(id));
  if (!ids.length || !isSupabaseConfigured || useMyRooms.getState().moving === 'busy') return;
  useMyRooms.setState({ moving: 'busy' });
  try {
    const rows = await loadLayouts(ids);
    const ok = update((rooms) => [
      ...rooms.filter((r) => !rows.some((row) => row.id === r.id)),
      ...rows.map((row) => ({
        id: row.id,
        title: row.option_name === 'A' ? row.title : `${row.title} (${row.option_name}안)`,
        savedAt: row.created_at,
        snapshot: row.room_data,
      })),
    ]);
    if (ok) localStorage.setItem(MOVED_KEY, JSON.stringify([...moved, ...ids]));
    useMyRooms.setState({ moving: 'idle' });
  } catch {
    useMyRooms.setState({ moving: 'offline' });
  }
}
