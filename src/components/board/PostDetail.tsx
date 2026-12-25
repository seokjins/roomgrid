import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useLock } from '../../hooks/useLock';
import { deleteInquiry, MAX_REPLY, readInquiry, replyInquiry, type InquiryPost, type InquiryRow, type Problem } from '../../lib/inquiry';
import { isOnline, NETWORK_MESSAGE } from '../../lib/network';
import { Badges, dayTime, ErrorNote, FIELD, LABEL, PLAIN, PRIMARY, PROBLEMS, Spinner, type Notify } from './parts';

interface Props {
  row: InquiryRow;
  passkey: string | null;
  notify: Notify;
  /** 답변·삭제 뒤 목록을 새로 받게 */
  onChanged: () => void;
  onBack: () => void;
  /** 패스키가 더는 맞지 않을 때 */
  onDenied: () => void;
}

export function PostDetail({ row, passkey, notify, onChanged, onBack, onDenied }: Props) {
  // 공개글은 목록에 본문이 함께 오므로 바로 보여 줌
  const [post, setPost] = useState<InquiryPost | null>(() => (row.content !== null && !passkey ? { ...row, content: row.content, reply_email: null } : null));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [password, setPassword] = useState('');
  const [busy, lock] = useLock();
  const opened = post !== null;

  const read = useCallback(
    (secret: string | null) =>
      lock(async () => {
        const r = await readInquiry(row.id, secret, passkey);
        if (r.ok) {
          setPost(r.data.post);
          setProblem(null);
        } else setProblem(r.error);
      }),
    [row.id, passkey, lock],
  );

  useEffect(() => {
    if (!opened) void read(null);
  }, [opened, read]);

  if (!post) {
    const asks = problem === 'password_required' || problem === 'wrong_password' || problem === 'locked';
    const unlock = (e: FormEvent) => {
      e.preventDefault();
      if (busy) return;
      if (!isOnline()) return notify('info', NETWORK_MESSAGE);
      if (!password) return;
      void read(password);
    };
    if (asks) {
      return (
        <form onSubmit={unlock} noValidate className="mx-auto flex max-w-sm flex-col gap-3 py-6 text-center">
          <p className="text-3xl" aria-hidden="true">
            🔒
          </p>
          <label className="break-keep text-base font-semibold text-slate-900">
            비밀글이에요. 글을 쓸 때 정한 비밀번호를 입력해 주세요
            <input type="password" name="post-password" autoComplete="off" autoFocus maxLength={24} placeholder="비밀번호" value={password} onChange={(e) => setPassword(e.target.value)} className={`${FIELD} mt-3 min-h-12 text-center font-normal`} />
          </label>
          {problem !== 'password_required' && <ErrorNote>{PROBLEMS[problem]}</ErrorNote>}
          <button type="submit" disabled={busy || !password} className={PRIMARY}>
            {busy && <Spinner />}
            확인
          </button>
        </form>
      );
    }
    return (
      <div className="flex min-h-40 flex-col items-center justify-center gap-4 px-2 text-center text-sm text-slate-700">
        {problem && !busy ? (
          <>
            <p role="alert" className="max-w-xs break-keep leading-relaxed">
              {problem === 'private' && '🔒 '}
              {PROBLEMS[problem]}
            </p>
            {(problem === 'offline' || problem === 'failed') && (
              <button type="button" onClick={() => void read(null)} className={PLAIN}>
                다시 시도
              </button>
            )}
          </>
        ) : (
          <p role="status" className="flex items-center gap-2">
            <Spinner />
            글을 불러오는 중...
          </p>
        )}
      </div>
    );
  }

  return (
    <article>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badges category={post.category} replied={post.replied_at !== null} />
        {post.is_secret && <span className="text-xs font-semibold text-slate-600">🔒 비밀글</span>}
        {post.is_mine && <span className="text-xs font-semibold text-indigo-700">내 글</span>}
      </div>
      <h3 className="mt-2.5 text-lg font-bold leading-snug text-slate-900 [overflow-wrap:anywhere]">{post.title}</h3>
      <p className="mt-1 text-xs text-slate-600">
        {post.author_name} · {dayTime(post.created_at)}
      </p>
      <p className="mt-4 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800 [overflow-wrap:anywhere]">{post.content}</p>
      {post.reply_email && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 [overflow-wrap:anywhere]">답변받을 이메일: {post.reply_email}</p>}

      {post.admin_reply !== null ? (
        <section className="mt-5 rounded-xl bg-indigo-50 p-4">
          <h4 className="text-sm font-bold text-indigo-800">RoomGrid 답변</h4>
          <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800 [overflow-wrap:anywhere]">{post.admin_reply}</p>
          {post.replied_at && <p className="mt-2 text-xs text-slate-600">{dayTime(post.replied_at)}</p>}
        </section>
      ) : (
        <p className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">아직 답변이 없어요. 확인하고 이곳에 답변드릴게요.</p>
      )}

      {passkey && post.as_admin && (
        <AdminTools
          post={post}
          passkey={passkey}
          notify={notify}
          onDenied={onDenied}
          onReplied={(admin_reply, replied_at) => {
            setPost({ ...post, admin_reply, replied_at });
            onChanged();
          }}
          onDeleted={() => {
            onChanged();
            onBack();
          }}
        />
      )}
    </article>
  );
}

interface AdminProps {
  post: InquiryPost;
  passkey: string;
  notify: Notify;
  onDenied: () => void;
  onReplied: (reply: string, at: string) => void;
  onDeleted: () => void;
}

/** 관리자 모드에서만: 답변 작성·수정, 글 삭제. 서버가 부를 때마다 패스키를 다시 확인함 */
function AdminTools({ post, passkey, notify, onDenied, onReplied, onDeleted }: AdminProps) {
  const [reply, setReply] = useState(post.admin_reply ?? '');
  const [busy, setBusy] = useState<'reply' | 'delete' | null>(null);
  const [asking, setAsking] = useState(false);
  const running = useRef(false);

  /** 관리자 요청 하나를 보내고, 실패하면 알려 줌 */
  const run = async <T,>(what: 'reply' | 'delete', job: () => Promise<{ ok: true; data: T } | { ok: false; error: Problem }>): Promise<T | null> => {
    if (running.current) return null;
    if (!isOnline()) {
      notify('info', NETWORK_MESSAGE);
      return null;
    }
    running.current = true;
    setBusy(what);
    const r = await job();
    running.current = false;
    setBusy(null);
    if (r.ok) return r.data;
    if (r.error === 'denied') onDenied();
    else notify(r.error === 'offline' ? 'info' : 'error', PROBLEMS[r.error]);
    return null;
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const text = reply.trim();
    if (!text) return notify('error', '답변 내용을 적어 주세요');
    const done = await run('reply', () => replyInquiry(post.id, text, passkey));
    if (!done) return;
    onReplied(text, done.replied_at);
    notify('success', '답변을 등록했어요');
  };
  const remove = async () => {
    if ((await run('delete', () => deleteInquiry(post.id, passkey))) === null) return;
    notify('success', '글을 삭제했어요');
    onDeleted();
  };

  return (
    <section aria-label="관리자 도구" className="mt-5 border-t border-slate-200 pt-4">
      <form onSubmit={(e) => void save(e)}>
        <label className={LABEL}>
          {post.admin_reply === null ? '관리자 답변 작성' : '관리자 답변 수정'}
          <textarea name="reply" rows={4} maxLength={MAX_REPLY} value={reply} placeholder="답변을 적어 주세요" onChange={(e) => setReply(e.target.value)} className={`${FIELD} mt-2 block min-h-28 resize-y py-3 font-normal leading-relaxed`} />
        </label>
        <button type="submit" disabled={busy !== null} className={`${PRIMARY} mt-2 w-full`}>
          {busy === 'reply' && <Spinner />}
          {busy === 'reply' ? '등록하는 중...' : '답변 등록'}
        </button>
      </form>
      {asking ? (
        <div role="group" aria-label="글 삭제 확인" className="mt-3 rounded-xl bg-red-50 p-3">
          <p className="text-sm font-semibold text-red-800">이 글과 답변을 삭제할까요? 되돌릴 수 없어요.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy !== null} onClick={() => setAsking(false)} className={PLAIN}>
              취소
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void remove()} className={`${PLAIN} !border-red-600 !bg-red-600 !text-white hover:!bg-red-700`}>
              {busy === 'delete' && <Spinner />}
              {busy === 'delete' ? '삭제하는 중...' : '영구 삭제'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={busy !== null} onClick={() => setAsking(true)} className={`${PLAIN} mt-2 w-full !text-red-700`}>
          글 삭제
        </button>
      )}
    </section>
  );
}
