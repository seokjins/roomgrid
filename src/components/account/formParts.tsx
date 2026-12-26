import { useState } from 'react';

/** 시작 화면(AuthGate)과 새 비밀번호 화면(ResetPasswordView)이 함께 쓰는 모양 */
export const BUTTON = 'flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl px-4 text-[15px] font-semibold transition disabled:cursor-default disabled:opacity-60';
export const PRIMARY = `${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`;
// 16px 보다 작으면 iPhone 이 화면을 확대함
export const INPUT = 'min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const Spinner = () => <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70" aria-hidden="true" />;

export function Notice({ kind, children }: { kind: 'error' | 'info'; children: string }) {
  return (
    <p role={kind === 'error' ? 'alert' : 'status'} className={`break-keep rounded-lg px-3 py-2 text-sm leading-snug ${kind === 'error' ? 'bg-red-50 text-red-700' : 'bg-indigo-50 text-indigo-900'}`}>
      {children}
    </p>
  );
}

interface PasswordInputProps {
  name: string;
  label: string;
  placeholder: string;
  autoComplete: 'current-password' | 'new-password';
  value: string;
  onChange: (value: string) => void;
}

/** 비밀번호 칸과 [보기] 토글 */
export function PasswordInput({ name, label, placeholder, autoComplete, value, onChange }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input type={visible ? 'text' : 'password'} name={name} autoComplete={autoComplete} aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} pr-16`} />
      <button type="button" aria-pressed={visible} aria-label={`${label} 보기`} onClick={() => setVisible((v) => !v)} className="absolute inset-y-0 right-0 min-w-14 px-3 text-xs font-semibold text-slate-600">
        {visible ? '숨기기' : '보기'}
      </button>
    </div>
  );
}
