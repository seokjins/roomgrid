import { DiagnosticsBar } from './components/diagnostics/DiagnosticsBar';
import { Editor2D } from './components/editor2d/Editor2D';
import { Palette } from './components/editor2d/Palette';
import { SelectionToolbar } from './components/editor2d/SelectionToolbar';
import { useEffect, useRef } from 'react';
import { Toast } from './components/layout/Toast';
import { TopBar } from './components/layout/TopBar';
import { Scene3D } from './components/view3d/Scene3D';
import { extractLayoutId } from './lib/snapshot';
import { isSupabaseConfigured } from './lib/supabase';
import { useCloudStore } from './store/cloudStore';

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
    <div className="flex items-baseline gap-2 whitespace-nowrap">
      <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
      <span className="truncate text-xs text-slate-400">{sub}</span>
    </div>
  );
}

export default function App() {
  useInitialCloudLoad();

  return (
    <div className="flex h-full flex-col bg-slate-50">
      <TopBar />

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-2 lg:overflow-hidden">
        {/* 좌측: 팔레트 + 2D 평면 에디터 */}
        <section className="flex min-h-[420px] min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-4 pt-3">
            <PanelHeader title="2D 평면 에디터" sub="단위 cm · 위쪽이 북쪽" />
            <SelectionToolbar />
          </div>
          <div className="flex min-h-0 flex-1">
            <aside className="w-36 shrink-0 overflow-y-auto border-r border-slate-100 p-3">
              <Palette />
            </aside>
            <div className="min-h-0 min-w-0 flex-1 p-2">
              <Editor2D />
            </div>
          </div>
        </section>

        {/* 우측: 3D 실시간 투시도 */}
        <section className="flex min-h-[420px] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex h-[68px] items-center border-b border-slate-100 px-4">
            <PanelHeader title="3D 실시간 투시도" sub="2D 변경이 즉시 반영됩니다" />
          </div>
          <div className="min-h-0 flex-1">
            <Scene3D />
          </div>
        </section>
      </main>

      <DiagnosticsBar />
      <Toast />
    </div>
  );
}
