import { Component, useEffect, useState, type ReactNode } from 'react';
import { APP_ICON } from '../lib/appIcon';
import { reportError } from '../lib/errorReport';
import { keepCurrentWork } from '../lib/myRooms';
import { setUrlLayoutId } from '../lib/snapshot';
import { useBootStore } from '../store/bootStore';
import { useLayoutStore } from '../store/layoutStore';
import { useUiStore } from '../store/uiStore';

interface Props {
  children: ReactNode;
  /** 오류가 났을 때 대신 보여 줄 것. 함수면 다시 그려 보는 reset 을 받음 */
  fallback: ReactNode | ((reset: () => void) => ReactNode);
  onError?: (error: unknown) => void;
}

/** 안에서 난 오류가 바깥까지 멈추지 않게 막고 대신 보여 줄 것을 그림 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError?.(error);
  }

  reset = () => this.setState({ failed: false });

  render() {
    if (!this.state.failed) return this.props.children;
    const { fallback } = this.props;
    return typeof fallback === 'function' ? fallback(this.reset) : fallback;
  }
}

function AppCrash({ onRetry }: { onRetry: () => void }) {
  /** 작업하던 방을 보관할 자리가 없어, 버리고 시작할지 묻는 중 */
  const [full, setFull] = useState(false);
  // 방 자체가 원인이면 새로고침해도 같은 방이 열려 다시 멈추므로, 그 방은 자동 보관에 두고 기본 방으로 바꿈
  const startFresh = () => {
    if (!full && !keepCurrentWork()) return setFull(true);
    useLayoutStore.getState().reset();
    setUrlLayoutId(null);
    window.location.reload(); // 닫히기 직전에 자동 저장이 기본 방을 씀 (lib/autosave.ts)
  };
  // 켜는 도중에 멈췄으면 로딩 화면이 안내를 가리고 있음
  useEffect(() => {
    document.getElementById('splash')?.remove();
    document.getElementById('root')?.removeAttribute('inert');
  }, []);
  return (
    <div role="alert" className="grid h-[100dvh] place-items-center bg-slate-50 p-6 dark:bg-[#0f172a] text-center">
      <div className="flex max-w-sm flex-col items-center">
        <img src={APP_ICON} alt="RoomGrid" width={64} height={64} className="h-16 w-16 rounded-2xl shadow-sm" />
        <p className="mt-3 text-lg font-bold text-slate-900">RoomGrid</p>
        <h1 className="mt-4 break-keep text-base font-semibold text-slate-800">화면을 불러오는 중 문제가 발생했습니다.</h1>
        <p className="mt-1.5 break-keep text-sm text-slate-500">작업하던 방은 이 기기에 그대로 저장되어 있어요.</p>
        <div className="mt-6 flex gap-2">
          <button type="button" onClick={onRetry} className="min-h-11 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700">
            다시 시도
          </button>
          <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            새로고침
          </button>
        </div>
        {full && (
          <p role="status" className="mt-4 break-keep text-sm text-amber-800">
            저장 공간이 부족해 작업하던 방을 보관할 수 없어요. 한 번 더 누르면 그 방을 버리고 시작해요.
          </p>
        )}
        <button type="button" onClick={startFresh} className="mt-3 min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-600 underline underline-offset-4 hover:text-slate-900">
          {full ? '이 방을 버리고 시작' : '기본 방으로 시작'}
        </button>
        {!full && <p className="break-keep text-xs text-slate-500">계속 멈추면 눌러 주세요. 작업하던 방은 [내 방 저장함]의 자동 보관에 남아요.</p>}
      </div>
    </div>
  );
}

/** 앱 전체: 그리다가 멈춰도 흰 화면 대신 안내. 작업하던 방은 화면 밖(스토어와 localStorage)에 있어 그대로 남음 */
export function AppErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary
      onError={(e) => {
        console.error(e);
        reportError(e, 'app');
      }}
      fallback={(reset) => <AppCrash onRetry={reset} />}
    >
      {children}
    </ErrorBoundary>
  );
}

/** 3D 칸 안에만 뜨는 안내. 2D 편집·저장함·상품 찾기는 그대로 쓸 수 있음 */
export function Canvas3DNotice({ onReload }: { onReload: () => void }) {
  const setQuality = useUiStore((s) => s.setQuality);
  // 준비 화면이 안내를 가리지 않게
  useEffect(() => useBootStore.setState({ scene: 'ready' }), []);
  return (
    <div className="absolute inset-0 grid place-items-center p-4" role="alert">
      <div className="max-w-xs rounded-xl border border-slate-200 bg-white/95 p-4 text-center shadow-sm">
        <p className="text-sm font-semibold text-slate-800">3D 화면을 불러오지 못했습니다</p>
        <p className="mt-1 text-balance break-keep text-xs leading-relaxed text-slate-500">배치는 그대로 남아 있고 2D 편집과 저장은 계속 쓸 수 있어요.</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onReload} className="touch-target rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
            3D 다시 불러오기
          </button>
          <button
            type="button"
            onClick={() => {
              setQuality('standard');
              onReload();
            }}
            className="touch-target rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            표준 화질로 전환
          </button>
        </div>
      </div>
    </div>
  );
}

/** 3D 칸: 3D 만 멈추고 앱의 나머지는 계속 움직이게 */
export function Canvas3DErrorBoundary({ children, onError = console.error, onReload }: { children: ReactNode; onError?: (error: unknown) => void; onReload?: () => void }) {
  return (
    <ErrorBoundary
      onError={onError}
      fallback={(reset) => (
        <Canvas3DNotice
          onReload={() => {
            reset();
            onReload?.();
          }}
        />
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
