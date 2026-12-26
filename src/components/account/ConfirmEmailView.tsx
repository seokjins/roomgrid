import { useState } from 'react';
import { useLock } from '../../hooks/useLock';
import { confirmEmail, hasConfirmToken } from '../../lib/emailConfirm';
import { isOnline, NETWORK_MESSAGE } from '../../lib/network';
import { Notice, PRIMARY, Spinner } from './formParts';
import { MailPage, SECONDARY } from './MailPage';

/** 가입 인증 메일의 링크로 여는 화면 (/confirm-email). 버튼을 눌러야 인증됨 */
export function ConfirmEmailView() {
  const [state, setState] = useState<'ready' | 'done' | 'expired'>(() => (hasConfirmToken() ? 'ready' : 'expired'));
  const [error, setError] = useState<string | null>(null);
  const [busy, lock] = useLock();

  const confirm = () => {
    if (!isOnline()) return setError(NETWORK_MESSAGE);
    setError(null);
    void lock(async () => {
      try {
        const result = await confirmEmail();
        if (result === 'expired') setState('expired');
        else if ('message' in result) setError(result.message);
        else {
          setState('done');
          window.location.replace(result.next);
        }
      } catch (e) {
        console.error(e);
        setError('가입을 마치지 못했어요. 잠시 후 다시 시도해 주세요');
      }
    });
  };

  return (
    <MailPage title="이메일 인증">
      {state === 'expired' ? (
        <div className="flex flex-col gap-3">
          <Notice kind="error">이미 인증되었거나 만료된 링크예요. 로그인해 보시고, 안 되면 다시 가입해 주세요.</Notice>
          <a href="/" className={SECONDARY}>
            로그인하러 가기
          </a>
        </div>
      ) : state === 'done' ? (
        <p role="status" className="flex min-h-24 items-center justify-center gap-2.5 text-sm font-medium text-slate-600">
          <Spinner />
          가입이 끝났어요. RoomGrid를 여는 중...
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="break-keep text-center text-sm leading-relaxed text-slate-600">아래 버튼을 누르면 가입이 끝나고 바로 로그인돼요.</p>
          {error && <Notice kind="error">{error}</Notice>}
          <button type="button" onClick={confirm} disabled={busy} className={PRIMARY}>
            {busy && <Spinner />}
            {busy ? '확인하는 중...' : '가입 완료하기'}
          </button>
        </div>
      )}
    </MailPage>
  );
}
