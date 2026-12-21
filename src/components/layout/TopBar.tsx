import { setUrlLayoutId } from '../../lib/snapshot';
import { useLayoutStore } from '../../store/layoutStore';
import { CloudControls } from './CloudControls';

export function TopBar() {
  const room = useLayoutStore((s) => s.room);
  const count = useLayoutStore((s) => s.furniture.length);
  const reset = useLayoutStore((s) => s.reset);

  const handleReset = () => {
    reset();
    setUrlLayoutId(null);
  };

  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:gap-4 sm:px-5">
      <div className="flex shrink-0 items-center gap-2.5">
        <div className="grid h-8 w-8 grid-cols-2 gap-0.5 rounded-lg bg-indigo-600 p-1.5">
          <span className="rounded-[2px] bg-white/90" />
          <span className="rounded-[2px] bg-white/50" />
          <span className="rounded-[2px] bg-white/50" />
          <span className="rounded-[2px] bg-white/90" />
        </div>
        <div className="hidden leading-tight sm:block">
          <h1 className="text-[15px] font-bold tracking-tight text-slate-900">RoomGrid</h1>
          <p className="text-[11px] text-slate-500">자취방 · 기숙사 가구 배치 시뮬레이터</p>
        </div>
      </div>

      <div className="ml-2 hidden items-center gap-2 2xl:flex">
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
          원룸 프리셋 · {room.width} × {room.depth} cm
        </span>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
          10cm 스냅 · 가구 {count}개
        </span>
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <CloudControls />
        <button
          type="button"
          onClick={handleReset}
          aria-label="초기화"
          title="기본 방으로 초기화"
          className="whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <span className="lg:hidden">↺</span>
          <span className="hidden lg:inline">초기화</span>
        </button>
      </div>
    </header>
  );
}
