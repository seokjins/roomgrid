import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useDismiss } from '../../hooks/useDismiss';
import { INSIDE_PRESETS, type InsidePreset } from '../../lib/interiorView';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import { FOV, useUiStore } from '../../store/uiStore';
import { CeilingTypePicker, LightColorPicker, PowerPicker, TreatmentPicker } from '../panels/StylePickers';

const CARD = 'rounded-lg border border-slate-200 bg-white/90 shadow-sm backdrop-blur';

/** 3D 시점 전환: 위에서 보는 전체뷰 ↔ 천장까지 닫힌 방 안의 실내뷰(1인칭) */
export function LookSwitch({ inside, onChange }: { inside: boolean; onChange: (inside: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label="3D 시점" className={`slim flex gap-0.5 p-0.5 max-md:rounded-full max-md:bg-white/85 max-md:backdrop-blur-md max-md:[--touch:28px] ${CARD}`}>
      {[
        { value: false, label: '전체뷰' },
        { value: true, label: '실내뷰' },
      ].map((o) => (
        <button
          key={o.label}
          type="button"
          role="radio"
          aria-checked={inside === o.value}
          onClick={() => onChange(o.value)}
          className={`touch-target whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition max-md:rounded-full max-md:px-2.5 max-md:py-1 ${
            inside === o.value ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 조작 안내를 보여 주는 시간 (ms). 한 번 둘러보면 다시 나오지 않음 */
const HINT_MS = 6000;
let learned = false;

/** 실내뷰에 처음 들어왔을 때 둘러보는 방법을 잠깐 알려 줌 */
export function LookHint({ roaming, lower }: { roaming: boolean; /** 쇼룸: 위쪽 상품 태그 버튼과 겹치지 않게 */ lower: boolean }) {
  const [show, setShow] = useState(!learned);
  useEffect(() => {
    const timer = window.setTimeout(() => setShow(false), HINT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!roaming) return;
    learned = true;
    setShow(false);
  }, [roaming]);
  return (
    <div
      className={`pointer-events-none absolute inset-x-0 flex justify-center ${lower ? 'top-24' : 'top-16 max-md:top-12'} transition-opacity duration-500 ${show ? 'opacity-100' : 'opacity-0'}`}
      aria-hidden={!show}
    >
      <p className="rounded-full bg-slate-900/70 px-3 py-1.5 text-[11px] font-medium text-white shadow-sm backdrop-blur-sm">
        <span className="coarse:hidden">드래그: 둘러보기 · 휠: 앞뒤로 걷기</span>
        <span className="hidden coarse:inline">한 손가락: 둘러보기 · 두 손가락: 걷기</span>
      </p>
    </div>
  );
}

/** 화각 슬라이더 (45°~65°) */
function FovSlider({ className = '' }: { className?: string }) {
  const fov = useUiStore((s) => s.fov);
  const setFov = useUiStore((s) => s.setFov);
  const pct = ((fov - FOV.min) / (FOV.max - FOV.min)) * 100;
  return (
    <label className={`min-w-0 flex-1 items-center gap-2 px-1.5 ${className}`}>
      <span className="shrink-0 whitespace-nowrap text-[11px] font-medium tabular-nums text-slate-600">화각 {fov}°</span>
      <input
        type="range"
        min={FOV.min}
        max={FOV.max}
        step={1}
        value={fov}
        onChange={(e) => setFov(Number(e.target.value))}
        aria-label="실내뷰 화각"
        aria-valuetext={`${fov}도`}
        className="time-slider min-w-0 flex-1"
        style={{ background: `linear-gradient(to right, #6366f1 ${pct}%, rgb(var(--bg-slate-200)) ${pct}%)` }}
      />
    </label>
  );
}

type Tool = 'fov' | 'light' | 'window';

const icon = (path: ReactNode) => (
  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {path}
  </svg>
);
const ICONS = {
  light: icon(<path d="M3 3.5h14M7 3.5l-.8 3.2h7.6L13 3.5M6 10l-1.8 6M10 10v6M14 10l1.8 6" />),
  window: icon(<path d="M2.5 3h15M4 3v13.5c2.6-2.5 3.6-7 3.8-13.5M16 3v13.5c-2.6-2.5-3.6-7-3.8-13.5" />),
  camera: icon(
    <>
      <path d="M3 6.5h3l1.3-2h5.4l1.3 2h3v9.5H3z" />
      <circle cx="10" cy="11" r="2.9" />
    </>,
  ),
  render: icon(<path d="M8.5 3.5 10 8l4.5 1.5L10 11l-1.5 4.5L7 11 2.5 9.5 7 8zM15 13.5v3.5M13.3 15.2h3.5M15.5 3v2.6M14.2 4.3h2.6" />),
};

/** 사진으로 남기는 버튼 두 개의 공통 모양 */
const SHOT =
  'touch-target flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-[11px] font-semibold text-white shadow-sm transition disabled:opacity-60 sm:text-xs';

/** 휴대폰처럼 좁으면 짧은 이름만 (패널이 한 줄 더 늘어나 방을 가리지 않게) */
const ShotLabel = ({ icon, full, short }: { icon: ReactNode; full: string; short: string }) => (
  <>
    <span className="shot-full">{icon}</span>
    <span className="shot-full">{full}</span>
    <span className="shot-short">{short}</span>
  </>
);

interface Props {
  /** 지금 구도. 손으로 시점을 바꿨으면 null */
  preset: InsidePreset | null;
  onPreset: (preset: InsidePreset) => void;
  saving: boolean;
  onSave: () => void;
  /** 고화질 실사 렌더 창 열기 */
  onRender: () => void;
  /** 조작부 바로 위에 띄울 것 (고른 가구의 조작 줄) */
  above?: ReactNode;
}

/** 원탭 구도 4개 */
export function PresetButtons({ preset, onPreset }: Pick<Props, 'preset' | 'onPreset'>) {
  return (
    <div role="group" aria-label="실내뷰 구도" className="grid grid-cols-4 gap-1">
      {INSIDE_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={preset === p.id}
          onClick={() => onPreset(p.id)}
          className={`touch-target whitespace-nowrap rounded-md px-1 py-1.5 text-[11px] font-semibold transition sm:text-xs ${
            preset === p.id ? 'bg-slate-800 text-white shadow-sm dark:bg-indigo-600' : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 실내뷰 조작판: 원탭 구도 4개와 사진 저장은 늘 보이고,
 * [조명]·[창문]을 누르면 결과를 보면서 바꿀 수 있게 바로 위에 펼침. 좁은 화면에서는 화각 슬라이더도 접어 둠.
 */
export function InsidePanel({ preset, onPreset, saving, onSave, onRender, above }: Props) {
  const [tool, setTool] = useState<Tool | null>(null);
  const fov = useUiStore((s) => s.fov);
  const hasWindow = useLayoutStore((s) => selectRoomOpenings(s).some((o) => o.kind === 'window'));

  const toggle = (t: Tool, content: ReactNode, name: string, className = '') => (
    <button
      type="button"
      aria-expanded={tool === t}
      aria-controls="inside-tool"
      aria-label={name}
      onClick={() => setTool(tool === t ? null : t)}
      className={`touch-target flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-[11px] font-semibold tabular-nums transition sm:text-xs ${
        tool === t ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-300' : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80'
      } ${className}`}
    >
      {content}
    </button>
  );

  return (
    <div className={`inside-panel absolute inset-x-2 bottom-2 mx-auto max-w-2xl sm:bottom-3 ${CARD}`}>
      {above}
      <div className="flex flex-col gap-1 p-1">
        {tool && (
          <div id="inside-tool" className="border-b border-slate-200/80 pb-1">
            {tool === 'light' && (
              <div className="flex flex-col gap-1">
                <CeilingTypePicker />
                <div className="grid grid-cols-2 gap-2">
                  <PowerPicker />
                  <LightColorPicker />
                </div>
              </div>
            )}
            {tool === 'window' && hasWindow && <TreatmentPicker columns="grid-cols-6" />}
            {tool === 'fov' && <FovSlider className="flex" />}
          </div>
        )}
        <PresetButtons preset={preset} onPreset={onPreset} />
        <div className="flex items-center gap-1">
          <FovSlider className="fov-inline" />
          {toggle('fov', `화각 ${fov}°`, `화각 조절 (지금 ${fov}도)`, 'fov-toggle')}
          {toggle('light', <><span className="tool-icon">{ICONS.light}</span>조명</>, '천장 조명 바꾸기')}
          {hasWindow && toggle('window', <><span className="tool-icon">{ICONS.window}</span>창문</>, '커튼·블라인드 바꾸기')}
          <div className="ml-auto flex gap-1">
            <button type="button" onClick={onSave} disabled={saving} aria-label={saving ? undefined : '실내 사진 PNG 저장'} className={`${SHOT} bg-indigo-600 hover:bg-indigo-500`}>
              {saving ? '저장 중...' : <ShotLabel icon={ICONS.camera} full="실내 사진 PNG 저장" short="사진 저장" />}
            </button>
            <button type="button" onClick={onRender} disabled={saving} aria-label="고화질 실사 렌더" className={`${SHOT} bg-slate-800 hover:bg-slate-700`}>
              <ShotLabel icon={ICONS.render} full="고화질 실사 렌더" short="실사 렌더" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const TOOL_NAME: Record<Tool, string> = { fov: '화각', light: '천장 조명', window: '창문 스타일' };

/**
 * 휴대폰 실내뷰 조작부: 옆으로 넘기는 한 줄 (구도 4개 · 화각 · 조명 · 창문 · 사진 · 실사 렌더).
 * 화각·조명·창문은 눌렀을 때만 줄 위에 떠서 펼쳐지고, 3D 화면을 만지면 바로 접힘.
 */
export function InsideBar({ preset, onPreset, saving, onSave, onRender, above }: Props) {
  const [tool, setTool] = useState<Tool | null>(null);
  const fov = useUiStore((s) => s.fov);
  const hasWindow = useLayoutStore((s) => selectRoomOpenings(s).some((o) => o.kind === 'window'));
  const root = useRef<HTMLDivElement>(null);
  useDismiss(root, tool !== null, () => setTool(null));

  const item = 'touch-target flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold tabular-nums transition disabled:opacity-60';
  const plain = 'bg-slate-100/80 text-slate-700';
  const toggle = (t: Tool, content: ReactNode, name: string) => (
    <button
      type="button"
      aria-expanded={tool === t}
      aria-controls="inside-tool"
      aria-label={name}
      onClick={() => setTool(tool === t ? null : t)}
      className={`${item} ${tool === t ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-300' : plain}`}
    >
      {content}
    </button>
  );

  return (
    <div ref={root} className="absolute inset-x-2 bottom-2">
      {!tool && above}
      {tool && (
        <div
          id="inside-tool"
          role="dialog"
          aria-label={TOOL_NAME[tool]}
          className="absolute inset-x-0 bottom-full mx-auto mb-1.5 max-w-md rounded-xl border border-white/60 bg-white/85 dark:border-white/10 dark:bg-white/95 p-2 shadow-lg backdrop-blur-md"
        >
          <div className="mb-1 flex items-center justify-between pl-1">
            <span className="text-xs font-semibold text-slate-700">{TOOL_NAME[tool]}</span>
            <button type="button" onClick={() => setTool(null)} aria-label={`${TOOL_NAME[tool]} 닫기`} className="-my-1 grid h-9 w-10 place-items-center rounded-md text-sm text-slate-500">
              ✕
            </button>
          </div>
          {tool === 'light' && (
            <div className="flex flex-col gap-1">
              <CeilingTypePicker />
              <div className="grid grid-cols-2 gap-2">
                <PowerPicker />
                <LightColorPicker />
              </div>
            </div>
          )}
          {tool === 'window' && <TreatmentPicker columns="grid-cols-3" />}
          {tool === 'fov' && <FovSlider className="flex" />}
        </div>
      )}
      <div className="overflow-hidden rounded-full border border-slate-200 bg-white/85 shadow-sm backdrop-blur-md">
        <div className="slim no-scrollbar fade-end flex h-[38px] items-center gap-1 overflow-x-auto overscroll-x-contain pl-1 pr-5 [--touch:30px]">
          <div role="group" aria-label="실내뷰 구도" className="flex gap-1">
            {INSIDE_PRESETS.map((p) => (
              <button key={p.id} type="button" aria-label={p.label} aria-pressed={preset === p.id} onClick={() => onPreset(p.id)} className={`${item} ${preset === p.id ? 'bg-slate-800 text-white shadow-sm dark:bg-indigo-600' : plain}`}>
                {p.short}
              </button>
            ))}
          </div>
          <span className="mx-0.5 h-4 w-px shrink-0 bg-slate-300" aria-hidden />
          {toggle('fov', `화각 ${fov}°`, `화각 조절 (지금 ${fov}도)`)}
          {toggle('light', <>{ICONS.light}조명</>, '천장 조명 바꾸기')}
          {hasWindow && toggle('window', <>{ICONS.window}창문</>, '커튼·블라인드 바꾸기')}
          <span className="mx-0.5 h-4 w-px shrink-0 bg-slate-300" aria-hidden />
          <button type="button" onClick={onSave} disabled={saving} aria-label={saving ? undefined : '실내 사진 PNG 저장'} className={`${item} bg-indigo-600 text-white`}>
            {saving ? '저장 중...' : <>{ICONS.camera}PNG 저장</>}
          </button>
          <button type="button" onClick={onRender} disabled={saving} className={`${item} bg-slate-800 text-white`}>
            {ICONS.render}고화질 실사 렌더
          </button>
        </div>
      </div>
    </div>
  );
}
