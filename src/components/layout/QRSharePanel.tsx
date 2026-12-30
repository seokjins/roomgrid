import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { copyText } from '../../lib/clipboard';
import { useCloudStore } from '../../store/cloudStore';
import { FlagIcon, useReport } from '../report/ReportButton';
import { Panel } from './Panel';

/**
 * 공유 QR 코드. url 이 비어 있으면 주소를 만드는 중.
 * QR은 qrcode.react 로 브라우저 안에서 직접 그린다 (외부 QR 생성 API 미사용).
 */
export function QRSharePanel({ url, onClose }: { url: string; onClose: () => void }) {
  const showToast = useCloudStore((s) => s.showToast);
  const { openReport, reportPanel } = useReport();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    try {
      await copyText(url);
      setCopied(true);
    } catch {
      showToast('error', '복사에 실패했어요. 주소를 길게 눌러 직접 복사해 주세요');
    }
  };

  return (
    <Panel title="QR로 공유하기" onClose={onClose}>
      <p className="text-center text-xs text-slate-600">휴대폰 카메라로 찍으면 이 배치가 바로 열려요</p>

      {/* QR 본체: 흰 배경 + 넉넉한 여백(quiet zone)으로 인식률 확보 */}
      <div className="light mx-auto mt-3 grid aspect-square w-[min(256px,62vw,40dvh)] place-items-center rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        {url ? (
          <QRCodeSVG value={url} size={256} level="M" marginSize={4} bgColor="#ffffff" fgColor="#0f172a" title="RoomGrid 공유 QR 코드" style={{ width: '100%', height: 'auto', display: 'block' }} />
        ) : (
          <span role="status" className="flex flex-col items-center gap-3 text-xs text-slate-600">
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-600" aria-hidden="true" />
            공유 링크를 만드는 중...
          </span>
        )}
      </div>

      <p className="mt-3 min-h-[3.25rem] select-all break-all rounded-lg bg-slate-50 px-3 py-2 text-center font-mono text-[11px] leading-relaxed text-slate-600">{url}</p>
      {url.includes('//localhost') && (
        <p className="mt-2 rounded-lg bg-slate-100 px-3 py-2 text-[11px] text-slate-600">localhost 주소는 휴대폰에서 열 수 없어요. VITE_PUBLIC_APP_URL 에 배포 주소를 넣어 주세요.</p>
      )}

      <button
        type="button"
        disabled={!url}
        onClick={() => void copy()}
        className="mt-3 min-h-11 w-full rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {copied ? '✓ 복사됨' : '링크 복사'}
      </button>
      <button type="button" onClick={openReport} aria-haspopup="dialog" className="mx-auto mt-1 flex min-h-11 items-center gap-1 px-3 text-xs font-semibold text-slate-600 hover:text-slate-900">
        <FlagIcon className="h-3.5 w-3.5" />
        공유받은 방 신고하기
      </button>
      {reportPanel}
    </Panel>
  );
}
