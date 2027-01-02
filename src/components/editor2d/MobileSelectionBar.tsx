import { furnitureName, isBathroom, isTabletop } from '../../data/furnitureCatalog';
import { frameColor, planFill } from '../../lib/colors';
import { tiltNote } from '../../lib/geometry';
import { OPENING_LABEL } from '../../lib/openings';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useRotateTap } from '../../hooks/useRotateTap';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { FurnitureInspector } from './FurnitureInspector';
import { CopyButton, LockButton, TrashIcon, heldLook } from './ItemActions';
import { RotateIcon } from './SizeParts';
import { FrameInspector } from './FrameInspector';
import { RemoveOpeningButton } from './OpeningButtons';
import { OpeningInspector } from './OpeningInspector';
import { entrywayTile } from '../../lib/entryway';
import { EntrywayInspector, RemoveEntrywayButton, useSelectedEntryway } from './EntrywayInspector';
import { RemoveVerandaButton, VERANDA_COLOR, VerandaInspector, useSelectedVeranda } from './VerandaInspector';

const KIND_COLOR = { window: '#0ea5e9', door: '#f59e0b' } as const;

const BTN =
  'flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 text-[13px] font-semibold transition';
/** 아이콘 아래에 작은 이름: 가구는 버튼이 다섯이라 좁은 휴대폰에서도 한 줄에 들어가게 */
const STACK = 'flex h-11 w-[42px] shrink-0 flex-col items-center justify-center gap-[3px] rounded-lg border text-[10px] font-semibold leading-none tracking-[-0.04em] transition min-[400px]:w-[46px]';
const NEUTRAL = 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

const SizeIcon = () => (
  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M2.5 4.5h6M12 4.5h1.5M2.5 11.5H4M7.5 11.5h6" />
    <circle cx={10.2} cy={4.5} r={1.7} />
    <circle cx={5.8} cy={11.5} r={1.7} />
  </svg>
);

/**
 * 모바일 선택 편집 바: 가구·문·창문을 고르면 진단 바 바로 위에 1줄(52px)만 표시.
 * [크기] 또는 [크기/위치]를 눌렀을 때만 치수 패널을 아래로 펼치고, 다시 누르거나 [×]로 접음.
 * flush: 3D 만 볼 때. 가구·액자는 3D 위에 뜨는 SelectionBar3D 가 맡고, 거기서 이름을 눌러 치수를 펼쳤을 때만 여백 없이 표시.
 * 바가 문서 흐름 안에 있어 펼치고 접을 때 2D 평면이 남은 영역에 맞춰 다시 그려짐.
 */
export function MobileSelectionBar({ flush = false }: { flush?: boolean }) {
  const selectedId = useLayoutStore((s) => s.selectedId);
  const item = useLayoutStore((s) => s.furniture.find((f) => f.id === s.selectedId) ?? null);
  const opening = useLayoutStore((s) => s.openings.find((o) => o.id === s.selectedId) ?? null);
  const frame = useLayoutStore((s) => s.wallFrames.find((f) => f.id === s.selectedId) ?? null);
  const veranda = useSelectedVeranda();
  const entryway = useSelectedEntryway();
  const removeWallFrame = useLayoutStore((s) => s.removeWallFrame);
  const rotateTap = useRotateTap(item?.id);
  const removeFurniture = useLayoutStore((s) => s.removeFurniture);
  const select = useLayoutStore((s) => s.select);
  // 펼친 대상 id: 다른 항목을 고르면 자동으로 1줄 바로 돌아감
  const expandedFor = useUiStore((s) => s.sizeFor);
  const setExpandedFor = useUiStore((s) => s.setSizeFor);

  const exists = !!(item || opening || frame || veranda || entryway);
  const expanded = exists && expandedFor === selectedId;
  useBackLayer(expanded, () => setExpandedFor(null));

  if (!selectedId || !exists) return null;
  if (flush && !opening && !veranda && !entryway && !expanded) return null;
  const toggle = () => setExpandedFor(expanded ? null : selectedId);
  const close = () => (expanded ? setExpandedFor(null) : select(null));

  const name = item ? furnitureName(item) : opening ? OPENING_LABEL[opening.kind] : veranda ? '베란다' : entryway ? '현관' : '벽걸이 액자';
  const swatch = item ? planFill(item) : opening ? KIND_COLOR[opening.kind] : veranda ? VERANDA_COLOR : entryway ? entrywayTile(entryway.tile).color : frameColor(frame!);
  const dims = item ? `${item.w}×${item.d}${tiltNote(item)}` : veranda ? `깊이 ${veranda.depth}` : entryway ? entryway.step ? `단차 ${entryway.step}` : '타일 바닥' : `${(opening ?? frame)!.width}×${(opening ?? frame)!.height}`;
  const lockable = item ?? veranda ?? entryway;
  const sizeLabel = item ? (isBathroom(item.type) ? '크기·문' : isTabletop(item.type) ? '전원·빛' : '크기·색') : opening ? '크기/위치' : veranda ? '중문·바닥재' : entryway ? '크기·타일' : '편집';

  return (
    <section
      data-selection-bar
      aria-label={`${name} 편집`}
      className={`relative z-10 shrink-0 overflow-hidden border-slate-200 bg-white ${
        flush ? 'border-t [&_button]:h-9' : 'mx-2 mb-1 rounded-xl border shadow-[0_-4px_18px_rgba(15,23,42,0.10)]'
      }`}
    >
      <div className={`flex items-center px-1.5 ${item ? 'gap-1 min-[400px]:gap-1.5' : 'gap-1.5'} ${flush ? 'h-10' : 'h-[50px]'}`}>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-1">
          <span className={`h-3 w-3 shrink-0 rounded-sm border border-slate-300 ${item ? 'max-[379px]:hidden' : ''}`} style={{ backgroundColor: swatch }} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[13px] font-bold text-slate-800">{name}</span>
            <span className="block truncate text-[11px] tabular-nums text-slate-500">{dims}</span>
          </span>
        </div>
        {item && (
          <button
            type="button"
            {...rotateTap}
            aria-label="90° 회전"
            aria-disabled={item.locked}
            className={`${STACK} ${heldLook(item.locked)} touch-manipulation border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100`}
          >
            <RotateIcon />
            <span className="whitespace-nowrap">90° 회전</span>
          </button>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded}
          aria-controls="mobile-size-panel"
          className={`${item ? STACK : BTN} ${expanded ? 'border-indigo-400 bg-indigo-600 text-white' : NEUTRAL}`}
        >
          {item && <SizeIcon />}
          <span className="whitespace-nowrap">{sizeLabel}</span>
        </button>
        {item && !isBathroom(item.type) && <CopyButton id={item.id} className={`${STACK} ${NEUTRAL}`} />}
        {lockable && <LockButton id={lockable.id} locked={lockable.locked} className={STACK} idle={NEUTRAL} />}
        {(item || frame) && (
          <button
            type="button"
            onClick={() => (item ? removeFurniture(item.id) : removeWallFrame(frame!.id))}
            aria-disabled={item?.locked}
            className={`${item ? STACK : BTN} ${heldLook(item?.locked)} border-red-200 bg-white text-red-600 hover:bg-red-50`}
          >
            {item && <TrashIcon />}
            삭제
          </button>
        )}
        {opening && <RemoveOpeningButton op={opening} className={`${BTN} bg-white`} />}
        {veranda && <RemoveVerandaButton className={`${BTN} bg-white`} />}
        {entryway && <RemoveEntrywayButton className={`${BTN} bg-white`} />}
        <button
          type="button"
          onClick={close}
          aria-label={expanded ? `${sizeLabel} 패널 접기` : '선택 해제'}
          className={`${BTN} !min-w-8 border-transparent px-0 text-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600`}
        >
          ×
        </button>
      </div>
      {expanded && (
        <div id="mobile-size-panel" className="max-h-[44dvh] overflow-y-auto border-t border-slate-100 px-3 pb-2 pt-2">
          {item ? <FurnitureInspector variant="body" /> : opening ? <OpeningInspector variant="body" /> : veranda ? <VerandaInspector variant="body" /> : entryway ? <EntrywayInspector variant="body" /> : <FrameInspector variant="body" />}
        </div>
      )}
    </section>
  );
}
