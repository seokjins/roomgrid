import { Suspense, lazy, useRef, useState } from 'react';
import { AuthGate } from './components/account/AuthGate';
import { Canvas3DErrorBoundary } from './components/ErrorBoundary';
import { LoadingScreen } from './components/loading/LoadingScreen';
import { SceneSkeleton } from './components/loading/SceneSkeleton';
import { ShowroomAction, ShowroomBar, ShowroomHeader, useShowroomDialog } from './components/showroom/Showroom';
import { ShowroomButton } from './components/showroom/ShowroomButton';
import { ShowroomHint } from './components/showroom/ShowroomHint';
import { DiagnosticsBar } from './components/diagnostics/DiagnosticsBar';
import { Editor2D } from './components/editor2d/Editor2D';
import { FrameInspector } from './components/editor2d/FrameInspector';
import { FurnitureInspector } from './components/editor2d/FurnitureInspector';
import { HistoryControls } from './components/editor2d/HistoryControls';
import { MobileSelectionBar } from './components/editor2d/MobileSelectionBar';
import { OpeningInspector } from './components/editor2d/OpeningInspector';
import { EntrywayInspector } from './components/editor2d/EntrywayInspector';
import { VerandaInspector } from './components/editor2d/VerandaInspector';
import { SelectionToolbar } from './components/editor2d/SelectionToolbar';
import { OfflineBanner } from './components/layout/OfflineBanner';
import { RoomSizeControl } from './components/layout/RoomSizeControl';
import { TabNotice } from './components/layout/TabNotice';
import { SaveImagePreview } from './components/layout/SaveImagePreview';
import { Toast } from './components/layout/Toast';
import { SharedRoomBar } from './components/report/ReportButton';
import { TopBar } from './components/layout/TopBar';
import { UpdateNotice } from './components/layout/UpdateNotice';
import { ViewToggle } from './components/layout/ViewToggle';
import { MobileDrawer, MobileDrawerToggle, SidePanel } from './components/panels/SidePanel';
import { EnvBar, EnvToolbar } from './components/view3d/EnvToolbar';
import { showroomStore } from './data/templates';
import { checkForUpdate } from './lib/appUpdate';
import { reportError } from './lib/errorReport';
import { windowFacingText } from './lib/sun';
import { useIsMobile, useIsPhone } from './hooks/useMediaQuery';
import { LayoutScope, selectRoomOpenings, useLayoutStore } from './store/layoutStore';
import { useAuthStore } from './store/authStore';
import { useBootStore } from './store/bootStore';
import { useUiStore, type ViewMode } from './store/uiStore';

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
/** 시작 화면이 걷히는 시간 (ms) */
const GATE_FADE = 220;
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * 3D 를 준비하기 시작해도 되는 때. 3D 준비는 한동안 화면을 붙잡으므로 로딩 화면이 걷히기 시작한 뒤에.
 * 시작 화면이 떠 있으면 버튼과 글자 입력이 굼뜨지 않게 고를 때까지 기다림 (내려받기는 그동안 끝남).
 * 공유된 방을 받느라 로딩 화면이 떠 있으면 그동안 준비하고, 뒤에 있는 탭은 그려지지 않으므로 오래 기다리지 않음
 */
async function sceneTurn() {
  await Promise.race([nextFrame().then(nextFrame), wait(200)]);
  const free = () => useBootStore.getState().finished || ['loading', 'failed'].includes(useBootStore.getState().data);
  if (!free()) await Promise.race([new Promise<void>((resolve) => useBootStore.subscribe(() => free() && resolve())), wait(500)]);
  if (useAuthStore.getState().gate === 'entry') {
    await new Promise<void>((resolve) => {
      const stop = useAuthStore.subscribe((s) => {
        if (s.gate !== 'closed') return;
        stop();
        resolve();
      });
    });
    await wait(GATE_FADE);
  }
  await Promise.race([nextFrame().then(() => wait(0)), wait(100)]);
}
/** 3D 칸. 3D 엔진이 앱에서 가장 무거우므로 화면 틀을 먼저 보인 뒤에 실행함 (내려받기는 index.html 의 modulepreload 로 함께 시작) */
const loadScene = () => lazy(() => sceneTurn().then(() => import('./components/view3d/Scene3D')).then((m) => ({ default: m.Scene3D })));

/** 화면 구성별 본문 그리드: 한쪽만 볼 때는 그 패널이 본문 높이를 꽉 채움 */
const MAIN_GRID: Record<ViewMode, string> = {
  split: 'grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] 2xl:grid-cols-2',
  '2d': 'grid-cols-1 grid-rows-[minmax(0,1fr)]',
  '3d': 'grid-cols-1 grid-rows-[minmax(0,1fr)]',
};
/** 폭 768px 태블릿의 분할 (휴대폰은 4컷 시트를 찍는 동안에만): 2D·3D 패널이 각각 본문 높이를 꽉 채우고 아래로 이어짐 (2D 평면이 한 화면에 다 보이게) */
const MOBILE_SPLIT = 'grid-cols-1 auto-rows-[100%]';

function PanelHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex min-w-0 items-baseline gap-2 whitespace-nowrap">
      <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
      <span className="truncate text-xs text-slate-400">{sub}</span>
    </div>
  );
}

export default function App() {
  // 대표 창(가장 큰 창)이 실제로 놓인 벽 기준 방위
  const windowFacing = useLayoutStore((s) => windowFacingText(selectRoomOpenings(s), s.facing));
  const view = useUiStore((s) => s.view);
  const inside = useUiStore((s) => s.inside);
  const showroom = useUiStore((s) => s.showroom);
  const stage = useRef<HTMLElement>(null);
  useShowroomDialog(stage);
  const [Scene3D, setScene3D] = useState(loadScene);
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
    <div className="flex h-full flex-col bg-slate-50 dark:bg-[#0f172a] max-md:h-[100dvh] max-md:overflow-hidden">
      <TopBar />

      {/* 휴대폰: 방 크기 · 2D | 3D 전환 · 쇼룸 (태블릿 이상은 상단 바 안에 표시) */}
      <div className="slim px-safe relative z-20 flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white/90 pb-1.5 shadow-[0_1px_3px_rgb(15_23_42/0.05)] backdrop-blur-md [--safe-pad:0.75rem] [--touch:36px] dark:border-white/10 dark:bg-[#0f172a]/90 max-[359px]:gap-1 max-[359px]:[--safe-pad:0.5rem] sm:hidden">
        <RoomSizeControl />
        <ViewToggle className="min-w-0 flex-1" />
        <ShowroomButton />
      </div>
      <OfflineBanner />
      <SharedRoomBar />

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
              <PanelHeader title="2D 평면 에디터" sub={`단위 cm · ${windowFacing}`} />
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
              <div className="relative min-h-[180px] min-w-0 flex-1 p-1">
                <Editor2D />
                <ShowroomHint className="bottom-2" />
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
              <SidePanel />
              <div className="relative min-h-[300px] min-w-0 flex-1 p-2">
                <Editor2D />
                <ShowroomHint className="bottom-3" />
              </div>
            </div>
          )}
        </section>

        {/* 우측: 3D 실시간 투시도 + 방위·시간 시뮬레이션 */}
        {/* 쇼룸을 열면 이 칸이 화면 전체로 커지고 같은 3D 화면에 쇼룸 배치를 그림 (3D 화면을 하나 더 만들지 않고, 내 방 배치는 그대로) */}
        <section
          ref={stage}
          {...(showroom && { role: 'dialog', 'aria-modal': true, 'aria-label': '원룸 쇼룸', tabIndex: -1 })}
          className={
            showroom
              ? 'fixed inset-0 z-40 flex flex-col bg-white outline-none'
              : `min-w-0 flex-col overflow-hidden border-slate-200 bg-white ${full ? '' : 'rounded-xl border shadow-sm'} ${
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
            <div className={showroom || phone ? 'relative min-h-0 w-full flex-1' : 'relative min-h-[300px] flex-1'}>
              <Canvas3DErrorBoundary
                onError={(e) => {
                  console.error(e);
                  reportError(e, '3d');
                  checkForUpdate();
                }}
                onReload={() => {
                  // 3D 파일을 받지 못한 것일 수 있으므로 처음부터 다시 받음
                  useBootStore.setState({ scene: 'waiting' });
                  setScene3D(loadScene);
                }}
              >
                <Suspense fallback={null}>
                  <Scene3D />
                </Suspense>
              </Canvas3DErrorBoundary>
              {/* 분할 화면은 2D 도면 쪽에 한 번만 */}
              {view === '3d' && !inside && !showroom && <ShowroomHint className="bottom-12 md:bottom-14" />}
              <SceneSkeleton />
            </div>
            {showroom && (
              <>
                <ShowroomAction id={showroom} />
                <ShowroomBar key={showroom} />
              </>
            )}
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
          <VerandaInspector variant="sheet" className={sheetClass} />
          <EntrywayInspector variant="sheet" className={sheetClass} />
        </>
      )}
      <DiagnosticsBar />
      <SaveImagePreview />
      <Toast />
      <UpdateNotice />
      <TabNotice />
      <AuthGate />
      <LoadingScreen />
    </div>
  );
}
