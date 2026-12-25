import { create } from 'zustand';
import { useLayoutStore, type LayoutState } from '../store/layoutStore';
import { isSnapshot, setUrlLayoutId, urlLayoutId } from './snapshot';

/**
 * 편집 중인 내 방을 이 기기(localStorage)에 자동 저장. 앱을 껐다 켜면 그대로 이어서 편집한다.
 * 이름을 붙여 따로 저장한 방 목록은 myRooms.ts
 */
const KEY = 'roomgrid:autosave';
/** 끌기·슬라이더처럼 이어지는 변경은 멈춘 뒤 한 번만 씀 */
const DELAY_MS = 400;

/** ok: 지금 상태가 기기에 저장되고 있는지 (저장 공간이 막혔거나 가득 차면 false) */
export const useAutosave = create<{ ok: boolean }>()(() => ({ ok: true }));

const FIELDS = ['room', 'openings', 'furniture', 'wallFrames', 'interior', 'facing', 'title', 'cloudId', 'visiting', 'dirty'] as const satisfies readonly (keyof LayoutState)[];

function write() {
  const s = useLayoutStore.getState();
  let ok = true;
  try {
    localStorage.setItem(KEY, JSON.stringify({ snapshot: s.getSnapshot(), title: s.title, cloudId: s.cloudId, visiting: s.visiting, dirty: s.dirty }));
  } catch {
    ok = false;
  }
  if (useAutosave.getState().ok !== ok) useAutosave.setState({ ok });
}

/** 지난번 작업을 되돌림. 화면을 그리기 전에 한 번만 부름 */
export function restoreAutosave() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { snapshot: unknown; title: unknown; cloudId: unknown; visiting: unknown; dirty: unknown } | null;
    if (!v || !isSnapshot(v.snapshot)) return;
    useLayoutStore.getState().applySnapshot(v.snapshot, { id: typeof v.cloudId === 'string' ? v.cloudId : null, title: String(v.title) });
    useLayoutStore.setState({ visiting: v.visiting === true, dirty: v.dirty === true });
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
    write();
  };
  write();
  useLayoutStore.subscribe((s, prev) => {
    if (FIELDS.every((k) => s[k] === prev[k])) return;
    // 공유 링크로 연 방을 고치면 더는 그 링크의 내용이 아니므로, 새로고침해도 고친 방이 열리게 주소에서 뺌
    if (s.dirty && urlLayoutId()) setUrlLayoutId(null);
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, DELAY_MS);
  });
  // 앱을 바로 닫거나 다른 앱으로 넘어가도 마지막 변경까지 저장
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
}
