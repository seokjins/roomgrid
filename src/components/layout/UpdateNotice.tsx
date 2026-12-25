import { applyUpdate, useUpdateStore } from '../../lib/appUpdate';

/** 켜 둔 동안 새 버전이 배포되면 뜨는 안내. 누르면 지금 배치를 그대로 두고 새 버전으로 다시 엶 */
export function UpdateNotice() {
  const ready = useUpdateStore((s) => s.ready);
  if (!ready) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[calc(3.75rem+env(safe-area-inset-top,0px))] z-[55] flex justify-center px-3 max-md:top-[calc(5.75rem+env(safe-area-inset-top,0px))]">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-slate-900 py-1 dark:bg-slate-800 pl-4 pr-1 text-xs font-medium text-white shadow-lg">
        새 버전이 나왔어요
        <button type="button" onClick={applyUpdate} className="touch-target rounded-full bg-indigo-500 px-3 py-1.5 font-semibold hover:bg-indigo-400">
          지금 배치로 새로고침
        </button>
        <button type="button" onClick={() => useUpdateStore.setState({ ready: false })} aria-label="새 버전 안내 닫기" className="touch-target grid h-7 w-7 place-items-center rounded-full text-white/80 hover:bg-[#fff]/10">
          ✕
        </button>
      </div>
    </div>
  );
}
