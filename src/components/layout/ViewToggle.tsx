import type { CSSProperties } from 'react';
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

  const index = OPTIONS.findIndex((o) => o.id === view);
  /** 고른 칸 밑의 흰 조각이 미끄러짐. 휴대폰은 두 칸, 그 밖은 세 칸 */
  const slide = { '--two': view === '3d' ? 1 : 0, '--three': index } as CSSProperties;

  return (
    <div role="radiogroup" aria-label="화면 구성" style={slide} className={`relative grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 max-md:rounded-xl max-md:[--touch:32px] md:grid-cols-3 ${className}`}>
      <span
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/2)] translate-x-[calc(var(--two)*100%)] rounded-md bg-white shadow-sm transition-transform duration-200 ease-out dark:bg-indigo-600 motion-reduce:transition-none max-md:rounded-[10px] md:w-[calc((100%-0.25rem)/3)] md:translate-x-[calc(var(--three)*100%)]"
      />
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
            className={`touch-target relative whitespace-nowrap rounded-md px-2.5 md:!min-w-0 py-1 text-xs font-semibold transition-colors max-md:text-[13px] max-[359px]:px-1 sm:px-3 ${o.id === 'split' ? 'max-md:hidden' : ''} ${
              active ? 'text-indigo-700 dark:text-white' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
