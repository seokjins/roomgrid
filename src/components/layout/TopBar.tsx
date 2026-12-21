import { useLayoutStore } from '../../store/layoutStore';

export function TopBar() {
  const room = useLayoutStore((s) => s.room);
  const count = useLayoutStore((s) => s.furniture.length);
  const reset = useLayoutStore((s) => s.reset);

  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-slate-200 bg-white px-5">
      <div className="flex items-center gap-2.5">
        <div className="grid h-8 w-8 grid-cols-2 gap-0.5 rounded-lg bg-indigo-600 p-1.5">
          <span className="rounded-[2px] bg-white/90" />
          <span className="rounded-[2px] bg-white/50" />
          <span className="rounded-[2px] bg-white/50" />
          <span className="rounded-[2px] bg-white/90" />
        </div>
        <div className="leading-tight">
          <h1 className="text-[15px] font-bold tracking-tight text-slate-900">RoomGrid</h1>
          <p className="text-[11px] text-slate-500">자취방 · 기숙사 가구 배치 시뮬레이터</p>
        </div>
      </div>

      <div className="ml-4 hidden items-center gap-2 md:flex">
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
          원룸 프리셋 · {room.width} × {room.depth} cm
        </span>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
          10cm 스냅
        </span>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
          가구 {count}개
        </span>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <span className="hidden items-center gap-1.5 text-xs text-slate-400 sm:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> 2D ↔ 3D Live Sync
        </span>
        <button
          type="button"
          onClick={reset}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          초기화
        </button>
      </div>
    </header>
  );
}
