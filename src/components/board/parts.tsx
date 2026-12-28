import type { ReactNode } from 'react';
import { NETWORK_MESSAGE } from '../../lib/network';
import type { Problem } from '../../lib/inquiry';

export type Notify = (kind: 'success' | 'error' | 'info', text: string) => void;

export const BUTTON = 'flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-center text-sm font-semibold transition disabled:cursor-default disabled:opacity-60';
export const PRIMARY = `${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`;
export const PLAIN = `${BUTTON} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;
// 16px 보다 작으면 iPhone 이 화면을 확대함
export const FIELD = 'w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
export const LABEL = 'block text-sm font-semibold text-slate-800';

export const PROBLEMS: Record<Problem, string> = {
  offline: NETWORK_MESSAGE,
  failed: '처리하지 못했어요. 잠시 후 다시 시도해 주세요',
  not_found: '삭제되었거나 없는 글이에요',
  password_required: `비밀번호를 4자리 이상 입력해 주세요`,
  wrong_password: '비밀번호가 맞지 않아요',
  locked: '비밀번호를 여러 번 틀려 잠시 잠겼어요. 나중에 다시 시도해 주세요',
  private: '보낸 사람과 운영자만 볼 수 있어요. 로그인하고 보낸 문의라면 같은 계정으로 로그인해 주세요',
  denied: '관리자 패스키가 맞지 않아 로그아웃했어요',
  invalid_input: '입력한 내용을 다시 확인해 주세요',
  too_many: '짧은 시간에 글을 여러 개 올렸어요. 10분쯤 뒤에 다시 올려 주세요',
  full: '오늘은 문의가 많아 더 받을 수 없어요. 내일 다시 올려 주세요',
};

export const Spinner = () => <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />;

export const ErrorNote = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="break-keep rounded-lg bg-red-50 px-3 py-2 text-sm leading-snug text-red-700">
    {children}
  </p>
);

const CHIP = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold';
/** replied 가 null 이면 답변이 달렸는지 아직 모름 */
export function Badges({ category, replied }: { category: string; replied: boolean | null }) {
  return (
    <>
      <span className={`${CHIP} bg-slate-100 text-slate-700`}>{category}</span>
      {replied !== null && <span className={`${CHIP} ${replied ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{replied ? '답변 완료' : '답변 대기'}</span>}
    </>
  );
}

const DAY = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' });
const TIME = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
export const day = (at: string) => DAY.format(new Date(at));
export const dayTime = (at: string) => TIME.format(new Date(at));

/** 고르는 칩 (목록 거르기, 문의 유형) */
export function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition ${
        on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
      }`}
    >
      {children}
    </button>
  );
}
