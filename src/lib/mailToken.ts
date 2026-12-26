/**
 * 메일 링크(?token_hash=…&type=…)의 일회용 토큰. 학교·회사 메일의 보안 검사는 링크를 미리 열어 보므로,
 * 페이지를 여는 것만으로는 쓰지 않고 사람이 버튼을 누를 때 씀.
 * 읽자마자 주소에서 지우고, 새로고침해도 이어지게 이 탭에만 보관함
 */
export function takeMailToken(type: 'recovery' | 'email', key: string): string | null {
  const query = new URLSearchParams(window.location.search);
  if (!query.has('token_hash')) return read(key);
  const token = query.get('token_hash') ?? '';
  const valid = query.get('type') === type && /^[\w-]{20,200}$/.test(token);
  window.history.replaceState(null, '', window.location.pathname);
  dropMailToken(key);
  if (!valid) return null;
  try {
    sessionStorage.setItem(key, token);
  } catch {
    /* 보관하지 못하면 새로고침할 때 메일의 링크를 다시 누르면 됨 */
  }
  return token;
}

function read(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function dropMailToken(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* 저장소를 쓸 수 없으면 남은 것도 없음 */
  }
}

/** 토큰이 틀렸거나 이미 쓰인 것인지. 요청이 너무 많거나 서버가 잠시 멈춘 것은 다시 해 볼 수 있음 */
export const isTokenDead = (error: { status?: number }) => error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 429;
