import { create } from 'zustand';
import { pauseDay, useDayClock } from '../store/dayClock';
import { metaOf, toHour, useLayoutStore, type LayoutState } from '../store/layoutStore';
import { store } from './deviceStore';
import { contentKey, keepCurrentWork, keepHidden, keepWork, removeKept } from './myRooms';
import { isSnapshot, setUrlLayoutId, urlLayoutId } from './snapshot';

/**
 * 편집 중인 내 방을 이 기기(localStorage)에 자동 저장. 앱을 껐다 켜면 그대로 이어서 편집한다.
 * 이름을 붙여 따로 저장한 방 목록은 myRooms.ts
 *
 * 저장할 때마다 새 도장(stamp)을 찍는다. 마지막으로 본 도장과 다르면 그사이 다른 탭이 저장한 것이므로 덮어쓰지 않고,
 * 이 탭의 작업은 저장함의 자동 보관에 두면서 어느 쪽을 이어 갈지 물어본다 (TabNotice.tsx).
 */
const KEY = 'roomgrid:autosave';
/** 끌기·슬라이더처럼 이어지는 변경은 멈춘 뒤 한 번만 씀 */
const DELAY_MS = 400;

interface AutosaveState {
  /** 지금 상태가 기기에 저장되고 있는지 (저장 공간이 막혔거나 가득 차면 false) */
  ok: boolean;
  /** 다른 탭이 더 최근에 저장해, 어느 쪽을 이어 갈지 고르기를 기다리는 중 */
  otherTab: boolean;
}

export const useAutosave = create<AutosaveState>()(() => ({ ok: true, otherTab: false }));

const CONTENT = ['room', 'openings', 'furniture', 'wallFrames', 'interior', 'facing', 'veranda', 'entryway', 'title'] as const satisfies readonly (keyof LayoutState)[];
const FIELDS = [...CONTENT, 'cloudId', 'visiting', 'dirty', 'linkHour', 'roomId', 'roomSavedAt'] as const satisfies readonly (keyof LayoutState)[];

const randomId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
/** 고르기 전까지 이 탭의 작업을 맡겨 두는 자동 보관 칸. 고르고 나면 새 칸을 써서 앞의 것을 덮지 않음 */
let slot = randomId();

/** 이 탭이 마지막으로 읽거나 쓴 도장. 이전 버전이 저장한 것에는 없음 */
let seen: string | undefined;
/** 마지막으로 읽거나 쓴 뒤 이 탭에서 고친 것이 있는지 */
let edited = false;

export const autosaveStamp = () => seen;
export const setAutosaveStamp = (stamp: string | undefined) => (seen = stamp);

interface Saved {
  snapshot: unknown;
  title: unknown;
  cloudId?: unknown;
  visiting?: unknown;
  dirty?: unknown;
  linkHour?: unknown;
  roomId?: unknown;
  roomSavedAt?: unknown;
  stamp?: string;
}

function read(): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
  } catch {
    return null;
  }
}

const text = (v: unknown) => (typeof v === 'string' ? v : null);

function apply(v: Saved): boolean {
  if (!isSnapshot(v.snapshot)) return false;
  pauseDay();
  useLayoutStore.getState().applySnapshot(v.snapshot, { id: text(v.cloudId), title: String(v.title), roomId: text(v.roomId), roomSavedAt: text(v.roomSavedAt) });
  useLayoutStore.setState({ visiting: v.visiting === true, dirty: v.dirty === true, linkHour: toHour(v.linkHour) });
  seen = v.stamp;
  edited = false;
  return true;
}

/** 다른 탭이 이 탭과 다른 내용을 저장해 두었는지. 내용이 같으면 그 도장을 이어받음 */
function otherTabSaved(): boolean {
  const saved = read();
  if (!saved || saved.stamp === seen) return false;
  if (!isSnapshot(saved.snapshot)) keepHidden(saved.snapshot, String(saved.title));
  const s = useLayoutStore.getState();
  if (isSnapshot(saved.snapshot) && (contentKey(saved.snapshot) !== contentKey(s.getSnapshot()) || saved.title !== s.title)) return true;
  seen = saved.stamp;
  return false;
}

function write(stamp: string | undefined = randomId()) {
  const s = useLayoutStore.getState();
  const ok = store(KEY, JSON.stringify({ snapshot: s.getSnapshot(), ...metaOf(s), stamp }));
  if (ok) {
    seen = stamp;
    edited = false;
  }
  if (useAutosave.getState().ok !== ok) useAutosave.setState({ ok });
}

function save() {
  if (otherTabSaved()) {
    if (edited) keepCurrentWork(slot);
    if (!useAutosave.getState().otherTab) useAutosave.setState({ otherTab: true });
    return;
  }
  if (useAutosave.getState().otherTab) useAutosave.setState({ otherTab: false });
  write();
}

/** 이 탭의 방을 계속 편집. 다른 탭의 방은 저장함의 자동 보관에. 맡길 자리가 없으면 아무것도 바꾸지 않고 false */
export function continueThisTab(): boolean {
  const saved = read();
  if (saved && isSnapshot(saved.snapshot) && !keepWork(saved.snapshot, String(saved.title))) return false;
  write();
  removeKept(slot);
  useAutosave.setState({ otherTab: false });
  return true;
}

/** 다른 탭이 저장한 방을 엶. 이 탭에서 고친 것이 있으면 저장함의 자동 보관에. 맡길 자리가 없으면 아무것도 바꾸지 않고 false */
export function openOtherTab(): boolean {
  if (edited && !keepCurrentWork(slot)) return false;
  const saved = read();
  if (saved) apply(saved);
  slot = randomId();
  useAutosave.setState({ otherTab: false });
  return true;
}

/** 지난번 작업을 되돌림. 화면을 그리기 전에 한 번만 부름 */
export function restoreAutosave() {
  try {
    const v = read();
    // 새 버전에서 만든 방이라 읽지 못하면, 기본 방으로 덮이기 전에 원본을 남겨 둠
    if (v && !apply(v)) keepHidden(v.snapshot, String(v.title));
  } catch {
    /* 읽을 수 없으면 기본 방으로 시작 */
  }
}

export function startAutosave() {
  let timer = 0;
  const flush = () => {
    if (!timer) return;
    window.clearTimeout(timer);
    timer = 0;
    save();
  };
  // 저장할 수 있는지 확인하면서 처음 상태를 씀. 도장은 그대로 두어 이미 열려 있는 탭이 바뀐 것으로 보지 않게
  if (!otherTabSaved()) write(seen);
  else useAutosave.setState({ otherTab: true });

  const later = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, DELAY_MS);
  };
  useLayoutStore.subscribe((s, prev) => {
    if (FIELDS.every((k) => s[k] === prev[k])) {
      // 채광을 재생하는 동안 흐르는 시각은 쓰지 않고, 멈춘 뒤의 시각만 남김
      if (s.hour !== prev.hour && !useDayClock.getState().playing) later();
      return;
    }
    if (CONTENT.some((k) => s[k] !== prev[k])) edited = true;
    // 공유 링크로 연 방을 고치면 더는 그 링크의 내용이 아니므로, 새로고침해도 고친 방이 열리게 주소에서 뺌
    if (s.dirty && urlLayoutId()) setUrlLayoutId(null);
    later();
  });
  useDayClock.subscribe((s, prev) => prev.playing && !s.playing && later());
  // 앱을 바로 닫거나 다른 앱으로 넘어가도 마지막 변경까지 저장
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? flush() : look()));

  // 다른 탭에서 고친 뒤 이 탭으로 돌아오면, 고치기 전에 먼저 알림
  const look = () => {
    if (document.visibilityState !== 'visible' || timer) return;
    const otherTab = otherTabSaved();
    if (useAutosave.getState().otherTab !== otherTab) useAutosave.setState({ otherTab });
  };
  window.addEventListener('focus', look);
  window.addEventListener('storage', (e) => e.key === KEY && look());
}
