/** 인터넷이 있어야 하는 기능을 연결 없이 눌렀을 때의 안내 (앱 전체에서 같은 글) */
export const NETWORK_MESSAGE = '인터넷 연결을 확인한 뒤 다시 시도해 주세요.';

export const isOnline = () => navigator.onLine;

/** 연결 문제로 생긴 오류인지. 연결된 것처럼 보여도 실제로는 나가지 못하는 경우(지하철 와이파이 등) 포함 */
export function isNetworkError(error: unknown): boolean {
  if (!isOnline()) return true;
  const e = (error ?? {}) as { name?: string; message?: string };
  return e.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(e.message ?? '');
}

/** 이보다 오래 답이 없으면 연결 문제로 봄 (ms) */
const REQUEST_TIMEOUT = 15_000;

/** 답이 끝내 오지 않는 요청을 멈추는 fetch. 이름이 AbortError 여야 postgrest 가 스스로 여러 번 다시 보내지 않고, 글에 network 가 있어 isNetworkError 로 걸러짐 */
export const timedFetch: typeof fetch = async (input, init) => {
  const abort = new AbortController();
  const outer = init?.signal;
  const cancel = () => abort.abort(outer?.reason);
  if (outer?.aborted) cancel();
  else outer?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => abort.abort(new DOMException('network timeout', 'AbortError')), REQUEST_TIMEOUT);
  try {
    const res = await fetch(input, { ...init, signal: abort.signal });
    // 머리말만 오고 내용이 멈추는 경우까지 시간 안에 끝나게 다 받은 뒤 넘김
    const body = await res.arrayBuffer();
    const empty = res.status === 204 || res.status === 205 || res.status === 304;
    return new Response(empty ? null : body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', cancel);
  }
};
