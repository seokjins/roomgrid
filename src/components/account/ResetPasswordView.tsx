import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLock } from '../../hooks/useLock';
import { isOnline, NETWORK_MESSAGE } from '../../lib/network';
import { MIN_PASSWORD } from '../../lib/password';
import { changePassword, openRecovery, type Recovery } from '../../lib/passwordRecovery';
import { Notice, PasswordInput, PRIMARY, Spinner } from './formParts';
import { MailPage, SECONDARY } from './MailPage';

/** 바뀌었다는 안내를 읽을 시간 (ms) */
const LEAVE_MS = 3000;

type Step = { state: 'checking' } | { state: 'done' } | Recovery;

function NewPasswordForm({ recovery, onStep }: { recovery: Extract<Recovery, { state: 'ready' }>; onStep: (step: Step) => void }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, lock] = useLock();
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < MIN_PASSWORD) return setError(`비밀번호는 ${MIN_PASSWORD}자 이상이어야 해요`);
    if (password !== again) return setError('비밀번호가 서로 달라요. 다시 확인해 주세요');
    if (!isOnline()) return setError(NETWORK_MESSAGE);
    setError(null);
    void lock(async () => {
      try {
        const result = await changePassword(recovery, password);
        if (result === null) onStep({ state: 'done' });
        else if (result === 'expired') onStep({ state: 'expired' });
        else {
          onStep(result.recovery);
          setError(result.message);
        }
      } catch (err) {
        console.error(err);
        setError('비밀번호를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요');
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2.5">
      {/* 비밀번호 관리 앱이 어느 계정의 것인지 알 수 있게 */}
      <input type="email" name="email" autoComplete="username" value={recovery.email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
      {recovery.email && <p className="break-all text-center text-sm text-slate-600">{recovery.email}</p>}
      <PasswordInput name="new-password" label="새 비밀번호" placeholder={`새 비밀번호 (${MIN_PASSWORD}자 이상)`} autoComplete="new-password" value={password} onChange={setPassword} />
      <PasswordInput name="new-password-again" label="새 비밀번호 확인" placeholder="새 비밀번호 확인" autoComplete="new-password" value={again} onChange={setAgain} />
      {error && (
        <div ref={alert}>
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      <button type="submit" disabled={busy} className={PRIMARY}>
        {busy && <Spinner />}
        {busy ? '변경하는 중...' : '비밀번호 변경하기'}
      </button>
    </form>
  );
}

/** 재설정 메일의 링크로 여는 새 비밀번호 화면 (/reset-password). 시작 화면과 같은 바탕과 카드 */
export function ResetPasswordView() {
  const [step, setStep] = useState<Step>({ state: 'checking' });
  useEffect(() => void openRecovery().then(setStep), []);
  useEffect(() => {
    if (step.state !== 'done') return;
    const timer = window.setTimeout(() => window.location.replace('/'), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [step]);

  return (
    <MailPage title="새 비밀번호 설정">
      {step.state === 'checking' && (
        <p role="status" className="flex min-h-32 items-center justify-center gap-2.5 text-sm font-medium text-slate-600">
          <Spinner />
          링크를 확인하는 중...
        </p>
      )}
      {step.state === 'ready' && <NewPasswordForm recovery={step} onStep={setStep} />}
      {step.state === 'done' && (
        <div className="flex flex-col gap-3">
          <Notice kind="info">비밀번호가 변경되었어요. 새 비밀번호로 로그인해 주세요.</Notice>
          <a href="/" className={PRIMARY}>
            로그인하러 가기
          </a>
        </div>
      )}
      {step.state === 'expired' && (
        <div className="flex flex-col gap-3">
          <Notice kind="error">링크가 만료되었어요. 비밀번호 찾기를 다시 시도해 주세요.</Notice>
          <a href="/" className={SECONDARY}>
            로그인 화면으로 돌아가기
          </a>
        </div>
      )}
      {step.state === 'offline' && (
        <div className="flex flex-col gap-3">
          <Notice kind="error">{NETWORK_MESSAGE}</Notice>
          <button type="button" onClick={() => window.location.reload()} className={PRIMARY}>
            다시 시도하기
          </button>
          <a href="/" className={SECONDARY}>
            로그인 화면으로 돌아가기
          </a>
        </div>
      )}
    </MailPage>
  );
}
