import { WALL_PLAN_LABEL } from '../../lib/openings';
import { FACING_LABEL, wallFacing } from '../../lib/sun';
import { VERANDA_DEPTHS, VERANDA_ID } from '../../lib/veranda';
import { VERANDA_FLOORS, verandaFloor, verandaFloorName, type VerandaFloorDef } from '../../lib/verandaFloors';
import { changeVeranda, paintVeranda, removeVerandaOrExplain } from '../../lib/verandaActions';
import { useId } from 'react';
import { toneColor } from '../../lib/colors';
import { useLayoutStore } from '../../store/layoutStore';
import { Choices } from './InnerWallOptions';
import { FloorMarks } from './plan/FloorMarks';
import { SpaceSection } from './SpaceSection';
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

/** 선택한 베란다의 붙은 벽·깊이·바닥재 편집기 */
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
        <Choices label="깊이" line={variant !== 'panel'} value={veranda.depth} onPick={(depth) => changeVeranda({ depth })} options={VERANDA_DEPTHS.map((d) => ({ id: d, label: `${d}cm` }))} />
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
