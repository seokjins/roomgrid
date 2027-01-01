import { useState, type CSSProperties } from 'react';
import { inAppBrowser } from '../../lib/browserKind';
import { openInDefaultBrowser } from '../../lib/externalBrowser';
import { canShareFile, shareFile } from '../../lib/saveImage';
import { useCloudStore } from '../../store/cloudStore';
import { useSavePreviewStore, type SavePreview } from '../../store/savePreviewStore';
import { Panel } from './Panel';

/** 꾹 눌렀을 때 브라우저의 이미지 저장 메뉴가 뜨도록, 다른 곳에서 막아 둔 것이 있어도 풀어 둠 */
const HOLDABLE: CSSProperties & { WebkitTouchCallout: string } = {
  WebkitTouchCallout: 'default',
  WebkitUserSelect: 'auto',
  userSelect: 'auto',
  pointerEvents: 'auto',
  touchAction: 'auto',
};

const plain = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50';
const strong = 'min-h-11 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60';

/** 만든 그림을 자동으로 저장할 수 없는 브라우저에서 여는 창 (lib/saveImage.ts) */
export function SaveImagePreview() {
  const preview = useSavePreviewStore((s) => s.preview);
  return preview && <Preview key={preview.src.length + preview.file.name} {...preview} />;
}

function Preview({ file, src }: SavePreview) {
  const close = useSavePreviewStore((s) => s.close);
  const [leaving, setLeaving] = useState(false);
  const inApp = inAppBrowser() !== null;
  const sharable = canShareFile(file);

  const share = async () => {
    if (!(await shareFile(file))) useCloudStore.getState().showToast('info', '저장 창을 열지 못했어요. 이미지를 꾹 눌러 저장해 주세요.', 4000);
  };
  const leave = async () => {
    setLeaving(true);
    try {
      await openInDefaultBrowser();
    } finally {
      setLeaving(false);
    }
  };

  return (
    <Panel title="이미지 저장" wide onClose={close}>
      <img src={src} alt="저장할 이미지" style={HOLDABLE} className="mx-auto block max-h-[56dvh] max-w-full rounded-lg border border-slate-200 bg-white" />
      <p className="mt-3 break-keep text-sm leading-relaxed text-slate-700">
        {inApp
          ? '카카오톡 등 인앱 브라우저에서는 자동 저장이 제한돼요. 위 이미지를 꾹 눌러 저장하거나 기본 브라우저에서 열어 저장해 주세요.'
          : '위 이미지를 꾹 눌러 사진에 저장하거나, 아래 버튼을 눌러 저장해 주세요.'}
      </p>
      {inApp && <p className="mt-1 break-keep text-xs leading-relaxed text-slate-500">기본 브라우저로 열면 지금 방의 공유 링크를 만들어 같은 방을 보여 드려요. 거기서 저장을 한 번 더 눌러 주세요.</p>}
      <div className="mt-3 flex flex-wrap gap-2 [&>button]:flex-1">
        {sharable && (
          <button type="button" onClick={() => void share()} className={`${strong} basis-full`}>
            저장 · 공유 창 열기
          </button>
        )}
        {inApp && (
          <button type="button" disabled={leaving} aria-busy={leaving} onClick={() => void leave()} className={`whitespace-nowrap ${sharable ? plain : strong}`}>
            {leaving ? '여는 중...' : '기본 브라우저로 열기'}
          </button>
        )}
        <button type="button" onClick={close} className={plain}>
          닫기
        </button>
      </div>
    </Panel>
  );
}
