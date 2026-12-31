import type { ReactNode } from 'react';
import { HALF_WALL_H, SCREEN_WALL_H } from '../../data/furnitureCatalog';
import { sizeRange, wallMode, type WallMode } from '../../lib/furnitureSize';
import { DOOR_PRESETS, canHaveDoor, canShiftDoor, doorRange, fitDoor, isDoubleDoor, minDoorWall } from '../../lib/innerDoor';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, InnerDoor, InnerDoorSpot, InnerDoorType, Room, WallFinish } from '../../types/layout';
import { CmStepper, DragSlider } from './SliderInput';

/** 하나만 고르는 버튼 줄 (공간·구조 편집에서 함께 씀) */
export function Choices<T extends string | number>({
  label,
  options,
  value,
  onPick,
  line,
}: {
  label: string;
  options: readonly { id: T; label: ReactNode; hint?: string; disabled?: boolean }[];
  value: T;
  onPick: (id: T) => void;
  /** 이름과 버튼을 한 줄에 (휴대폰·태블릿 시트) */
  line: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={line ? 'flex items-center gap-2' : ''}>
      <span className={line ? 'w-8 shrink-0 text-[11px] font-semibold text-slate-500' : 'mb-1 block text-[10px] font-semibold text-slate-400'}>{label}</span>
      <div className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-0.5 rounded-lg bg-slate-100 p-0.5">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={o.id === value}
            disabled={o.disabled}
            title={o.hint}
            onClick={() => onPick(o.id)}
            className={`min-h-7 min-w-0 rounded-md px-0.5 py-1 text-center text-[11px] font-semibold leading-tight transition coarse:min-h-10 disabled:cursor-not-allowed disabled:opacity-35 ${
              o.id === value ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const MODE_HEIGHT: Record<WallMode, number | null> = { full: null, screen: SCREEN_WALL_H, half: HALF_WALL_H };
const FINISHES: { id: WallFinish; label: string; hint: string }[] = [
  { id: 'room', label: '방 벽지', hint: '지금 방 벽지와 같은 마감' },
  { id: 'white', label: '화이트', hint: '흰색 도장' },
  { id: 'wood', label: '우드', hint: '우드 패널' },
];

/** 선택한 내부 벽의 길이 슬라이더 · 높이 모드 · 마감 */
export function InnerWallOptions({ item, room, layout }: { item: Furniture; room: Room; layout: 'line' | 'panel' }) {
  const resizeFurniture = useLayoutStore((s) => s.resizeFurniture);
  const range = sizeRange(item.type, 'w', item.rotation, room);
  const line = layout === 'line';
  const tall = (name: string, h: number) => (
    <>
      <span className="block truncate">{name}</span>
      <span className="block text-[9.5px] font-medium tabular-nums opacity-80">{h}cm</span>
    </>
  );
  return (
    <div className={line ? 'space-y-1.5' : 'space-y-2'}>
      <input
        type="range"
        min={range.min}
        max={range.max}
        step={5}
        value={item.w}
        onChange={(e) => resizeFurniture(item.id, { w: Number(e.target.value) })}
        aria-label={`길이 슬라이더, ${range.min}~${range.max}cm`}
        className="block h-6 w-full cursor-pointer touch-pan-y accent-indigo-600 coarse:h-9"
      />
      <Choices
        label="높이"
        line={line}
        value={wallMode(item.h)}
        onPick={(mode) => resizeFurniture(item.id, { h: MODE_HEIGHT[mode] ?? room.wallHeight })}
        options={[
          { id: 'full', label: tall('천장까지', room.wallHeight), hint: '천장까지 닿는 완전 가벽' },
          { id: 'screen', label: tall('파티션', SCREEN_WALL_H), hint: '눈높이를 가리는 파티션' },
          { id: 'half', label: tall('반가벽', HALF_WALL_H), hint: '허리 높이의 반가벽' },
        ]}
      />
      <Choices label="마감" line={line} value={item.finish ?? 'room'} onPick={(finish) => resizeFurniture(item.id, { finish })} options={FINISHES} />
      <DoorOptions item={item} line={line} />
    </div>
  );
}

/** 두 줄로 나눠 쓰는 이름 (좁은 버튼) */
export const twoLines = (a: string, b: string) => (
  <>
    <span className="block whitespace-nowrap">{a}</span>
    {b && <span className="block whitespace-nowrap">{b}</span>}
  </>
);

const DOOR_TYPES: { id: InnerDoorType | 'none'; label: ReactNode; hint: string }[] = [
  { id: 'none', label: '없음', hint: '막힌 벽' },
  { id: 'open', label: twoLines('오픈', '개구부'), hint: '문짝 없이 뚫린 통로' },
  { id: 'swing', label: twoLines('여닫이', '방문'), hint: '문틀과 손잡이가 있는 방문' },
  { id: 'slide', label: twoLines('슬라이딩', '중문'), hint: '열림 반경이 없는 유리 미닫이' },
];

/** 도면에서 보이는 왼쪽(세운 벽은 위쪽)부터의 순서 → 벽에 저장하는 자리. 벽을 180°·270° 돌리면 뒤집힘 */
const SPOT_ORDER: InnerDoorSpot[] = ['left', 'center', 'right'];
const SPOT_LABEL = ['왼쪽', '가운데', '오른쪽'];

/** 상태를 뒤집는 작은 버튼 */
export const ACTION =
  'min-h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-1 py-1 text-[11px] font-semibold leading-tight text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-50 active:bg-indigo-100 coarse:min-h-11';

/** 너비: 빠른 선택 + 5cm 슬라이더 + 1cm 숫자 입력 */
function DoorWidth({ item, door, line }: { item: Furniture; door: InnerDoor; line: boolean }) {
  const { setInnerDoor, beginMove, commitInnerDoor } = useLayoutStore.getState();
  const range = doorRange(door.type, item.w);
  const pick = (width: number) => setInnerDoor(item.id, { width });
  return (
    <div className="space-y-1.5" data-inner-door-width={door.width}>
      <Choices<number>
        label="너비"
        line={line}
        value={door.width}
        onPick={pick}
        options={DOOR_PRESETS.map((v) => ({ id: v, label: <span className="tracking-[-0.05em]">{v}cm</span>, disabled: v < range.min || v > range.max }))}
      />
      <DragSlider label="방문 너비" value={door.width} {...range} begin={beginMove} drag={(start, width) => setInnerDoor(item.id, { width }, start)} end={(start) => commitInnerDoor(item.id, start)} />
      <CmStepper name="너비" value={door.width} range={range} onChange={pick} />
    </div>
  );
}

/** 내부 벽의 방문·개구부: 종류 · 너비 · 위치 · 열림 방향 */
function DoorOptions({ item, line }: { item: Furniture; line: boolean }) {
  const setInnerDoor = useLayoutStore((s) => s.setInnerDoor);
  const door = fitDoor(item.door, item);
  const possible = canHaveDoor(item);
  const slidable = canHaveDoor(item, 'slide');
  const set = (patch: Partial<InnerDoor>) => setInnerDoor(item.id, patch);
  const flipped = item.rotation >= 180;
  const upright = item.rotation % 180 !== 0;
  const spots = flipped ? [...SPOT_ORDER].reverse() : SPOT_ORDER;
  const movable = !!door && canShiftDoor(item.w, door.width);
  const double = !!door && isDoubleDoor(door);
  return (
    <div className="space-y-1.5 border-t border-slate-200 pt-2" data-inner-door={door?.type ?? 'none'}>
      <Choices
        label="방문 / 개구부"
        line={false}
        value={door?.type ?? 'none'}
        onPick={(type) => setInnerDoor(item.id, type === 'none' ? null : { type })}
        options={DOOR_TYPES.map((o) => ({ ...o, disabled: o.id === 'slide' ? !slidable : o.id !== 'none' && !possible }))}
      />
      {!possible && <p className="break-keep text-[11px] leading-snug text-slate-500">방문을 넣으려면 벽 길이 {minDoorWall('open')}cm 이상·완전 가벽/파티션이 필요해요</p>}
      {possible && !slidable && <p className="break-keep text-[11px] leading-snug text-slate-500">슬라이딩 중문은 벽 길이 {minDoorWall('slide')}cm부터 넣을 수 있어요</p>}
      {door && (
        <>
          <DoorWidth item={item} door={door} line={line} />
          <Choices
            label="위치"
            line={line}
            value={door.at}
            onPick={(at) => set({ at })}
            options={spots.map((id, i) => ({
              id,
              label: upright && i !== 1 ? twoLines(SPOT_LABEL[i], i ? '(아래)' : '(위)') : SPOT_LABEL[i],
              hint: upright ? ['도면에서 위쪽', '가운데', '도면에서 아래쪽'][i] : `도면에서 ${SPOT_LABEL[i]}`,
              // 문 양쪽에 기둥만 남는 짧은 벽에서는 옮길 자리가 없음
              disabled: !movable && id !== door.at,
            }))}
          />
          {door.type !== 'open' && (
            <>
              <Choices
                label="문짝"
                line={line}
                value={door.closed ? 'closed' : 'open'}
                onPick={(v) => set({ closed: v === 'closed' || undefined })}
                options={[
                  { id: 'open', label: '열림' },
                  { id: 'closed', label: '닫힘' },
                ]}
              />
              {door.type === 'slide' && (
                <Choices
                  label="유리"
                  line={line}
                  value={door.glass ?? 'soft'}
                  onPick={(v) => set({ glass: v === 'clear' ? 'clear' : undefined })}
                  options={[
                    { id: 'soft', label: '반투명' },
                    { id: 'clear', label: '투명' },
                  ]}
                />
              )}
              <div className="flex gap-1">
                {door.type === 'swing' && (
                  <button type="button" className={ACTION} onClick={() => set({ side: door.side ? undefined : 'back' })}>
                    ⇅ 열림 방향 반전
                  </button>
                )}
                {/* 양개문은 양쪽에 경첩이 있어 뒤집을 것이 없음 */}
                {!double && (
                  <button type="button" className={ACTION} onClick={() => set({ hinge: door.hinge ? undefined : 'right' })}>
                    {door.type === 'swing' ? '⇄ 경첩 좌우 반전' : '⇄ 여는 쪽 반전'}
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
