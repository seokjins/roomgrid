import { APP_ICON } from '../../lib/appIcon';
import { keepCurrentWork } from '../../lib/myRooms';
import { setUrlLayoutId } from '../../lib/snapshot';
import { useLayoutStore } from '../../store/layoutStore';
import { AccountButton } from '../account/AccountButton';
import { ContactButton } from '../contact/ContactButton';
import { GuideButton } from '../guide/GuideButton';
import { AutosaveStatus, MyRoomsButton } from './MyRoomsButton';
import { RoomSizeControl } from './RoomSizeControl';
import { SheetButton } from './SheetButton';
import { ShareButtons } from './ShareButtons';
import { ShoppingButton } from './ShoppingButton';
import { ShowroomButton } from './ShowroomButton';
import { ViewToggle } from './ViewToggle';

export function TopBar() {
  const count = useLayoutStore((s) => s.furniture.length + s.wallFrames.length);
  const reset = useLayoutStore((s) => s.reset);

  const handleReset = () => {
    keepCurrentWork();
    reset();
    setUrlLayoutId(null);
  };

  return (
    // 홈 화면 앱(viewport-fit=cover)에서 상단·좌우 안전 영역만큼 내용을 안쪽으로. 휴대폰은 사용법 말풍선이 바로 아래 줄 위로 보이게 한 단계 위
    <header className="slim pt-safe px-safe relative z-20 box-content flex h-14 max-sm:z-[21] max-md:h-[42px] max-md:[--touch:36px] shrink-0 items-center gap-1.5 border-b border-slate-200 bg-white [--safe-pad:0.5rem] sm:gap-2 md:[--safe-pad:1.25rem] lg:gap-3">
      <div className="flex shrink-0 items-center gap-2.5 max-[389px]:hidden sm:max-md:hidden">
        <img src={APP_ICON} width={32} height={32} alt="" draggable={false} className="h-8 w-8 shrink-0 rounded-lg object-cover shadow-sm ring-1 ring-black/5" />
        <div className="hidden leading-tight lg:block">
          <h1 className="text-[15px] font-bold tracking-tight text-slate-900">RoomGrid</h1>
          <p className="text-[11px] text-slate-500 xl:max-[1799px]:hidden">자취방 · 기숙사 가구 배치 시뮬레이터</p>
        </div>
      </div>

      {/* 휴대폰은 상단 바가 좁아 방 크기·화면 전환·쇼룸을 바로 아래 줄(App)에 표시 */}
      <div className="hidden min-w-0 items-center gap-2 sm:flex lg:ml-2">
        <RoomSizeControl />
        <ViewToggle />
        <span className="hidden shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 min-[2000px]:inline">
          10cm 스냅 · 가구 {count}개
        </span>
      </div>

      {/* 휴대폰·태블릿은 한 줄에 다 들어가도록 버튼 폭만 37px, 휴대폰은 34~36px (높이는 44px 유지) */}
      <div className="ml-auto flex shrink-0 items-center gap-1 max-[819px]:gap-0.5 lg:gap-2 xl:max-[1365px]:gap-1 2xl:max-[1599px]:gap-1 max-lg:[&_.touch-target]:min-w-[37px] max-[819px]:[&_.touch-target]:min-w-[35px] max-sm:[&_.touch-target]:min-w-9 max-[429px]:[&_.touch-target]:min-w-[35px] max-[359px]:[&_.touch-target]:min-w-[34px]">
        <span className="relative inline-flex shrink-0 items-center gap-1 lg:gap-2 xl:max-[1365px]:gap-1">
          <AutosaveStatus />
          <MyRoomsButton />
        </span>
        <ShareButtons />
        <SheetButton />
        <ShoppingButton />
        <span className="hidden sm:contents">
          <ShowroomButton />
        </span>
        <button
          type="button"
          onClick={handleReset}
          aria-label="초기화"
          title="기본 방으로 초기화"
          className="touch-target whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 sm:px-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <span className="min-[1700px]:hidden">↺</span>
          <span className="hidden min-[1700px]:inline">초기화</span>
        </button>
        <GuideButton />
        <ContactButton />
        <AccountButton />
      </div>
    </header>
  );
}
