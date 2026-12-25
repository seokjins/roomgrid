import { useCallback, useRef, useState } from 'react';

/** 서버에 보내는 버튼을 끝날 때까지 잠금. 화면이 비활성으로 바뀌기 전에 한 번 더 눌러도(더블 클릭, Enter 연타) 두 번 보내지 않음 */
export function useLock() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (job: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await job();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return [busy, run] as const;
}
