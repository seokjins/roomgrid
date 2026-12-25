import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLock } from '../../hooks/useLock';
import { verifyPasskey } from '../../lib/inquiry';
import { isOnline, NETWORK_MESSAGE } from '../../lib/network';
import { Panel } from '../layout/Panel';
import { ErrorNote, FIELD, LABEL, PRIMARY, PROBLEMS, Spinner, type Notify } from './parts';

/** 관리자 패스키 입력 창. 맞는지는 서버만 알고, 여기에는 참/거짓만 돌아옴 */
export function AdminLogin({ notify, onClose, onPass }: { notify: Notify; onClose: () => void; onPass: (passkey: string) => void }) {
  const [passkey, setPasskey] = useState('');
  const [busy, lock] = useLock();
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // 창이 자기에게 포커스를 준 뒤에
  useEffect(() => {
    const timer = window.setTimeout(() => input.current?.focus());
    return () => window.clearTimeout(timer);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || !passkey) return;
    if (!isOnline()) return notify('info', NETWORK_MESSAGE);
    void lock(async () => {
      setError(null);
      const r = await verifyPasskey(passkey);
      if (!r.ok) return setError(PROBLEMS[r.error]);
      if (!r.data) return setError('패스키가 맞지 않아요. 10번 틀리면 15분 동안 잠겨요');
      onPass(passkey);
    });
  };

  return (
    <Panel title="관리자 로그인" onClose={onClose}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3 pb-1">
        <label className={LABEL}>
          관리자 패스키
          <input
            ref={input}
            type="password"
            name="admin-passkey"
            autoComplete="off"
            maxLength={72}
            value={passkey}
            onChange={(e) => {
              setPasskey(e.target.value);
              setError(null);
            }}
            className={`${FIELD} mt-2 min-h-12 font-normal`}
          />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button type="submit" disabled={busy || !passkey} className={PRIMARY}>
          {busy && <Spinner />}
          {busy ? '확인하는 중...' : '확인'}
        </button>
      </form>
    </Panel>
  );
}
