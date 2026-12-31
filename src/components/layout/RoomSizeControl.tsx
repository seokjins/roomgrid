import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ROOM_LIMITS, ROOM_PRESETS, clampDimension, roomArea, type RoomDimension } from '../../lib/roomSize';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useIsPhone } from '../../hooks/useMediaQuery';
import { explainMoved } from '../../lib/openingActions';
import { useLayoutStore } from '../../store/layoutStore';
import type { Room } from '../../types/layout';
import { Panel } from './Panel';

const FIELDS: { key: RoomDimension; label: string; hint?: string }[] = [
  { key: 'width', label: '가로' },
  { key: 'depth', label: '세로' },
  { key: 'wallHeight', label: '천장고', hint: '기본 240' },
];

function RulerIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={`h-4 w-4 shrink-0 ${className}`} aria-hidden>
      <rect x="2.5" y="5.5" width="15" height="9" rx="1.5" />
      <path d="M6 5.5v3M9.5 5.5v4.5M13 5.5v3" strokeLinecap="round" />
    </svg>
  );
}

/** 숫자 직접 입력 + −/＋ 버튼 + 슬라이더 (입력은 Enter/포커스 해제 시 반영) */
function DimensionField({ field, value, onChange }: { field: (typeof FIELDS)[number]; value: number; onChange: (v: number) => void }) {
  const { min, max, slider, step } = ROOM_LIMITS[field.key];
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);

  const commit = () => {
    setEditing(false);
    const v = clampDimension(field.key, Number(draft));
    setDraft(String(v));
    onChange(v);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
    else if (e.key === 'Escape') {
      setDraft(String(value));
      setEditing(false);
    }
  };
  const id = `room-${field.key}`;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="w-12 shrink-0 text-xs font-semibold text-slate-700">
          {field.label}
        </label>
        <div className="flex items-center overflow-hidden rounded-md border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => onChange(clampDimension(field.key, value - step))}
            disabled={value <= min}
            aria-label={`${field.label} 10cm 줄이기`}
            className="grid h-7 w-7 place-items-center text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-30 coarse:h-11 coarse:w-11"
          >
            −
          </button>
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={step}
            value={draft}
            onFocus={() => setEditing(true)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={onKey}
            className="h-7 w-14 border-x border-slate-200 coarse:h-11 text-center text-xs font-semibold tabular-nums text-slate-800 outline-none max-md:text-base [appearance:textfield] focus:bg-indigo-50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <button
            type="button"
            onClick={() => onChange(clampDimension(field.key, value + step))}
            disabled={value >= max}
            aria-label={`${field.label} 10cm 늘리기`}
            className="grid h-7 w-7 place-items-center text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-30 coarse:h-11 coarse:w-11"
          >
            +
          </button>
        </div>
        <span className="text-[11px] text-slate-400">cm</span>
        <span className="ml-auto text-[10px] text-slate-400">
          {min}–{max}
          {field.hint ? ` · ${field.hint}` : ''}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={slider}
        step={step}
        value={Math.min(value, slider)}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={`${field.label} 슬라이더, ${min}~${slider}cm`}
        aria-valuetext={`${value}cm`}
        className="h-1.5 w-full cursor-pointer accent-indigo-600 coarse:h-11"
      />
    </div>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={`h-3 w-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden>
      <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
    </svg>
  );
}

function RoomSizeForm() {
  const room = useLayoutStore((s) => s.room);
  const resizeRoom = (patch: Partial<Room>) => {
    const { openings, resizeRoom: resize } = useLayoutStore.getState();
    resize(patch);
    explainMoved(openings);
  };
  return (
    <>
      <div className="grid grid-cols-2 gap-1.5">
        {ROOM_PRESETS.map((p) => {
          const active = p.width === room.width && p.depth === room.depth;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => resizeRoom({ width: p.width, depth: p.depth })}
              className={`rounded-lg border px-2 py-1.5 text-left transition ${
                active ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span className={`block text-xs font-semibold ${active ? 'text-indigo-700' : 'text-slate-700'}`}>{p.label}</span>
              <span className="block text-[11px] tabular-nums text-slate-400">
                {p.width}×{p.depth} · {roomArea(p).pyeong}평
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 space-y-3">
        {FIELDS.map((f) => (
          <DimensionField key={f.key} field={f} value={room[f.key]} onChange={(v) => resizeRoom({ [f.key]: v })} />
        ))}
      </div>

      <p className="mt-3 break-keep rounded-md bg-slate-50 px-2 py-1.5 text-[11px] leading-relaxed text-slate-500">
        슬라이더는 {ROOM_LIMITS.width.slider}cm까지예요. 더 큰 방은 숫자를 직접 적으면 최대 {ROOM_LIMITS.width.max.toLocaleString()}cm까지 만들 수 있어요.
        <br />
        방을 줄이면 벽 밖으로 나간 가구·창문·문이 안쪽으로 자동 보정돼요.
      </p>
    </>
  );
}

/** 상단 바의 [방 크기] 버튼. 휴대폰은 하단 시트, 태블릿 이상은 버튼 아래 창 */
export function RoomSizeControl() {
  const room = useLayoutStore((s) => s.room);
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const area = roomArea(room);
  const areaText = `${area.m2}㎡ · 약 ${area.pyeong}평`;
  // 휴대폰의 시트는 Panel 이 직접 등록함
  useBackLayer(open && !phone, () => setOpen(false));

  // 버튼 아래 창: 바깥 클릭 / Esc 로 닫기
  useEffect(() => {
    if (!open || phone) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement && e.target.type === 'number')) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, phone]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`방 크기 조정: 가로 ${room.width}cm, 세로 ${room.depth}cm, 약 ${area.pyeong}평`}
        title="눌러서 방 가로·세로·천장고 바꾸기"
        className={`touch-target flex items-center justify-center gap-1 whitespace-nowrap rounded-md border px-2 py-1.5 text-xs font-semibold shadow-sm transition active:scale-[0.97] active:bg-indigo-200 max-md:rounded-xl max-md:shadow-none tight:px-1.5 tight:tracking-tight ${
          open ? 'border-indigo-400 bg-indigo-100 text-indigo-800' : 'border-indigo-200 bg-indigo-50/80 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-100 max-md:border-transparent max-md:bg-slate-100 max-md:text-slate-800 max-md:hover:bg-slate-200'
        }`}
      >
        <RulerIcon className="max-md:text-indigo-600 tight:hidden" />
        <span>
          방 크기<span className="hidden roomy:inline"> 조정 ·</span>
        </span>
        <span className="tabular-nums">
          {room.width}×{room.depth}
          <span className="tight:hidden">
            <span className="hidden lg:inline">cm</span>
          </span>
          <span className="hidden spacious:inline"> ({area.pyeong}평)</span>
        </span>
        <ChevronIcon open={open} />
      </button>

      {open &&
        (phone ? (
          <Panel title="방 크기" aside={areaText} onClose={() => setOpen(false)}>
            <RoomSizeForm />
          </Panel>
        ) : (
          <div role="dialog" aria-label="방 크기 조정" className="absolute left-0 top-full z-30 mt-2 max-h-[calc(100dvh-5rem)] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl">
            <div className="mb-2.5 flex items-baseline justify-between">
              <h2 className="text-sm font-bold text-slate-900">방 크기</h2>
              <p className="text-xs font-semibold tabular-nums text-indigo-600">{areaText}</p>
            </div>
            <RoomSizeForm />
          </div>
        ))}
    </div>
  );
}
