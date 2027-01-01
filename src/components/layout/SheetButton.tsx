import { useState } from 'react';
import { useSheetStore } from '../../store/sheetStore';
import { ImageRows } from './ImageRows';
import { Panel } from './Panel';

function SheetIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" />
      <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" />
      <rect x="1.5" y="9" width="5.5" height="5.5" rx="1" />
      <rect x="9" y="9" width="5.5" height="5.5" rx="1" />
    </svg>
  );
}

/** 태블릿·PC 상단 [이미지 저장]: 4컷 시트와 치수 도면 가운데 고름 */
export function SheetButton() {
  const shooting = useSheetStore((s) => s.busy);
  const drawing = useSheetStore((s) => s.drawing);
  const [open, setOpen] = useState(false);
  const busy = shooting || drawing;
  const working = shooting ? '4개 시점 생성 중' : '도면 그리는 중';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={busy}
        aria-busy={busy}
        aria-haspopup="dialog"
        aria-label={busy ? working : '이미지 저장'}
        title="SNS 4컷이나 이사용 치수 도면을 PNG 한 장으로 저장"
        className="touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-wait disabled:bg-indigo-50 disabled:text-indigo-700 sm:px-3"
      >
        {busy ? (
          <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" aria-hidden="true" />
        ) : (
          <SheetIcon />
        )}
        <span className="hidden xl:inline">{busy ? `${working}...` : '이미지 저장'}</span>
      </button>
      {open && (
        <Panel title="이미지 저장" onClose={() => setOpen(false)}>
          <div className="-mx-2">
            <ImageRows onPick={() => setOpen(false)} />
          </div>
        </Panel>
      )}
    </>
  );
}
