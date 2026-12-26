import { continueThisTab, openOtherTab, useAutosave } from '../../lib/autosave';
import { useCloudStore } from '../../store/cloudStore';

const BUTTON = 'min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 text-xs font-semibold';

/** 다른 탭이 이 방을 더 최근에 저장했을 때의 안내. 고르지 않은 쪽은 저장함의 자동 보관에 남음 */
export function TabNotice() {
  const otherTab = useAutosave((s) => s.otherTab);
  if (!otherTab) return null;
  const pick = (choose: () => boolean) => {
    if (!choose()) useCloudStore.getState().showToast('error', '저장 공간이 부족해 다른 쪽 작업을 보관할 수 없어요. 안 쓰는 방을 지우고 다시 골라 주세요', 5000);
  };
  return (
    <div role="alert" className="pointer-events-none fixed inset-x-0 top-[calc(3.75rem+env(safe-area-inset-top,0px))] z-[56] flex justify-center px-3 max-md:top-[calc(5.75rem+env(safe-area-inset-top,0px))]">
      <div className="pointer-events-auto w-full max-w-sm rounded-xl bg-slate-900 p-3 text-white shadow-lg dark:bg-slate-800 dark:ring-1 dark:ring-white/15">
        <p className="break-keep text-sm font-semibold">다른 탭에서 방을 고쳤어요</p>
        <p className="mt-0.5 break-keep text-xs text-white/80">어느 방을 이어서 꾸밀까요? 저장하지 않은 다른 쪽 작업은 저장함의 자동 보관에 남아요.</p>
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={() => pick(continueThisTab)} className={`${BUTTON} bg-indigo-500 hover:bg-indigo-400`}>
            이 탭의 방 계속
          </button>
          <button type="button" onClick={() => pick(openOtherTab)} className={`${BUTTON} bg-[#fff]/15 hover:bg-[#fff]/25`}>
            다른 탭의 방 열기
          </button>
        </div>
      </div>
    </div>
  );
}
