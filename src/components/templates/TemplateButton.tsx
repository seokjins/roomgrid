import { useUiStore } from '../../store/uiStore';
import { lazyPanel } from '../layout/lazyPanel';

const TemplatePanel = lazyPanel(() => import('./TemplatePanel').then((m) => m.TemplatePanel));

/** 선택 창. 상단 버튼과 빈 방 안내칩이 같은 창을 열므로 화면에 하나만 둠 (App) */
export function TemplateDialog() {
  const open = useUiStore((s) => s.templatesOpen);
  const setOpen = useUiStore((s) => s.setTemplatesOpen);
  return open ? <TemplatePanel onClose={() => setOpen(false)} /> : null;
}

/** [원룸 템플릿] 열기 */
export function TemplateButton() {
  const setOpen = useUiStore((s) => s.setTemplatesOpen);
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-haspopup="dialog"
      aria-label="원룸 템플릿"
      title="인기 원룸 구조 4가지를 가구까지 채워 불러오기"
      className="touch-target inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 max-md:rounded-xl max-md:border-transparent max-md:bg-slate-100 max-md:px-2.5 max-md:text-slate-800 max-md:shadow-none max-md:hover:bg-slate-200 max-[389px]:gap-1 max-[389px]:px-2 max-[359px]:px-1.5 2xl:px-3"
    >
      {/* 방과 화장실이 나뉜 작은 평면도 */}
      <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 max-md:text-indigo-600 max-[339px]:hidden" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M2.2 2.2h11.6v11.6H8.6M5.4 13.8H2.2V2.2M9 2.2v5h1.6M13.8 7.2h-.9" />
      </svg>
      <span className="sm:max-[1399px]:hidden 2xl:hidden">템플릿</span>
      <span className="hidden 2xl:inline">원룸 템플릿</span>
    </button>
  );
}
