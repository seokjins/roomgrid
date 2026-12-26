import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { resetMessage, sendPasswordReset } from '../../lib/auth';
import { isNetworkError } from '../../lib/network';
import { requireOnline, showNetworkToast } from '../../lib/requireOnline';
import { EMAIL, INPUT, Notice, PRIMARY, Spinner } from './formParts';

interface Props {
  busy: boolean;
  run: (job: () => Promise<void>) => void;
  /** 처음에 채워 둘 이메일 */
  address: string;
  onBack: (email: string) => void;
}

/** 비밀번호 재설정 메일 요청. 로그인 칸 대신 같은 카드 안에 나옴 */
export function ResetRequest({ busy, run, address: initial, onBack }: Props) {
  const [email, setEmail] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus({ preventScroll: true }), []);
  const back = () => onBack(email);
  // 물리 뒤로 가기: 로그인 칸으로
  useBackLayer(true, back);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || !requireOnline()) return;
    const address = email.trim();
    if (!EMAIL.test(address)) return setError('이메일 주소 형식을 확인해 주세요');
    setError(null);
    run(async () => {
      try {
        await sendPasswordReset(address);
        setSentTo(address);
      } catch (err) {
        if (isNetworkError(err)) showNetworkToast();
        else setError(resetMessage(err));
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="mt-6 flex flex-col gap-2.5">
      <h3 className="text-center text-base font-bold text-slate-900">비밀번호 재설정</h3>
      {sentTo ? (
        <div role="status" className="rounded-xl bg-indigo-50 px-4 py-4 text-center">
          <p className="break-keep text-sm font-semibold leading-relaxed text-indigo-950">재설정 메일을 보냈어요. 메일함(스팸함 포함)의 링크를 눌러 새 비밀번호를 설정해 주세요.</p>
          <p className="mt-1 break-all text-sm text-indigo-900">{sentTo}</p>
        </div>
      ) : (
        <>
          <p className="break-keep text-sm leading-relaxed text-slate-600">가입하신 이메일을 입력하면 비밀번호 재설정 링크를 보내드려요. Google 계정으로 가입하셨다면 &apos;Google 계정으로 계속하기&apos;를 이용해 주세요.</p>
          <input ref={first} type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} aria-label="이메일" placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
          {error && <Notice kind="error">{error}</Notice>}
          <button type="submit" disabled={busy} className={PRIMARY}>
            {busy && <Spinner />}
            {busy ? '보내는 중...' : '재설정 메일 보내기'}
          </button>
        </>
      )}
      <button type="button" onClick={back} disabled={busy} className="min-h-11 self-center px-3 text-sm font-semibold text-indigo-700 disabled:opacity-60">
        로그인으로 돌아가기
      </button>
    </form>
  );
}
