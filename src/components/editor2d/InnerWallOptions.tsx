import type { ReactNode } from 'react';
import { HALF_WALL_H, SCREEN_WALL_H } from '../../data/furnitureCatalog';
import { sizeRange, wallMode, type WallMode } from '../../lib/furnitureSize';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Room, WallFinish } from '../../types/layout';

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
    </div>
  );
}
