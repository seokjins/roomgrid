import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { CURTAIN_COLORS, DEFAULT_CURTAIN } from '../../data/interiorCatalog';
import { colorLabel, normalizeColor } from '../../lib/colors';
import { dressingsOf, dyedIds } from '../../lib/dressing';
import { treatmentOf } from '../../lib/openings';
import { curtainStateOf, hasBlackout, isCurtain } from '../../lib/treatments';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import type { CurtainState } from '../../types/layout';

const STATES: { id: CurtainState; label: string; title: string }[] = [
  { id: 'open', label: '열림', title: '열림: 양옆으로 모아 창을 드러내요' },
  { id: 'half', label: '반열림', title: '반열림: 창을 절반쯤 가려요' },
  { id: 'closed', label: '닫힘', title: '닫힘: 창을 모두 가려요' },
];

const only = <T,>(values: T[]): T | null => (values.length > 0 && values.every((v) => v === values[0]) ? values[0] : null);

/** 커튼을 골랐을 때만 나오는 개폐 3단계와 암막 색. id 를 주지 않으면 방의 모든 커튼에 */
export function CurtainOptions({ id }: { id?: string }) {
  const { curtain, dyed, state, color } = useLayoutStore(
    useShallow((s) => {
      const curtains = dressingsOf(s, id).filter((d) => isCurtain(treatmentOf(d)));
      const dyeable = curtains.filter((d) => hasBlackout(treatmentOf(d)));
      return { curtain: curtains.length > 0, dyed: dyeable.length > 0, state: only(curtains.map(curtainStateOf)), color: only(dyeable.map((d) => d.curtainColor ?? DEFAULT_CURTAIN)) };
    }),
  );
  const setDressing = useLayoutStore((s) => s.setDressing);
  if (!curtain) return null;
  return (
    <div className="mt-1 flex flex-col gap-1">
      <div role="radiogroup" aria-label="커튼 개폐" className="grid grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5">
        {STATES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={s.id === state}
            title={s.title}
            onClick={() => setDressing({ curtainState: s.id }, id)}
            className={`min-h-7 rounded-md px-0.5 py-1 text-[11px] font-semibold leading-tight transition coarse:min-h-10 ${
              s.id === state ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      {dyed && <CurtainColors key={id ?? 'all'} id={id} color={color} />}
    </div>
  );
}

/** 추천 8색 + 직접 선택. 색 창을 끄는 동안에는 3D 천의 색만 바로 바꾸고, 확정할 때 한 번만 저장·기록 */
function CurtainColors({ id, color }: { id?: string; color: string | null }) {
  const setDressing = useLayoutStore((s) => s.setDressing);
  const input = useRef<HTMLInputElement>(null);
  const draft = useUiStore((s) => s.curtainDraft?.color ?? null);
  const shown = draft ?? color;
  const custom = shown !== null && !CURTAIN_COLORS.some((c) => c.value === shown);

  // 추천 색을 고르거나 되돌리면 색 창도 그 색에서 시작
  useEffect(() => {
    if (input.current && color) input.current.value = color.toLowerCase();
  }, [color]);

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    let live = false;
    const preview = () => {
      const next = normalizeColor(el.value);
      if (!next) return;
      live = true;
      useUiStore.setState({ curtainDraft: { ids: dyedIds(useLayoutStore.getState(), id), color: next } });
    };
    // 색 창을 닫았거나, 닫지 않은 채 다른 곳을 눌렀거나, 이 패널이 사라질 때
    const commit = () => {
      const next = normalizeColor(el.value);
      if (!live || !next) return;
      live = false;
      setDressing({ curtainColor: next }, id);
      useUiStore.setState({ curtainDraft: null });
    };
    el.addEventListener('input', preview);
    el.addEventListener('change', commit);
    el.addEventListener('blur', commit);
    return () => {
      el.removeEventListener('input', preview);
      el.removeEventListener('change', commit);
      el.removeEventListener('blur', commit);
      commit();
    };
  }, [id, setDressing]);

  const cell = 'grid h-7 w-7 shrink-0 touch-manipulation place-items-center rounded-full coarse:h-10 coarse:w-9';
  const dot = (active: boolean) => `block h-[22px] w-[22px] rounded-full border border-slate-300 coarse:h-7 coarse:w-7 ${active ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-[#1e293b]' : ''}`;
  return (
    <div>
      <p className="px-0.5 text-[11px] leading-snug text-slate-500">
        암막 색 <span className="font-semibold text-slate-700">{shown === null ? '창마다 다름' : custom ? shown : colorLabel(shown, CURTAIN_COLORS)}</span>
      </p>
      <div role="group" aria-label="암막 커튼 색" className="flex flex-wrap items-center gap-x-0.5">
        {CURTAIN_COLORS.map((c) => (
          <button key={c.value} type="button" onClick={() => setDressing({ curtainColor: c.value }, id)} aria-pressed={c.value === shown} aria-label={`암막 커튼 ${c.label}`} title={c.label} className={cell}>
            <span className={dot(c.value === shown)} style={{ backgroundColor: c.value }} />
          </button>
        ))}
        <label className={`${cell} relative cursor-pointer`} title="직접 선택">
          <span className={dot(custom)} style={{ background: custom ? shown : 'conic-gradient(#ef4444,#f59e0b,#84cc16,#06b6d4,#6366f1,#d946ef,#ef4444)' }} />
          <input ref={input} type="color" defaultValue={(color ?? DEFAULT_CURTAIN).toLowerCase()} aria-label="암막 커튼 색 직접 선택" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
      </div>
    </div>
  );
}
