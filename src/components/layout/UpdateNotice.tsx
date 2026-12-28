import type { ReactNode } from 'react';
import { applyUpdate, useUpdateStore } from '../../lib/appUpdate';

const STORE_URL = 'https://play.google.com/store/apps/details?id=kr.roomgrid.app';
const ACTION = 'touch-target rounded-full bg-indigo-500 px-3 py-1.5 font-semibold hover:bg-indigo-400';

function Bar({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[calc(3.75rem+env(safe-area-inset-top,0px))] z-[55] flex justify-center px-3 max-md:top-[calc(5.75rem+env(safe-area-inset-top,0px))]">
      <div className={`pointer-events-auto flex items-center gap-2 rounded-full bg-slate-900 py-1 dark:bg-slate-800 pl-4 text-xs font-medium text-white shadow-lg ${onClose ? 'pr-1' : 'pr-2'}`}>
        {children}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="새 버전 안내 닫기" className="touch-target grid h-7 w-7 place-items-center rounded-full text-white/80 hover:bg-[#fff]/10">
            ✕
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * 새 버전 안내.
 * 웹: 켜 둔 동안 배포되면 뜨고, 누르면 지금 배치를 그대로 두고 새 버전으로 다시 엶.
 * 안드로이드 앱: 스토어에 새 버전이 있으면 뜸. 더는 지원하지 않는 버전이면 닫을 수 없지만 편집은 막지 않음
 */
export function UpdateNotice() {
  const ready = useUpdateStore((s) => s.ready);
  const app = useUpdateStore((s) => s.app);
  if (app !== 'latest') {
    return (
      <Bar onClose={app === 'old' ? () => useUpdateStore.setState({ app: 'latest' }) : undefined}>
        {app === 'old' ? '새 버전이 나왔어요' : '이 버전은 더 지원하지 않아요'}
        <a href={STORE_URL} target="_blank" rel="noreferrer" className={ACTION}>
          앱 업데이트
        </a>
      </Bar>
    );
  }
  if (!ready) return null;
  return (
    <Bar onClose={() => useUpdateStore.setState({ ready: false })}>
      새 버전이 나왔어요
      <button type="button" onClick={applyUpdate} className={ACTION}>
        지금 배치로 새로고침
      </button>
    </Bar>
  );
}
