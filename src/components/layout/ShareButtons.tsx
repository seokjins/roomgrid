import { useState } from 'react';
import { requireOnline } from '../../lib/requireOnline';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import { useSheetStore } from '../../store/sheetStore';
import { FLAG, useReport } from '../report/ReportButton';
import { GHOST } from './ghost';
import { lazyPanel } from './lazyPanel';
import { Panel } from './Panel';
import { SheetRow } from './SheetRow';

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

function LinkIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.7 9.3a2.7 2.7 0 0 0 4 .2l2.1-2.1a2.7 2.7 0 0 0-3.8-3.8l-1.1 1" />
      <path d="M9.3 6.7a2.7 2.7 0 0 0-4-.2L3.2 8.6A2.7 2.7 0 0 0 7 12.4l1.1-1" />
    </svg>
  );
}

/** 링크 복사와 QR 공유. 누를 때만 지금 배치를 클라우드에 올려 주소를 만듦 */
function useShare() {
  const sharing = useCloudStore((s) => s.status === 'sharing');
  const share = useCloudStore((s) => s.share);
  const copyShareLink = useCloudStore((s) => s.copyShareLink);
  // null: 닫힘, '': 주소를 만드는 중
  const [qr, setQr] = useState<string | null>(null);

  return {
    sharing,
    // 복사가 막힌 브라우저에서는 주소가 보이는 QR 창으로
    copyLink: () => void copyShareLink().then((url) => url && setQr(url)),
    openQr: async () => {
      if (!requireOnline()) return;
      setQr('');
      const url = await share();
      // 기다리는 동안 닫았으면 다시 열지 않음
      setQr((cur) => (cur === null ? null : url));
    },
    panel: qr !== null && <QRSharePanel url={qr} onClose={() => setQr(null)} />,
  };
}

const Spinner = ({ className }: { className: string }) => <span className={`${className} animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600`} aria-hidden="true" />;

/** 태블릿·PC 상단 [공유 링크 복사]·[QR 공유] */
export function ShareButtons() {
  const { sharing, copyLink, openQr, panel } = useShare();
  return (
    <>
      <button type="button" disabled={!isSupabaseConfigured || sharing} aria-busy={sharing} onClick={copyLink} aria-label="공유 링크 복사" title="지금 배치의 공유 링크 복사" className={btn}>
        {sharing ? <Spinner className="h-3.5 w-3.5" /> : <LinkIcon />}
        <span className="hidden 2xl:inline">공유 링크 복사</span>
      </button>
      <button type="button" disabled={!isSupabaseConfigured || sharing} aria-busy={sharing} onClick={() => void openQr()} aria-haspopup="dialog" aria-label="QR 공유" title="QR 코드로 휴대폰에 공유" className={btn}>
        {sharing ? <Spinner className="h-3.5 w-3.5" /> : <QrIcon />}
        <span className="hidden 2xl:inline">QR 공유</span>
      </button>
      {panel}
    </>
  );
}

/** 휴대폰 상단 [공유 · 저장]: 링크, QR, 4컷 이미지를 한곳에서 고름 */
export function ShareMenuButton() {
  const { sharing, copyLink, openQr, panel } = useShare();
  const drawing = useSheetStore((s) => s.busy);
  const exportSheet = useSheetStore((s) => s.exportSheet);
  const [open, setOpen] = useState(false);
  const visiting = useLayoutStore((s) => s.visiting);
  const { openReport, reportPanel } = useReport();
  const busy = sharing || drawing;
  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={busy}
        aria-busy={busy}
        aria-haspopup="dialog"
        aria-label={drawing ? '4개 시점 생성 중' : '공유 · 저장'}
        title="링크 복사 · QR 공유 · 4컷 이미지 저장"
        className={GHOST}
      >
        {busy ? (
          <Spinner className="h-5 w-5" />
        ) : (
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 12.2V2.8M6.6 5.9 10 2.6l3.4 3.3" />
            <path d="M6 9H5a1.6 1.6 0 0 0-1.6 1.6v5A1.6 1.6 0 0 0 5 17.2h10a1.6 1.6 0 0 0 1.6-1.6v-5A1.6 1.6 0 0 0 15 9h-1" />
          </svg>
        )}
      </button>
      {open && (
        <Panel title="공유 · 저장" onClose={() => setOpen(false)}>
          <div className="-mx-2">
            <SheetRow
              title="링크 복사"
              note="이 배치를 바로 열 수 있는 주소를 복사해요"
              disabled={!isSupabaseConfigured}
              onClick={pick(copyLink)}
              icon={
                <>
                  <path d="M8.4 11.6a3.3 3.3 0 0 0 4.9.3l2.6-2.6a3.3 3.3 0 0 0-4.7-4.7L9.8 6" />
                  <path d="M11.6 8.4a3.3 3.3 0 0 0-4.9-.3l-2.6 2.6a3.3 3.3 0 0 0 4.7 4.7l1.4-1.4" />
                </>
              }
            />
            <SheetRow
              title="QR 공유"
              note="다른 휴대폰의 카메라로 찍으면 바로 열려요"
              disabled={!isSupabaseConfigured}
              onClick={pick(() => void openQr())}
              icon={
                <>
                  <rect x="3" y="3" width="5.4" height="5.4" rx="1" />
                  <rect x="11.6" y="3" width="5.4" height="5.4" rx="1" />
                  <rect x="3" y="11.6" width="5.4" height="5.4" rx="1" />
                  <path d="M11.8 11.8h2.2v2.2M17 11.8v.1M17 14.5V17h-2.6M11.8 17v-.1" />
                </>
              }
            />
            <SheetRow
              title="4컷 이미지 저장"
              note="평면도와 3D 세 장면을 사진 한 장으로 저장해요"
              onClick={pick(() => void exportSheet())}
              icon={
                <>
                  <rect x="3" y="3" width="14" height="14" rx="2" />
                  <path d="M10 3v14M3 10h14" />
                </>
              }
            />
            <SheetRow
              title="신고하기"
              note={visiting ? '지금 보고 있는 공유된 방에 문제가 있으면 알려 주세요' : '공유받은 방에 문제가 있으면 알려 주세요'}
              disabled={!isSupabaseConfigured}
              onClick={pick(openReport)}
              icon={FLAG}
            />
          </div>
        </Panel>
      )}
      {panel}
      {reportPanel}
    </>
  );
}
