import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { countItems } from '../../data/furnitureCatalog';
import { useBackLayer } from '../../hooks/useBackLayer';
import {
  currentRoom,
  isOldKept,
  moveOldRooms,
  NO_ROOM_TO_KEEP,
  openRoom,
  overwriteRoom,
  refreshRooms,
  removeKept,
  removeRoom,
  renameRoom,
  saveRoom,
  syncRooms,
  useMyRooms,
  type SavedRoom,
  type SaveResult,
} from '../../lib/myRooms';
import { isOnline, NETWORK_MESSAGE } from '../../lib/network';
import { useAuthStore } from '../../store/authStore';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import { Panel } from './Panel';

const TOAST_MS = 1500;
/** 휴지통을 빠르게 두 번 누른 것은 삭제 확인으로 보지 않음 (ms) */
const CONFIRM_AFTER = 500;
/** 회원 저장함이 계정과 맞는지 */
const SYNC_TEXT = {
  idle: '✓ 계정에 저장됨',
  busy: '계정과 맞추는 중...',
  offline: '인터넷에 연결되면 계정에 저장돼요',
  full: '100개가 넘어 일부는 이 기기에만 있어요',
  failed: '계정에 저장하지 못했어요. 다시 열어 보세요',
} as const;
const NO_SPACE = '저장 공간이 부족해 저장하지 못했어요. 저장된 방을 지우고 다시 시도해 주세요';
// 16px 보다 작으면 iPhone 이 화면을 확대함
const INPUT =
  'min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 md:text-sm';
const MAIN = 'min-h-11 w-full rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60';
const SUB = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60';
const PROBLEM = new Set<string>(['offline', 'full', 'failed']);

function TrashIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4.2h11M6 4V2.5h4V4M4 4.2l.6 9.3h6.8l.6-9.3M6.6 6.8v4M9.4 6.8v4" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3 13 .7-3L11 2.7a1.2 1.2 0 0 1 1.7 0l.6.6a1.2 1.2 0 0 1 0 1.7L6 12.3 3 13ZM9.7 4l2.3 2.3" />
    </svg>
  );
}

/** 저장한 방의 이름을 그 자리에서 고침. Esc 와 뒤로 가기는 창이 아니라 이름 고치기만 닫음 */
function RenameForm({ room, onDone }: { room: SavedRoom; onDone: () => void }) {
  const [name, setName] = useState(room.title);
  useBackLayer(true, onDone);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (renameRoom(room.id, name)) onDone();
    else useCloudStore.getState().showToast('error', NO_SPACE);
  };
  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onDone();
      }}
      className="flex min-w-0 flex-1 items-center gap-1.5 pr-2"
    >
      <input autoFocus onFocus={(e) => e.target.select()} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label="새 이름" className={INPUT} />
      <button type="submit" disabled={!name.trim()} className="min-h-11 shrink-0 whitespace-nowrap rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
        바꾸기
      </button>
      <button type="button" onClick={onDone} className="min-h-11 shrink-0 whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">
        취소
      </button>
    </form>
  );
}

/** 휴대폰에서도 잘리지 않게 짧게 (예: 12.25 14:05) */
function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** kept: 자동 보관 (이름은 바꿀 수 없음) · current: 지금 편집 중인 방 */
function RoomCard({ room, kept = false, current = false, onOpen }: { room: SavedRoom; kept?: boolean; current?: boolean; onOpen: () => void }) {
  const [naming, setNaming] = useState(false);
  // 지우면 되돌릴 수 없으므로 한 번 더 눌러야 지워짐
  const [asking, setAsking] = useState(false);
  const askedAt = useRef(0);
  const remove = (e: MouseEvent) => {
    if (!asking) {
      askedAt.current = e.timeStamp;
      setAsking(true);
    } else if (e.timeStamp - askedAt.current > CONFIRM_AFTER) (kept && !isOldKept(room) ? removeKept : removeRoom)(room.id);
  };
  useEffect(() => {
    if (!asking) return;
    const t = window.setTimeout(() => setAsking(false), 3000);
    return () => window.clearTimeout(t);
  }, [asking]);
  const { width, depth } = room.snapshot.room;
  const count = countItems(room.snapshot.furniture, room.snapshot.wallFrames);

  if (naming) {
    return (
      <li data-room={room.id} className="flex items-center rounded-xl border border-slate-200 py-2 pl-2">
        <RenameForm room={room} onDone={() => setNaming(false)} />
      </li>
    );
  }
  return (
    <li data-room={room.id} className={`flex items-center rounded-xl border py-2 pl-3 pr-1 ${kept ? 'border-dashed border-slate-300 bg-slate-50' : current ? 'border-indigo-300' : 'border-slate-200'}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">{room.title}</p>
        <p className="mt-0.5 truncate text-xs tabular-nums text-slate-600">
          {current && <span className="font-semibold text-indigo-700">편집 중 · </span>}
          {width}×{depth} · 가구 {count}개 · {formatDate(room.savedAt)}
        </p>
      </div>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${room.title} 불러오기`}
        className="mx-1 min-h-11 shrink-0 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
      >
        불러오기
      </button>
      {!kept && (
        <button
          type="button"
          onClick={() => setNaming(true)}
          aria-label={`${room.title} 이름 바꾸기`}
          title="이름 바꾸기"
          className="grid h-11 min-w-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-700"
        >
          <PencilIcon />
        </button>
      )}
      <button
        type="button"
        onClick={remove}
        aria-label={asking ? `${room.title} 삭제 확인` : `${room.title} 삭제`}
        title="삭제"
        className={`grid h-11 min-w-11 shrink-0 place-items-center whitespace-nowrap rounded-lg text-xs font-semibold ${asking ? 'bg-red-600 px-2 text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-red-600'}`}
      >
        {asking ? '삭제' : <TrashIcon />}
      </button>
    </li>
  );
}

/** 저장함 창: 지금 방 저장, 저장한 방 불러오기와 삭제 */
export function MyRoomsPanel({ onClose }: { onClose: () => void }) {
  const rooms = useMyRooms((s) => s.rooms);
  const moving = useMyRooms((s) => s.moving);
  const showToast = useCloudStore((s) => s.showToast);
  const kept = useMyRooms((s) => s.kept);
  const hidden = useMyRooms((s) => s.hidden);
  const roomId = useLayoutStore((s) => s.roomId);
  const [name, setName] = useState('');
  /** 저장한 방을 편집 중일 때 [새 방으로 저장]을 눌러 이름을 적는 중 */
  const [asNew, setAsNew] = useState(false);
  /** 다른 기기나 탭에서 바뀌어 덮어쓸지 묻는 중 */
  const [changed, setChanged] = useState(false);
  /** 저장했으면 창이 닫힐 때까지 다시 저장하지 않음 */
  const [saved, setSaved] = useState(false);
  const done = useRef(false);

  const member = useAuthStore((s) => s.member !== null);
  const sync = useMyRooms((s) => s.sync);

  useEffect(() => {
    refreshRooms();
    void moveOldRooms();
    void syncRooms();
  }, []);

  const mine = rooms.filter((r) => !isOldKept(r));
  const backups = [...kept, ...rooms.filter(isOldKept)].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const current = currentRoom(mine, roomId);

  const save = (run: () => SaveResult) => {
    if (done.current) return;
    const result = run();
    if (result === 'changed') return setChanged(true);
    if (result === 'full') return showToast('error', '계정에는 방을 100개까지 저장할 수 있어요. 안 쓰는 방을 지우고 다시 시도해 주세요');
    if (result === 'no-space') return showToast('error', NO_SPACE);
    done.current = true;
    setSaved(true);
    // 회원: 이 기기에는 저장되고, 계정에는 다시 연결되면 저절로 올라감 (lib/auth.ts)
    if (member && !isOnline()) showToast('info', `기기에 저장했어요. 계정 동기화는 ${NETWORK_MESSAGE}`, 4000);
    else showToast('success', '저장되었습니다', TOAST_MS);
    onClose();
  };
  const open = (r: SavedRoom) => {
    if (!openRoom(r)) return showToast('error', NO_ROOM_TO_KEEP, 5000);
    showToast('success', '방을 불러왔습니다', TOAST_MS);
    onClose();
  };
  const naming = !current || asNew;

  return (
    <Panel title="내 방 저장함" onClose={onClose}>
      {changed && current ? (
        <div role="alert" className="rounded-xl bg-amber-50 p-3">
          <p className="break-keep text-sm font-semibold text-amber-900">다른 기기나 탭에서 이 방을 바꿨어요 ({formatDate(current.savedAt)})</p>
          <p className="mb-2.5 mt-0.5 break-keep text-xs text-amber-900">덮어쓰면 바뀐 방은 아래 자동 보관에 남겨 둬요.</p>
          <div className="flex gap-2">
            <button type="button" disabled={saved} onClick={() => save(() => saveRoom(current.title))} className={MAIN}>
              새 방으로 저장
            </button>
            <button type="button" disabled={saved} onClick={() => save(() => overwriteRoom(true))} className={SUB}>
              덮어쓰기
            </button>
          </div>
        </div>
      ) : naming ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(() => saveRoom(name));
          }}
          className="flex flex-col gap-2"
        >
          <input value={name} autoFocus={asNew} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label="방 이름" placeholder="예) 360×320 원룸 배치 1" className={INPUT} />
          <button type="submit" disabled={saved} className={MAIN}>
            {saved ? '저장하는 중...' : asNew ? '새 방으로 저장' : '지금 상태 저장'}
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-2">
          <button type="button" disabled={saved} onClick={() => save(overwriteRoom)} className={`${MAIN} truncate px-3`}>
            {saved ? '저장하는 중...' : `'${current.title}'에 저장`}
          </button>
          <button type="button" disabled={saved} onClick={() => setAsNew(true)} className={SUB}>
            새 방으로 저장
          </button>
        </div>
      )}

      <div className="mb-2 mt-5 flex items-baseline justify-between gap-2">
        <h3 className="shrink-0 text-sm font-semibold text-slate-800">저장된 내 방</h3>
        <p role="status" className={`break-keep text-right text-xs ${member && PROBLEM.has(sync) ? 'text-amber-700' : 'text-slate-500'}`}>
          {member ? SYNC_TEXT[sync] : '이 기기에만 저장돼요'}
        </p>
      </div>
      {mine.length > 0 && (
        <ul className="flex flex-col gap-2">
          {mine.map((r) => (
            <RoomCard key={r.id} room={r} current={r === current} onOpen={() => open(r)} />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <p role="status" className="mt-2 break-keep rounded-lg bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
          이 버전에서 열 수 없는 방이 {hidden}개 있어요. 지워지지 않았으니 앱을 최신 버전으로 업데이트한 뒤 다시 열어 보세요.
        </p>
      )}
      {mine.length === 0 && hidden === 0 && moving === 'idle' && <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">아직 저장한 방이 없어요</p>}
      {moving === 'busy' && <p className="py-3 text-center text-xs text-slate-500">예전에 저장한 방을 가져오는 중...</p>}
      {moving === 'offline' && <p className="break-keep py-3 text-center text-xs text-slate-500">예전에 저장한 방은 인터넷에 연결한 뒤 다시 열면 나타나요</p>}
      {backups.length > 0 && (
        <section aria-label="자동 보관" className="mt-5">
          <h3 className="text-sm font-semibold text-slate-800">자동 보관</h3>
          <p className="mb-2 mt-0.5 break-keep text-xs text-slate-500">저장하지 않고 방을 바꾸거나 초기화한 작업이에요. 이 기기에 최근 10개까지 남아요.</p>
          <ul className="flex flex-col gap-2">
            {backups.map((r) => (
              <RoomCard key={r.id} room={r} kept onOpen={() => open(r)} />
            ))}
          </ul>
        </section>
      )}
    </Panel>
  );
}
