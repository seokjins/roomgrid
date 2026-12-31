import { WALL_PLAN_LABEL, isHorizontalWall, wallLength } from '../../lib/openings';
import { FACING_LABEL, wallFacing } from '../../lib/sun';
import { DOOR_WIDTHS, MIN_DOOR_WIDTH, VERANDA_DEPTH, VERANDA_DEPTHS, VERANDA_ID, beyond, canSlideDoor } from '../../lib/veranda';
import { VERANDA_FLOORS, verandaFloor, verandaFloorName, type VerandaFloorDef } from '../../lib/verandaFloors';
import { beginVerandaDrag, changeVeranda, dragVeranda, endVerandaDrag, type VerandaDrag, paintVeranda, removeVerandaOrExplain } from '../../lib/verandaActions';
import { useEffect, useId, useRef } from 'react';
import { toneColor } from '../../lib/colors';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import type { Veranda, VerandaDoorAlign } from '../../types/layout';
import { Choices, twoLines } from './InnerWallOptions';
import { FloorMarks } from './plan/FloorMarks';
import { NumberStepper, type StepperRange } from './NumberStepper';
import { SpaceSection } from './SpaceSection';
import { TreatmentPicker } from '../panels/StylePickers';
import { WallPicker } from './WallControls';

export const VERANDA_COLOR = '#94a3b8';

/** 고른 베란다. 고르지 않았으면 null */
export const useSelectedVeranda = () => useLayoutStore((s) => (s.selectedId === VERANDA_ID ? s.veranda : null));

export function RemoveVerandaButton({ className = '' }: { className?: string }) {
  return (
    <button type="button" onClick={removeVerandaOrExplain} aria-label="베란다 삭제" className={`border-red-200 text-red-600 hover:bg-red-50 ${className}`}>
      삭제
    </button>
  );
}

/** 바닥재 견본: 3D 색 위에 도면과 같은 무늬 */
function FloorSwatch({ floor, active }: { floor: VerandaFloorDef; active: boolean }) {
  const id = useId();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-label={floor.label.join(' ')}
      onClick={() => paintVeranda(floor.id)}
      className={`min-w-0 overflow-hidden rounded-lg border bg-white text-center transition ${active ? 'border-indigo-500 ring-2 ring-indigo-300' : 'border-slate-200 hover:border-indigo-300'}`}
    >
      <svg viewBox="0 0 96 40" preserveAspectRatio="xMidYMid slice" className="block h-7 w-full coarse:h-9" aria-hidden="true">
        <defs>
          <pattern id={id} width={floor.cell} height={floor.cell} patternUnits="userSpaceOnUse">
            <FloorMarks floor={floor} line={toneColor(floor.color, floor.id === 'slate' ? 0.3 : -0.24)} width={1.2} />
          </pattern>
        </defs>
        <rect width={96} height={40} fill={floor.color} />
        <rect width={96} height={40} fill={`url(#${id})`} />
      </svg>
      <span className={`block py-1 text-[10px] font-semibold leading-tight tracking-[-0.07em] ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
        {floor.label.map((part) => (
          <span key={part} className="block truncate">
            {part}
          </span>
        ))}
      </span>
    </button>
  );
}

/** 끄는 동안 화면이 바로 따라오고, 놓았을 때 되돌리기 기록을 한 번만 남기는 5cm 슬라이더 */
function DragSlider({ label, value, min, max, patch }: { label: string; value: number; min: number; max: number; patch: (v: number) => Partial<Pick<Veranda, 'depth' | 'doorWidth'>> }) {
  const drag = useRef<VerandaDrag | null>(null);
  const finish = () => {
    if (!drag.current) return;
    endVerandaDrag(drag.current);
    drag.current = null;
  };
  // 끄는 도중 패널이 닫히거나 손가락을 화면 밖에서 떼어도 기록이 빠지지 않게
  const slider = useRef<HTMLInputElement>(null);
  const last = useRef(finish);
  last.current = finish;
  useEffect(() => {
    const up = () => last.current();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('touchend', up);
    // 브라우저가 값을 확정했을 때 (막대를 톡 눌러 옮긴 경우 등)
    const bar = slider.current;
    bar?.addEventListener('change', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('touchend', up);
      bar?.removeEventListener('change', up);
      up();
    };
  }, []);
  return (
    <input
      ref={slider}
      type="range"
      min={min}
      max={max}
      step={5}
      value={value}
      onChange={(e) => {
        drag.current ??= beginVerandaDrag();
        dragVeranda(drag.current, patch(Number(e.target.value)));
      }}
      onKeyUp={finish}
      onBlur={finish}
      aria-label={`${label} 슬라이더, ${min}~${max}cm`}
      aria-valuetext={`${value}cm`}
      className="block h-6 w-full cursor-pointer touch-pan-y accent-indigo-600 coarse:h-9"
    />
  );
}

/** 1cm 숫자 입력 */
function CmStepper({ name, value, range, onChange }: { name: string; value: number; range: StepperRange; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="min-w-0 flex-1">
        <NumberStepper name={name} value={value} range={range} onChange={onChange} />
      </div>
      <span className="shrink-0 text-[11px] font-semibold text-slate-500">cm</span>
    </div>
  );
}

/** 깊이: 빠른 선택 + 5cm 슬라이더 + 1cm 숫자 입력 */
function DepthControl({ depth, line }: { depth: number; line: boolean }) {
  return (
    <div className="space-y-1.5" data-veranda-depth={depth}>
      <Choices label="깊이" line={line} value={depth} onPick={(d) => changeVeranda({ depth: d })} options={VERANDA_DEPTHS.map((d) => ({ id: d, label: `${d}cm` }))} />
      <DragSlider label="베란다 깊이" value={depth} {...VERANDA_DEPTH} patch={(d) => ({ depth: d })} />
      <CmStepper name="깊이" value={depth} range={VERANDA_DEPTH} onChange={(d) => changeVeranda({ depth: d })} />
    </div>
  );
}

const ALIGNS: { id: VerandaDoorAlign; label: string; upright?: [string, string]; hint: string }[] = [
  { id: 'left', label: '왼쪽', upright: ['왼쪽', '(위)'], hint: '도면에서 왼쪽 끝 (세로 벽은 위쪽 끝)' },
  { id: 'center', label: '가운데', hint: '벽 가운데' },
  { id: 'right', label: '오른쪽', upright: ['오른쪽', '(아래)'], hint: '도면에서 오른쪽 끝 (세로 벽은 아래쪽 끝)' },
];

/** 유리 중문(분합창)의 가로 길이와 자리 */
function DoorControl({ veranda, line }: { veranda: Veranda; line: boolean }) {
  const door = useLayoutStore((s) => beyond(selectRoomOpenings(s)));
  const room = useLayoutStore((s) => s.room);
  if (!door) return null;
  const L = wallLength(veranda.wall, room);
  const width = Math.round(door.width);
  const free = canSlideDoor(width, L);
  // 폭도 자리도 정하지 않은 중문은 창문 자리를 따름 → 마침 가운데일 때만 표시
  const align = veranda.doorAlign ?? (Math.abs(door.offset * 2 + door.width - L) < 1 ? 'center' : null);
  const upright = !isHorizontalWall(veranda.wall);
  return (
    <div className="space-y-1.5 border-y border-slate-200 py-2" data-veranda-door={width}>
      <p className="text-[11px] font-bold text-slate-600">중문(분합창) 설정</p>
      <Choices<number>
        label="폭"
        line={line}
        value={width}
        onPick={(w) => changeVeranda({ doorWidth: w })}
        options={[{ id: L, label: '전체', hint: `벽을 꽉 채움 (${L}cm)` }, ...DOOR_WIDTHS.filter((w) => w < L).map((w) => ({ id: w, label: <span className="tracking-[-0.05em]">{w}cm</span> }))]}
      />
      <DragSlider label="중문 폭" value={width} min={MIN_DOOR_WIDTH} max={L} patch={(w) => ({ doorWidth: w })} />
      <CmStepper name="중문 폭" value={width} range={{ min: MIN_DOOR_WIDTH, max: L, byRoom: true }} onChange={(w) => changeVeranda({ doorWidth: w })} />
      <Choices<VerandaDoorAlign | ''>
        label="위치"
        line={line}
        value={free ? (align ?? '') : ''}
        onPick={(a) => a && changeVeranda({ doorAlign: a })}
        options={ALIGNS.map((a) => ({ id: a.id, label: upright && a.upright ? twoLines(...a.upright) : a.label, hint: a.hint, disabled: !free }))}
      />
      {!free && <p className="break-keep text-[11px] leading-snug text-slate-500">중문이 벽을 채우고 있어요. 폭을 줄이면 위치를 고를 수 있어요</p>}
    </div>
  );
}

/** 선택한 베란다의 붙은 벽·깊이·중문·바닥재 편집기 */
export function VerandaInspector({ variant, className }: { variant: 'panel' | 'sheet' | 'body'; className?: string }) {
  const veranda = useSelectedVeranda();
  const facing = useLayoutStore((s) => s.facing);
  if (!veranda) return null;

  const where = `${WALL_PLAN_LABEL[veranda.wall]} ${FACING_LABEL[wallFacing(veranda.wall, facing)]}`;
  return (
    <SpaceSection variant={variant} className={className} name="베란다" color={VERANDA_COLOR} about={where} detail={`${where} · 깊이 ${veranda.depth}cm · ${verandaFloorName(veranda.floorMaterial)}`} remove={(c) => <RemoveVerandaButton className={c} />}>
      <div className="space-y-2">
        <div>
          <p className="mb-1 text-[10px] font-semibold text-slate-400">붙은 벽</p>
          <WallPicker wall={veranda.wall} label="베란다를 붙일 벽면" onChange={(wall) => changeVeranda({ wall })} />
        </div>
        <DepthControl depth={veranda.depth} line={variant !== 'panel'} />
        <DoorControl veranda={veranda} line={variant !== 'panel'} />
        <div>
          <p className="mb-1 text-[10px] font-semibold text-slate-400">중문 커튼</p>
          <TreatmentPicker id={VERANDA_ID} columns="grid-cols-3" />
        </div>
        <div>
          <p className="mb-1 text-[10px] font-semibold text-slate-400">바닥재</p>
          <div role="radiogroup" aria-label="베란다 바닥재" className="grid grid-cols-3 gap-1.5">
            {VERANDA_FLOORS.map((f) => (
              <FloorSwatch key={f.id} floor={f} active={f.id === verandaFloor(veranda.floorMaterial).id} />
            ))}
          </div>
        </div>
        <p className="text-[11px] leading-snug text-slate-500">
          가구를 끌어다 베란다에 놓을 수 있어요. 베란다를 고른 채로 가구를 추가하면 바로 베란다에 놓여요.
        </p>
      </div>
    </SpaceSection>
  );
}
