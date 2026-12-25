import { useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { lazyPanel } from '../layout/lazyPanel';

export const AccountPanel = lazyPanel(() => import('./AccountPanel').then((m) => m.AccountPanel));

/** 상단 맨 오른쪽 [계정/앱 정보]. 로그인하면 이메일 첫 글자 */
export function AccountButton() {
  const email = useAuthStore((s) => s.member?.email);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={email === undefined ? '로그인 및 앱 정보' : '내 계정 및 앱 정보'}
        title={email === undefined ? '로그인 · 앱 정보' : `${email} · 앱 정보`}
        className={`touch-target grid shrink-0 place-items-center ${
          email === undefined ? 'rounded-md border border-slate-200 bg-white px-2 py-1.5 text-slate-700 shadow-sm transition hover:bg-slate-50' : ''
        }`}
      >
        {email === undefined ? (
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" />
            <path d="M8 7.5v3.4M8 5v.1" />
          </svg>
        ) : (
          <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-600 text-sm font-bold uppercase text-white">{email[0] ?? '?'}</span>
        )}
      </button>
      {open && <AccountPanel onClose={() => setOpen(false)} />}
    </>
  );
}
