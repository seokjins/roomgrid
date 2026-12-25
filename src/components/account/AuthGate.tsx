import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useLock } from '../../hooks/useLock';
import { APP_ICON } from '../../lib/appIcon';
import { acceptConsent, authMessage, declineConsent, MIN_PASSWORD, signInWithEmail, signInWithGoogle, signUpWithEmail, startAsGuest } from '../../lib/auth';
import { isNetworkError } from '../../lib/network';
import { requireOnline, showNetworkToast } from '../../lib/requireOnline';
import { useAuthStore } from '../../store/authStore';
import { lazyPanel } from '../layout/lazyPanel';
import { ConsentList, hasConsent, NO_CONSENT, type Consent } from './ConsentList';
import { BUTTON, EMAIL, INPUT, Notice, Spinner } from './formParts';
import { PolicyLink } from './PolicyLinks';
import { ResetRequest } from './ResetRequest';

const DeletePanel = lazyPanel(() => import('./AccountPanel').then((m) => m.DeletePanel));

/** 걷히는 시간 (ms). 아래 duration-200 과 같게 */
const FADE_MS = 200;

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

const CONSENT_NEEDED = '필수 약관에 모두 동의해 주세요.';
type Mode = 'login' | 'signup';
const MODES: { id: Mode; label: string }[] = [
  { id: 'login', label: '로그인' },
  { id: 'signup', label: '회원가입' },
];

/** 스토어 앱에서는 이메일로 새로 가입할 수 없음: 인증 메일 발송(SMTP)을 설정하기 전에는 가입을 마칠 수 없음 */
const CAN_SIGN_UP = !Capacitor.isNativePlatform();

/** 이메일 로그인·회원가입 */
function EmailForm({ busy, sending, run, address, onForgot }: { busy: boolean; sending: boolean; run: (job: () => Promise<void>) => void; address: string; onForgot: (email: string) => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState(address);
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [consent, setConsent] = useState(NO_CONSENT);
  const [error, setError] = useState<string | null>(null);
  /** 인증 메일을 보낸 주소 */
  const [mailed, setMailed] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => first.current?.focus({ preventScroll: true }), []);

  const pick = (next: Mode) => {
    setMode(next);
    setError(null);
    setMailed(null);
  };

  /** 키보드로 제출해 아래쪽이 안 보일 때도 안내가 보이게 */
  const fail = (message: string) => {
    setError(message);
    window.requestAnimationFrame(() => alert.current?.scrollIntoView({ block: 'nearest' }));
  };
  const agree = (next: Consent) => {
    setConsent(next);
    if (hasConsent(next) && error === CONSENT_NEEDED) setError(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || !requireOnline()) return;
    if (mode === 'signup' && !hasConsent(consent)) return fail(CONSENT_NEEDED);
    const address = email.trim();
    if (!EMAIL.test(address)) return fail('이메일 주소 형식을 확인해 주세요');
    if (password.length < MIN_PASSWORD) return fail(`비밀번호는 ${MIN_PASSWORD}자 이상이어야 해요`);
    setError(null);
    run(async () => {
      try {
        if (mode === 'login') await signInWithEmail(address, password);
        else if (!(await signUpWithEmail(address, password))) setMailed(address);
      } catch (err) {
        if (isNetworkError(err)) showNetworkToast();
        else fail(authMessage(err));
      }
    });
  };

  if (mailed) {
    return (
      <div role="status" className="rounded-xl bg-indigo-50 px-4 py-4 text-center">
        <p className="break-keep text-sm font-semibold text-indigo-950">이메일로 발송된 인증 링크를 확인해 주세요</p>
        <p className="mt-1 break-all text-sm text-indigo-900">{mailed}</p>
        <p className="mt-2 break-keep text-xs leading-relaxed text-slate-600">메일의 링크를 열고 [가입 완료하기]를 누르면 가입이 끝나고 로그인돼요. 메일이 안 보이면 스팸함도 확인해 주세요.</p>
        <button type="button" onClick={() => pick('login')} className="mt-2 min-h-11 px-3 text-sm font-semibold text-indigo-700">
          로그인으로 돌아가기
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2.5">
      {CAN_SIGN_UP && (
      <div role="tablist" aria-label="이메일" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            disabled={busy}
            onClick={() => pick(m.id)}
            className={`min-h-10 rounded-lg text-sm font-semibold transition ${mode === m.id ? 'bg-white text-slate-900 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-600'}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      )}
      <input ref={first} type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} aria-label="이메일" placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
      <div className="relative">
        <input
          type={visible ? 'text' : 'password'}
          name="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          aria-label="비밀번호"
          placeholder={`비밀번호 (${MIN_PASSWORD}자 이상)`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={`${INPUT} pr-16`}
        />
        <button type="button" aria-pressed={visible} aria-label="비밀번호 보기" onClick={() => setVisible((v) => !v)} className="absolute inset-y-0 right-0 min-w-14 px-3 text-xs font-semibold text-slate-600">
          {visible ? '숨기기' : '보기'}
        </button>
      </div>
      {mode === 'login' && (
        <button type="button" onClick={() => onForgot(email)} disabled={busy} className="-my-1.5 min-h-9 self-end px-1 text-xs font-semibold text-indigo-700 underline underline-offset-2 disabled:opacity-60">
          비밀번호를 잊으셨나요?
        </button>
      )}
      {mode === 'signup' && <ConsentList value={consent} onChange={agree} />}
      {error && (
        <div ref={alert}>
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      <button type="submit" disabled={busy} className={`${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`}>
        {sending && <Spinner />}
        {mode === 'login' ? (sending ? '로그인하는 중...' : '로그인') : sending ? '가입하는 중...' : '회원가입'}
      </button>
    </form>
  );
}

/** Google 로 처음 가입한 사람의 필수 동의. 마치기 전에는 회원으로 시작하지 않음 */
function ConsentStep({ email }: { email: string }) {
  const [consent, setConsent] = useState(NO_CONSENT);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, lock] = useLock();
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  const accept = () => {
    if (!hasConsent(consent)) return setError(CONSENT_NEEDED);
    if (!requireOnline()) return;
    setError(null);
    void lock(() =>
      acceptConsent().catch((e) => {
        console.error(e);
        setError('동의를 저장하지 못했어요. 인터넷 연결을 확인하고 잠시 후 다시 눌러 주세요');
      }),
    );
  };
  const decline = () => void lock(() => declineConsent().catch((e) => setError(authMessage(e))));

  return (
    <div className="mt-5 flex flex-col gap-2.5">
      <div className="break-keep text-center">
        <h3 className="text-base font-bold text-slate-900">약관에 동의하면 가입이 끝나요</h3>
        <p className="mt-0.5 break-all text-sm text-slate-600">{email}</p>
      </div>
      <ConsentList
        value={consent}
        onChange={(next) => {
          setConsent(next);
          if (hasConsent(next)) setError(null);
        }}
      />
      {error && (
        <div ref={alert}>
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      <button type="button" onClick={accept} disabled={busy} className={`${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`}>
        {busy && <Spinner />}
        {busy ? '잠시만 기다려 주세요...' : '동의하고 시작하기'}
      </button>
      <button type="button" onClick={decline} disabled={busy} className={`${BUTTON} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
        동의하지 않고 게스트로 시작하기
      </button>
      <p className="break-keep text-center text-xs leading-relaxed text-slate-500 [text-wrap:balance]">
        게스트로 시작하면 로그아웃돼요. Google로 만들어진 계정은 남아 있으니, 원하지 않으면 아래에서 지울 수 있어요.
      </p>
      <button type="button" aria-haspopup="dialog" disabled={busy} onClick={() => requireOnline() && setDeleting(true)} className="min-h-11 self-center px-3 text-sm font-semibold text-red-700 underline underline-offset-2 disabled:opacity-60">
        가입 취소하고 계정 삭제
      </button>
      {deleting && <DeletePanel email={email} onClose={() => setDeleting(false)} onDone={() => setDeleting(false)} />}
    </div>
  );
}

/**
 * 시작 화면: Google · 이메일 · 게스트. 로딩 화면과 같은 바탕이라 로딩이 끝나면 카드로 자연스럽게 이어짐.
 * 로그인한 사람과 공유 링크로 온 사람에게는 뜨지 않음 (lib/auth.ts 의 startAuth). 메뉴에서 열면 방 위에 떠서 닫을 수 있음
 */
function GateCard({ leaving }: { leaving: boolean }) {
  const gate = useAuthStore((s) => s.gate);
  const returning = useAuthStore((s) => s.returning);
  const problem = useAuthStore((s) => s.problem);
  // 동의를 마치고 걷히는 동안 로그인 버튼이 스치지 않게 마지막 모양을 유지
  const waiting = useAuthStore((s) => s.pending);
  const last = useRef(waiting);
  if (!leaving) last.current = waiting;
  const pending = last.current;
  const [emailOpen, setEmailOpen] = useState(false);
  /** 비밀번호 재설정 화면을 보는 중 */
  const [resetting, setResetting] = useState(false);
  /** 로그인 칸과 재설정 화면을 오갈 때 이어서 쓰는 이메일 */
  const [address, setAddress] = useState('');
  const [busy, lock] = useLock();
  const [leavingToGoogle, setLeavingToGoogle] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  // 걷히는 동안 gate 는 이미 'closed' 이므로 열렸을 때의 모양을 유지
  const [opened] = useState(gate === 'menu');
  const menu = opened && !pending;

  useEffect(() => {
    const opener = document.activeElement;
    const root = document.getElementById('root')!;
    root.inert = true;
    card.current?.focus({ preventScroll: true });
    return () => {
      root.inert = false;
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  const run = (job: () => Promise<void>) => {
    void lock(async () => {
      setError(null);
      useAuthStore.setState({ problem: null });
      await job();
    });
  };
  const google = () =>
    requireOnline() &&
    run(() => {
      setLeavingToGoogle(true);
      return signInWithGoogle().then(
        // 화면이 Google 로 넘어갈 때까지 버튼을 다시 누르지 않게
        () => new Promise<void>((resolve) => window.setTimeout(resolve, 5000)),
        (e) => (isNetworkError(e) ? showNetworkToast() : setError(authMessage(e))),
      ).finally(() => setLeavingToGoogle(false));
    });
  const close = () => useAuthStore.setState({ gate: 'closed', problem: null });
  const onKeyDown = (e: KeyboardEvent) => {
    // 뒤쪽 에디터 단축키가 함께 움직이지 않게
    e.stopPropagation();
    if (e.key === 'Escape' && menu) close();
  };
  // 뒤로 가기: 메뉴에서 연 창은 닫고, 앱을 켤 때의 시작 화면에서는 펼친 이메일 칸만 접음. 필수 동의 화면은 닫지 못함
  useBackLayer(!leaving && !pending && !returning && (menu || emailOpen), () => (menu ? close() : setEmailOpen(false)));
  const notice = error ?? problem;

  return createPortal(
    <div
      data-auth-gate={menu ? 'menu' : 'entry'}
      onKeyDown={onKeyDown}
      className={`fixed inset-0 z-50 transition-opacity duration-200 ${
        menu ? 'bg-black/40' : 'bg-[radial-gradient(60%_45%_at_50%_42%,#121d33_0%,#0e1626_100%)]'
      } ${leaving ? 'pointer-events-none opacity-0' : ''}`}
    >
      {/* 휴대폰: 보이는 화면 높이(dvh)에 맞춰 안에서 스크롤하고, 끝까지 내리면 카드 아래가 하단 내비게이션 바보다 위에 오게 여백을 넉넉히 둠 */}
      <div className="h-[100dvh] overflow-y-auto overscroll-contain md:h-full">
        <div className="flex min-h-full px-4 pb-[calc(4rem+env(safe-area-inset-bottom,0px))] pt-[max(1rem,env(safe-area-inset-top))] md:pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div ref={card} role="dialog" aria-modal="true" aria-label="RoomGrid 시작하기" tabIndex={-1} className="relative m-auto w-full max-w-[400px] animate-rise rounded-3xl bg-white px-5 pb-5 pt-7 shadow-2xl outline-none motion-reduce:animate-none sm:px-7">
            {menu && (
              <button type="button" onClick={close} aria-label="닫기" className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-lg text-lg text-slate-500 hover:bg-slate-100">
                ✕
              </button>
            )}
            <div className="flex flex-col items-center text-center">
              <img src={APP_ICON} width={64} height={64} alt="" draggable={false} className="h-16 w-16 rounded-2xl shadow-md ring-1 ring-black/5" />
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">RoomGrid</h2>
              <p className="mt-1 break-keep text-sm text-slate-600">내 방 가구 배치, 3D로 미리 확인하세요</p>
            </div>

            {returning ? (
              <p role="status" className="mt-7 flex min-h-32 items-center justify-center gap-2.5 text-sm font-medium text-slate-600">
                <Spinner />
                로그인하는 중...
              </p>
            ) : pending ? (
              <ConsentStep email={pending.email} />
            ) : resetting ? (
              <ResetRequest
                busy={busy}
                run={run}
                address={address}
                onBack={(email) => {
                  setAddress(email);
                  setResetting(false);
                }}
              />
            ) : (
              <div className="mt-6 flex flex-col gap-2.5">
                {notice && <Notice kind="error">{notice}</Notice>}
                <button type="button" onClick={google} disabled={busy} className={`${BUTTON} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
                  {leavingToGoogle ? <Spinner /> : <GoogleMark />}
                  {leavingToGoogle ? 'Google로 이동하는 중...' : 'Google 계정으로 계속하기'}
                </button>
                {emailOpen ? (
                  <EmailForm
                    busy={busy}
                    sending={busy && !leavingToGoogle}
                    run={run}
                    address={address}
                    onForgot={(email) => {
                      setAddress(email);
                      setResetting(true);
                    }}
                  />
                ) : (
                  <button type="button" onClick={() => setEmailOpen(true)} disabled={busy} className={`${BUTTON} border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100`}>
                    {CAN_SIGN_UP ? '이메일로 로그인 / 회원가입' : '이메일로 로그인'}
                  </button>
                )}
                <div className="my-0.5 flex items-center gap-3 text-xs text-slate-400" aria-hidden="true">
                  <span className="h-px flex-1 bg-slate-200" />
                  또는
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
                <button type="button" onClick={startAsGuest} className={`${BUTTON} border-2 border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100`}>
                  로그인 없이 게스트로 시작하기
                </button>
                <p className="break-keep text-center text-xs [text-wrap:balance] leading-relaxed text-slate-500">게스트의 방은 이 기기에만 저장돼요. 로그인하면 휴대폰과 PC에서 이어서 쓸 수 있어요.</p>
                <div className="text-center text-xs text-slate-500">
                  <p className="break-keep">계속하면 아래 문서에 동의하는 것으로 봅니다.</p>
                  <PolicyLink id="terms" className="min-h-9 px-2 font-medium text-slate-700 underline underline-offset-2">
                    이용약관
                  </PolicyLink>
                  <PolicyLink id="privacy" className="min-h-9 px-2 font-medium text-slate-700 underline underline-offset-2">
                    개인정보처리방침
                  </PolicyLink>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function AuthGate() {
  const open = useAuthStore((s) => s.gate !== 'closed');
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open) return;
    const timer = window.setTimeout(() => setShown(false), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);
  return shown ? <GateCard leaving={!open} /> : null;
}
