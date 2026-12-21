import { useEffect } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { footprint } from '../../lib/geometry';
import { useLayoutStore } from '../../store/layoutStore';

/** 선택된 가구 정보 + 회전/삭제 버튼, 단축키(R, Delete/Backspace, Esc) */
export function SelectionToolbar() {
  const selected = useLayoutStore((s) => s.furniture.find((f) => f.id === s.selectedId) ?? null);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const removeFurniture = useLayoutStore((s) => s.removeFurniture);
  const select = useLayoutStore((s) => s.select);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const id = useLayoutStore.getState().selectedId;
      if (e.key === 'Escape') return select(null);
      if (!id) return;
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        rotateFurniture(id);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeFurniture(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rotateFurniture, removeFurniture, select]);

  if (!selected) {
    return (
      <div className="flex h-9 items-center truncate whitespace-nowrap text-xs text-slate-400">
        클릭: 선택 · 드래그: 이동(10cm 스냅) · 더블클릭/R: 회전 · Del: 삭제
      </div>
    );
  }

  const meta = FURNITURE_CATALOG[selected.type];
  const fp = footprint(selected);

  return (
    <div className="flex h-9 items-center gap-3 whitespace-nowrap">
      <div className="flex min-w-0 items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: meta.fill }} />
        <span className="shrink-0 text-sm font-semibold text-slate-800">{meta.label}</span>
        <span className="truncate text-xs tabular-nums text-slate-500" title="가로×세로×높이 · 회전 · 왼쪽 위 모서리 위치">
          {selected.w}×{selected.d}×{selected.h}cm · {selected.rotation}° · ({Math.round(fp.x)}, {Math.round(fp.y)})
        </span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => rotateFurniture(selected.id)}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <span aria-hidden>⟳</span> 90° 회전
          <kbd className="hidden rounded bg-slate-100 px-1 text-[10px] text-slate-500 xl:inline">R</kbd>
        </button>
        <button
          type="button"
          onClick={() => removeFurniture(selected.id)}
          className="flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 shadow-sm hover:bg-red-50"
        >
          <span aria-hidden>✕</span> 삭제
          <kbd className="hidden rounded bg-red-50 px-1 text-[10px] text-red-400 xl:inline">Del</kbd>
        </button>
      </div>
    </div>
  );
}
