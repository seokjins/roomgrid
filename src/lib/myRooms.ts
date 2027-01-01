import { create } from 'zustand';
import { createMockFurniture, DEFAULT_OPENINGS, DEFAULT_ROOM } from '../data/mockLayout';
import { DEFAULT_INTERIOR } from '../data/interiorCatalog';
import { useCloudStore } from '../store/cloudStore';
import { pauseDay } from '../store/dayClock';
import { useLayoutStore } from '../store/layoutStore';
import type { LayoutSnapshot } from '../types/layout';
import { KEPT_KEY, store } from './deviceStore';
import { loadLayouts } from './layoutApi';
import { extractLayoutId, isSnapshot } from './snapshot';
import { isNetworkError, isOnline } from './network';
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
  /** 회원: 이 방의 바탕이 된 계정 쪽 저장 시각 (서버가 준 글자 그대로). 올릴 때 계정의 것이 이와 다르면 다른 기기에서 바뀐 것 */
  syncedAt?: string;
}

const KEY = 'roomgrid:my-rooms';
/** 회원 한 명이 저장할 수 있는 방 수 (supabase/auth_and_rooms.sql 과 같게) */
const MAX_MEMBER_ROOMS = 100;
/** 저장하지 않은 작업을 다른 방으로 바꿀 때 맡아 두는 자동 보관. 이 기기에만 최근 것부터 이만큼 */
const MAX_KEPT = 10;
/** 이전 버전이 저장함에 함께 넣어 둔 자동 보관 한 칸 ('kept', 회원은 'kept-기기') */
const KEPT_ID = 'kept';
export const isOldKept = (r: SavedRoom) => r.id === KEPT_ID || r.id.startsWith(`${KEPT_ID}-`);
/** 회원은 기기마다 따로 맡겨, 다른 기기에서 맡긴 작업을 덮지 않게 함 */
const DEVICE_KEY = 'roomgrid:device';

/** 저장함이 생기기 전에 클라우드에 저장한 목록 (id 만 있음)과, 그중 저장함으로 옮긴 id */
const OLD_KEY = 'roomgrid:saved-layouts';
const MOVED_KEY = 'roomgrid:saved-layouts-moved';

/** 로그인한 회원의 id. 게스트면 null */
let owner: string | null = null;
const roomsKey = (uid = owner) => (uid ? `${KEY}:${uid}` : KEY);
const keptKey = (uid = owner) => (uid ? `${KEPT_KEY}:${uid}` : KEPT_KEY);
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

/**
 * 이 버전이 읽지 못하는 방 (새 버전에만 있는 가구가 든 방 등). 화면에는 없지만, 목록을 다시 쓸 때 지워지지 않게 원본 그대로 남겨
 * 최신 버전에서 다시 열 수 있게 함
 */
const readHidden = (key = roomsKey()) => readJson(key).filter((v) => {
  const r = v as Partial<SavedRoom> | null;
  return typeof r?.id === 'string' && typeof r.snapshot === 'object' && r.snapshot !== null && !isRoom(v);
});
const idOf = (v: unknown) => (v as SavedRoom).id;

const readRooms = (key = roomsKey()) => readJson(key).filter(isRoom);
const readKept = () => readRooms(keptKey());

interface MyRoomsState {
  /** 최신순 */
  rooms: SavedRoom[];
  /** 자동 보관. 최신순 */
  kept: SavedRoom[];
  /** 이 버전이 읽지 못해 목록에 없는 방의 수 */
  hidden: number;
  /** 예전 클라우드 저장본을 옮기는 중 / 연결이 안 돼 아직 못 옮김 */
  moving: 'idle' | 'busy' | 'offline';
  /** 회원 저장함을 계정과 맞추는 중 · 연결 안 됨 · 100개를 넘음 · 그 밖의 문제 */
  sync: 'idle' | 'busy' | 'offline' | 'full' | 'failed';
}

/** 계정에는 있지만 이 버전이 읽지 못한 방. 이 기기에는 원본이 없을 수 있음 */
let unread: string[] = [];
const countHidden = () => new Set([...[...readHidden(), ...readHidden(keptKey())].map(idOf), ...unread]).size;

export const useMyRooms = create<MyRoomsState>()(() => ({ rooms: readRooms(), kept: readKept(), hidden: countHidden(), moving: 'idle', sync: 'idle' }));

/** 다른 탭에서 바꾼 내용까지 다시 읽음 */
export const refreshRooms = () => useMyRooms.setState({ rooms: readRooms(), kept: readKept(), hidden: countHidden() });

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

/** keepHidden: 읽지 못하는 방 중 남겨 둘 것 */
function writeRooms(rooms: SavedRoom[], keepHidden: (id: string) => boolean = () => true): boolean {
  rooms.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const hidden = readHidden().filter((v) => keepHidden(idOf(v)) && !rooms.some((r) => r.id === idOf(v)));
  const ok = store(roomsKey(), JSON.stringify([...rooms, ...hidden]));
  // 자리를 만드느라 오래된 자동 보관이 지워졌을 수 있으므로 함께 다시 읽음
  useMyRooms.setState({ ...(ok && { rooms }), kept: readKept(), hidden: countHidden() });
  return ok;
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
  if (!store(pendingKey(uid), JSON.stringify(pending))) useMyRooms.setState({ sync: 'failed' });
}

/** 저장함의 주인을 바꿈. 화면에는 그 사람이 이 기기에서 마지막으로 본 목록이 바로 보임 */
export function setRoomsOwner(uid: string | null) {
  owner = uid;
  unread = [];
  useMyRooms.setState({ rooms: readRooms(), kept: readKept(), hidden: countHidden(), sync: 'idle' });
}

/** 게스트로 저장한 방을 방금 로그인한 계정으로 옮김. 옮긴 수를 돌려줌 */
export function adoptGuestRooms(): number {
  adoptGuestKept();
  const guest = readRooms(KEY).map((r) => (r.id === KEPT_ID ? { ...r, id: keptId() } : r));
  if (!owner || !guest.length || !update((rooms) => [...guest, ...rooms.filter((r) => !guest.some((g) => g.id === r.id))])) return 0;
  dropReadable(KEY);
  return guest.length;
}

/** 게스트의 자동 보관을 로그인한 사람의 자동 보관에 합침. 이 기기에만 있고 계정에는 올리지 않음 */
function adoptGuestKept() {
  const guest = readRooms(KEPT_KEY);
  if (!owner || !guest.length || !writeKept([...guest, ...readKept().filter((r) => !guest.some((g) => g.id === r.id))])) return;
  dropReadable(KEPT_KEY);
}

/** 계정으로 옮긴 게스트의 방을 지움. 읽지 못해 옮기지 못한 방은 남겨 둠 */
function dropReadable(key: string) {
  const hidden = readHidden(key);
  if (hidden.length) store(key, JSON.stringify(hidden));
  else localStorage.removeItem(key);
}

/** 탈퇴한 회원의 자동 보관을 이 기기에서 지움 (로그아웃만 하면 다시 로그인했을 때 보이게 남겨 둠) */
export const forgetKept = (uid: string) => localStorage.removeItem(keptKey(uid));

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
      if (!isOnline()) {
        useMyRooms.setState({ sync: 'offline' }); // 다시 연결되면 맞춤 (lib/auth.ts)
        break;
      }
      useMyRooms.setState({ sync: 'busy' });
      const result = await syncOnce(uid).catch((e: unknown) => {
        console.warn(e);
        return isNetworkError(e) ? ('offline' as const) : ('failed' as const);
      });
      if (owner !== uid) again = true;
      else {
        useMyRooms.setState({ sync: result });
        // 답이 없으면 그사이 들어온 부탁까지 이어서 기다리지 않고 멈춤. 저장함을 열거나 앱으로 돌아오면 다시 맞춤
        if (result === 'offline') again = false;
      }
    } while (again);
  })().finally(() => (syncing = null));
  return syncing;
}

const sameTime = (a: string | undefined, b: string | undefined) => !!a && !!b && Date.parse(a) === Date.parse(b);

type RoomsTable = () => ReturnType<Awaited<ReturnType<typeof getSupabase>>['from']>;

/** 방 하나를 계정에 올림. 계정의 것이 이 방의 바탕(syncedAt)과 같을 때만 덮어씀. 다른 기기에서 바뀌었으면 아무것도 쓰지 않고 at: null */
async function pushRoom(table: RoomsTable, room: SavedRoom, uid: string): Promise<{ at: string | null } | { error: { code?: string } }> {
  const row = { id: room.id, title: room.title.slice(0, 120) || '이름 없는 방', room_data: room.snapshot, saved_at: room.savedAt };
  let base = room.syncedAt;
  for (let tries = 0; tries < 3; tries++) {
    if (owner !== uid) break; // 그사이 다른 사람으로 바뀌었으면 엉뚱한 계정에 쓰지 않음
    if (base) {
      const { data, error } = await table().update(row).eq('id', room.id).eq('saved_at', base).select('saved_at');
      if (error) return { error };
      if (data.length) return { at: data[0].saved_at as string };
    } else {
      const { data, error } = await table().insert(row).select('saved_at');
      if (!error) return { at: data[0].saved_at as string };
      if (error.code !== '23505') return { error };
    }
    const now = await table().select('saved_at').eq('id', room.id);
    if (now.error) return { error: now.error };
    const at = now.data[0]?.saved_at as string | undefined;
    if (!at) base = undefined; // 다른 기기에서 지웠음: 새로 넣음
    else if (sameTime(at, room.savedAt)) return { at }; // 응답만 받지 못했거나 다른 탭이 올렸음
    else if (at !== base && sameTime(at, base)) base = at; // 초 아래 자릿수만 다름
    else return { at: null };
  }
  return { at: null };
}

/** 다른 기기에서도 고친 방: 계정의 것은 그대로 두고, 이 기기의 것은 새 방으로 남김 */
function splitRoom(uid: string, id: string): boolean {
  const rooms = readRooms();
  const mine = rooms.find((r) => r.id === id);
  if (!mine) return true; // 그사이 지웠음
  const copy: SavedRoom = { id: newId(), title: freeTitle(mine.title, rooms), savedAt: mine.savedAt, snapshot: mine.snapshot };
  if (!writeRooms(rooms.map((r) => (r === mine ? copy : r)))) return false;
  const pending = readPending(uid);
  delete pending[id];
  writePending(uid, { ...pending, [copy.id]: 'put' });
  const layout = useLayoutStore.getState();
  if (layout.roomId === id) useLayoutStore.setState({ roomId: copy.id, ...(layout.title === mine.title && { title: copy.title }) });
  useCloudStore.getState().showToast('info', `다른 기기에서도 고친 방이라 둘 다 남겼어요. 이 기기의 방 이름: '${copy.title}'`, 6000);
  return true;
}

async function syncOnce(uid: string): Promise<MyRoomsState['sync']> {
  const db = await getSupabase();
  const { data } = await db.auth.getSession();
  // 로그인이 갱신되지 않았거나 그사이 다른 사람으로 바뀌었으면 엉뚱한 계정에 쓰지 않게 멈춤
  if (data.session?.user.id !== uid) throw new Error(data.session ? '계정이 바뀜' : 'network: 로그인 확인 못 함');
  const table = () => db.from('user_rooms');

  let result: MyRoomsState['sync'] = 'idle';
  // 지우기를 먼저 해야 100개가 찬 계정에서도 새 방이 들어감
  for (const [id, op] of Object.entries(readPending(uid)).sort(([, a], [, b]) => a.localeCompare(b))) {
    const room = readRooms(roomsKey(uid)).find((r) => r.id === id);
    let error: { code?: string } | null = null;
    // 올릴 방을 읽지 못하면 계정의 것을 건드리지 않음. 원본이 남아 있으면 읽을 수 있는 버전이 올리도록 기록도 남김
    if (op === 'put' && !room) {
      if (!readHidden(roomsKey(uid)).some((v) => idOf(v) === id)) {
        const pending = readPending(uid);
        // 그사이 다른 탭이 지웠으면 그 기록은 그대로 두고 다음에 지움
        if (pending[id] === 'put') {
          delete pending[id];
          writePending(uid, pending);
        } else again = true;
      }
      continue;
    }
    if (op === 'put' && room) {
      const pushed = await pushRoom(table, room, uid);
      if (owner !== uid) return 'idle';
      if ('error' in pushed) error = pushed.error;
      else if (pushed.at === null) {
        if (splitRoom(uid, id)) again = true;
        else result = 'failed';
        continue;
      } else {
        const { at } = pushed;
        writeRooms(readRooms().map((r) => (r.id === id ? { ...r, syncedAt: at } : r)));
      }
    } else ({ error } = await table().delete().eq('id', id));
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
  const list = await table().select('id, saved_at');
  if (list.error) throw list.error;
  const cached = readRooms(roomsKey(uid));
  const need = list.data.filter((row) => !sameTime(cached.find((r) => r.id === row.id)?.savedAt, row.saved_at)).map((row) => row.id as string);
  const fresh = need.length ? await table().select('id, title, room_data, saved_at').in('id', need) : { data: [], error: null };
  if (fresh.error) throw fresh.error;
  if (owner !== uid) return 'idle';

  const pending = readPending(uid);
  unread = fresh.data.filter((row) => !isSnapshot(row.room_data)).map((row) => row.id as string);
  const local = readRooms();
  const onServer = new Map(list.data.map((row) => [row.id as string, row.saved_at as string]));
  const received = fresh.data
    .filter((row) => isSnapshot(row.room_data) && !pending[row.id])
    .map((row): SavedRoom => ({ id: row.id, title: row.title, savedAt: new Date(row.saved_at).toISOString(), snapshot: row.room_data, syncedAt: row.saved_at }));
  // 아직 올리지 못한 방은 그대로 두고, 다른 기기에서 지운 방은 뺌
  const kept = local
    .filter((r) => pending[r.id] === 'put' || (onServer.has(r.id) && !received.some((n) => n.id === r.id)))
    .map((r) => (sameTime(r.savedAt, onServer.get(r.id)) ? { ...r, syncedAt: onServer.get(r.id) } : r));
  return writeRooms([...received, ...kept], (id) => pending[id] === 'put' || onServer.has(id)) ? result : 'failed';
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

/** saved: 저장함 · changed: 그사이 다른 기기나 탭에서 바뀌어 저장하지 않음 */
export type SaveResult = 'saved' | 'full' | 'no-space' | 'changed';

/** 편집 중인 방이 저장함에 있으면 그 방. 지웠거나 저장한 적이 없으면 undefined */
export const currentRoom = (rooms: SavedRoom[], roomId: string | null) => rooms.find((r) => r.id === roomId);

/** 지금 방을 저장함에 새 방으로 추가. 이름을 비우면 방 크기로 이름을 지음. 저장하지 못했으면 이유를 돌려줌 */
export function saveRoom(input: string): SaveResult {
  if (owner && readRooms().length >= MAX_MEMBER_ROOMS) return 'full';
  const layout = useLayoutStore.getState();
  const snapshot = layout.getSnapshot();
  const name = input.trim();
  const auto = `${snapshot.room.width}×${snapshot.room.depth} 원룸 배치`;
  const room: SavedRoom = { id: newId(), title: '', savedAt: new Date().toISOString(), snapshot };
  const ok = update((rooms) => {
    room.title = name ? freeTitle(name, rooms) : freeTitle(auto, rooms, `${auto} 1`);
    return [room, ...rooms];
  });
  if (!ok) return 'no-space';
  if (layout.title !== room.title) layout.setTitle(room.title);
  useLayoutStore.setState({ roomId: room.id, roomSavedAt: room.savedAt });
  return 'saved';
}

/** 고친 방의 새 savedAt. 기기의 시계가 뒤로 가도 앞의 것과 같지 않게 */
const nextTime = (before: string) => new Date(Math.max(Date.now(), Date.parse(before) + 1 || 0)).toISOString();

/** 저장함의 방 하나를 고침. 계정에 올릴 때 비교할 바탕(syncedAt)은 고치기 전의 것으로 */
function edit(id: string, patch: (room: SavedRoom) => Partial<SavedRoom>): SavedRoom | null {
  let next: SavedRoom | null = null;
  const uploaded = !!owner && !(id in readPending(owner));
  const ok = update((rooms) =>
    rooms.map((r) => {
      if (r.id !== id) return r;
      const syncedAt = r.syncedAt ?? (uploaded ? r.savedAt : undefined);
      return (next = { ...r, ...patch(r), savedAt: nextTime(r.savedAt), ...(syncedAt && { syncedAt }) });
    }),
  );
  return ok ? next : null;
}

/** 편집 중인 방을 저장함의 같은 방에 덮어씀. 그 방이 없어졌으면 새 방으로. force: 다른 곳에서 바뀐 것을 알고도 덮어씀 (바뀐 것은 자동 보관에) */
export function overwriteRoom(force = false): SaveResult {
  const layout = useLayoutStore.getState();
  const room = currentRoom(readRooms(), layout.roomId);
  if (!room) return saveRoom(layout.title);
  if (room.savedAt !== layout.roomSavedAt) {
    if (!force) {
      refreshRooms();
      return 'changed';
    }
    if (!keepWork(room.snapshot, room.title, undefined, room.id)) return 'no-space';
  }
  const next = edit(room.id, () => ({ snapshot: layout.getSnapshot() }));
  if (!next) return 'no-space';
  if (layout.title !== next.title) layout.setTitle(next.title);
  useLayoutStore.setState({ roomSavedAt: next.savedAt });
  return 'saved';
}

/** 저장한 방의 이름을 바꿈. 같은 이름이 있으면 번호가 붙음. 저장하지 못하면 false */
export function renameRoom(id: string, input: string): boolean {
  const rooms = readRooms();
  const room = currentRoom(rooms, id);
  const name = input.trim();
  if (!room || !name || name === room.title) return true;
  const title = freeTitle(name, rooms.filter((r) => r.id !== id));
  const next = edit(id, () => ({ title }));
  if (!next) return false;
  const layout = useLayoutStore.getState();
  if (layout.roomId === id) {
    layout.setTitle(title);
    if (layout.roomSavedAt === room.savedAt) useLayoutStore.setState({ roomSavedAt: next.savedAt });
  }
  return true;
}

/** 저장한 방이나 자동 보관을 엶. 지금 작업을 맡길 자리가 없으면 열지 않고 false. 자동 보관은 저장하면 새 방이 됨 */
export function openRoom(room: SavedRoom): boolean {
  if (!keepCurrentWork()) return false;
  const saved = !isOldKept(room) && currentRoom(readRooms(), room.id);
  // 재생 중이던 시계가 이 방의 시각을 덮지 않게
  pauseDay();
  useLayoutStore.getState().applySnapshot(room.snapshot, { id: null, title: room.title, ...(saved && { roomId: room.id, roomSavedAt: room.savedAt }) });
  return true;
}

/** 지금 작업을 맡기지 못해 다른 방을 열지 않았을 때 */
export const NO_ROOM_TO_KEEP = '저장 공간이 부족해 지금 작업을 보관할 수 없어 방을 열지 않았어요. 안 쓰는 방을 지우고 다시 시도해 주세요';

export const removeRoom = (id: string) => update((rooms) => rooms.filter((r) => r.id !== id));
export const removeKept = (id: string) => writeKept(readKept().filter((r) => r.id !== id));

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

/** 저장본의 항목 순서와 상관없이 내용이 같으면 같은 글자. 보던 시각(hour)만 다른 방은 같은 방으로 봄 */
export const contentKey = (snapshot: unknown) =>
  JSON.stringify(snapshot, (key, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x)
            .filter(([k]) => key !== '' || k !== 'hour')
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : x,
  );

/** 최근 것부터 정해진 수만큼만 남김 */
function writeKept(kept: SavedRoom[]): boolean {
  kept.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const hidden = readHidden(keptKey()).slice(0, MAX_KEPT);
  // 자리가 모자라면 오래된 것부터 빼고, 마지막에는 가장 최근 것 하나라도 남김
  let n = Math.min(kept.length, MAX_KEPT);
  const fits = () => {
    try {
      localStorage.setItem(keptKey(), JSON.stringify([...kept.slice(0, n), ...hidden]));
      return true;
    } catch {
      return false;
    }
  };
  while (n > 1 && !fits()) n--;
  const ok = n > 1 || store(keptKey(), JSON.stringify([...kept.slice(0, n), ...hidden]));
  useMyRooms.setState({ kept: readKept(), hidden: countHidden() });
  return ok;
}

/** 이 버전이 읽지 못하는 편집 중이던 방을 원본 그대로 자동 보관에 남김. 최신 버전에서 다시 보임 */
export function keepHidden(snapshot: unknown, title: string) {
  if (typeof snapshot !== 'object' || snapshot === null) return;
  const hidden = readHidden(keptKey());
  if (hidden.some((v) => contentKey((v as { snapshot?: unknown }).snapshot) === contentKey(snapshot))) return;
  store(keptKey(), JSON.stringify([...readKept(), { id: newId(), title, savedAt: new Date().toISOString(), snapshot }, ...hidden]));
  useMyRooms.setState({ kept: readKept(), hidden: countHidden() });
}

/** 자동 보관에 맡김. 저장함이나 자동 보관에 같은 내용이 있으면 또 쌓지 않음. slot: 같은 칸이 있으면 바꿈. replacing: 곧 덮어쓸 방이라 같은 내용으로 보지 않음. 맡기지 못하면 false */
export function keepWork(snapshot: LayoutSnapshot, title: string, slot = newId(), replacing?: string): boolean {
  const now = contentKey(snapshot);
  if (readRooms().some((r) => r.id !== replacing && contentKey(r.snapshot) === now)) return true;
  const kept = readKept();
  const twin = kept.find((r) => contentKey(r.snapshot) === now);
  const room = twin ? { ...twin, snapshot } : { id: slot, title, snapshot };
  return writeKept([{ ...room, savedAt: new Date().toISOString() }, ...kept.filter((r) => r !== twin && r.id !== slot)]);
}

/** 방금 불러온 원룸 템플릿의 내용. 고치지 않은 템플릿은 언제든 다시 불러올 수 있으므로 자동 보관에 쌓지 않음 */
let untouchedTemplate = '';
export const markTemplate = (snapshot: LayoutSnapshot) => void (untouchedTemplate = contentKey(snapshot));

/**
 * 다른 방을 열거나 초기화하기 직전에 부름: 저장하지 않은 작업이 자동 저장까지 덮여 사라지지 않게 자동 보관에 맡겨 둠.
 * 기본 방이나 방금 불러온 템플릿 그대로이거나, 이미 저장했거나, 공유 링크로 연 그대로면 맡기지 않음. 맡겨야 하는데 자리가 없으면 false.
 */
export function keepCurrentWork(slot?: string): boolean {
  const s = useLayoutStore.getState();
  if (s.visiting && !s.dirty) return true;
  const snapshot = s.getSnapshot();
  const fresh: LayoutSnapshot = { ...snapshot, room: DEFAULT_ROOM, openings: DEFAULT_OPENINGS, furniture: createMockFurniture(), wallFrames: [], interior: DEFAULT_INTERIOR, veranda: undefined, entryway: undefined, bathroom: undefined };
  const now = contentKey(snapshot);
  return now === contentKey(fresh) || now === untouchedTemplate || keepWork(snapshot, s.title, slot);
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
    const { rows, unread: later } = await loadLayouts(ids);
    const ok = update((rooms) => [
      ...rooms.filter((r) => !rows.some((row) => row.id === r.id)),
      ...rows.map((row) => ({
        id: row.id,
        title: row.option_name === 'A' ? row.title : `${row.title} (${row.option_name}안)`,
        savedAt: row.created_at,
        snapshot: row.room_data,
      })),
    ]);
    if (ok) localStorage.setItem(MOVED_KEY, JSON.stringify([...moved, ...ids.filter((id) => !later.includes(id))]));
    useMyRooms.setState({ moving: 'idle' });
  } catch {
    useMyRooms.setState({ moving: 'offline' });
  }
}
