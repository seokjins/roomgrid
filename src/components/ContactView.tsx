import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CONTACT_EMAIL } from '../data/policies';
import { copyText } from '../lib/clipboard';
import { CATEGORIES, MAX_MESSAGE, MIN_MESSAGE, sendInquiry, type Category, type SendResult } from '../lib/inquiry';
import { isSupabaseConfigured } from '../lib/supabase';

const MAILTO = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('[RoomGrid 문의]')}`;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OFFLINE = `인터넷 연결 후 문의를 보낼 수 있습니다. (${CONTACT_EMAIL})`;
const PROBLEMS: Record<Exclude<SendResult, 'sent'>, string> = {
  offline: OFFLINE,
  full: `지금 문의가 많아 접수하지 못했어요. ${CONTACT_EMAIL} 로 보내 주세요`,
  failed: `문의를 보내지 못했어요. 잠시 후 다시 시도하거나 ${CONTACT_EMAIL} 로 보내 주세요`,
};
const BUTTON = 'flex min-h-11 items-center justify-center rounded-xl px-3 text-center text-sm font-semibold transition disabled:cursor-default disabled:opacity-60';
// 16px 보다 작으면 iPhone 이 화면을 확대함
const FIELD = 'w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const LABEL = 'block text-sm font-semibold text-slate-800';

interface Draft {
  category: Category | null;
  /** null 이면 아직 고치지 않은 것 (회원은 자기 이메일이 보임) */
  email: string | null;
  message: string;
}
const EMPTY: Draft = { category: null, email: null, message: '' };
/** 창을 실수로 닫아도 쓰던 글이 남도록 보관. 보내면 비움 */
let draft = EMPTY;

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

interface Props {
  /** 로그인한 회원의 이메일. 답변받을 이메일에 미리 채움 */
  memberEmail?: string;
  notify: (kind: 'success' | 'error', text: string) => void;
  /** 개인정보처리방침으로 가는 글자 (앱에서는 창, 페이지에서는 링크) */
  privacy: ReactNode;
  /** 접수 뒤 이어서 할 일 */
  after: ReactNode;
}

/** 문의하기. 앱 안의 창(ContactPanel)과 /contact 페이지(src/contact.tsx)가 함께 씀 */
export function ContactView({ memberEmail = '', notify, privacy, after }: Props) {
  const [form, setForm] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const sending = useRef(false);
  const done = useRef<HTMLDivElement>(null);
  const online = useOnline();
  const email = form.email ?? memberEmail;

  useEffect(() => {
    if (sent) done.current?.focus();
  }, [sent]);

  const change = (part: Partial<Draft>) => {
    draft = { ...form, ...part };
    setForm(draft);
    setError(null);
  };

  const copy = () =>
    void copyText(CONTACT_EMAIL).then(
      () => notify('success', '이메일이 복사되었습니다'),
      () => notify('error', '복사하지 못했어요. 주소를 길게 눌러 복사해 주세요'),
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    const address = email.trim();
    const message = form.message.trim();
    if (!form.category) return setError('문의 유형을 골라 주세요');
    if (address && !EMAIL.test(address)) return setError('답변받을 이메일 주소 형식을 확인해 주세요');
    if (message.length < MIN_MESSAGE) return setError(`문의 내용을 ${MIN_MESSAGE}자 이상 적어 주세요`);
    sending.current = true;
    setBusy(true);
    setError(null);
    const result = await sendInquiry(form.category, address, message);
    sending.current = false;
    setBusy(false);
    if (result !== 'sent') return setError(PROBLEMS[result]);
    draft = EMPTY;
    setForm(EMPTY);
    setSent(true);
  };

  if (sent) {
    return (
      <div ref={done} role="status" tabIndex={-1} className="flex flex-col items-center px-2 py-8 text-center outline-none">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-2xl font-bold text-emerald-700" aria-hidden="true">
          ✓
        </span>
        <p className="mt-4 break-keep text-base font-bold leading-relaxed text-slate-900 [text-wrap:balance]">문의가 접수되었습니다. 빠르게 확인 후 답변드릴게요!</p>
        <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
          {after}
          <button type="button" onClick={() => setSent(false)} className={`${BUTTON} text-indigo-700 hover:bg-indigo-50`}>
            다른 문의 보내기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-1">
      <section className="rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-200">
        <h3 className="text-sm font-semibold text-slate-800">개발자 문의 이메일</h3>
        <p className="mt-0.5 select-all break-all text-base font-semibold text-slate-900">{CONTACT_EMAIL}</p>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button type="button" onClick={copy} className={`${BUTTON} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100`}>
            이메일 복사
          </button>
          <a href={MAILTO} className={`${BUTTON} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100`}>
            메일 앱으로 보내기
          </a>
        </div>
      </section>

      {isSupabaseConfigured && (
        <form onSubmit={(e) => void submit(e)} noValidate className="mt-5 flex flex-col gap-4">
          <fieldset>
            <legend className={LABEL}>문의 유형</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={form.category === c}
                  onClick={() => change({ category: c })}
                  className={`min-h-11 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition ${
                    form.category === c ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </fieldset>
          <label className={LABEL}>
            답변받을 이메일 <span className="font-normal text-slate-500">(선택)</span>
            <input
              type="email"
              name="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              placeholder="답변이 필요하면 적어 주세요"
              value={email}
              onChange={(e) => change({ email: e.target.value })}
              className={`${FIELD} mt-2 min-h-12 font-normal`}
            />
          </label>
          <div>
            <div className="flex items-baseline justify-between">
              <label htmlFor="inquiry" className={LABEL}>
                문의 내용
              </label>
              <span id="inquiry-count" className="text-xs tabular-nums text-slate-500">
                {form.message.length.toLocaleString()} / {MAX_MESSAGE.toLocaleString()}자
              </span>
            </div>
            <textarea
              id="inquiry"
              rows={5}
              required
              aria-describedby="inquiry-count"
              maxLength={MAX_MESSAGE}
              placeholder={`${MIN_MESSAGE}자 이상 적어 주세요. 버그라면 어떤 화면에서 무엇을 눌렀는지 알려 주시면 빨리 고칠 수 있어요.`}
              value={form.message}
              onChange={(e) => change({ message: e.target.value })}
              className={`${FIELD} mt-2 block min-h-32 resize-y py-3 leading-relaxed`}
            />
          </div>
          {!online && (
            <p role="status" className="break-keep rounded-lg bg-amber-50 px-3 py-2 text-sm leading-snug text-amber-900">
              {OFFLINE}
            </p>
          )}
          {error && (online || error !== OFFLINE) && (
            <p role="alert" className="break-keep rounded-lg bg-red-50 px-3 py-2 text-sm leading-snug text-red-700">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={`${BUTTON} min-h-12 gap-2 bg-indigo-600 text-[15px] text-white hover:bg-indigo-700`}>
            {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70" aria-hidden="true" />}
            {busy ? '보내는 중...' : '문의 보내기'}
          </button>
          <p className="break-keep text-xs leading-relaxed text-slate-500">문의 내용과 적어 주신 이메일, 브라우저 종류를 답변과 오류 확인에만 써요. {privacy}</p>
        </form>
      )}
    </div>
  );
}
