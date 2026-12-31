import type { ReactNode } from 'react';
import {
  CEILING_LIGHTS,
  LIGHT_POWERS,
  LIGHT_PRESETS,
  WINDOW_TREATMENTS,
  getCeilingLight,
  getTreatment,
  type LightPreset,
} from '../../data/interiorCatalog';
import { dressingsOf } from '../../lib/dressing';
import { treatmentOf } from '../../lib/openings';
import { useLayoutStore } from '../../store/layoutStore';
import type { CeilingLightType, WindowTreatment } from '../../types/layout';
import { CurtainOptions } from './CurtainOptions';

/**
 * 천장 조명·색온도·창문 스타일을 고르는 버튼 묶음.
 * 인테리어 패널, 창문 치수창, 3D 실내뷰 조작판에서 같은 모양으로 쓴다.
 */

interface Choice<T extends string> {
  id: T;
  label: string;
  /** 버튼에 짧은 이름만 보일 때 읽어 줄 전체 설명 */
  title: string;
  icon?: ReactNode;
}

interface ChoicesProps<T extends string> {
  label: string;
  value: T | null;
  options: Choice<T>[];
  /** 한 줄에 놓을 칸 수 (Tailwind grid-cols-*) */
  columns: string;
  onChange: (value: T) => void;
}

function Choices<T extends string>({ label, value, options, columns, onChange }: ChoicesProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-1 ${columns}`}>
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.title}
            title={o.title}
            onClick={() => onChange(o.id)}
            className={`flex min-h-8 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border px-0.5 py-1 transition coarse:min-h-11 ${
              active
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-slate-50'
            }`}
          >
            {o.icon}
            <span className="block w-full truncate text-center text-[11px] font-semibold leading-tight tracking-tight">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const GLOW = '#fbbf24';

/** 천장 조명 그림: 천장 선 아래로 퍼지는 빛 */
function CeilingIcon({ type }: { type: CeilingLightType }) {
  return (
    <svg viewBox="0 0 36 18" className="h-[18px] w-9 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden>
      {type === 'linear' ? (
        <>
          <path d="M8 6.5h20l5 11H3z" fill={GLOW} fillOpacity="0.35" stroke="none" />
          <path d="M2 3h32" />
          <path d="M8 5.6h20" strokeWidth="2.6" stroke={GLOW} />
        </>
      ) : (
        <>
          {[10, 26].map((x) => (
            <g key={x}>
              <path d={`M${x - 2.5} 4h5l3 13.5h-11z`} fill={GLOW} fillOpacity="0.35" stroke="none" />
              <path d={`M${x - 2.6} 4.2h5.2`} strokeWidth="2.6" stroke={GLOW} />
            </g>
          ))}
          <path d="M2 3h32" />
        </>
      )}
    </svg>
  );
}

/** 창문 스타일 그림: 같은 창에 커튼·블라인드·스크린을 겹침 */
function TreatmentIcon({ type }: { type: WindowTreatment }) {
  return (
    <svg viewBox="0 0 36 24" className="h-6 w-9 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 4h20v16H8z" fill="#bae6fd" fillOpacity="0.55" />
      <path d="M18 4v16" />
      {type === 'chiffon' && (
        <>
          <path d="M5 3h8.5c-.4 7-1.4 13-2.6 19H5zM31 3h-8.5c.4 7 1.4 13 2.6 19H31z" fill="#ffffff" stroke="none" />
          <path d="M3.5 2.5h29M5.5 3.2v18.6M8.3 3.2c.2 7-.1 13-.5 18.6M11 3.2c0 7-.6 13-1.2 18.6M30.5 3.2v18.6M27.7 3.2c-.2 7 .1 13 .5 18.6M25 3.2c0 7 .6 13 1.2 18.6" strokeWidth="1.1" />
        </>
      )}
      {type === 'blackout' && (
        <>
          <path d="M5 3h7.5c-.3 7-.9 13-1.8 19H5zM31 3h-7.5c.3 7 .9 13 1.8 19H31z" fill="#8f9e8b" stroke="none" />
          <path d="M3.5 2.5h29M5.5 3.2v18.6M8.2 3.2v18.6M10.8 3.2v18.6M30.5 3.2v18.6M27.8 3.2v18.6M25.2 3.2v18.6" strokeWidth="1.1" />
        </>
      )}
      {type === 'double' && (
        <>
          <path d="M9 3h7.5v19H9zM27 3h-7.5v19H27z" fill="#ffffff" stroke="none" />
          <path d="M12.6 3.2v18.6M15.4 3.2v18.6M23.4 3.2v18.6M20.6 3.2v18.6" strokeWidth="0.9" opacity="0.6" />
          <path d="M4.5 3H10v19H4.5zM31.5 3H26v19h5.5z" fill="#7d6756" stroke="none" />
          <path d="M3.5 2.5h29M5 3.2v18.6M7.4 3.2v18.6M9.8 3.2v18.6M31 3.2v18.6M28.6 3.2v18.6M26.2 3.2v18.6" strokeWidth="1.1" />
        </>
      )}
      {type === 'blind' && (
        <>
          <path d="M7 3h22v9.5H7z" fill="#fff7ed" stroke="none" />
          <path d="M6.5 3h23" strokeWidth="2.2" />
          <path d="M7.5 6h21M7.5 8.4h21M7.5 10.8h21M7.5 13.2h21" stroke="#b45309" strokeWidth="1.2" />
        </>
      )}
      {type === 'roller' && (
        <>
          <path d="M7.5 3h21v10h-21z" fill="#ffffff" strokeWidth="1.1" />
          <path d="M6.5 3h23" strokeWidth="2.2" />
          <path d="M7.5 13h21" strokeWidth="2" stroke="#94a3b8" />
        </>
      )}
    </svg>
  );
}

const CEILING_CHOICES: Choice<CeilingLightType>[] = CEILING_LIGHTS.map((c) => ({
  id: c.id,
  label: c.short,
  title: `${c.label}: ${c.description}`,
  icon: <CeilingIcon type={c.id} />,
}));
const POWER_CHOICES = LIGHT_POWERS.map((p) => ({ id: p.id, label: p.label, title: `천장 조명 ${p.label}: ${p.description}` }));
const TREATMENT_CHOICES: Choice<WindowTreatment>[] = WINDOW_TREATMENTS.map((t) => ({
  id: t.id,
  label: t.short,
  title: `${t.label}: ${t.description}`,
  icon: <TreatmentIcon type={t.id} />,
}));

/** 천장 조명 종류 2가지 + 커튼박스 간접조명 켜고 끄기 (한 줄) */
export function CeilingTypePicker() {
  const value = useLayoutStore((s) => s.interior.ceilingLight);
  const setInterior = useLayoutStore((s) => s.setInterior);
  return (
    <div className="grid grid-cols-3 gap-1">
      <div className="col-span-2">
        <Choices label="천장 조명 종류" value={value} options={CEILING_CHOICES} columns="grid-cols-2" onChange={(ceilingLight) => setInterior({ ceilingLight })} />
      </div>
      <CoveToggle />
    </div>
  );
}

/** 커튼박스 간접조명(LED) ON/OFF. 켜 두면 천장 조명과 함께 켜짐 */
function CoveToggle() {
  const on = useLayoutStore((s) => s.interior.coveOn);
  const setInterior = useLayoutStore((s) => s.setInterior);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="천장 간접조명 (커튼박스 LED)"
      title="천장 간접조명: 커튼박스 속 LED 가 벽 위쪽을 은은하게 비춰요. 천장 조명이 켜질 때 함께 켜져요"
      onClick={() => setInterior({ coveOn: !on })}
      className={`flex min-h-8 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border px-0.5 py-1 transition coarse:min-h-11 ${
        on ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white text-slate-500 hover:border-amber-300 hover:bg-slate-50'
      }`}
    >
      <svg viewBox="0 0 36 18" className="h-[18px] w-9 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden>
        {on && <path d="M24 2h9.5v15.5H29z" fill={GLOW} fillOpacity="0.6" stroke="none" />}
        <path d="M2 6.5h21V2.6h11M34 2.6v15" />
        {on && <path d="M25.5 5.4h5" strokeWidth="2.2" stroke={GLOW} />}
      </svg>
      <span className="block w-full truncate text-center text-[11px] font-semibold leading-tight tracking-tight">간접등 {on ? 'ON' : 'OFF'}</span>
    </button>
  );
}

/** 천장 조명 전원: 자동(시간 연동) · 켜기 · 끄기 */
export function PowerPicker() {
  const value = useLayoutStore((s) => s.interior.lightPower);
  const setInterior = useLayoutStore((s) => s.setInterior);
  return <Choices label="천장 조명 전원" value={value} options={POWER_CHOICES} columns="grid-cols-3" onChange={(lightPower) => setInterior({ lightPower })} />;
}

/** 조명 색온도 3가지 */
export function LightColorPicker({ items = LIGHT_PRESETS }: { items?: LightPreset[] }) {
  const value = useLayoutStore((s) => s.interior.lightId);
  const setInterior = useLayoutStore((s) => s.setInterior);
  return (
    <Choices
      label="조명 색온도"
      value={value}
      options={items.map((p) => ({
        id: p.id,
        label: p.short ?? p.name,
        title: `${p.name}: ${p.description}`,
        icon: (
          <span className="flex items-center gap-1 text-[10px] font-medium leading-none tabular-nums">
            <span className="h-2.5 w-2.5 rounded-full ring-1 ring-slate-300" style={{ backgroundColor: p.color }} />
            {p.kelvin}K
          </span>
        ),
      }))}
      columns="grid-cols-3"
      onChange={(lightId) => setInterior({ lightId })}
    />
  );
}

/**
 * 창문 스타일 6가지와, 커튼이면 개폐·암막 색. id 를 주면 그 창문만(베란다 id 면 유리 중문), 없으면 방의 모든 창문에 적용.
 * 창마다 스타일이 다르면 아무것도 고르지 않은 상태로 보인다.
 */
export function TreatmentPicker({ id, columns }: { id?: string; columns: string }) {
  const value = useLayoutStore((s) => {
    const styles = new Set(dressingsOf(s, id).map(treatmentOf));
    return styles.size === 1 ? [...styles][0] : null;
  });
  const setDressing = useLayoutStore((s) => s.setDressing);
  return (
    <div>
      <Choices label="창문 스타일" value={value} options={TREATMENT_CHOICES} columns={columns} onChange={(treatment) => setDressing({ treatment }, id)} />
      <CurtainOptions id={id} />
    </div>
  );
}

/** 지금 고른 천장 조명·창문 스타일 설명 한 줄 */
export function CeilingCaption() {
  const type = useLayoutStore((s) => getCeilingLight(s.interior.ceilingLight));
  return <Caption name={type.label} text={type.description} />;
}

export function TreatmentCaption() {
  const treatment = useLayoutStore((s) => {
    const styles = new Set(dressingsOf(s).map(treatmentOf));
    return styles.size > 1 ? null : getTreatment([...styles][0] ?? 'none');
  });
  if (!treatment) return <Caption name="창마다 다름" text="하나를 고르면 모든 창문에 적용돼요" />;
  return <Caption name={treatment.label} text={treatment.description} />;
}

function Caption({ name, text }: { name: string; text: string }) {
  return (
    <p className="px-0.5 text-[11px] leading-snug text-slate-400">
      <span className="font-semibold text-slate-600">{name}</span> {text}
    </p>
  );
}
