import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTouchDevice } from '../../hooks/useMediaQuery';
import { isMobileGPU } from '../../lib/gpuProfile';
import { saveExportedImage } from '../../lib/saveImage';
import { dateStamp } from '../../lib/sheet';
import { RENDER_PRESETS, RenderJob, type PresetId, type Progress, type RenderResult, type Stage } from '../../lib/trace/job';
import { takeSnapshot } from '../../lib/trace/snapshot';
import { getLiveView, getViewCapturer } from '../../lib/viewCapture';
import { useCloudStore } from '../../store/cloudStore';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { RenderFallback } from './RenderFallback';

/** 비교용으로 찍어 두는 실시간 화면의 긴 변 (px) */
const BEFORE_SIDE = { desktop: 1920, touch: 1280 };

const STAGE_TEXT: Record<Exclude<Stage, 'trace'>, string> = {
  load: '지금 보는 방을 옮기는 중...',
  compile: '이 기기에 맞게 준비하는 중...',
  tune: '창과 조명의 빛을 맞추는 중...',
};

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const about = (ms: number) => {
  const raw = Math.max(1, Math.round(ms / 1000));
  const s = raw < 10 ? raw : Math.round(raw / 5) * 5;
  if (s < 60) return `약 ${s}초`;
  const m = Math.floor(s / 60);
  const rest = Math.floor((s % 60) / 10) * 10;
  return `약 ${m}분${rest ? ` ${rest}초` : ''}`;
};

/** 이미 있는 캔버스를 그대로 화면에 끼워 넣음 */
function CanvasView({ canvas, className = '', label }: { canvas: HTMLCanvasElement; className?: string; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    el.appendChild(canvas);
    return () => canvas.remove();
  }, [canvas]);
  return <div ref={host} role="img" aria-label={label} className={`absolute inset-0 ${className}`} />;
}

const Tag = ({ children, className }: { children: ReactNode; className: string }) => (
  <span className={`pointer-events-none absolute bottom-3 rounded-full bg-slate-950/65 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm ${className}`}>{children}</span>
);

/** 실시간 뷰 ↔ 실사 렌더 비교: 가운데 선을 끌면 양쪽이 드러남 */
function Compare({ before, after }: { before: HTMLCanvasElement; after: HTMLCanvasElement }) {
  const [at, setAt] = useState(50);
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100)));
  };
  return (
    <div className="absolute inset-0 cursor-ew-resize touch-none select-none" onPointerDown={drag} onPointerMove={drag}>
      <CanvasView canvas={after} label="실사 렌더 결과" />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>
        <CanvasView canvas={before} label="실시간 실내뷰" />
      </div>
      <Tag className={`left-3 transition-opacity ${at < 12 ? 'opacity-0' : ''}`}>실시간 뷰</Tag>
      <Tag className={`right-3 transition-opacity ${at > 88 ? 'opacity-0' : ''}`}>실사 렌더</Tag>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(at)}
        onChange={(e) => setAt(Number(e.target.value))}
        aria-label="실시간 뷰와 실사 렌더 비교"
        aria-valuetext={`실시간 뷰 ${Math.round(at)}퍼센트`}
        className="peer pointer-events-none absolute h-px w-px opacity-0"
      />
      <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgba(15,23,42,0.6)] peer-focus-visible:[&>span]:ring-4" style={{ left: `${at}%` }}>
        <span className="absolute left-1/2 top-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-slate-700 shadow-lg ring-indigo-400">
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M7 5.5 2.5 10 7 14.5M13 5.5 17.5 10 13 14.5" />
          </svg>
        </span>
      </div>
    </div>
  );
}

const BUTTON = 'touch-target inline-flex items-center justify-center whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50';
const PRIMARY = `${BUTTON} bg-indigo-600 text-white hover:bg-indigo-500`;
const PLAIN = `${BUTTON} bg-white/10 text-white hover:bg-white/20`;

interface Props {
  /** 지금 실내뷰가 화면에 보이는 크기 (CSS px) */
  view: { width: number; height: number };
  /** 장면을 얼렸으니 뒤의 실시간 화면은 쉬어도 됨 */
  onFrozen: () => void;
  onClose: () => void;
  /** 실사 렌더 대신 일반 실내 사진 저장 */
  onPhoto: () => void;
}

/** [고화질 실사 렌더] 창: 지금 실내뷰를 얼려 패스 트레이싱으로 정지 이미지를 만듦 */
export default function RenderStudio({ view, onFrozen, onClose, onPhoto }: Props) {
  const touch = useTouchDevice() || isMobileGPU();
  const [presetId, setPresetId] = useState<PresetId>('standard');
  /** 다시 그릴 때마다 하나씩 오름 */
  const [round, setRound] = useState(0);
  const [clean, setClean] = useState(true);
  const [before, setBefore] = useState<HTMLCanvasElement | null>(null);
  const [live, setLive] = useState<HTMLCanvasElement | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [saving, setSaving] = useState(false);
  const job = useRef<RenderJob | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const preset = RENDER_PRESETS.find((p) => p.id === presetId)!;
  const aspect = view.width / Math.max(1, view.height);

  const calls = useRef({ onClose, onFrozen });
  calls.current = { onClose, onFrozen };
  const cleanRef = useRef(clean);
  cleanRef.current = clean;

  // Esc 로 닫기, 뒤쪽 에디터 단축키·하루 재생 차단, 배경 스크롤 잠금, 닫으면 누른 버튼으로 포커스 복귀
  useEffect(() => {
    const opener = document.activeElement;
    useUiStore.setState({ rendering: true });
    // 뒤쪽 화면은 누르거나 읽을 수 없게 (저장 알림은 나중에 붙으므로 그대로 읽힘)
    const blocked = [...document.querySelectorAll<HTMLElement>('#root > * > *')].filter((el) => !el.inert);
    blocked.forEach((el) => (el.inert = true));
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return;
      e.stopPropagation();
      if (e.key === 'Escape') calls.current.onClose();
    };
    window.addEventListener('keydown', onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      useUiStore.setState({ rendering: false });
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      blocked.forEach((el) => (el.inert = false));
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  // 지금 화면을 찍어 비교용으로 두고, 뒤의 실시간 화면은 쉬게 함
  useEffect(() => {
    let gone = false;
    const timer = window.setTimeout(async () => {
      try {
        const capture = getViewCapturer();
        if (!capture) throw new Error('3D 화면이 아직 준비되지 않았습니다.');
        const side = BEFORE_SIDE[touch ? 'touch' : 'desktop'];
        const [width, height] = aspect >= 1 ? [side, Math.round(side / aspect)] : [Math.round(side * aspect), side];
        const [photo] = await capture([{ kind: 'photo', width, height }]);
        if (gone) return;
        setBefore(photo);
        calls.current.onFrozen();
      } catch (e) {
        if (!gone) setError(e instanceof Error ? e.message : String(e));
      }
    }, 0);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
    // 열 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!before) return;
    let gone = false;
    let mine: RenderJob | null = null;
    setLive(null);
    setResult(null);
    setProgress(null);
    setStopping(false);
    setError(null);
    const timer = window.setTimeout(async () => {
      try {
        const source = getLiveView();
        if (!source) throw new Error('3D 화면이 아직 준비되지 않았습니다.');
        const layout = useLayoutStore.getState();
        const { room, interior, hour, facing } = layout;
        const shot = takeSnapshot(source.scene, source.camera, { room, openings: selectRoomOpenings(layout), interior, hour, facing });
        mine = job.current = new RenderJob({ preset, shot, before, touch }, { progress: (p) => !gone && setProgress(p), canvas: (c) => !gone && setLive(c) });
        mine.clean = cleanRef.current;
        const done = await mine.run();
        if (gone || !done) return;
        setResult(done);
        setLive(null);
      } catch (e) {
        console.error(e);
        if (!gone) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (job.current === mine) job.current = null;
      }
    }, 0);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      mine?.cancel();
    };
  }, [before, preset, round, touch]);

  const toggleClean = () => {
    const next = !clean;
    setClean(next);
    if (job.current) {
      job.current.clean = next;
      job.current.refresh();
    }
  };

  const save = useCallback(async () => {
    const canvas = result ? (clean ? result.clean : result.raw) : job.current?.peek();
    const { showToast } = useCloudStore.getState();
    if (!canvas) return showToast('info', '아직 그려진 그림이 없어요. 잠시 후 다시 눌러 주세요.');
    setSaving(true);
    try {
      await saveExportedImage(canvas, `RoomGrid_render_${dateStamp()}.png`);
    } catch (e) {
      console.error(e);
      showToast('error', '그림을 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  }, [result, clean]);

  const tracing = !result && progress?.stage === 'trace';
  const samples = result?.samples ?? progress?.samples ?? 0;
  const pct = Math.min(100, (samples / preset.spp) * 100);
  const shown = result ? (clean ? result.clean : result.raw) : null;
  const status = result
    ? `${result.samples < preset.spp ? '중지됨' : '완료'} (${result.samples} / ${preset.spp} spp)`
    : tracing
      ? `샘플 누적 중... (${samples} / ${preset.spp} spp)`
      : before
        ? STAGE_TEXT[(progress?.stage as Exclude<Stage, 'trace'>) ?? 'load']
        : '지금 화면을 담는 중...';

  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="render-title" tabIndex={-1} className="light fixed inset-0 z-50 flex flex-col bg-slate-950 text-white outline-none">
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-safe pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
        <h2 id="render-title" className="order-1 text-base font-bold sm:text-lg">
          고화질 실사 렌더
        </h2>
        {touch && (
          <p className="order-4 w-full break-keep rounded-lg bg-amber-300/15 px-3 py-1.5 text-xs font-medium text-amber-200 sm:order-2 sm:w-auto">PC 브라우저에서 가장 빠르고 선명하게 작동합니다</p>
        )}
        <div role="radiogroup" aria-label="렌더 품질" className="order-3 grid w-full grid-cols-3 gap-1 rounded-xl bg-white/10 p-1 sm:ml-auto sm:w-auto">
          {RENDER_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={p.id === presetId}
              onClick={() => p.id !== presetId && setPresetId(p.id)}
              className={`touch-target whitespace-nowrap rounded-lg px-2.5 py-1 text-center transition ${p.id === presetId ? 'bg-white text-slate-900 shadow' : 'text-white/80 hover:bg-white/10'}`}
            >
              <span className="block text-xs font-semibold sm:text-[13px]">{p.label}</span>
              <span className={`block text-[11px] tabular-nums ${p.id === presetId ? 'text-slate-500' : 'text-white/60'}`}>
                {p.spp} spp<span className="hidden min-[390px]:inline"> · {p.note}</span>
              </span>
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="닫기" className="order-2 ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-lg text-xl text-white/80 hover:bg-white/10 sm:order-4 sm:ml-0">
          ✕
        </button>
      </header>

      <div className="relative min-h-0 flex-1 px-0 sm:px-5" style={{ containerType: 'size' }}>
        {/* 그림 비율을 지키며 남는 자리에 꽉 차게 */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden bg-slate-900 sm:rounded-lg"
          style={{ width: `min(100cqw, ${(100 * aspect).toFixed(3)}cqh)`, aspectRatio: `${view.width} / ${view.height}` }}
        >
          {shown && before ? (
            <Compare before={before} after={shown} />
          ) : (
            <>
              {before && <CanvasView canvas={before} label="실시간 실내뷰" className={live ? '' : 'opacity-40 blur-[2px]'} />}
              {live && <CanvasView canvas={live} label="계산 중인 실사 렌더" />}
              {!live && !error && (
                <div className="absolute inset-0 grid place-items-center">
                  <span className="h-9 w-9 animate-spin rounded-full border-[3px] border-white/25 border-t-white" aria-hidden />
                </div>
              )}
            </>
          )}
        </div>
        {error && (
          <div className="absolute inset-0 grid place-items-center bg-slate-950/60 p-4">
            <RenderFallback reason={error} onPhoto={onPhoto} onRetry={() => (before ? setRound((r) => r + 1) : onClose())} onClose={onClose} />
          </div>
        )}
      </div>

      <footer className="shrink-0 px-safe pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <p role="status" className="text-sm font-semibold tabular-nums">
            {error ? '중단됨' : status}
          </p>
          <p className="text-xs tabular-nums text-white/70">
            경과 {clock(result?.elapsed ?? progress?.elapsed ?? 0)}
            {tracing && progress.left !== null && samples >= 3 && <> · 남은 시간 {about(progress.left)}</>}
            {(result || progress?.size) && (
              <>
                {' '}
                · {result ? result.raw.width : progress!.size!.width}×{result ? result.raw.height : progress!.size!.height}
              </>
            )}
          </p>
        </div>
        <div role="progressbar" aria-label="샘플 누적" aria-valuemin={0} aria-valuemax={preset.spp} aria-valuenow={samples} className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
          <div className={`h-full rounded-full transition-[width] duration-300 ${result ? 'bg-emerald-400' : 'bg-indigo-400'}`} style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={clean}
            onClick={toggleClean}
            className="touch-target inline-flex items-center gap-2 rounded-lg py-1.5 pr-2 text-sm font-medium text-white/90"
          >
            <span className={`relative h-5 w-9 rounded-full transition ${clean ? 'bg-indigo-500' : 'bg-white/25'}`}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${clean ? 'left-[18px]' : 'left-0.5'}`} />
            </span>
            노이즈 완화
          </button>
          {result ? (
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={() => setRound((r) => r + 1)} className={PLAIN}>
                다시 렌더
              </button>
              <button type="button" onClick={() => void save()} disabled={saving} className={PRIMARY}>
                {saving ? '저장 중...' : 'PNG 다운로드'}
              </button>
            </div>
          ) : (
            !error && (
              <div className="ml-auto flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStopping(true);
                    job.current?.stop();
                  }}
                  disabled={!tracing || samples < 1 || stopping}
                  className={PLAIN}
                >
                  중지
                </button>
                <button type="button" onClick={() => void save()} disabled={!tracing || samples < 1 || saving} className={PRIMARY}>
                  {saving ? '저장 중...' : '현재 상태로 저장'}
                </button>
              </div>
            )
          )}
        </div>
      </footer>
    </div>,
    document.body,
  );
}
