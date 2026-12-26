import { addOpeningOrExplain, removeOpeningOrExplain } from '../../lib/openingActions';
import { OPENING_LABEL } from '../../lib/openings';
import type { Opening } from '../../types/layout';

const ICON: Record<Opening['kind'], string> = {
  door: 'M5 17V3.5h10V17M3 17h14M12.2 10.5v.01',
  window: 'M3.5 4h13v12h-13zM10 4v12M3.5 10h13',
};

/** [문 추가] [창문 추가] */
export function AddOpeningButtons({ className = '' }: { className?: string }) {
  return (
    <div className={`grid grid-cols-2 gap-1.5 ${className}`}>
      {(['door', 'window'] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          onClick={() => addOpeningOrExplain(kind)}
          className="flex min-h-9 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 coarse:min-h-11"
        >
          <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={ICON[kind]} />
          </svg>
          {OPENING_LABEL[kind]} 추가
        </button>
      ))}
    </div>
  );
}

export function RemoveOpeningButton({ op, className = '' }: { op: Opening; className?: string }) {
  return (
    <button type="button" onClick={() => removeOpeningOrExplain(op.id)} aria-label={`${OPENING_LABEL[op.kind]} 삭제`} className={`border-red-200 text-red-600 hover:bg-red-50 ${className}`}>
      삭제
    </button>
  );
}
