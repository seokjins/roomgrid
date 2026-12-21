import { useState } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { OPENING_LABEL } from '../../lib/openings';
import { useLayoutStore } from '../../store/layoutStore';
import { FurnitureInspector } from './FurnitureInspector';
import { OpeningInspector } from './OpeningInspector';

const KIND_COLOR = { window: '#0ea5e9', door: '#f59e0b' } as const;

const BTN =
  'flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 text-[13px] font-semibold transition';
const NEUTRAL = 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

function RotateIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M13 8a5 5 0 1 1-1.6-3.7" strokeLinecap="round" />
      <path d="M11.8 1.6v3.2H8.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * 모바일 선택 편집 바: 가구·문·창문을 고르면 진단 바 바로 위에 1줄(52px)만 표시.
 * [크기] 또는 [크기/위치]를 눌렀을 때만 치수 패널을 아래로 펼치고, 다시 누르거나 [×]로 접음.
 * 바가 문서 흐름 안에 있어 펼치고 접을 때 2D 평면이 남은 영역에 맞춰 다시 그려짐.
 */
export function MobileSelectionBar() {
  const selectedId = useLayoutStore((s) => s.selectedId);
  const item = useLayoutStore((s) => s.furniture.find((f) => f.id === s.selectedId) ?? null);
  const opening = useLayoutStore((s) => s.openings.find((o) => o.id === s.selectedId) ?? null);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const removeFurniture = useLayoutStore((s) => s.removeFurniture);
  const select = useLayoutStore((s) => s.select);
  // 펼친 대상 id: 다른 항목을 고르면 자동으로 1줄 바로 돌아감
  const [expandedFor, setExpandedFor] = useState<string | null>(null);

  if (!selectedId || (!item && !opening)) return null;
  const expanded = expandedFor === selectedId;
  const toggle = () => setExpandedFor(expanded ? null : selectedId);
  const close = () => (expanded ? setExpandedFor(null) : select(null));

  const name = item ? FURNITURE_CATALOG[item.type].label : OPENING_LABEL[opening!.kind];
  const swatch = item ? FURNITURE_CATALOG[item.type].fill : KIND_COLOR[opening!.kind];
  const dims = item ? `${item.w}×${item.d}` : `${opening!.width}×${opening!.height}`;
  const sizeLabel = item ? '크기' : '크기/위치';

  return (
    <section
      aria-label={`${name} 편집`}
      className="relative z-10 mx-2 mb-1 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_-4px_18px_rgba(15,23,42,0.10)]"
    >
      <div className="flex h-[50px] items-center gap-1.5 px-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-1">
          <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: swatch }} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[13px] font-bold text-slate-800">{name}</span>
            <span className="block truncate text-[11px] tabular-nums text-slate-500">{dims}</span>
          </span>
        </div>
        {item && (
          <button
            type="button"
            onClick={() => rotateFurniture(item.id)}
            aria-label="90° 회전"
            className={`${BTN} border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100`}
          >
            <RotateIcon />
            <span className="whitespace-nowrap">
              90°<span className="max-[379px]:hidden"> 회전</span>
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded}
          aria-controls="mobile-size-panel"
          className={`${BTN} ${expanded ? 'border-indigo-400 bg-indigo-600 text-white' : NEUTRAL}`}
        >
          {sizeLabel}
        </button>
        {item && (
          <button
            type="button"
            onClick={() => removeFurniture(item.id)}
            className={`${BTN} border-red-200 bg-white text-red-600 hover:bg-red-50`}
          >
            삭제
          </button>
        )}
        <button
          type="button"
          onClick={close}
          aria-label={expanded ? `${sizeLabel} 패널 접기` : '선택 해제'}
          className={`${BTN} border-transparent px-0 text-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600`}
        >
          ×
        </button>
      </div>
      {expanded && (
        <div id="mobile-size-panel" className="max-h-[44dvh] overflow-y-auto border-t border-slate-100 px-3 pb-3 pt-2.5">
          {item ? <FurnitureInspector variant="body" /> : <OpeningInspector variant="body" />}
        </div>
      )}
    </section>
  );
}
