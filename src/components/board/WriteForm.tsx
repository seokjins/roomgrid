import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { CATEGORIES, createInquiry, MAX_CONTENT, MAX_NAME, MAX_TITLE, MIN_CONTENT, MIN_PASSWORD, type Category } from '../../lib/inquiry';
import { isOnline } from '../../lib/network';
import { Choice, ErrorNote, FIELD, LABEL, PLAIN, PRIMARY, PROBLEMS, Spinner, type Notify } from './parts';

const OFFLINE = '인터넷 연결 후 문의를 등록할 수 있습니다.';

interface Draft {
  category: Category | null;
  name: string;
  title: string;
  content: string;
  secret: boolean;
}
const EMPTY: Draft = { category: null, name: '', title: '', content: '', secret: false };
/** 창을 실수로 닫아도 쓰던 글이 남도록 보관 (비밀번호는 제외). 올리면 비움 */
let draft = EMPTY;
/** 올리는 중인 글. 올리는 동안 화면을 나갔다 돌아와도 같은 글을 두 번 올리지 않게 화면 밖에 둠 */
let sending: Promise<void> | null = null;

interface Props {
  isMember: boolean;
  notify: Notify;
  privacy: ReactNode;
  onCancel: () => void;
  onDone: () => void;
}

const count = (n: number, max: number) => `${n.toLocaleString()} / ${max.toLocaleString()}자`;

export function WriteForm({ isMember, notify, privacy, onCancel, onDone }: Props) {
  const [form, setForm] = useState(draft);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(sending !== null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    void sending?.then(() => {
      if (!here) return;
      setForm(draft);
      setBusy(false);
    });
    return () => void (here = false);
  }, []);

  const change = (part: Partial<Draft>) => {
    draft = { ...form, ...part };
    setForm(draft);
    setError(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (!isOnline()) return notify('info', OFFLINE);
    const needsPassword = form.secret && !isMember;
    const { category } = form;
    if (!category) return setError('문의 유형을 골라 주세요');
    if (!form.title.trim()) return setError('제목을 적어 주세요');
    if (form.content.trim().length < MIN_CONTENT) return setError(`내용을 ${MIN_CONTENT}자 이상 적어 주세요`);
    if (needsPassword && password.length < MIN_PASSWORD) return setError(PROBLEMS.password_required);
    setBusy(true);
    setError(null);
    sending = post(category, needsPassword).finally(() => (sending = null));
  };

  const post = async (category: Category, needsPassword: boolean) => {
    const r = await createInquiry({ category, name: form.name, title: form.title, content: form.content, secret: form.secret, password: needsPassword ? password : null });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'offline') return notify('info', OFFLINE);
      // 로그인이 풀린 회원의 비밀글. 서버는 게스트로 보고 비밀번호를 요구함
      if (r.error === 'password_required' && isMember) return setError('로그인이 끝나 비밀글을 올리지 못했어요. 다시 로그인한 뒤 올려 주세요');
      return setError(PROBLEMS[r.error]);
    }
    draft = EMPTY;
    notify('success', '문의가 등록되었습니다');
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <fieldset>
        <legend className={LABEL}>문의 유형</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <Choice key={c} on={form.category === c} onClick={() => change({ category: c })}>
              {c}
            </Choice>
          ))}
        </div>
      </fieldset>

      <label className={LABEL}>
        닉네임 <span className="font-normal text-slate-500">(선택)</span>
        <input name="nickname" autoComplete="off" maxLength={MAX_NAME} placeholder="비워 두면 익명" value={form.name} onChange={(e) => change({ name: e.target.value })} className={`${FIELD} mt-2 min-h-12 font-normal`} />
      </label>

      <label className={LABEL}>
        제목
        <input name="title" autoComplete="off" required maxLength={MAX_TITLE} placeholder="제목을 적어 주세요" value={form.title} onChange={(e) => change({ title: e.target.value })} className={`${FIELD} mt-2 min-h-12 font-normal`} />
      </label>

      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="inquiry" className={LABEL}>
            내용
          </label>
          <span id="inquiry-count" className="text-xs tabular-nums text-slate-500">
            {count(form.content.length, MAX_CONTENT)}
          </span>
        </div>
        <textarea
          id="inquiry"
          rows={5}
          required
          aria-describedby="inquiry-count"
          maxLength={MAX_CONTENT}
          placeholder={`${MIN_CONTENT}자 이상 적어 주세요. 버그라면 어떤 화면에서 무엇을 눌렀는지 알려 주시면 빨리 고칠 수 있어요.`}
          value={form.content}
          onChange={(e) => change({ content: e.target.value })}
          className={`${FIELD} mt-2 block min-h-32 resize-y py-3 leading-relaxed`}
        />
      </div>

      <div>
        <p className={LABEL} id="who-can-read">
          공개 범위
        </p>
        <div role="radiogroup" aria-labelledby="who-can-read" className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          {(
            [
              [false, '🌐 공개글', '누구나 열람'],
              [true, '🔒 비밀글', '작성자·관리자만 열람'],
            ] as const
          ).map(([secret, name, note]) => (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={form.secret === secret}
              onClick={() => change({ secret })}
              className={`flex min-h-[52px] flex-col items-center justify-center rounded-lg px-1 ${
                form.secret === secret ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="text-sm font-semibold">{name}</span>
              <span className="text-xs">{note}</span>
            </button>
          ))}
        </div>
        {!form.secret ? (
          <p className="mt-2 break-keep text-xs leading-relaxed text-slate-600">이름, 연락처, 주소 같은 개인정보는 적지 말아 주세요.</p>
        ) : isMember ? (
          <p className="mt-2 break-keep rounded-lg bg-indigo-50 px-3 py-2 text-sm leading-snug text-indigo-900">내 계정으로 언제든 다시 확인할 수 있어요</p>
        ) : (
          <label className="mt-3 block break-keep text-sm leading-snug text-slate-700">
            답변 확인 시 필요한 비밀번호를 입력해 주세요
            <input
              type="password"
              name="post-password"
              autoComplete="new-password"
              maxLength={24}
              placeholder={`${MIN_PASSWORD}자리 이상`}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              className={`${FIELD} mt-2 min-h-12`}
            />
            <span className="mt-1.5 block text-xs text-slate-600">잊어버리면 다시 찾을 수 없어요. 다른 곳에서 쓰지 않는 비밀번호로 정해 주세요.</span>
          </label>
        )}
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={onCancel} className={PLAIN}>
          취소
        </button>
        <button type="submit" disabled={busy} className={`${PRIMARY} flex-1`}>
          {busy && <Spinner />}
          {busy ? '등록하는 중...' : '문의 등록'}
        </button>
      </div>
      <p className="break-keep text-xs leading-relaxed text-slate-500">적어 주신 내용과 브라우저 종류를 답변과 오류 확인에만 써요. {privacy}</p>
    </form>
  );
}
