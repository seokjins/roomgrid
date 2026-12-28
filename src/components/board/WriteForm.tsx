import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { CATEGORIES, createInquiry, MAX_CONTENT, MAX_NAME, MAX_TITLE, MIN_CONTENT, MIN_PASSWORD, rememberSent, type Category } from '../../lib/inquiry';
import { isOnline } from '../../lib/network';
import { Choice, ErrorNote, FIELD, LABEL, PLAIN, PRIMARY, PROBLEMS, Spinner, type Notify } from './parts';

const OFFLINE = '인터넷 연결 후 문의를 등록할 수 있습니다.';

interface Draft {
  category: Category | null;
  name: string;
  title: string;
  content: string;
}
const EMPTY: Draft = { category: null, name: '', title: '', content: '' };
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
    const needsPassword = !isMember;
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
    const r = await createInquiry({ category, name: form.name, title: form.title, content: form.content, password: needsPassword ? password : null });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'offline') return notify('info', OFFLINE);
      // 로그인이 풀린 회원의 문의. 서버는 게스트로 보고 비밀번호를 요구함
      if (r.error === 'password_required' && isMember) return setError('로그인이 끝나 문의를 보내지 못했어요. 다시 로그인한 뒤 보내 주세요');
      return setError(PROBLEMS[r.error]);
    }
    // 회원의 문의는 계정으로 찾을 수 있으므로 게스트의 것만 기기에 남김
    if (needsPassword) rememberSent({ id: r.data, category, author_name: form.name.trim() || '익명', title: form.title.trim(), created_at: new Date().toISOString() });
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

      {isMember ? (
        <p className="break-keep rounded-lg bg-indigo-50 px-3 py-2 text-sm leading-snug text-indigo-900">나와 운영자만 볼 수 있고, 답변은 내 계정으로 언제든 확인할 수 있어요</p>
      ) : (
        <label className={`${LABEL} break-keep`}>
          답변 확인용 비밀번호
          <input
            type="password"
            name="post-password"
            autoComplete="new-password"
            required
            maxLength={24}
            placeholder={`${MIN_PASSWORD}자리 이상`}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(null);
            }}
            className={`${FIELD} mt-2 min-h-12 font-normal`}
          />
          <span className="mt-1.5 block text-xs font-normal leading-relaxed text-slate-600">나와 운영자만 볼 수 있어요. 답변은 이 기기의 문의 목록에서 비밀번호로 확인하고, 잊어버리면 다시 찾을 수 없어요. 다른 곳에서 쓰지 않는 비밀번호로 정해 주세요.</span>
        </label>
      )}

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
