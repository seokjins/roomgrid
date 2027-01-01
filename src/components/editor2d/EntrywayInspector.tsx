import { ENTRYWAY_DEPTHS, ENTRYWAY_ID, ENTRYWAY_LEAVE, ENTRYWAY_STEPS, ENTRYWAY_TILES, ENTRYWAY_WIDTHS, doorNames, entrywayPlace, entrywayTile } from '../../lib/entryway';
import { useLayoutStore } from '../../store/layoutStore';
import { Choices } from './InnerWallOptions';
import { heldLook } from './ItemActions';
import { SpaceSection } from './SpaceSection';

/** 고른 현관 구역. 고르지 않았으면 null */
export const useSelectedEntryway = () => useLayoutStore((s) => (s.selectedId === ENTRYWAY_ID ? s.entryway : null));

export function RemoveEntrywayButton({ className = '' }: { className?: string }) {
  const removeEntryway = useLayoutStore((s) => s.removeEntryway);
  const locked = useLayoutStore((s) => s.entryway?.locked);
  return (
    <button type="button" onClick={removeEntryway} aria-label="현관 삭제" aria-disabled={locked} className={`${heldLook(locked)} border-red-200 text-red-600 hover:bg-red-50 ${className}`}>
      삭제
    </button>
  );
}

const stepLabel = (step: number) => (step ? `단차 ${step}cm` : '단차 없음');

/** 선택한 현관 구역의 폭·깊이·단차·타일 편집기 */
export function EntrywayInspector({ variant, className }: { variant: 'panel' | 'sheet' | 'body'; className?: string }) {
  const entryway = useSelectedEntryway();
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore((s) => s.openings);
  const update = useLayoutStore((s) => s.updateEntryway);
  const place = entrywayPlace(entryway, room, openings);
  if (!entryway || !place) return null;

  const line = variant !== 'panel';
  const doors = doorNames(openings);
  const cm = (list: number[], max: number) => list.map((v) => ({ id: v, label: `${v}cm`, disabled: v > max }));
  return (
    <SpaceSection
      variant={variant}
      className={className}
      name="현관"
      item={entryway}
      color={entrywayTile(entryway.tile).color}
      about={stepLabel(entryway.step)}
      detail={`${place.to - place.from}×${place.depth}cm · ${stepLabel(entryway.step)}`}
      remove={(c) => <RemoveEntrywayButton className={c} />}
    >
      <div className="space-y-2">
        {doors.length > 1 && <Choices label="문" line={line} value={place.door.id} onPick={(door) => update({ door })} options={doors} />}
        <Choices label="폭" line={line} value={entryway.width} onPick={(width) => update({ width })} options={cm(ENTRYWAY_WIDTHS, place.room.length)} />
        <Choices label="깊이" line={line} value={entryway.depth} onPick={(depth) => update({ depth })} options={cm(ENTRYWAY_DEPTHS, place.room.across - ENTRYWAY_LEAVE)} />
        <Choices label="단차" line={line} value={entryway.step} onPick={(step) => update({ step })} options={ENTRYWAY_STEPS.map((s) => ({ id: s, label: s ? `${s}cm` : '없음' }))} />
        <Choices label="타일" line={line} value={entryway.tile} onPick={(tile) => update({ tile })} options={ENTRYWAY_TILES.map(({ id, label }) => ({ id, label }))} />
        <p className="text-[11px] leading-snug text-slate-500">현관은 문을 따라 움직여요. 신발장을 현관 안에 넣으면 낮은 바닥에 놓여요.</p>
      </div>
    </SpaceSection>
  );
}
