import { useEffect } from 'react';
import { furnitureName, isBathroom } from '../../data/furnitureCatalog';
import { BATH_SIDE_NAME, bathDoorOf } from '../../lib/bathroom';
import { frameColor, planFill } from '../../lib/colors';
import { footprint } from '../../lib/geometry';
import { OPENING_LABEL, WALL_PLAN_LABEL, wallEnds, wallLength } from '../../lib/openings';
import { FACING_LABEL, wallFacing } from '../../lib/sun';
import { duplicateOrExplain } from '../../lib/itemActions';
import { isTyping } from '../../lib/typing';
import { frameSummary } from '../../lib/wallFrames';
import { removeOpeningOrExplain } from '../../lib/openingActions';
import { useLayoutStore } from '../../store/layoutStore';
import { VERANDA_ID } from '../../lib/veranda';
import { removeVerandaOrExplain } from '../../lib/verandaActions';
import { ENTRYWAY_ID, entrywayPlace, entrywayTile } from '../../lib/entryway';
import { RemoveOpeningButton } from './OpeningButtons';
import { RemoveEntrywayButton, useSelectedEntryway } from './EntrywayInspector';
import { CopyButton, LockButton, heldLook } from './ItemActions';
import { RemoveVerandaButton, VERANDA_COLOR, useSelectedVeranda } from './VerandaInspector';

const LOCK = 'touch-target flex shrink-0 items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium shadow-sm transition';
const PLAIN = 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

/** 선택된 가구 정보 + 잠금/복제/회전/삭제 버튼, 단축키(R, Ctrl+D, Delete/Backspace, Esc). 문·창문 선택 시에는 위치·치수 요약 */
export function SelectionToolbar() {
  const selected = useLayoutStore((s) => s.furniture.find((f) => f.id === s.selectedId) ?? null);
  const opening = useLayoutStore((s) => s.openings.find((o) => o.id === s.selectedId) ?? null);
  const frame = useLayoutStore((s) => s.wallFrames.find((f) => f.id === s.selectedId) ?? null);
  const veranda = useSelectedVeranda();
  const entryway = useSelectedEntryway();
  const allOpenings = useLayoutStore((s) => s.openings);
  const place = entrywayPlace(entryway, useLayoutStore((s) => s.room), allOpenings);
  const removeWallFrame = useLayoutStore((s) => s.removeWallFrame);
  const facing = useLayoutStore((s) => s.facing);
  const room = useLayoutStore((s) => s.room);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const removeFurniture = useLayoutStore((s) => s.removeFurniture);
  const select = useLayoutStore((s) => s.select);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const { selectedId: id, furniture, wallFrames, openings } = useLayoutStore.getState();
      if (e.key === 'Escape') return select(null);
      // 한글 자판에서는 key 가 'ㅇ' 으로 올 수 있어 자리(code)로도 봄
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'd' || e.code === 'KeyD')) {
        if ((e.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return;
        e.preventDefault(); // 브라우저의 북마크 창
        if (id && !e.repeat) duplicateOrExplain(id);
        return;
      }
      if (!id) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && wallFrames.some((f) => f.id === id)) {
        e.preventDefault();
        return removeWallFrame(id);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && openings.some((o) => o.id === id)) {
        e.preventDefault();
        return removeOpeningOrExplain(id);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && id === VERANDA_ID) {
        e.preventDefault();
        return removeVerandaOrExplain();
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && id === ENTRYWAY_ID) {
        e.preventDefault();
        return useLayoutStore.getState().removeEntryway();
      }
      if (!furniture.some((f) => f.id === id)) return;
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
  }, [rotateFurniture, removeFurniture, removeWallFrame, select]);

  if (opening) {
    const [startName, endName] = wallEnds(opening.wall);
    const L = wallLength(opening.wall, room);
    const detail =
      opening.kind === 'window'
        ? `${opening.width}×${opening.height}cm · 창대 ${opening.sillHeight} · ${FACING_LABEL[wallFacing(opening.wall, facing)]}`
        : `${opening.width}×${opening.height}cm · ${opening.swing === 'inward' ? '안' : '밖'}여닫이`;
    return (
      <div className="flex h-9 items-center gap-2 whitespace-nowrap coarse:h-12">
        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: opening.kind === 'window' ? '#0ea5e9' : '#f59e0b' }} />
        <span className="shrink-0 text-sm font-semibold text-slate-800">{OPENING_LABEL[opening.kind]}</span>
        <span className="truncate text-xs tabular-nums text-slate-500" title="치수 · 벽 · 양쪽 모서리 거리">
          {detail} · {WALL_PLAN_LABEL[opening.wall]} ({startName} {Math.round(opening.offset)} / {endName}{' '}
          {Math.round(L - opening.offset - opening.width)})
        </span>
        <RemoveOpeningButton op={opening} className="touch-target ml-auto shrink-0 rounded-md border bg-white px-2.5 py-1.5 text-xs font-medium shadow-sm" />
      </div>
    );
  }

  if (frame) {
    return (
      <div className="flex h-9 items-center gap-2 whitespace-nowrap coarse:h-12">
        <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: frameColor(frame) }} />
        <span className="shrink-0 text-sm font-semibold text-slate-800">벽걸이 액자</span>
        <span className="truncate text-xs tabular-nums text-slate-500">{frameSummary(frame)}</span>
        <button
          type="button"
          onClick={() => removeWallFrame(frame.id)}
          className="touch-target ml-auto flex shrink-0 items-center gap-1.5 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 shadow-sm hover:bg-red-50"
        >
          <span aria-hidden>✕</span> 삭제
          <kbd className="hidden rounded bg-red-50 px-1 text-[10px] text-red-400 xl:inline">Del</kbd>
        </button>
      </div>
    );
  }

  if (veranda) {
    return (
      <div className="flex h-9 items-center gap-2 whitespace-nowrap coarse:h-12">
        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: VERANDA_COLOR }} />
        <span className="shrink-0 text-sm font-semibold text-slate-800">베란다</span>
        <span className="truncate text-xs tabular-nums text-slate-500">
          {WALL_PLAN_LABEL[veranda.wall]} 바깥 · {wallLength(veranda.wall, room)}×{veranda.depth}cm · {FACING_LABEL[wallFacing(veranda.wall, facing)]}
        </span>
        <LockButton id={veranda.id} locked={veranda.locked} className={`${LOCK} ml-auto`} idle={PLAIN} icon="h-3.5 w-3.5" />
        <RemoveVerandaButton className="touch-target shrink-0 rounded-md border bg-white px-2.5 py-1.5 text-xs font-medium shadow-sm" />
      </div>
    );
  }

  if (place) {
    return (
      <div className="flex h-9 items-center gap-2 whitespace-nowrap coarse:h-12">
        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: entrywayTile(place.tile).color }} />
        <span className="shrink-0 text-sm font-semibold text-slate-800">현관</span>
        <span className="truncate text-xs tabular-nums text-slate-500">
          {WALL_PLAN_LABEL[place.wall]} 문 앞 · {place.to - place.from}×{place.depth}cm · {place.step ? `단차 ${place.step}cm` : '단차 없음'}
        </span>
        <LockButton id={ENTRYWAY_ID} locked={entryway?.locked} className={`${LOCK} ml-auto`} idle={PLAIN} icon="h-3.5 w-3.5" />
        <RemoveEntrywayButton className="touch-target shrink-0 rounded-md border bg-white px-2.5 py-1.5 text-xs font-medium shadow-sm" />
      </div>
    );
  }

  if (!selected) {
    return (
      <div className="flex h-9 items-center truncate whitespace-nowrap text-xs text-slate-400 coarse:h-12">
        클릭: 선택 · 드래그·방향키: 이동(10cm·정렬 스냅) · 더블클릭/R: 90° 회전 · 핸들 끌기: 자유 회전 · Del: 삭제
      </div>
    );
  }

  const fp = footprint(selected);
  const bath = isBathroom(selected.type);

  return (
    <div className="flex h-9 items-center gap-3 whitespace-nowrap coarse:h-12">
      <div className="flex min-w-0 items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: planFill(selected) }} />
        <span className="shrink-0 text-sm font-semibold text-slate-800">{furnitureName(selected)}</span>
        <span className="truncate text-xs tabular-nums text-slate-500" title={`가로×세로×높이 · ${bath ? '문이 난 벽면' : '회전'} · 왼쪽 위 모서리 위치`}>
          {selected.w}×{selected.d}×{selected.h}cm · {bath ? `문 ${BATH_SIDE_NAME[bathDoorOf(selected).side]}` : `${selected.rotation}°`} · ({Math.round(fp.x)}, {Math.round(fp.y)})
        </span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <LockButton id={selected.id} locked={selected.locked} className={LOCK} idle={PLAIN} icon="h-3.5 w-3.5" />
        {!bath && <CopyButton id={selected.id} className={`${LOCK} ${PLAIN}`} icon="h-3.5 w-3.5" />}
        <button
          type="button"
          onClick={() => rotateFurniture(selected.id)}
          aria-disabled={selected.locked}
          className={`${heldLook(selected.locked)} touch-target flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50`}
        >
          <span aria-hidden>⟳</span> 90° 회전
          <kbd className="hidden rounded bg-slate-100 px-1 text-[10px] text-slate-500 xl:inline">R</kbd>
        </button>
        <button
          type="button"
          onClick={() => removeFurniture(selected.id)}
          aria-disabled={selected.locked}
          className={`${heldLook(selected.locked)} touch-target flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 shadow-sm hover:bg-red-50`}
        >
          <span aria-hidden>✕</span> 삭제
          <kbd className="hidden rounded bg-red-50 px-1 text-[10px] text-red-400 xl:inline">Del</kbd>
        </button>
      </div>
    </div>
  );
}
