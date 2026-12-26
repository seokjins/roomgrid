/** 자동 보관 목록의 이름. 회원은 뒤에 ':회원 id' 가 붙음 */
export const KEPT_KEY = 'roomgrid:kept';

/** 가장 오래된 자동 보관 하나를 지움. 지울 것이 없으면 false */
function dropOldestKept(): boolean {
  let oldest: { key: string; list: { savedAt?: string }[]; at: string } | null = null;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (key !== KEPT_KEY && !key.startsWith(`${KEPT_KEY}:`)) continue;
    try {
      const list = JSON.parse(localStorage.getItem(key)!) as { savedAt?: string }[];
      // 최신순이므로 맨 뒤가 가장 오래됨
      const at = String(list[list.length - 1]?.savedAt ?? '');
      if (list.length && (!oldest || at < oldest.at)) oldest = { key, list, at };
    } catch {
      /* 읽을 수 없는 것은 건드리지 않음 */
    }
  }
  if (!oldest) return false;
  if (oldest.list.length > 1) localStorage.setItem(oldest.key, JSON.stringify(oldest.list.slice(0, -1)));
  else localStorage.removeItem(oldest.key);
  return true;
}

/** 이 기기에 저장. 자리가 없으면 자동 보관을 오래된 것부터 지우고 다시 함 (직접 저장한 방은 지우지 않음). 저장하지 못하면 false */
export function store(key: string, value: string): boolean {
  for (;;) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      try {
        if (!dropOldestKept()) return false;
      } catch {
        return false;
      }
    }
  }
}
