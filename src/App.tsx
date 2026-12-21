import { useEffect, useRef } from 'react';
import { DiagnosticsBar } from './components/diagnostics/DiagnosticsBar';
import { Editor2D } from './components/editor2d/Editor2D';
import { FurnitureInspector } from './components/editor2d/FurnitureInspector';
import { HistoryControls } from './components/editor2d/HistoryControls';
import { OpeningInspector } from './components/editor2d/OpeningInspector';
import { SelectionToolbar } from './components/editor2d/SelectionToolbar';
import { Toast } from './components/layout/Toast';
import { TopBar } from './components/layout/TopBar';
import { SidePanel } from './components/panels/SidePanel';
import { EnvToolbar } from './components/view3d/EnvToolbar';
import { Scene3D } from './components/view3d/Scene3D';
import { extractLayoutId } from './lib/snapshot';
import { FACING_LABEL, mainWindowFacing } from './lib/sun';
import { isSupabaseConfigured } from './lib/supabase';
import { useCloudStore } from './store/cloudStore';
import { useLayoutStore } from './store/layoutStore';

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

  return (
    <div className="flex h-full flex-col bg-slate-50">
      <TopBar />

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:gap-4 sm:p-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] 2xl:grid-cols-2">
        {/* 좌측: [가구 / 인테리어 서치] 탭 + 2D 평면 에디터 */}
        <section className="flex min-h-[640px] min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm sm:min-h-[500px]">
          <div className="border-b border-slate-100 px-4 pt-3">
            <div className="flex items-center gap-2">
              <PanelHeader title="2D 평면 에디터" sub={`단위 cm · 창문 ${FACING_LABEL[windowFacing]}`} />
              <div className="ml-auto">
                <HistoryControls />
              </div>
            </div>
            <SelectionToolbar />
          </div>
          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            <SidePanel />
            <div className="min-h-[300px] min-w-0 flex-1 p-2">
              <Editor2D />
            </div>
          </div>
        </section>

        {/* 우측: 3D 실시간 투시도 + 방위·시간 시뮬레이션 */}
        <section className="flex min-h-[520px] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:min-h-[500px]">
          <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3">
            <PanelHeader title="3D 실시간 투시도" sub="2D 변경이 즉시 반영됩니다" />
            <EnvToolbar />
          </div>
          <div className="min-h-[300px] flex-1">
            <Scene3D />
          </div>
        </section>
      </main>

      {/* 모바일: 가구·문·창문을 선택하면 진단 바 위에 편집 시트 (데스크톱은 좌측 패널 하단) */}
      <FurnitureInspector variant="sheet" className="sm:hidden" />
      <OpeningInspector variant="sheet" className="sm:hidden" />
      <DiagnosticsBar />
      <Toast />
    </div>
  );
}
