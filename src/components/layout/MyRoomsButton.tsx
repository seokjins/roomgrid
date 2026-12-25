import { useEffect, useState, type FormEvent } from 'react';
import { useAutosave } from '../../lib/autosave';
import { moveOldRooms, openRoom, removeRoom, saveRoom, useMyRooms, type SavedRoom } from '../../lib/myRooms';
import { useCloudStore } from '../../store/cloudStore';
import { Panel } from './Panel';

const TOAST_MS = 1500;

function FolderIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" aria-hidden="true">
      <path d="M1.8 12V4A1.2 1.2 0 0 1 3 2.8h3.2L7.8 4.6H13A1.2 1.2 0 0 1 14.2 5.8V12a1.2 1.2 0 0 1-1.2 1.2H3A1.2 1.2 0 0 1 1.8 12Z" />
    </svg>
  );
}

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

/** 고칠 때마다 이 기기에 자동 저장되고 있음을 알림 */
export function AutosaveStatus() {
  const ok = useAutosave((s) => s.ok);
  return (
    <span
      role="status"
      aria-label={ok ? '자동 저장됨' : '자동 저장 안 됨'}
      title={ok ? '고칠 때마다 이 기기에 자동으로 저장돼요' : '브라우저의 저장 공간이 막혀 있거나 가득 차 저장하지 못하고 있어요'}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-semibold ring-1 xl:px-2.5 xl:py-1 ${
        ok ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-amber-300'
      }`}
    >
      {ok ? '✓' : '!'}
      <span className="hidden xl:inline">{ok ? '자동 저장됨' : '자동 저장 안 됨'}</span>
    </span>
  );
}

function RoomCard({ room, onOpen }: { room: SavedRoom; onOpen: () => void }) {
  // 지우면 되돌릴 수 없으므로 한 번 더 눌러야 지워짐
  const [asking, setAsking] = useState(false);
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
        onClick={() => (asking ? removeRoom(room.id) : setAsking(true))}
        aria-label={asking ? `${room.title} 삭제 확인` : `${room.title} 삭제`}
        title="삭제"
        className={`grid h-11 min-w-11 shrink-0 place-items-center whitespace-nowrap rounded-lg text-xs font-semibold ${asking ? 'bg-red-600 px-2 text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-red-600'}`}
      >
        {asking ? '삭제' : <TrashIcon />}
      </button>
    </li>
  );
}

function MyRoomsPanel({ onClose }: { onClose: () => void }) {
  const rooms = useMyRooms((s) => s.rooms);
  const moving = useMyRooms((s) => s.moving);
  const showToast = useCloudStore((s) => s.showToast);
  const [name, setName] = useState('');

  useEffect(() => void moveOldRooms(), []);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!saveRoom(name)) return showToast('error', '저장 공간이 부족해 저장하지 못했어요. 저장된 방을 지우고 다시 시도해 주세요');
    showToast('success', '저장되었습니다', TOAST_MS);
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
        <button type="submit" className="min-h-11 w-full rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700">
          지금 상태 저장
        </button>
      </form>

      <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-800">저장된 내 방</h3>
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

/** 상단 [내 방 저장함] */
export function MyRoomsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="내 방 저장함"
        title="지금 방을 저장하거나 저장한 방 불러오기"
        className="touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-indigo-600 bg-indigo-600 px-2 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 sm:px-3"
      >
        <FolderIcon />
        <span className="hidden xl:inline">내 방 저장함</span>
      </button>
      {open && <MyRoomsPanel onClose={() => setOpen(false)} />}
    </>
  );
}
