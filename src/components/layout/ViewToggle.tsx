import { useUiStore, type ViewMode } from '../../store/uiStore';

const OPTIONS: { id: ViewMode; label: string; title: string }[] = [
  { id: '2d', label: '2D', title: '2D 평면 에디터만 크게 보기' },
  { id: 'split', label: '분할', title: '2D 평면과 3D 투시도를 함께 보기' },
  { id: '3d', label: '3D', title: '3D 투시도만 크게 보기' },
];

/** 2D | 분할 | 3D 화면 전환 (태블릿 세로·가로 모두에서 한 화면 집중용). 휴대폰은 화면이 좁아 2D | 3D 만 */
export function ViewToggle({ className = '' }: { className?: string }) {
  const view = useUiStore((s) => s.view);
  const setView = useUiStore((s) => s.setView);

  return (
    <div role="radiogroup" aria-label="화면 구성" className={`grid grid-cols-2 gap-0.5 md:grid-cols-3 rounded-lg bg-slate-100 p-0.5 max-md:[--touch:32px] ${className}`}>
      {OPTIONS.map((o) => {
        const active = view === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => setView(o.id)}
            className={`touch-target whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition max-[359px]:px-1 sm:px-3 ${o.id === 'split' ? 'max-md:hidden' : ''} ${
              active ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
