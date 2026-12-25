import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** 임시 이미지를 두는 캐시 폴더. 저장할 때마다 비워 쌓이지 않게 함 */
const FOLDER = 'share';

/** Filesystem 은 base64 글자로 받음 */
function toBase64(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('PNG 변환 실패'));
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    }, 'image/png');
  });
}

/**
 * 안드로이드 앱: 그림을 캐시에 PNG 로 쓰고 안드로이드 공유/저장 창을 엶. 창이 닫힐 때까지 기다림.
 * 앱을 고른 뒤 실제로 저장했는지는 알 수 없음. 'closed' 는 안드로이드가 어떤 앱을 골랐는지 알려 주지 않은 경우
 */
export async function shareCanvas(canvas: HTMLCanvasElement, filename: string): Promise<'sent' | 'canceled' | 'closed'> {
  const data = await toBase64(canvas);
  await Filesystem.rmdir({ path: FOLDER, directory: Directory.Cache, recursive: true }).catch(() => {}); // 처음에는 폴더가 없음
  const { uri } = await Filesystem.writeFile({ path: `${FOLDER}/${filename}`, directory: Directory.Cache, data, recursive: true });
  try {
    const { activityType } = await Share.share({ files: [uri], dialogTitle: '이미지 저장 · 공유' });
    return activityType ? 'sent' : 'closed';
  } catch (e) {
    if (e instanceof Error && /cancell?ed/i.test(e.message)) return 'canceled';
    throw e;
  }
}
