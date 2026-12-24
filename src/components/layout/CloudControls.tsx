import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { extractLayoutId } from '../../lib/snapshot';
import { QRShareModal } from './QRShareModal';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import type { OptionName } from '../../types/layout';

type PanelKind = 'save' | 'load' | null;
const OPTIONS: OptionName[] = ['A', 'B', 'C'];

const btn =
  'touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1.5 sm:px-3 text-xs font-medium shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50';

/** 작은 QR 모양 아이콘 (인라인 SVG) */
function QrIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
      <path d="M1 1h6v6H1V1Zm1.5 1.5v3h3v-3h-3ZM9 1h6v6H9V1Zm1.5 1.5v3h3v-3h-3ZM1 9h6v6H1V9Zm1.5 1.5v3h3v-3h-3Z" fillRule="evenodd" />
      <path d="M9 9h2v2H9V9Zm4 0h2v2h-2V9Zm-2 2h2v2h-2v-2Zm-2 2h2v2H9v-2Zm4 0h2v2h-2v-2Z" />
    </svg>
  );
}

function formatDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function Popover({ children }: { children: ReactNode }) {
  return (
    <div className="absolute right-0 top-full z-30 mt-2 [--touch:44px] w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
      {children}
    </div>
  );
}

/** 저장 상태 표시: Saved to Cloud / 변경 사항 있음 / 저장 중 */
function SaveStatus() {
  const cloudId = useLayoutStore((s) => s.cloudId);
  const dirty = useLayoutStore((s) => s.dirty);
  const status = useCloudStore((s) => s.status);

  if (status === 'saving' || status === 'loading') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
        {status === 'saving' ? '저장 중…' : '불러오는 중…'}
      </span>
    );
  }
  if (cloudId && !dirty) {
    return (
      <span
        title="Saved to Cloud"
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200"
      >
        ✓<span className="hidden min-[1800px]:inline">Saved to Cloud</span>
      </span>
    );
  }
  if (cloudId && dirty) {
    return (
      <span title="저장 안 된 변경 사항" className="whitespace-nowrap text-xs text-amber-600">
        ●<span className="hidden min-[1800px]:inline"> 저장 안 된 변경 사항</span>
      </span>
    );
  }
  return null;
}

export function CloudControls() {
  const [panel, setPanel] = useState<PanelKind>(null);
  const [idInput, setIdInput] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const closeQr = useCallback(() => setQrOpen(false), []);
  const rootRef = useRef<HTMLDivElement>(null);

  const title = useLayoutStore((s) => s.title);
  const optionName = useLayoutStore((s) => s.optionName);
  const setTitle = useLayoutStore((s) => s.setTitle);
  const setOptionName = useLayoutStore((s) => s.setOptionName);
  const cloudId = useLayoutStore((s) => s.cloudId);

  const status = useCloudStore((s) => s.status);
  const history = useCloudStore((s) => s.history);
  const save = useCloudStore((s) => s.save);
  const load = useCloudStore((s) => s.load);
  const copyShareLink = useCloudStore((s) => s.copyShareLink);
  const showToast = useCloudStore((s) => s.showToast);

  const busy = status === 'saving' || status === 'loading';
  const disabled = !isSupabaseConfigured || busy;

  // 바깥 클릭 / Esc 로 패널 닫기
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setPanel(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPanel(null);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [panel]);

  const toggle = (p: PanelKind) => setPanel((cur) => (cur === p ? null : p));

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (await save()) setPanel(null);
  };

  const handleLoad = async (id: string) => {
    if (await load(id)) {
      setPanel(null);
      setIdInput('');
    }
  };

  const handleLoadInput = (e: FormEvent) => {
    e.preventDefault();
    const id = extractLayoutId(idInput);
    if (!id) return showToast('error', '올바른 레이아웃 ID 또는 공유 링크가 아닙니다');
    void handleLoad(id);
  };

  return (
    <div ref={rootRef} className="relative flex items-center gap-1 lg:gap-2">
      <SaveStatus />

      {!isSupabaseConfigured && (
        <span className="text-xs text-amber-600" title=".env.local 에 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 를 설정하세요">
          클라우드 미설정
        </span>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => toggle('save')}
        aria-label="클라우드 저장"
        className={`${btn} border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700`}
      >
        ☁<span className="hidden xl:inline">클라우드 저장</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => toggle('load')}
        aria-label="불러오기"
        className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}
      >
        <span className="xl:hidden">📂</span>
        <span className="hidden xl:inline">불러오기 ▾</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => void copyShareLink()}
        aria-label="공유 링크 복사"
        title={cloudId ? '현재 레이아웃 공유 링크 복사' : '저장 후 공유 링크를 복사합니다'}
        className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}
      >
        🔗<span className="hidden 2xl:inline">공유 링크 복사</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setPanel(null);
          setQrOpen(true);
        }}
        aria-label="QR 공유"
        title="QR 코드로 휴대폰에 공유"
        className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}
      >
        <QrIcon />
        <span className="hidden 2xl:inline">QR 공유</span>
      </button>

      {qrOpen && <QRShareModal onClose={closeQr} />}

      {panel === 'save' && (
        <Popover>
          <form onSubmit={handleSave} className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-slate-800">클라우드에 저장</h3>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">레이아웃 이름</span>
              <input
                autoFocus
                value={title}
                maxLength={80}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">배치안</span>
              <div className="flex gap-1.5">
                {OPTIONS.map((o) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setOptionName(o)}
                    className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-semibold ${
                      optionName === o
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Option {o}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              disabled={busy || !title.trim()}
              className={`${btn} justify-center border-indigo-600 bg-indigo-600 py-2 text-white hover:bg-indigo-700`}
            >
              {status === 'saving' ? '저장 중…' : '저장하기'}
            </button>
            <p className="text-[11px] leading-relaxed text-slate-400">
              저장할 때마다 새 버전이 만들어지고, 이전 공유 링크의 내용은 바뀌지 않습니다.
            </p>
          </form>
        </Popover>
      )}

      {panel === 'load' && (
        <Popover>
          <h3 className="mb-2 text-sm font-semibold text-slate-800">불러오기</h3>
          <form onSubmit={handleLoadInput} className="mb-3 flex gap-1.5">
            <input
              value={idInput}
              onChange={(e) => setIdInput(e.target.value)}
              placeholder="공유 링크 또는 레이아웃 ID"
              className="min-w-0 flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
            <button type="submit" disabled={busy || !idInput.trim()} className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
              열기
            </button>
          </form>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">이 브라우저에서 저장한 레이아웃</p>
          {history.length === 0 ? (
            <p className="rounded-md bg-slate-50 px-3 py-4 text-center text-xs text-slate-400">아직 저장한 레이아웃이 없습니다</p>
          ) : (
            <ul className="max-h-64 overflow-y-auto">
              {history.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLoad(h.id)}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left hover:bg-slate-50 ${
                      h.id === cloudId ? 'bg-indigo-50/60' : ''
                    }`}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-indigo-100 text-[11px] font-bold text-indigo-700">
                      {h.option_name}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-700">{h.title}</span>
                      <span className="block text-[11px] text-slate-400">
                        {formatDate(h.created_at)} · {h.id.slice(0, 8)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Popover>
      )}
    </div>
  );
}
