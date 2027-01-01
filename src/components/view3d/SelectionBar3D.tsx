import type { ReactNode } from 'react';
import { furnitureName, isBathroom, isTabletop } from '../../data/furnitureCatalog';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { useRotateTap } from '../../hooks/useRotateTap';
import { removeOpeningOrExplain } from '../../lib/openingActions';
import { OPENING_LABEL } from '../../lib/openings';
import { ENTRYWAY_ID } from '../../lib/entryway';
import { VERANDA_ID } from '../../lib/veranda';
import { removeVerandaOrExplain } from '../../lib/verandaActions';
import { useDragStore } from '../../store/dragStore';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { CopyButton, LockButton, TrashIcon, heldLook } from '../editor2d/ItemActions';
import { RotateIcon } from '../editor2d/SizeParts';

const BTN = 'touch-target flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold transition';

/**
 * 3D 에서 고른 가구·액자의 조작 줄 (높이 40px). 3D 위에 떠 있어 화면 높이를 줄이지 않고, 선택을 풀면 사라짐.
 * sizable: 휴대폰. 이름을 누르면 아래에 치수·색 패널을 펼침 (넓은 화면은 옆 패널에 이미 있음)
 */
export function SelectionBar3D({ sizable, className }: { sizable: boolean; className: string }) {
  const item = useLayoutStore((s) => s.furniture.find((f) => f.id === s.selectedId) ?? null);
  const frame = useLayoutStore((s) => s.wallFrames.find((f) => f.id === s.selectedId) ?? null);
  // 휴대폰·태블릿 세로는 문·창문 편집 줄이 화면 아래에 따로 있음
  const mobile = useIsMobile();
  const opening = useLayoutStore((s) => (mobile ? null : s.openings.find((o) => o.id === s.selectedId) ?? null));
  const veranda = useLayoutStore((s) => (!mobile && s.selectedId === VERANDA_ID ? s.veranda : null));
  const entryway = useLayoutStore((s) => (!mobile && s.selectedId === ENTRYWAY_ID ? s.entryway : null));
  const removeEntryway = useLayoutStore((s) => s.removeEntryway);
  const removeFurniture = useLayoutStore((s) => s.removeFurniture);
  const removeWallFrame = useLayoutStore((s) => s.removeWallFrame);
  const select = useLayoutStore((s) => s.select);
  const rotateTap = useRotateTap(item?.id);
  const sizeFor = useUiStore((s) => s.sizeFor);
  const setSizeFor = useUiStore((s) => s.setSizeFor);
  const moving = useDragStore((s) => s.moving !== null);

  const target = item ?? frame ?? opening ?? veranda ?? entryway;
  if (!target || (sizable && sizeFor === target.id)) return null;
  const name = item ? furnitureName(item) : opening ? OPENING_LABEL[opening.kind] : veranda ? '베란다' : entryway ? '현관' : '벽걸이 액자';
  const lockable = item ?? veranda ?? entryway;
  /** 휴대폰의 가구 줄은 버튼이 많아 아이콘만 */
  const tight = sizable && item ? 'hidden' : '';
  const label: ReactNode = <span className="min-w-0 max-w-[7.5rem] truncate">{name}</span>;

  return (
    <div
      role="toolbar"
      aria-label={`${name} 3D 편집`}
      className={`slim absolute left-1/2 z-[5] flex h-10 max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 rounded-full border border-white/70 bg-white/80 dark:border-white/10 dark:bg-white/95 px-1 shadow-md backdrop-blur-md transition-opacity [--touch:32px] ${
        moving ? 'pointer-events-none opacity-40' : ''
      } ${className}`}
    >
      {sizable ? (
        <button type="button" onClick={() => setSizeFor(target.id)} aria-label={`${name} ${item && isBathroom(item.type) ? '크기·문' : item && isTabletop(item.type) ? '전원·빛' : '크기·색'} 편집`} className={`${BTN} min-w-0 !shrink font-bold text-slate-800`}>
          {label}
          <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2 6.5 5 3.5l3 3" />
          </svg>
        </button>
      ) : (
        <span className="flex px-2.5 text-xs font-bold text-slate-800">{label}</span>
      )}
      <span className="h-4 w-px shrink-0 bg-slate-300" aria-hidden />
      {item && (
        <button type="button" {...rotateTap} aria-label="90° 회전" aria-disabled={item.locked} className={`${BTN} ${heldLook(item.locked)} touch-manipulation text-indigo-700 hover:bg-indigo-50`}>
          <RotateIcon />
          <span className={tight}>90°<span className="max-[399px]:hidden"> 회전</span></span>
        </button>
      )}
      {item && !isBathroom(item.type) && <CopyButton id={item.id} className={`${BTN} text-slate-700 hover:bg-slate-100`} icon="h-3.5 w-3.5" text={tight} />}
      {lockable && <LockButton id={lockable.id} locked={lockable.locked} className={BTN} idle="text-slate-700 hover:bg-slate-100" icon="h-3.5 w-3.5" text={lockable.locked ? '' : tight} />}
      <button type="button" onClick={() => (item ? removeFurniture(item.id) : opening ? removeOpeningOrExplain(opening.id) : veranda ? removeVerandaOrExplain() : entryway ? removeEntryway() : removeWallFrame(target.id))} aria-label="삭제" aria-disabled={lockable?.locked} className={`${BTN} ${heldLook(lockable?.locked)} text-red-600 hover:bg-red-50`}>
        <TrashIcon className="h-3.5 w-3.5" />
        <span className={tight}>삭제</span>
      </button>
      <button type="button" onClick={() => select(null)} aria-label="선택 해제" className={`${BTN} w-8 !px-0 text-slate-500 hover:bg-slate-100`}>
        ✕
      </button>
    </div>
  );
}
