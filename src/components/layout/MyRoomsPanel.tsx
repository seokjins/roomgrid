import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { moveOldRooms, openRoom, removeRoom, saveRoom, syncRooms, useMyRooms, type SavedRoom } from '../../lib/myRooms';
import { isOnline, NETWORK_MESSAGE } from '../../lib/network';
import { useAuthStore } from '../../store/authStore';
import { useCloudStore } from '../../store/cloudStore';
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
const PROBLEM = new Set<string>(['offline', 'full', 'failed']);

function TrashIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4.2h11M6 4V2.5h4V4M4 4.2l.6 9.3h6.8l.6-9.3M6.6 6.8v4M9.4 6.8v4" />
    </svg>
  );
}

/** 휴대폰에서도 잘리지 않게 짧게 (예: 12.25 14:05) */
function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function RoomCard({ room, onOpen }: { room: SavedRoom; onOpen: () => void }) {
  // 지우면 되돌릴 수 없으므로 한 번 더 눌러야 지워짐
  const [asking, setAsking] = useState(false);
  const askedAt = useRef(0);
  const remove = (e: MouseEvent) => {
    if (!asking) {
      askedAt.current = e.timeStamp;
      setAsking(true);
    } else if (e.timeStamp - askedAt.current > CONFIRM_AFTER) removeRoom(room.id);
  };
  useEffect(() => {
    if (!asking) return;
    const t = window.setTimeout(() => setAsking(false), 3000);
    return () => window.clearTimeout(t);
  }, [asking]);
  const { width, depth } = room.snapshot.room;
  const count = room.snapshot.furniture.length + (room.snapshot.wallFrames?.length ?? 0);

  return (
    <li data-room={room.id} className="flex items-center gap-1 rounded-xl border border-slate-200 py-2 pl-3 pr-1">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">{room.title}</p>
        <p className="mt-0.5 truncate text-xs tabular-nums text-slate-600">
          {width}×{depth} · 가구 {count}개 · {formatDate(room.savedAt)}
        </p>
      </div>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${room.title} 불러오기`}
        className="min-h-11 shrink-0 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
      >
        불러오기
      </button>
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
  const [name, setName] = useState('');
  /** 저장했으면 창이 닫힐 때까지 다시 저장하지 않음 */
  const [saved, setSaved] = useState(false);
  const done = useRef(false);

  const member = useAuthStore((s) => s.member !== null);
  const sync = useMyRooms((s) => s.sync);

  useEffect(() => {
    void moveOldRooms();
    void syncRooms();
  }, []);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (done.current) return;
    const result = saveRoom(name);
    if (result === 'full') return showToast('error', '계정에는 방을 100개까지 저장할 수 있어요. 안 쓰는 방을 지우고 다시 시도해 주세요');
    if (result === 'no-space') return showToast('error', '저장 공간이 부족해 저장하지 못했어요. 저장된 방을 지우고 다시 시도해 주세요');
    done.current = true;
    setSaved(true);
    // 회원: 이 기기에는 저장되고, 계정에는 다시 연결되면 저절로 올라감 (lib/auth.ts)
    if (member && !isOnline()) showToast('info', `기기에 저장했어요. 계정 동기화는 ${NETWORK_MESSAGE}`, 4000);
    else showToast('success', '저장되었습니다', TOAST_MS);
    onClose();
  };

  return (
    <Panel title="내 방 저장함" onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-2">
        <input
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          aria-label="방 이름"
          placeholder="예) 360×320 원룸 배치 1"
          // 16px 보다 작으면 iPhone 이 화면을 확대함
          className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 md:text-sm"
        />
        <button type="submit" disabled={saved} className="min-h-11 w-full rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
          {saved ? '저장하는 중...' : '지금 상태 저장'}
        </button>
      </form>

      <div className="mb-2 mt-5 flex items-baseline justify-between gap-2">
        <h3 className="shrink-0 text-sm font-semibold text-slate-800">저장된 내 방</h3>
        <p role="status" className={`break-keep text-right text-xs ${member && PROBLEM.has(sync) ? 'text-amber-700' : 'text-slate-500'}`}>
          {member ? SYNC_TEXT[sync] : '이 기기에만 저장돼요'}
        </p>
      </div>
      {rooms.length > 0 && (
        <ul className="flex flex-col gap-2">
          {rooms.map((r) => (
            <RoomCard
              key={r.id}
              room={r}
              onOpen={() => {
                openRoom(r);
                showToast('success', '방을 불러왔습니다', TOAST_MS);
                onClose();
              }}
            />
          ))}
        </ul>
      )}
      {rooms.length === 0 && moving === 'idle' && <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">아직 저장한 방이 없어요</p>}
      {moving === 'busy' && <p className="py-3 text-center text-xs text-slate-500">예전에 저장한 방을 가져오는 중...</p>}
      {moving === 'offline' && <p className="break-keep py-3 text-center text-xs text-slate-500">예전에 저장한 방은 인터넷에 연결한 뒤 다시 열면 나타나요</p>}
    </Panel>
  );
}
