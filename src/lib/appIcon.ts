/** 앱 아이콘 (public/, 홈 화면 앱과 같은 그림). 상단 로고와 4컷 시트가 함께 씀. 가장 크게 그려도 96px 이라 192px 파일로 충분히 선명함 */
export const APP_ICON = '/pwa-192x192.png';

/** 이 안에 받지 못하면 아이콘 없이 진행 (ms) */
const TIMEOUT_MS = 4000;

/** 캔버스에 그릴 앱 아이콘. 다 받은 뒤에 돌려주고, 받지 못하면 null */
export async function loadAppIcon(): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = APP_ICON;
  try {
    await Promise.race([img.decode(), new Promise((_, reject) => setTimeout(() => reject(new Error('시간 초과')), TIMEOUT_MS))]);
    return img;
  } catch {
    return null;
  }
}
