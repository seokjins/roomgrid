import { create } from 'zustand';
import { createMockFurniture, DEFAULT_OPENINGS, DEFAULT_ROOM } from '../data/mockLayout';
import { DEFAULT_INTERIOR } from '../data/interiorCatalog';
import { useLayoutStore } from '../store/layoutStore';
import type { LayoutSnapshot } from '../types/layout';
import { loadLayouts } from './layoutApi';
import { extractLayoutId, isSnapshot } from './snapshot';
import { getSupabase, isSupabaseConfigured } from './supabase';

/**
 * [내 방 저장함]: 이름을 붙여 저장한 방들.
 * 게스트는 이 기기(localStorage)에만, 회원은 Supabase user_rooms 에 저장해 어느 기기에서든 이어서 씀.
 * 회원도 기기에 먼저 쓰고 나중에 맞추므로, 인터넷이 없어도 저장과 삭제가 되고 연결되면 올라감.
 */
export interface SavedRoom {
  id: string;
  title: string;
  /** ISO 시각 */
  savedAt: string;
  snapshot: LayoutSnapshot;
}

const KEY = 'roomgrid:my-rooms';
/** 회원 한 명이 저장할 수 있는 방 수 (supabase/auth_and_rooms.sql 과 같게) */
const MAX_MEMBER_ROOMS = 100;
/** 저장하지 않은 작업을 다른 방으로 바꿀 때 맡아 두는 한 칸. 다음에 또 맡기면 바뀜 */
const KEPT_ID = 'kept';
/** 회원은 기기마다 따로 맡겨, 다른 기기에서 맡긴 작업을 덮지 않게 함 */
const DEVICE_KEY = 'roomgrid:device';
const KEPT_TITLE = '이전 작업 (자동 보관)';

/** 저장함이 생기기 전에 클라우드에 저장한 목록 (id 만 있음)과, 그중 저장함으로 옮긴 id */
const OLD_KEY = 'roomgrid:saved-layouts';
const MOVED_KEY = 'roomgrid:saved-layouts-moved';

/** 로그인한 회원의 id. 게스트면 null */
let owner: string | null = null;
const roomsKey = (uid = owner) => (uid ? `${KEY}:${uid}` : KEY);
const pendingKey = (uid: string) => `${KEY}:${uid}:pending`;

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

const readRooms = (key = roomsKey()) => readJson(key).filter(isRoom);

interface MyRoomsState {
  /** 최신순 */
  rooms: SavedRoom[];
  /** 예전 클라우드 저장본을 옮기는 중 / 연결이 안 돼 아직 못 옮김 */
  moving: 'idle' | 'busy' | 'offline';
  /** 회원 저장함을 계정과 맞추는 중 · 연결 안 됨 · 100개를 넘음 · 그 밖의 문제 */
  sync: 'idle' | 'busy' | 'offline' | 'full' | 'failed';
}

export const useMyRooms = create<MyRoomsState>()(() => ({ rooms: readRooms(), moving: 'idle', sync: 'idle' }));

/** 다른 탭에서 바꾼 내용까지 읽어 고친 뒤 저장. 저장 공간이 막혔거나 가득 차면 false */
function update(change: (rooms: SavedRoom[]) => SavedRoom[]): boolean {
  const before = readRooms();
  const rooms = change(before);
  if (!writeRooms(rooms)) return false;
  if (owner) {
    const changes = Object.fromEntries([
      ...before.filter((b) => !rooms.some((r) => r.id === b.id)).map((b) => [b.id, 'delete'] as const),
      ...rooms.filter((r) => !before.some((b) => b.id === r.id && b.savedAt === r.savedAt)).map((r) => [r.id, 'put'] as const),
    ]);
    writePending(owner, { ...readPending(owner), ...changes });
    void syncRooms();
  }
  return true;
}

function writeRooms(rooms: SavedRoom[]): boolean {
  rooms.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  try {
    localStorage.setItem(roomsKey(), JSON.stringify(rooms));
  } catch {
    return false;
  }
  useMyRooms.setState({ rooms });
  return true;
}

/** 아직 계정에 반영하지 못한 변경 (방 id → 올리기·지우기) */
type Pending = Record<string, 'put' | 'delete'>;

function readPending(uid: string): Pending {
  try {
    return (JSON.parse(localStorage.getItem(pendingKey(uid)) ?? '{}') as Pending | null) ?? {};
  } catch {
    return {};
  }
}

function writePending(uid: string, pending: Pending) {
  try {
    localStorage.setItem(pendingKey(uid), JSON.stringify(pending));
  } catch {
    useMyRooms.setState({ sync: 'failed' });
  }
}

/** 저장함의 주인을 바꿈. 화면에는 그 사람이 이 기기에서 마지막으로 본 목록이 바로 보임 */
export function setRoomsOwner(uid: string | null) {
  owner = uid;
  useMyRooms.setState({ rooms: readRooms(), sync: 'idle' });
}

/** 게스트로 저장한 방을 방금 로그인한 계정으로 옮김. 옮긴 수를 돌려줌 */
export function adoptGuestRooms(): number {
  const guest = readRooms(KEY).map((r) => (r.id === KEPT_ID ? { ...r, id: keptId() } : r));
  if (!owner || !guest.length || !update((rooms) => [...guest, ...rooms.filter((r) => !guest.some((g) => g.id === r.id))])) return 0;
  localStorage.removeItem(KEY);
  return guest.length;
}

/** 로그아웃·탈퇴한 회원의 방을 이 기기에서 지움 */
export function forgetRooms(uid: string) {
  localStorage.removeItem(roomsKey(uid));
  localStorage.removeItem(pendingKey(uid));
}

/** 아직 계정에 올리지 못한 방의 수 */
export const unsavedCount = () => (owner ? Object.values(readPending(owner)).filter((op) => op === 'put').length : 0);

let syncing: Promise<void> | null = null;
let again = false;

/** 회원 저장함을 계정과 맞춤: 이 기기의 변경을 먼저 올리고, 다른 기기의 변경을 받음. 이미 맞추는 중이면 끝난 뒤 한 번 더 */
export function syncRooms(): Promise<void> {
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    do {
      again = false;
      const uid = owner;
      if (!uid) break;
      if (!navigator.onLine) {
        useMyRooms.setState({ sync: 'offline' }); // 다시 연결되면 맞춤 (lib/auth.ts)
        break;
      }
      useMyRooms.setState({ sync: 'busy' });
      const result = await syncOnce(uid).catch((e: unknown) => {
        console.warn(e);
        return !navigator.onLine || /fetch|network|load failed/i.test(String((e as Error | null)?.message)) ? ('offline' as const) : ('failed' as const);
      });
      if (owner === uid) useMyRooms.setState({ sync: result });
      else again = true;
    } while (again);
  })().finally(() => (syncing = null));
  return syncing;
}

async function syncOnce(uid: string): Promise<MyRoomsState['sync']> {
  const db = await getSupabase();
  const { data } = await db.auth.getSession();
  // 로그인이 갱신되지 않았거나 그사이 다른 사람으로 바뀌었으면 엉뚱한 계정에 쓰지 않게 멈춤
  if (data.session?.user.id !== uid) throw new Error(data.session ? '계정이 바뀜' : 'network: 로그인 확인 못 함');
  const table = db.from('user_rooms');

  let result: MyRoomsState['sync'] = 'idle';
  // 지우기를 먼저 해야 100개가 찬 계정에서도 새 방이 들어감
  for (const [id, op] of Object.entries(readPending(uid)).sort(([, a], [, b]) => a.localeCompare(b))) {
    const room = readRooms(roomsKey(uid)).find((r) => r.id === id);
    const { error } =
      op === 'put' && room
        ? await table.upsert({ id, title: room.title.slice(0, 120) || '이름 없는 방', room_data: room.snapshot, saved_at: room.savedAt }, { onConflict: 'user_id,id' })
        : await table.delete().eq('id', id);
    if (owner !== uid) return 'idle';
    if (error?.code === 'P0001') result = 'full';
    else if (error?.code === '23514') result = 'failed'; // 방 하나가 너무 큰 경우: 나머지는 계속
    else if (error) throw error;
    else {
      // 올리는 동안 다시 바뀐 방은 남겨 두어 한 번 더 올림
      const pending = readPending(uid);
      if (pending[id] === op && readRooms(roomsKey(uid)).find((r) => r.id === id)?.savedAt === room?.savedAt) {
        delete pending[id];
        writePending(uid, pending);
      }
    }
  }

  // 목록만 먼저 받고, 이 기기에 없거나 바뀐 방만 내용을 받음
  const list = await table.select('id, saved_at');
  if (list.error) throw list.error;
  const same = (r: SavedRoom | undefined, savedAt: string) => !!r && Date.parse(r.savedAt) === Date.parse(savedAt);
  const cached = readRooms(roomsKey(uid));
  const need = list.data.filter((row) => !same(cached.find((r) => r.id === row.id), row.saved_at)).map((row) => row.id as string);
  const fresh = need.length ? await table.select('id, title, room_data, saved_at').in('id', need) : { data: [], error: null };
  if (fresh.error) throw fresh.error;
  if (owner !== uid) return 'idle';

  const pending = readPending(uid);
  const local = readRooms();
  const onServer = new Set(list.data.map((row) => row.id as string));
  const received = fresh.data
    .filter((row) => isSnapshot(row.room_data) && !pending[row.id])
    .map((row): SavedRoom => ({ id: row.id, title: row.title, savedAt: new Date(row.saved_at).toISOString(), snapshot: row.room_data }));
  // 아직 올리지 못한 방은 그대로 두고, 다른 기기에서 지운 방은 뺌
  const kept = local.filter((r) => pending[r.id] === 'put' || (onServer.has(r.id) && !received.some((n) => n.id === r.id)));
  return writeRooms([...received, ...kept]) ? result : 'failed';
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

/** 지금 방을 저장함에 추가. 이름을 비우면 방 크기로 이름을 지음. 저장하지 못했으면 이유를 돌려줌 */
export function saveRoom(input: string): 'saved' | 'full' | 'no-space' {
  if (owner && readRooms().length >= MAX_MEMBER_ROOMS) return 'full';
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
  return ok ? 'saved' : 'no-space';
}

export function openRoom(room: SavedRoom) {
  keepCurrentWork();
  useLayoutStore.getState().applySnapshot(room.snapshot, { id: null, title: room.title });
}

export const removeRoom = (id: string) => update((rooms) => rooms.filter((r) => r.id !== id));

function keptId(): string {
  if (!owner) return KEPT_ID;
  let device = '';
  try {
    device = localStorage.getItem(DEVICE_KEY) ?? newId();
    localStorage.setItem(DEVICE_KEY, device);
  } catch {
    /* 저장 공간이 막혔으면 방도 저장되지 않음 */
  }
  return `${KEPT_ID}-${device}`;
}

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
  const id = keptId();
  update((rooms) => [{ id, title: KEPT_TITLE, savedAt: new Date().toISOString(), snapshot }, ...rooms.filter((r) => r.id !== id)]);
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
