import { useUiStore } from '../../store/uiStore';

/** [원룸 쇼룸] 열기 */
export function ShowroomButton() {
  const open = useUiStore((s) => s.openShowroom);
  return (
    <button
      type="button"
      onClick={() => open()}
      aria-haspopup="dialog"
      aria-label="원룸 쇼룸 (템플릿)"
      title="인기 원룸 4가지를 3D로 둘러보고 내 방에 불러오기"
      className="touch-target inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 max-md:rounded-xl max-md:border-transparent max-md:bg-slate-100 max-md:px-2.5 max-md:text-slate-800 max-md:shadow-none max-md:hover:bg-slate-200 max-[389px]:gap-1 max-[389px]:px-2 max-[359px]:px-1.5 2xl:px-3"
    >
      {/* 방과 화장실이 나뉜 작은 평면도 */}
      <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 max-md:text-indigo-600 max-[339px]:hidden" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M2.2 2.2h11.6v11.6H8.6M5.4 13.8H2.2V2.2M9 2.2v5h1.6M13.8 7.2h-.9" />
      </svg>
      <span className="sm:max-[1399px]:hidden 2xl:hidden">템플릿</span>
      <span className="hidden 2xl:inline">원룸 쇼룸</span>
    </button>
  );
}
