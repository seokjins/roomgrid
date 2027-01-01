import { Capacitor } from '@capacitor/core';
import { useCloudStore } from '../store/cloudStore';
import { useSavePreviewStore } from '../store/savePreviewStore';
import { inAppBrowser, isIOS } from './browserKind';

const PNG = 'image/png';
/** 내려받기용 임시 주소를 두는 시간 (ms). 휴대폰은 파일을 늦게 읽기도 해서, 누르자마자 없애면 내려받기가 실패함 */
const KEEP_URL = 60_000;

/** 저장하는 중. 4컷·도면·사진·렌더 버튼이 서로 달라도 한 번에 하나만 */
let saving = false;

/** 파일 이름에는 어느 기기에서나 통하는 글자만 남기고 .png 로 끝나게 함 */
export function pngName(name: string): string {
  const stem = name
    .replace(/\.png$/i, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${stem || 'RoomGrid'}.png`;
}

const toPng = (source: HTMLCanvasElement | Blob) =>
  new Promise<Blob>((resolve, reject) => {
    if (source instanceof Blob) return source.type === PNG ? resolve(source) : reject(new Error('PNG 그림이 아닙니다'));
    source.toBlob((blob) => (blob?.size ? resolve(blob) : reject(new Error('PNG 변환 실패'))), PNG);
  });

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/**
 * 그림을 PNG 로 저장하는 단 하나의 길. 만들지 못하면 이유를 던짐.
 *  - 안드로이드 앱: 갤러리에 바로 저장
 *  - 카카오톡 같은 앱 안의 브라우저, iPhone: 공유/저장 창 → 안 되면 꾹 눌러 저장하는 창.
 *    앱 안의 브라우저에서 내려받기를 시키면 "지원하지 않는 파일 형식입니다" 오류가 나므로 절대 시키지 않음
 *  - 그 밖의 브라우저: 내려받기
 */
export async function saveExportedImage(source: HTMLCanvasElement | Blob, filename: string): Promise<void> {
  if (saving) return;
  saving = true;
  try {
    const blob = await toPng(source);
    const name = pngName(filename);
    if (Capacitor.isNativePlatform()) await saveInApp(blob, name);
    else if (inAppBrowser() || isIOS()) await shareOrPreview(new File([blob], name, { type: PNG }));
    else {
      download(blob, name);
      // 브라우저는 다 내려받았는지 알려 주지 않으므로 시작했다고만 안내
      useCloudStore.getState().showToast('success', 'PNG 내려받기를 시작했어요. 다운로드 폴더를 확인해 주세요.', 4000);
    }
  } finally {
    saving = false;
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), KEEP_URL);
}

/** 이 브라우저가 그림 파일을 공유/저장 창으로 넘길 수 있는지 */
export function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

/** 공유/저장 창을 엶. 사람이 닫은 것은 실패가 아님. 열지 못했으면 false */
export async function shareFile(file: File): Promise<boolean> {
  try {
    await navigator.share({ files: [file], title: 'RoomGrid 이미지 저장' });
    return true;
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return true;
    console.warn('share failed', e);
    return false;
  }
}

async function shareOrPreview(file: File) {
  const preview = async () => useSavePreviewStore.getState().open({ file, src: await toDataUrl(file) });
  if (!canShareFile(file)) return preview();
  // 4컷처럼 만드는 데 오래 걸린 그림은 버튼을 누른 지 오래라 브라우저가 창을 막음 → 미리보기에서 다시 누르게 함.
  // 창이 닫혀도 알려 주지 않는 브라우저가 있어, 저장 버튼이 계속 기다리지 않게 여기서 붙잡지 않음
  void shareFile(file)
    .then((opened) => (opened ? undefined : preview()))
    .catch((e) => {
      console.error(e);
      useCloudStore.getState().showToast('error', '이미지를 저장하지 못했어요. 다시 시도해 주세요.');
    });
}

async function saveInApp(blob: Blob, filename: string) {
  const { showToast } = useCloudStore.getState();
  const native = await import('./nativeShare');
  // 플러그인은 그림을 base64 글자로 받음
  const data = (await toDataUrl(blob)).split(',')[1];

  const share = async () => {
    const result = await native.shareImage(data, filename);
    if (result === 'sent') showToast('success', '선택한 앱으로 이미지를 보냈어요');
    else if (result === 'canceled') showToast('info', '이미지 공유를 취소했어요');
    else showToast('info', '공유 창을 닫았어요');
  };

  if (native.hasGallery()) {
    try {
      await native.saveToGallery(data, filename);
      const run = () =>
        void share().catch((e) => {
          console.error(e);
          showToast('error', '공유 창을 열지 못했어요. 이미지는 갤러리에 저장되어 있어요.');
        });
      showToast('success', '갤러리에 저장되었어요', 6000, { label: '공유', run });
      return;
    } catch (e) {
      console.error(e);
      const denied = (e as { code?: string }).code === 'PERMISSION_DENIED';
      showToast('info', denied ? '저장 권한이 없어 공유 창으로 열게요.' : '갤러리에 저장하지 못해 공유 창으로 열게요.', 4000);
    }
  }
  // 갤러리 저장이 없는 예전 앱이거나 저장하지 못했을 때만
  await share();
}
