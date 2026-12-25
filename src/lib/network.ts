/** 인터넷이 있어야 하는 기능을 연결 없이 눌렀을 때의 안내 (앱 전체에서 같은 글) */
export const NETWORK_MESSAGE = '인터넷 연결을 확인한 뒤 다시 시도해 주세요.';

export const isOnline = () => navigator.onLine;

/** 연결 문제로 생긴 오류인지. 연결된 것처럼 보여도 실제로는 나가지 못하는 경우(지하철 와이파이 등) 포함 */
export function isNetworkError(error: unknown): boolean {
  if (!isOnline()) return true;
  const e = (error ?? {}) as { name?: string; message?: string };
  return e.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(e.message ?? '');
}
