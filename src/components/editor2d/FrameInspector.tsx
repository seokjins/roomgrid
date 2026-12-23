import { frameColor } from '../../lib/colors';
import { OPENING_STEP, WALL_PLAN_LABEL, wallLength } from '../../lib/openings';
import { ART_STYLES, FRAME_PRESETS, frameHeightRange, frameOffsetRange, frameWidthRange, mountRange, type FramePatch } from '../../lib/wallFrames';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import type { Wall } from '../../types/layout';
import { ColorBar } from './ColorBar';
import { NumberStepper } from './NumberStepper';
import { WallPicker, WallPosition } from './WallControls';

type Variant = 'panel' | 'sheet' | 'body';

const toast = (text: string) => useCloudStore.getState().showToast('info', text);

/** 선택한 벽걸이 액자의 벽면·위치·크기·설치 높이·그림·프레임 색 편집기 (배치는 문·창문 편집기와 같음) */
export function FrameInspector({ variant, className = '' }: { variant: Variant; className?: string }) {
  const frame = useLayoutStore((s) => s.wallFrames.find((f) => f.id === s.selectedId) ?? null);
  const room = useLayoutStore((s) => s.room);
  const moveWallFrame = useLayoutStore((s) => s.moveWallFrame);
  const updateWallFrame = useLayoutStore((s) => s.updateWallFrame);
  const removeWallFrame = useLayoutStore((s) => s.removeWallFrame);
  const select = useLayoutStore((s) => s.select);

  if (!frame) return null;
  const sheet = variant !== 'panel';

  const changeWall = (wall: Wall) => {
    if (wall === frame.wall) return;
    if (!moveWallFrame(frame.id, wall, (wallLength(wall, room) - frame.width) / 2)) toast(`${WALL_PLAN_LABEL[wall]}에는 액자를 걸 자리가 부족해요`);
  };
  const apply = (patch: FramePatch) => {
    if (!updateWallFrame(frame.id, patch)) toast('문·창문이나 다른 액자와 겹쳐서 바꿀 수 없어요. 위치를 먼저 옮겨 보세요');
  };

  const steppers = [
    <NumberStepper key={`${frame.id}-w`} name="가로" short="W" value={frame.width} range={frameWidthRange(frame.wall, room)} step={OPENING_STEP} compact={sheet} onChange={(width) => apply({ width })} />,
    <NumberStepper key={`${frame.id}-h`} name="세로" short="H" value={frame.height} range={frameHeightRange(room)} step={OPENING_STEP} compact={sheet} onChange={(height) => apply({ height })} />,
    <NumberStepper key={`${frame.id}-m`} name="설치" value={frame.mountHeight} range={mountRange(frame.height, room)} step={OPENING_STEP} compact={sheet} onChange={(mountHeight) => apply({ mountHeight })} />,
  ];

  const chip = (active: boolean) =>
    `touch-target flex min-h-[30px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
      active ? 'border-indigo-400 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50'
    }`;
  const tile = (active: boolean) =>
    `min-w-0 rounded-md border px-1 py-1 text-center leading-tight transition coarse:min-h-11 ${
      active ? 'border-indigo-400 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50'
    }`;
  const presets = FRAME_PRESETS.map((p) => {
    const active = p.width === frame.width && p.height === frame.height;
    return (
      <button key={p.id} type="button" aria-pressed={active} onClick={() => apply({ width: p.width, height: p.height })} className={sheet ? chip(active) : tile(active)}>
        <span className={sheet ? '' : 'block truncate text-[11px] font-semibold'}>{p.label}</span>
        <span className={sheet ? 'text-[10px] font-medium tabular-nums opacity-70' : 'block truncate text-[9.5px] tabular-nums opacity-70'}>
          {p.width}×{p.height}
        </span>
      </button>
    );
  });
  const arts = ART_STYLES.map((a) => {
    const active = a.id === frame.artStyle;
    return (
      <button key={a.id} type="button" aria-pressed={active} onClick={() => apply({ artStyle: a.id })} className={sheet ? chip(active) : `${tile(active)} text-[11px] font-semibold`}>
        {a.label}
      </button>
    );
  });

  const wallPicker = <WallPicker wall={frame.wall} label="액자를 걸 벽면" onChange={changeWall} />;
  const position = <WallPosition item={frame} range={frameOffsetRange(frame, frame.wall, room)} label="액자" onMove={(offset) => moveWallFrame(frame.id, frame.wall, offset)} />;
  const colors = <ColorBar id={frame.id} color={frame.color} shown={frameColor(frame)} part="프레임 색" layout={sheet ? 'line' : 'panel'} />;
  const row = 'flex gap-1.5 overflow-x-auto [scrollbar-width:none]';

  if (variant === 'body') {
    return (
      <div className={className}>
        <div className="grid grid-cols-3 gap-x-2">{steppers}</div>
        <div className="mt-1">{colors}</div>
        <div className={`-mx-3 mt-1 px-3 ${row}`}>{arts}</div>
        <div className={`-mx-3 mt-1.5 px-3 ${row}`}>{presets}</div>
        <div className="mt-2">{position}</div>
        <div className="mt-2">{wallPicker}</div>
      </div>
    );
  }

  if (sheet) {
    return (
      <section
        aria-label="액자 위치·크기 조정"
        className={`max-h-[46vh] shrink-0 overflow-y-auto border-t border-slate-200 bg-white px-3 pb-3 pt-2.5 shadow-[0_-6px_16px_rgba(15,23,42,0.06)] ${className}`}
      >
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: frameColor(frame) }} />
          <span className="shrink-0 text-sm font-bold text-slate-800">벽걸이 액자</span>
          <span className="truncate text-xs tabular-nums text-slate-500">
            {frame.width}×{frame.height} · 설치 {frame.mountHeight}cm
          </span>
          <button
            type="button"
            onClick={() => removeWallFrame(frame.id)}
            className="touch-target ml-auto shrink-0 rounded-md border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
          >
            삭제
          </button>
          <button
            type="button"
            onClick={() => select(null)}
            aria-label="액자 편집 닫기 (선택 해제)"
            className="touch-target grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>
        <div className="mt-2">{wallPicker}</div>
        <div className="mt-2">{position}</div>
        <div className="mt-2 grid grid-cols-3 gap-2">{steppers}</div>
        <div className="mt-1.5">{colors}</div>
        <div className={`-mx-3 mt-1.5 px-3 ${row}`}>{arts}</div>
        <div className={`-mx-3 mt-1.5 px-3 ${row}`}>{presets}</div>
      </section>
    );
  }

  const title = (t: string) => <p className="mb-1 text-[10px] font-semibold text-slate-400">{t}</p>;
  return (
    <section aria-label="액자 위치·크기 조정" className={`max-h-[70%] shrink-0 space-y-2.5 overflow-y-auto border-t border-slate-200 bg-slate-50/70 p-3 ${className}`}>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">액자 설정</span>
        <span className="ml-auto flex min-w-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-slate-300" style={{ backgroundColor: frameColor(frame) }} />
          <span className="truncate text-[11px] font-semibold text-slate-700">{WALL_PLAN_LABEL[frame.wall]}</span>
        </span>
      </div>
      {colors}
      <div>
        {title('그림')}
        <div className="grid grid-cols-2 gap-1">{arts}</div>
      </div>
      <div>
        {title('벽면')}
        {wallPicker}
      </div>
      {position}
      <div className="space-y-1.5">{steppers}</div>
      <div>
        {title('빠른 규격')}
        <div className="grid grid-cols-2 gap-1">{presets}</div>
      </div>
      <p className="text-[10px] leading-snug text-slate-400">도면에서 끌어 옮기고, 다른 벽 쪽으로 끌면 그 벽으로 옮겨져요.</p>
    </section>
  );
}
