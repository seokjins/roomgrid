import type { ReactNode } from 'react';
import { useRotateTap } from '../../hooks/useRotateTap';
import { BATH_DOOR_WIDTHS, BATH_SIDE_NAME, bathDoorOf, bathPlan, canShiftBathDoor, flushSides } from '../../lib/bathroom';
import { SIZE_PRESETS, sizeRange, type SizePreset } from '../../lib/furnitureSize';
import { isHorizontalWall } from '../../lib/openings';
import { useCloudStore } from '../../store/cloudStore';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import type { BathDoorAlign, Furniture, Wall } from '../../types/layout';
import { ACTION, Choices, twoLines } from './InnerWallOptions';
import { heldLook } from './ItemActions';
import { PresetButton, RotateIcon } from './SizeParts';
import { CmStepper, DragSlider } from './SliderInput';
import { SpaceSection } from './SpaceSection';

const BATHROOM_COLOR = '#cbd5e1';

/** 가로·세로 하나: 1cm 숫자 입력 + 5cm 슬라이더 */
function SizeControl({ item, side, name }: { item: Furniture; side: 'w' | 'd'; name: string }) {
  const room = useLayoutStore((s) => s.room);
  const { resizeFurniture, beginMove, commitMove } = useLayoutStore.getState();
  const range = sizeRange('bathroom', side, 0, room);
  return (
    <div>
      <CmStepper name={name} value={item[side]} range={range} onChange={(v) => resizeFurniture(item.id, { [side]: v })} />
      <DragSlider label={`화장실 ${name}`} value={item[side]} min={range.min} max={range.max} begin={beginMove} drag={(start, v) => resizeFurniture(item.id, { [side]: v }, start)} end={(start) => commitMove(item.id, start)} />
    </div>
  );
}

/** 빠른 규격. 화장실이 가로로 길면 규격도 가로로 눕혀서 보여 줌 */
function SizePresets({ item, chip }: { item: Furniture; chip: boolean }) {
  const lying = item.w > item.d;
  const apply = (p: SizePreset) => {
    useLayoutStore.getState().resizeFurniture(item.id, { w: p.w, d: p.d });
    const now = useLayoutStore.getState().furniture.find((f) => f.id === item.id);
    if (now && !now.locked && (now.w !== p.w || now.d !== p.d)) useCloudStore.getState().showToast('info', `${p.label}: 방 크기에 맞춰 ${now.w}×${now.d}cm로 조정했어요`);
  };
  return (
    <div role="group" aria-label="빠른 규격" className={chip ? '-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]' : 'grid grid-cols-2 gap-1'}>
      {SIZE_PRESETS.bathroom
        .map((p) => (lying ? { ...p, w: p.d, d: p.w } : p))
        .map((p) => (
          <PresetButton key={p.id} preset={p} active={p.w === item.w && p.d === item.d} chip={chip} onApply={() => apply(p)} />
        ))}
    </div>
  );
}

const SIDES: { id: Wall; label: ReactNode; hint: string }[] = [
  { id: 'S', label: twoLines(BATH_SIDE_NAME.S, '(아래)'), hint: '도면에서 아래쪽 벽면' },
  { id: 'N', label: twoLines(BATH_SIDE_NAME.N, '(위)'), hint: '도면에서 위쪽 벽면' },
  { id: 'W', label: BATH_SIDE_NAME.W, hint: '도면에서 왼쪽 벽면' },
  { id: 'E', label: BATH_SIDE_NAME.E, hint: '도면에서 오른쪽 벽면' },
];

const ALIGNS: { id: BathDoorAlign; label: string; upright?: [string, string]; hint: string }[] = [
  { id: 'left', label: '왼쪽', upright: ['왼쪽', '(위)'], hint: '도면에서 왼쪽 끝 (세로 벽면은 위쪽 끝)' },
  { id: 'center', label: '가운데', hint: '벽면 가운데' },
  { id: 'right', label: '오른쪽', upright: ['오른쪽', '(아래)'], hint: '도면에서 오른쪽 끝 (세로 벽면은 아래쪽 끝)' },
];

const NOTE = 'break-keep text-[11px] leading-snug';

/** 문이 난 벽면 · 정렬 · 너비 · 열림 방식 · 경첩 */
function DoorControl({ item, line }: { item: Furniture; line: boolean }) {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore(selectRoomOpenings);
  const set = useLayoutStore((s) => s.setBathDoor);
  const door = bathDoorOf(item);
  const flush = flushSides(item, room);
  const upright = !isHorizontalWall(door.side);
  const movable = canShiftBathDoor(item);
  return (
    <div className="space-y-1.5 border-t border-slate-200 pt-2" data-bath-door={`${door.side} ${door.align} ${door.width} ${door.outward ? 'out' : 'in'} ${door.hinge ?? 'left'}`}>
      <p className="text-[11px] font-bold text-slate-600">화장실 문 설정</p>
      <Choices
        label={line ? '벽면' : '문 위치 벽면'}
        line={line}
        value={door.side}
        onPick={(side) => set({ side })}
        options={SIDES.map((o) => (flush[o.id] ? { ...o, disabled: true, hint: '방 벽에 붙은 면' } : o))}
      />
      {Object.values(flush).some(Boolean) && <p className={`${NOTE} text-slate-500`}>방 벽에 붙은 면에는 문을 낼 수 없어요</p>}
      <Choices
        label={line ? '정렬' : '문 정렬'}
        line={line}
        value={door.align}
        onPick={(align) => set({ align })}
        options={ALIGNS.map((o) => ({ id: o.id, label: upright && o.upright ? twoLines(...o.upright) : o.label, hint: o.hint, disabled: !movable && o.id !== door.align }))}
      />
      <Choices label={line ? '너비' : '문 너비'} line={line} value={door.width} onPick={(width) => set({ width })} options={BATH_DOOR_WIDTHS.map((v) => ({ id: v, label: `${v}cm` }))} />
      <Choices
        label={line ? '열림' : '문 열림 방식'}
        line={line}
        value={door.outward ? 'out' : 'in'}
        onPick={(v) => set({ outward: v === 'out' || undefined })}
        options={[
          { id: 'in', label: twoLines('안으로 열림', '(내여닫이)'), hint: '화장실 안쪽으로 열리는 문' },
          { id: 'out', label: twoLines('밖으로 열림', '(외여닫이)'), hint: '방 쪽으로 열리는 문 (좁은 화장실용)' },
        ]}
      />
      {bathPlan(item, room, openings).cramped && <p className={`${NOTE} font-semibold text-amber-700`}>안으로 열면 문이 변기나 세면대에 걸려요. 밖으로 열림을 추천해요</p>}
      <div className="flex">
        <button type="button" className={ACTION} onClick={() => set({ hinge: door.hinge ? undefined : 'right' })}>
          ⇄ 경첩 좌우 반전
        </button>
      </div>
    </div>
  );
}

/** 선택한 화장실의 크기와 문 편집기 */
export function BathroomInspector({ item, variant, className }: { item: Furniture; variant: 'panel' | 'sheet' | 'body'; className?: string }) {
  const removeFurniture = useLayoutStore((s) => s.removeFurniture);
  const rotateTap = useRotateTap(item.id);
  const door = bathDoorOf(item);
  const size = `${item.w}×${item.d}cm`;
  return (
    <SpaceSection
      variant={variant}
      className={className}
      name="화장실"
      item={item}
      color={BATHROOM_COLOR}
      about={size}
      detail={`${size} · 문 ${BATH_SIDE_NAME[door.side]} · ${door.outward ? '밖으로' : '안으로'} 열림`}
      remove={(c) => (
        <button type="button" onClick={() => removeFurniture(item.id)} aria-label="화장실 삭제" aria-disabled={item.locked} className={`${heldLook(item.locked)} border-red-200 text-red-600 hover:bg-red-50 ${c}`}>
          삭제
        </button>
      )}
    >
      <div className="space-y-2" data-bathroom={`${item.w}x${item.d}`}>
        <SizePresets item={item} chip={variant !== 'panel'} />
        <div className={variant === 'sheet' ? 'grid grid-cols-2 gap-3' : 'space-y-1.5'}>
          <SizeControl item={item} side="w" name="가로" />
          <SizeControl item={item} side="d" name="세로" />
        </div>
        {/* 휴대폰은 펼친 패널 위의 편집 줄에 회전 버튼이 있음 */}
        {variant !== 'body' && (
          <div className="flex">
            <button type="button" {...rotateTap} className={`${ACTION} ${heldLook(item.locked)} flex touch-manipulation items-center justify-center gap-1`}>
              <RotateIcon className="h-3.5 w-3.5" />
              90° 회전
            </button>
          </div>
        )}
        <DoorControl item={item} line={variant !== 'panel'} />
        <p className={`${NOTE} text-slate-500`}>벽이나 모서리에 가까이 끌면 딱 붙어요. 냉장고나 옷장은 화장실 바깥 벽에 붙여 놓을 수 있어요.</p>
      </div>
    </SpaceSection>
  );
}
