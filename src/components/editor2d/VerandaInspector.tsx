import { WALL_PLAN_LABEL } from '../../lib/openings';
import { FACING_LABEL, wallFacing } from '../../lib/sun';
import { VERANDA_DEPTHS, VERANDA_ID } from '../../lib/veranda';
import { changeVeranda, removeVerandaOrExplain } from '../../lib/verandaActions';
import { useLayoutStore } from '../../store/layoutStore';
import { Choices } from './InnerWallOptions';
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

/** 선택한 베란다의 붙은 벽·깊이 편집기 */
export function VerandaInspector({ variant, className }: { variant: 'panel' | 'sheet' | 'body'; className?: string }) {
  const veranda = useSelectedVeranda();
  const facing = useLayoutStore((s) => s.facing);
  if (!veranda) return null;

  const where = `${WALL_PLAN_LABEL[veranda.wall]} ${FACING_LABEL[wallFacing(veranda.wall, facing)]}`;
  return (
    <SpaceSection variant={variant} className={className} name="베란다" color={VERANDA_COLOR} about={where} detail={`${where} · 깊이 ${veranda.depth}cm`} remove={(c) => <RemoveVerandaButton className={c} />}>
      <div className="space-y-2">
        <div>
          <p className="mb-1 text-[10px] font-semibold text-slate-400">붙은 벽</p>
          <WallPicker wall={veranda.wall} label="베란다를 붙일 벽면" onChange={(wall) => changeVeranda({ wall })} />
        </div>
        <Choices label="깊이" line={variant !== 'panel'} value={veranda.depth} onPick={(depth) => changeVeranda({ depth })} options={VERANDA_DEPTHS.map((d) => ({ id: d, label: `${d}cm` }))} />
        <p className="text-[11px] leading-snug text-slate-500">
          가구를 끌어다 베란다에 놓을 수 있어요. 베란다를 고른 채로 가구를 추가하면 바로 베란다에 놓여요.
        </p>
      </div>
    </SpaceSection>
  );
}
