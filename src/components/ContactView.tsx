import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useBackLayer } from '../hooks/useBackLayer';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { CATEGORIES, listInquiries, PAGE, sentInquiries, storedPasskey, storePasskey, type Category, type InquiryRow, type Problem } from '../lib/inquiry';
import { listReports, type ReportCounts } from '../lib/reportAdmin';
import { isSupabaseConfigured } from '../lib/supabase';
import { AdminLogin } from './board/AdminLogin';
import { Badges, Choice, day, PLAIN, PRIMARY, PROBLEMS, Spinner, type Notify } from './board/parts';
import { PostDetail } from './board/PostDetail';
import { ReportList } from './board/ReportList';
import { WriteForm } from './board/WriteForm';

type Screen = { name: 'list' } | { name: 'write' } | { name: 'post'; row: InquiryRow };

interface Props {
  isMember: boolean;
  notify: Notify;
  /** 개인정보처리방침으로 가는 글자 (앱에서는 창, 페이지에서는 링크) */
  privacy: ReactNode;
}

/** 문의하기. 일반 이용자는 자기가 보낸 문의만, 관리자는 모든 문의와 신고를 봄. 앱 안의 창(ContactPanel)과 /contact 페이지(src/contact.tsx)가 함께 씀 */
export function ContactView({ isMember, notify, privacy }: Props) {
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const [category, setCategory] = useState<Category | null>(null);
  const [rows, setRows] = useState<InquiryRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [passkey, setPasskey] = useState(storedPasskey);
  const [asking, setAsking] = useState(false);
  /** 관리자 모드에서 신고 목록을 보는 중 */
  const [reports, setReports] = useState(false);
  const [counts, setCounts] = useState<ReportCounts>({});
  const online = useNetworkStatus();
  const root = useRef<HTMLDivElement>(null);
  const listTop = useRef(0);
  /** 서버에서 받은 마지막 글의 시각. [더 보기]는 그다음부터 */
  const cursor = useRef<string | null>(null);
  const turn = useRef(0);

  const leaveAdmin = useCallback(() => {
    storePasskey(null);
    setPasskey(null);
    setReports(false);
    setCounts({});
  }, []);

  const load = useCallback(
    async (before: string | null) => {
      const mine = ++turn.current;
      setBusy(true);
      setProblem(null);
      const r = await listInquiries(category, passkey, before);
      // 그사이 유형을 바꿨거나 창을 닫았으면 버림
      if (mine !== turn.current) return;
      setBusy(false);
      if (!r.ok) return setProblem(r.error);
      cursor.current = r.data[r.data.length - 1]?.created_at ?? null;
      const visible = passkey ? r.data : r.data.filter((row) => row.is_mine);
      setRows((old) => (before && old ? [...old, ...visible] : visible));
      setMore(r.data.length === PAGE);
      // 패스키를 바꾼 뒤의 옛 탭
      if (passkey && r.data[0] && !r.data[0].as_admin) {
        leaveAdmin();
        notify('info', PROBLEMS.denied);
      }
    },
    [category, passkey, leaveAdmin, notify],
  );

  // notify 는 화면이 다시 그려질 때마다 바뀔 수 있어, 목록을 다시 받는 조건에서는 뺌
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    void latest.current(null);
    return () => void turn.current++;
  }, [category, passkey, isMember, online]);

  // 신고는 따로 알림이 없으므로, 관리자 모드를 켜면 기다리는 신고 수를 탭에 보여 줌. 실패하면 신고 탭에서 다시 받음
  useEffect(() => {
    if (!passkey) return;
    let live = true;
    void listReports(passkey, '접수').then((r) => live && r.ok && setCounts(r.data.counts));
    return () => void (live = false);
  }, [passkey]);

  // 화면을 옮기면 맨 위부터, 목록으로 돌아오면 보던 자리로
  const scroller = () => root.current?.closest('[role=dialog], [data-scroll]');
  useLayoutEffect(() => {
    scroller()?.scrollTo(0, screen.name === 'list' ? listTop.current : 0);
  }, [screen]);
  const go = (next: Screen) => {
    if (screen.name === 'list') listTop.current = scroller()?.scrollTop ?? 0;
    setScreen(next);
  };
  const back = () => go({ name: 'list' });
  useBackLayer(screen.name !== 'list', back);

  // 게스트로 보낸 문의는 서버가 알려 주지 않으므로 이 기기에 남긴 목록을 이어 붙임
  const sent = passkey || !rows ? [] : sentInquiries().filter((s) => (!category || s.category === category) && !rows.some((r) => r.id === s.id));
  const shown: InquiryRow[] | null = rows && [...rows, ...sent.map((s) => ({ ...s, content: null, is_secret: true, is_mine: false, admin_reply: null, replied_at: null, as_admin: false }))];

  if (!isSupabaseConfigured) return <p className="py-8 text-center text-sm text-slate-600">지금은 문의를 보낼 수 없어요.</p>;

  return (
    <div ref={root} className="flex min-h-[52dvh] flex-col pb-1 md:min-h-[420px]">
      {passkey && (
        <div className="mb-3 flex items-center justify-between rounded-xl bg-indigo-50 py-1 pl-3 pr-1">
          <span className="text-xs font-bold text-indigo-800">관리자 모드</span>
          <button
            type="button"
            aria-label="관리자 로그아웃"
            onClick={() => {
              leaveAdmin();
              setScreen({ name: 'list' });
              notify('info', '관리자 모드를 껐어요');
            }}
            className="min-h-9 rounded-lg px-3 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
          >
            로그아웃
          </button>
        </div>
      )}

      {passkey && screen.name === 'list' && (
        <div role="group" aria-label="관리자 목록" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          {[false, true].map((on) => (
            <button
              key={String(on)}
              type="button"
              aria-pressed={reports === on}
              onClick={() => setReports(on)}
              className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition ${reports === on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {on ? '신고' : '문의'}
              {on && !!counts['접수'] && (
                <span className="rounded-full bg-red-600 px-1.5 text-xs font-bold leading-5 text-white">
                  {counts['접수']}
                  <span className="sr-only">건 처리 전</span>
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {screen.name !== 'list' && (
        <button type="button" onClick={back} className="-ml-2 mb-1 inline-flex min-h-11 items-center gap-1 self-start rounded-lg px-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
          <span aria-hidden="true">←</span> 목록으로
        </button>
      )}

      {screen.name === 'write' && (
        <WriteForm
          isMember={isMember}
          notify={notify}
          privacy={privacy}
          onCancel={back}
          onDone={() => {
            listTop.current = 0;
            setScreen({ name: 'list' });
            if (category) setCategory(null);
            else void load(null);
          }}
        />
      )}

      {screen.name === 'post' && (
        <PostDetail
          key={`${screen.row.id}${passkey ? 'a' : ''}`}
          row={screen.row}
          passkey={passkey}
          notify={notify}
          onChanged={() => void load(null)}
          onBack={back}
          onDenied={() => {
            leaveAdmin();
            back();
            notify('error', PROBLEMS.denied);
          }}
        />
      )}

      {screen.name === 'list' && passkey && reports && (
        <ReportList
          passkey={passkey}
          notify={notify}
          counts={counts}
          onCounts={setCounts}
          onDenied={() => {
            leaveAdmin();
            notify('error', PROBLEMS.denied);
          }}
        />
      )}

      {screen.name === 'list' && !(passkey && reports) && (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="break-keep text-sm leading-snug text-slate-600">궁금한 점이나 불편한 점을 보내 주세요. 보낸 문의는 나와 운영자만 볼 수 있어요.</p>
            <button type="button" onClick={() => go({ name: 'write' })} className={`${PRIMARY} shrink-0`}>
              문의 쓰기
            </button>
          </div>
          <div role="group" aria-label="문의 유형" className="mt-3 flex flex-wrap gap-1.5">
            <Choice on={category === null} onClick={() => setCategory(null)}>
              전체
            </Choice>
            {CATEGORIES.map((c) => (
              <Choice key={c} on={category === c} onClick={() => setCategory(c)}>
                {c}
              </Choice>
            ))}
          </div>

          <div aria-busy={busy} className="mt-3 flex flex-1 flex-col">
            {problem && (
              <div className="mb-3 flex flex-col items-center gap-3 rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-700">
                <p role="alert" className="break-keep">
                  {problem === 'offline' ? '인터넷 연결 후 문의를 볼 수 있습니다.' : '글을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'}
                </p>
                <button type="button" onClick={() => void load(null)} className={PLAIN}>
                  다시 시도
                </button>
              </div>
            )}
            {rows === null && !problem && (
              <p role="status" className="flex flex-1 items-center justify-center gap-2 py-10 text-sm text-slate-600">
                <Spinner />
                글을 불러오는 중...
              </p>
            )}
            {shown?.length === 0 && !more && !busy && !problem && <p className="flex flex-1 items-center justify-center py-10 text-sm text-slate-600">{passkey ? '받은 문의가 없어요.' : '아직 보낸 문의가 없어요.'}</p>}
            <ul className={`flex flex-col gap-2 transition-opacity ${busy && rows ? 'opacity-60' : ''}`}>
              {shown?.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => go({ name: 'post', row: r })} className="block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left transition hover:border-slate-300 hover:bg-slate-50">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badges category={r.category} replied={sent.some((s) => s.id === r.id) ? null : r.replied_at !== null} />
                      {r.is_mine && <span className="text-xs font-semibold text-indigo-700">내 문의</span>}
                    </span>
                    <span className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere]">
                      {r.title}
                    </span>
                    <span className="mt-1 flex gap-1 text-xs text-slate-600">
                      <span className="truncate">{r.author_name}</span>
                      <span className="shrink-0">· {day(r.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {more && rows && !problem && (
              <button type="button" disabled={busy} onClick={() => void load(cursor.current)} className={`${PLAIN} mt-2 w-full`}>
                {busy && <Spinner />}더 보기
              </button>
            )}
          </div>

          {!passkey && (
            <button type="button" onClick={() => setAsking(true)} className="mt-3 min-h-9 self-end rounded-md px-2 text-[11px] text-slate-500 hover:text-slate-700">
              관리자
            </button>
          )}
        </>
      )}

      {asking && (
        <AdminLogin
          notify={notify}
          onClose={() => setAsking(false)}
          onPass={(key) => {
            storePasskey(key);
            setPasskey(key);
            setAsking(false);
            notify('success', '관리자 모드를 켰어요');
          }}
        />
      )}
    </div>
  );
}
