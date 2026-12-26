import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** 임시 이미지를 두는 캐시 폴더. 저장할 때마다 비워 쌓이지 않게 함 */
const FOLDER = 'share';

/** 안드로이드 앱의 GallerySaverPlugin.java */
const GallerySaver = registerPlugin<{ save(options: { base64Data: string; fileName: string }): Promise<{ uri: string }> }>('GallerySaver');

/** 갤러리 저장을 쓸 수 있는 앱인지. 이 기능이 없던 예전 앱이면 false */
export const hasGallery = () => Capacitor.isPluginAvailable('GallerySaver');

/** 갤러리(Pictures/RoomGrid)에 PNG 로 저장. 저장이 끝난 것이 확인되어야 돌아오고, 못 하면 오류를 던짐 */
export async function saveToGallery(base64Data: string, fileName: string): Promise<void> {
  await GallerySaver.save({ base64Data, fileName });
}

/** 플러그인은 그림을 base64 글자로 받음 */
export function toBase64(canvas: HTMLCanvasElement): Promise<string> {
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
 * 앱: 그림(base64)을 캐시에 PNG 로 쓰고 안드로이드 공유/저장 창을 엶. 창이 닫힐 때까지 기다림.
 * 앱을 고른 뒤 실제로 저장했는지는 알 수 없음. 'closed' 는 안드로이드가 어떤 앱을 골랐는지 알려 주지 않은 경우
 */
export async function shareImage(data: string, filename: string): Promise<'sent' | 'canceled' | 'closed'> {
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
