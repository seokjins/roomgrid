import { useState } from 'react';
import { countItems } from '../../data/furnitureCatalog';
import { APP_ICON } from '../../lib/appIcon';
import { useIsPhone } from '../../hooks/useMediaQuery';
import { useLayoutStore } from '../../store/layoutStore';
import { AccountButton } from '../account/AccountButton';
import { ContactButton } from '../contact/ContactButton';
import { GuideButton } from '../guide/GuideButton';
import { TemplateButton } from '../templates/TemplateButton';
import { MoreButton } from './MoreButton';
import { AutosaveStatus, MyRoomsButton } from './MyRoomsButton';
import { ResetPanel } from './lazyResetPanel';
import { RoomSizeControl } from './RoomSizeControl';
import { SheetButton } from './SheetButton';
import { ShareButtons, ShareMenuButton } from './ShareButtons';
import { ShoppingButton } from './ShoppingButton';
import { ViewToggle } from './ViewToggle';

export function TopBar() {
  const count = useLayoutStore((s) => countItems(s.furniture, s.wallFrames));
  const phone = useIsPhone();
  const [resetting, setResetting] = useState(false);

  return (
    // 홈 화면 앱(viewport-fit=cover)에서 상단·좌우 안전 영역만큼 내용을 안쪽으로
    <header className="slim pt-safe px-safe relative z-20 box-content flex h-14 max-md:h-11 max-md:[--touch:36px] shrink-0 items-center gap-1.5 border-slate-200 bg-white/90 backdrop-blur-md [--safe-pad:0.75rem] dark:border-white/10 dark:bg-[#0f172a]/90 sm:gap-2 sm:border-b md:[--safe-pad:1.25rem] lg:gap-3">
      <div className="flex shrink-0 items-center gap-2 lg:gap-2.5">
        <img src={APP_ICON} width={32} height={32} alt="" draggable={false} className="h-8 w-8 shrink-0 rounded-lg object-cover shadow-sm ring-1 ring-black/5 max-md:h-7 max-md:w-7 dark:ring-white/15" />
        <div className="leading-tight max-[359px]:hidden sm:max-lg:hidden">
          <h1 className="text-[15px] font-bold tracking-tight text-slate-900 max-md:text-base">RoomGrid</h1>
          <p className="hidden text-[11px] lg:block text-slate-500 xl:max-[1799px]:hidden">자취방 · 기숙사 가구 배치 시뮬레이터</p>
        </div>
      </div>

      {/* 휴대폰은 상단 바가 좁아 방 크기·화면 전환·템플릿을 바로 아래 줄(App)에 표시 */}
      <div className="hidden min-w-0 items-center gap-2 sm:flex lg:ml-2">
        <RoomSizeControl />
        <ViewToggle />
        <span className="hidden shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 min-[2000px]:inline">
          10cm 스냅 · 가구 {count}개
        </span>
      </div>

      {phone ? (
        // 휴대폰: 핵심 다섯 개만. 나머지는 [공유 · 저장]과 [더보기] 안에
        <div className="-mr-1.5 ml-auto flex shrink-0 items-center gap-0.5 min-[375px]:gap-1">
          <span className="hidden sm:contents">
            <TemplateButton />
          </span>
          <span className="relative inline-flex shrink-0">
            <MyRoomsButton phone />
            <AutosaveStatus phone />
          </span>
          <ShareMenuButton />
          <ShoppingButton phone />
          <GuideButton phone />
          <MoreButton />
        </div>
      ) : (
        // 태블릿은 한 줄에 다 들어가도록 버튼 폭만 35~37px (높이는 44px 유지)
        <div className="ml-auto flex shrink-0 items-center gap-1 max-[819px]:gap-0.5 lg:gap-2 xl:max-[1365px]:gap-1 2xl:max-[1599px]:gap-1 max-lg:[&_.touch-target]:min-w-[37px] max-[819px]:[&_.touch-target]:min-w-[35px]">
          <span className="relative inline-flex shrink-0 items-center gap-1 lg:gap-2 xl:max-[1365px]:gap-1">
            <AutosaveStatus phone={false} />
            <MyRoomsButton phone={false} />
          </span>
          <ShareButtons />
          <SheetButton />
          <ShoppingButton phone={false} />
          <TemplateButton />
          <button
            type="button"
            onClick={() => setResetting(true)}
            aria-haspopup="dialog"
            aria-label="초기화"
            title="기본 배치나 빈 방으로 초기화"
            className="touch-target whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 sm:px-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <span className="min-[1700px]:hidden">↺</span>
            <span className="hidden min-[1700px]:inline">초기화</span>
          </button>
          <GuideButton phone={false} />
          <ContactButton />
          <AccountButton />
        </div>
      )}
      {resetting && <ResetPanel onClose={() => setResetting(false)} />}
    </header>
  );
}
