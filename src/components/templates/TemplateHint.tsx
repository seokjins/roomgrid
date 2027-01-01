import { useState } from 'react';
import { countItems } from '../../data/furnitureCatalog';
import { createMockFurniture } from '../../data/mockLayout';
import { urlLayoutId } from '../../lib/snapshot';
import { useLayoutStore, type LayoutState } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';

/** × 로 닫은 기기에서는 다시 띄우지 않음 */
const KEY = 'roomgrid:template-hint';
const closedBefore = () => {
  try {
    return localStorage.getItem(KEY) === 'closed';
  } catch {
    return false;
  }
};

const SAMPLE = createMockFurniture();
/** 가구가 하나도 없거나, 처음 열릴 때 놓여 있는 견본 가구를 아직 손대지 않은 방 */
const untouched = ({ furniture, wallFrames, past }: LayoutState) =>
  countItems(furniture, wallFrames) === 0 ||
  (past.length === 0 && wallFrames.length === 0 && furniture.length === SAMPLE.length && SAMPLE.every((f, i) => furniture[i].id === f.id && furniture[i].x === f.x && furniture[i].y === f.y && furniture[i].rotation === f.rotation));

/**
 * 아직 아무것도 꾸미지 않은 내 방에서만 보이는 작은 안내칩. 화면을 막지 않고, 누르면 템플릿 창이 열림.
 * 공유 링크로 연 방과 저장함에서 연 방에는 비어 있어도 띄우지 않음
 */
export function TemplateHint({ className = '' }: { className?: string }) {
  const [closed, setClosed] = useState(closedBefore);
  const blank = useLayoutStore((s) => untouched(s) && !s.visiting && s.roomId === null && s.cloudId === null && s.selectedId === null);
  const open = useUiStore((s) => s.setTemplatesOpen);
  // 주소의 공유 방을 아직 받는 중일 때도 띄우지 않음
  if (closed || !blank || urlLayoutId() !== null) return null;

  const close = () => {
    setClosed(true);
    try {
      localStorage.setItem(KEY, 'closed');
    } catch {
      /* 저장할 수 없으면 이번에만 닫힘 */
    }
  };
  return (
    <div className={`pointer-events-none absolute inset-x-2 z-[5] flex justify-center sm:inset-x-3 sm:justify-end ${className}`} data-template-hint="">
      <div className="pointer-events-auto flex max-w-full items-center rounded-full border border-indigo-200 bg-white/95 pl-1 shadow-md backdrop-blur">
        <button type="button" onClick={() => open(true)} className="min-h-10 min-w-0 rounded-full pl-3 pr-1 text-left text-xs font-semibold leading-tight text-indigo-700 [word-break:keep-all] max-[374px]:text-[11px] hover:text-indigo-900">
          막막하다면? 인기 원룸 템플릿 3초 만에 불러오기 →
        </button>
        <button type="button" onClick={close} aria-label="템플릿 안내 닫기" className="grid h-10 w-9 shrink-0 place-items-center rounded-full text-sm text-slate-500 hover:text-slate-800">
          ✕
        </button>
      </div>
    </div>
  );
}
