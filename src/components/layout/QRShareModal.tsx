import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { copyText } from '../../lib/clipboard';
import { isLocalHost, shareUrl } from '../../lib/snapshot';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';

/**
 * 공유 QR 코드 모달.
 * QR은 qrcode.react 로 브라우저 안에서 직접 그린다 (외부 QR 생성 API 미사용).
 */
export function QRShareModal({ onClose }: { onClose: () => void }) {
  const cloudId = useLayoutStore((s) => s.cloudId);
  const dirty = useLayoutStore((s) => s.dirty);
  const title = useLayoutStore((s) => s.title);
  const optionName = useLayoutStore((s) => s.optionName);
  const status = useCloudStore((s) => s.status);
  const save = useCloudStore((s) => s.save);
  const showToast = useCloudStore((s) => s.showToast);

  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const url = shareUrl(cloudId);
  const unreachable = isLocalHost() && url.includes('localhost');

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // 열릴 때 한 번만: 닫기 버튼에 포커스, Esc 로 닫기, 배경 스크롤 잠금
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return;
      // 모달 뒤 에디터 단축키(R·Delete 등)가 동작하지 않도록 차단
      e.stopPropagation();
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const handleCopy = async () => {
    try {
      await copyText(url);
      setCopied(true);
      showToast('success', '링크가 복사되었습니다');
    } catch {
      showToast('error', '복사에 실패했어요. 주소를 직접 선택해 복사해 주세요');
    }
  };

  const saving = status === 'saving';
  const needsSave = isSupabaseConfigured && (!cloudId || dirty);

  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-share-title"
        className="max-h-[calc(100vh-2rem)] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="text-center">
          <h2 id="qr-share-title" className="text-base font-bold text-slate-900">
            QR로 공유하기
          </h2>
          <p className="mt-1 text-xs text-slate-500">휴대폰 카메라로 찍으면 이 배치가 바로 열려요</p>
          {cloudId && (
            <span className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <span className="grid h-4 w-4 shrink-0 place-items-center rounded bg-indigo-600 text-[10px] text-white">
                {optionName}
              </span>
              <span className="truncate">{title}</span>
            </span>
          )}
        </div>

        {/* QR 본체: 흰 배경 + 넉넉한 여백(quiet zone)으로 인식률 확보 */}
        <div className="mx-auto mt-5 w-[min(272px,68vw)] rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <QRCodeSVG
            value={url}
            size={256}
            level="M"
            marginSize={4}
            bgColor="#ffffff"
            fgColor="#0f172a"
            title="RoomGrid 공유 QR 코드"
            style={{ width: '100%', height: 'auto', display: 'block' }}
          />
        </div>

        <p className="mt-4 select-all break-all rounded-lg bg-slate-50 px-3 py-2 text-center font-mono text-[11px] leading-relaxed text-slate-600">
          {url}
        </p>

        {needsSave && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
            <p>
              {cloudId
                ? '저장 안 된 변경 사항은 QR에 포함되지 않아요.'
                : '아직 저장된 레이아웃이 없어 기본 페이지 주소를 담았어요.'}
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="mt-2 w-full rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {saving ? '저장 중…' : cloudId ? '지금 저장하고 QR 갱신' : '저장하고 이 배치의 QR 만들기'}
            </button>
          </div>
        )}

        {unreachable && (
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-[11px] text-slate-500">
            localhost 주소는 휴대폰에서 열 수 없어요. 배포 주소에서 열거나 .env.local 에 VITE_PUBLIC_SITE_URL 을 설정하세요.
          </p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            {copied ? '✓ 복사됨' : '🔗 링크 복사'}
          </button>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            닫기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
