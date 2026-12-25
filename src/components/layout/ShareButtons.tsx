import { useState } from 'react';
import { requireOnline } from '../../lib/requireOnline';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useCloudStore } from '../../store/cloudStore';
import { lazyPanel } from './lazyPanel';

const QRSharePanel = lazyPanel(() => import('./QRSharePanel').then((m) => m.QRSharePanel));

const btn =
  'touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3';

/** 작은 QR 모양 아이콘 (인라인 SVG) */
function QrIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
      <path d="M1 1h6v6H1V1Zm1.5 1.5v3h3v-3h-3ZM9 1h6v6H9V1Zm1.5 1.5v3h3v-3h-3ZM1 9h6v6H1V9Zm1.5 1.5v3h3v-3h-3Z" fillRule="evenodd" />
      <path d="M9 9h2v2H9V9Zm4 0h2v2h-2V9Zm-2 2h2v2h-2v-2Zm-2 2h2v2H9v-2Zm4 0h2v2h-2v-2Z" />
    </svg>
  );
}

/** 상단 [공유 링크 복사]·[QR 공유]. 누를 때만 지금 배치를 클라우드에 올려 주소를 만듦 */
export function ShareButtons() {
  const sharing = useCloudStore((s) => s.status === 'sharing');
  const share = useCloudStore((s) => s.share);
  const copyShareLink = useCloudStore((s) => s.copyShareLink);
  // null: 닫힘, '': 주소를 만드는 중
  const [qr, setQr] = useState<string | null>(null);

  const openQr = async () => {
    if (!requireOnline()) return;
    setQr('');
    const url = await share();
    // 기다리는 동안 닫았으면 다시 열지 않음
    setQr((cur) => (cur === null ? null : url));
  };

  return (
    <>
      <button
        type="button"
        disabled={!isSupabaseConfigured || sharing}
        aria-busy={sharing}
        // 복사가 막힌 브라우저에서는 주소가 보이는 QR 창으로
        onClick={() => void copyShareLink().then((url) => url && setQr(url))}
        aria-label="공유 링크 복사"
        title="지금 배치의 공유 링크 복사"
        className={btn}
      >
        {sharing ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" aria-hidden="true" /> : '🔗'}
        <span className="hidden 2xl:inline">공유 링크 복사</span>
      </button>
      <button type="button" disabled={!isSupabaseConfigured} onClick={() => void openQr()} aria-haspopup="dialog" aria-label="QR 공유" title="QR 코드로 휴대폰에 공유" className={btn}>
        <QrIcon />
        <span className="hidden 2xl:inline">QR 공유</span>
      </button>
      {qr !== null && <QRSharePanel url={qr} onClose={() => setQr(null)} />}
    </>
  );
}
