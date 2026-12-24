import { setUrlLayoutId } from '../../lib/snapshot';
import { useLayoutStore } from '../../store/layoutStore';
import { CloudControls } from './CloudControls';
import { InstallButton } from './InstallButton';
import { RoomSizeControl } from './RoomSizeControl';
import { SheetButton } from './SheetButton';
import { ShoppingButton } from './ShoppingButton';
import { ShowroomButton } from './ShowroomButton';
import { ViewToggle } from './ViewToggle';

export function TopBar() {
  const count = useLayoutStore((s) => s.furniture.length + s.wallFrames.length);
  const reset = useLayoutStore((s) => s.reset);

  const handleReset = () => {
    reset();
    setUrlLayoutId(null);
  };

  return (
    // 홈 화면 앱(viewport-fit=cover)에서 상단·좌우 안전 영역만큼 내용을 안쪽으로
    <header className="slim pt-safe px-safe relative z-20 box-content flex h-14 max-md:h-[42px] max-md:[--touch:36px] shrink-0 items-center gap-1.5 border-b border-slate-200 bg-white [--safe-pad:0.5rem] sm:gap-2 md:[--safe-pad:1.25rem] lg:gap-3">
      <div className="flex shrink-0 items-center gap-2.5 max-[399px]:hidden sm:max-md:hidden">
        <div className="grid h-8 w-8 grid-cols-2 gap-0.5 rounded-lg bg-indigo-600 p-1.5">
          <span className="rounded-[2px] bg-white/90" />
          <span className="rounded-[2px] bg-white/50" />
          <span className="rounded-[2px] bg-white/50" />
          <span className="rounded-[2px] bg-white/90" />
        </div>
        <div className="hidden leading-tight lg:block">
          <h1 className="text-[15px] font-bold tracking-tight text-slate-900">RoomGrid</h1>
          <p className="text-[11px] text-slate-500 xl:max-[1399px]:hidden">자취방 · 기숙사 가구 배치 시뮬레이터</p>
        </div>
      </div>

      {/* 휴대폰은 상단 바가 좁아 방 크기·화면 전환·앱 설치를 바로 아래 줄(App)에 표시 */}
      <div className="hidden min-w-0 items-center gap-2 sm:flex lg:ml-2">
        <RoomSizeControl />
        <ViewToggle />
        <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 min-[1800px]:inline">
          10cm 스냅 · 가구 {count}개
        </span>
      </div>

      {/* 휴대폰·태블릿은 한 줄에 다 들어가도록 버튼 폭만 40px (높이는 44px 유지) */}
      <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-2 max-lg:[&_.touch-target]:min-w-10">
        <CloudControls />
        <SheetButton />
        <ShoppingButton />
        <span className="hidden sm:contents">
          <ShowroomButton />
          <InstallButton />
        </span>
        <button
          type="button"
          onClick={handleReset}
          aria-label="초기화"
          title="기본 방으로 초기화"
          className="touch-target whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 sm:px-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <span className="2xl:hidden">↺</span>
          <span className="hidden 2xl:inline">초기화</span>
        </button>
      </div>
    </header>
  );
}
