import { useUiStore } from '../../store/uiStore';

/** [스타일 쇼룸] 열기 */
export function ShowroomButton() {
  const open = useUiStore((s) => s.openShowroom);
  return (
    <button
      type="button"
      onClick={() => open('natural')}
      aria-haspopup="dialog"
      aria-label="스타일 쇼룸"
      title="완성된 스타일별 방을 3D로 둘러보며 가구 찾기"
      className="touch-target inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 max-md:rounded-xl max-md:border-transparent max-md:bg-slate-100 max-md:px-2.5 max-md:text-slate-800 max-md:shadow-none max-md:hover:bg-slate-200 max-[359px]:px-1.5 2xl:px-3"
    >
      <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 max-md:text-indigo-600" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M2 7V3.5h12V7M3.5 7h9A1.5 1.5 0 0 1 14 8.5V12H2V8.5A1.5 1.5 0 0 1 3.5 7ZM3.5 12v1.5M12.5 12v1.5" />
      </svg>
      <span className="sm:max-[1399px]:hidden 2xl:hidden">쇼룸</span>
      <span className="hidden 2xl:inline">스타일 쇼룸</span>
    </button>
  );
}
