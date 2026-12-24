const BUTTON = 'touch-target inline-flex items-center justify-center whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition';

interface Props {
  reason?: string;
  /** 일반 실내 사진으로 대신 저장 */
  onPhoto: () => void;
  onRetry?: () => void;
  onClose: () => void;
}

/** 실사 렌더를 쓸 수 없을 때의 안내: 앱은 그대로 두고 일반 실내 사진으로 대신함 */
export function RenderFallback({ reason, onPhoto, onRetry, onClose }: Props) {
  return (
    <div role="alert" className="mx-auto max-w-sm rounded-2xl bg-white p-5 text-center shadow-2xl">
      <p className="text-base font-bold text-slate-900">실사 렌더를 이어 갈 수 없어요</p>
      <p className="mt-1.5 break-keep text-sm leading-relaxed text-slate-600">
        배치는 그대로 남아 있어요. 지금 보는 화면은 일반 실내 사진으로 바로 저장할 수 있어요.
      </p>
      {reason && <p className="mt-2 break-keep rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">{reason}</p>}
      <div className="mt-4 flex flex-col gap-2">
        <button type="button" onClick={onPhoto} className={`${BUTTON} bg-indigo-600 text-white hover:bg-indigo-500`}>
          실내 사진 PNG 저장
        </button>
        <div className="flex gap-2">
          {onRetry && (
            <button type="button" onClick={onRetry} className={`${BUTTON} flex-1 border border-slate-200 text-slate-700 hover:bg-slate-50`}>
              다시 시도
            </button>
          )}
          <button type="button" onClick={onClose} className={`${BUTTON} flex-1 border border-slate-200 text-slate-700 hover:bg-slate-50`}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
