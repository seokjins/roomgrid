import { useEffect, useRef } from 'react';
import { ShowroomBar, ShowroomHeader, useShowroomDialog } from './components/showroom/Showroom';
import { ShowroomButton } from './components/layout/ShowroomButton';
import { DiagnosticsBar } from './components/diagnostics/DiagnosticsBar';
import { Editor2D } from './components/editor2d/Editor2D';
import { FrameInspector } from './components/editor2d/FrameInspector';
import { FurnitureInspector } from './components/editor2d/FurnitureInspector';
import { HistoryControls } from './components/editor2d/HistoryControls';
import { MobileSelectionBar } from './components/editor2d/MobileSelectionBar';
import { OpeningInspector } from './components/editor2d/OpeningInspector';
import { SelectionToolbar } from './components/editor2d/SelectionToolbar';
import { InstallButton } from './components/layout/InstallButton';
import { RoomSizeControl } from './components/layout/RoomSizeControl';
import { Toast } from './components/layout/Toast';
import { TopBar } from './components/layout/TopBar';
import { ViewToggle } from './components/layout/ViewToggle';
import { MobileDrawer, MobileDrawerToggle, SidePanel } from './components/panels/SidePanel';
import { EnvBar, EnvToolbar } from './components/view3d/EnvToolbar';
import { Scene3D } from './components/view3d/Scene3D';
import { showroomStore } from './data/showrooms';
import { extractLayoutId } from './lib/snapshot';
import { FACING_LABEL, mainWindowFacing } from './lib/sun';
import { isSupabaseConfigured } from './lib/supabase';
import { useIsMobile, useIsPhone } from './hooks/useMediaQuery';
import { useCloudStore } from './store/cloudStore';
import { LayoutScope, useLayoutStore } from './store/layoutStore';
import { useUiStore, type ViewMode } from './store/uiStore';

/** 화면 구성별 본문 그리드: 한쪽만 볼 때는 그 패널이 본문 높이를 꽉 채움 */
const MAIN_GRID: Record<ViewMode, string> = {
  split: 'grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] 2xl:grid-cols-2',
  '2d': 'grid-cols-1 grid-rows-[minmax(0,1fr)]',
  '3d': 'grid-cols-1 grid-rows-[minmax(0,1fr)]',
};
/** 모바일 분할: 2D·3D 패널이 각각 본문 높이를 꽉 채우고 아래로 이어짐 (2D 평면이 한 화면에 다 보이게) */
const MOBILE_SPLIT = 'grid-cols-1 auto-rows-[100%]';

/** 주소에 ?id= 가 있으면(공유 링크·새로고침) 해당 레이아웃을 클라우드에서 불러옴 */
function useInitialCloudLoad() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !isSupabaseConfigured) return;
    started.current = true; // StrictMode 이중 실행 방지
    const raw = new URLSearchParams(window.location.search).get('id');
    const id = raw ? extractLayoutId(raw) : null;
    if (id) void useCloudStore.getState().load(id);
  }, []);
}

function PanelHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex min-w-0 items-baseline gap-2 whitespace-nowrap">
      <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
      <span className="truncate text-xs text-slate-400">{sub}</span>
    </div>
  );
}

export default function App() {
  useInitialCloudLoad();
  // 대표 창(가장 큰 창)이 실제로 놓인 벽 기준 방위
  const windowFacing = useLayoutStore((s) => mainWindowFacing(s.openings, s.facing));
  const view = useUiStore((s) => s.view);
  const showroom = useUiStore((s) => s.showroom);
  const stage = useRef<HTMLElement>(null);
  useShowroomDialog(stage);
  const drawerOpen = useUiStore((s) => s.drawerOpen);
  // 폭 768px 이하: 접히는 [+ 가구 / 인테리어] 서랍 + 1줄 선택 편집 바 (그보다 넓은 화면은 기존 배치 그대로)
  const mobile = useIsMobile();
  const phone = useIsPhone();
  // 휴대폰에서 3D 만 볼 때: 카드 여백·테두리 없이 화면 끝까지
  const full = phone && view === '3d';
  // 서랍을 접으면 태블릿·데스크톱도 선택한 가구·문·창 편집기를 하단 시트로 표시
  const sheetClass = drawerOpen ? 'sm:hidden' : 'sm:mx-auto sm:w-full sm:max-w-2xl sm:rounded-t-xl sm:border-x';
  const grid = mobile && view === 'split' ? MOBILE_SPLIT : MAIN_GRID[view];

  return (
    <div className="flex h-full flex-col bg-slate-50 max-md:h-[100dvh] max-md:overflow-hidden">
      <TopBar />

      {/* 휴대폰: 방 크기 · 2D | 분할 | 3D 전환 · 앱 설치 (태블릿 이상은 상단 바 안에 표시) */}
      <div className="slim px-safe relative z-20 flex shrink-0 items-center gap-1.5 py-1 [--safe-pad:0.75rem] [--touch:36px] sm:hidden">
        <RoomSizeControl />
        <ViewToggle className="min-w-0 flex-1" />
        <ShowroomButton />
        <InstallButton />
      </div>

      <main
        className={`px-safe grid min-h-0 flex-1 ${
          full
            ? 'overflow-hidden'
            : `gap-3 overflow-y-auto [--safe-pad:0.75rem] sm:gap-4 sm:[--safe-pad:1rem] ${phone ? 'pb-1.5 pt-0.5 sm:pt-1.5' : mobile ? 'py-1.5' : 'py-3 sm:py-4'}`
        } ${grid}`}
      >
        {/* 좌측: [가구 / 인테리어 서치] 탭 + 2D 평면 에디터 */}
        <section
          className={`min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm ${
            mobile ? 'min-h-0' : 'min-h-[640px] sm:min-h-[500px]'
          } ${view === '3d' ? 'hidden' : 'flex'}`}
        >
          <div className={mobile ? 'border-b border-slate-100 px-3 py-0.5' : 'border-b border-slate-100 px-4 pt-3'}>
            <div className="flex items-center gap-2">
              <PanelHeader title="2D 평면 에디터" sub={`단위 cm · 창문 ${FACING_LABEL[windowFacing]}`} />
              <div className="ml-auto flex shrink-0 items-center gap-1.5">
                {mobile && <MobileDrawerToggle />}
                <HistoryControls />
              </div>
            </div>
            {/* 모바일은 선택 정보·회전·삭제를 하단 1줄 바에서 다룸 (단축키 처리를 위해 숨겨 둔 채 유지) */}
            <div className={mobile ? 'hidden' : undefined}>
              <SelectionToolbar />
            </div>
          </div>
          {mobile ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <MobileDrawer />
              <div className="min-h-[180px] min-w-0 flex-1 p-1">
                <Editor2D />
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
              <SidePanel />
              <div className="min-h-[300px] min-w-0 flex-1 p-2">
                <Editor2D />
              </div>
            </div>
          )}
        </section>

        {/* 우측: 3D 실시간 투시도 + 방위·시간 시뮬레이션 */}
        {/* 쇼룸을 열면 이 칸이 화면 전체로 커지고 같은 3D 화면에 쇼룸 배치를 그림 (3D 화면을 하나 더 만들지 않고, 내 방 배치는 그대로) */}
        <section
          ref={stage}
          {...(showroom && { role: 'dialog', 'aria-modal': true, 'aria-label': '스타일 쇼룸', tabIndex: -1 })}
          className={
            showroom
              ? 'fixed inset-0 z-40 flex flex-col bg-white outline-none'
              : `min-w-0 flex-col overflow-hidden border-slate-200 bg-white ${full ? 'border-t' : 'rounded-xl border shadow-sm'} ${
                  mobile ? 'min-h-0' : 'min-h-[520px] sm:min-h-[500px]'
                } ${view === '2d' ? 'hidden' : 'flex'}`
          }
        >
          <LayoutScope.Provider value={showroom && showroomStore(showroom)}>
            {showroom ? (
              <ShowroomHeader id={showroom} />
            ) : phone ? (
              <EnvBar />
            ) : (
              <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3">
                <PanelHeader title="3D 실시간 투시도" sub="2D 변경이 즉시 반영됩니다" />
                <EnvToolbar />
              </div>
            )}
            <div className={showroom || phone ? 'min-h-0 w-full flex-1' : 'min-h-[300px] flex-1'}>
              <Scene3D />
            </div>
            {showroom && <ShowroomBar key={showroom} />}
          </LayoutScope.Provider>
        </section>
      </main>

      {mobile ? (
        // 모바일: 진단 바 바로 위 1줄 미니 바 → [크기]·[크기/위치]를 눌러야 치수 패널이 펼쳐짐
        <MobileSelectionBar flush={full} />
      ) : (
        // 서랍을 접은 태블릿·데스크톱: 가구·문·창문을 선택하면 진단 바 위에 편집 시트 (평소에는 좌측 패널 하단)
        <>
          <FurnitureInspector variant="sheet" className={sheetClass} />
          <OpeningInspector variant="sheet" className={sheetClass} />
          <FrameInspector variant="sheet" className={sheetClass} />
        </>
      )}
      <DiagnosticsBar />
      <Toast />
    </div>
  );
}
