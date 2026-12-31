import { useEffect, useRef, useState } from 'react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import type { Problem } from '../../lib/inquiry';
import { listReports, REPORT_PAGE, REPORT_STATUSES, setReportStatus, type ReportCounts, type ReportStatus, type RoomReport } from '../../lib/reportAdmin';
import { shareUrl } from '../../lib/snapshot';
import { Choice, dayTime, PLAIN, PROBLEMS, Spinner, type Notify } from './parts';

const ON: Record<ReportStatus, string> = {
  접수: 'border-amber-600 bg-amber-50 text-amber-800',
  '확인 중': 'border-indigo-600 bg-indigo-50 text-indigo-800',
  '조치 완료': 'border-emerald-600 bg-emerald-50 text-emerald-700',
  '문제 없음': 'border-slate-500 bg-slate-100 text-slate-700',
};

interface Props {
  passkey: string;
  notify: Notify;
  counts: ReportCounts;
  onCounts: (update: (old: ReportCounts) => ReportCounts) => void;
  /** 패스키가 더는 맞지 않을 때 */
  onDenied: () => void;
}

/** 관리자 모드의 신고 목록. 신고된 방을 새 창에서 열고 처리 상태를 바꿈 */
export function ReportList({ passkey, notify, counts, onCounts, onDenied }: Props) {
  const [status, setStatus] = useState<ReportStatus | null>(null);
  const [rows, setRows] = useState<RoomReport[] | null>(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  /** 상태를 바꾸는 중인 신고들 */
  const [saving, setSaving] = useState<string[]>([]);
  const online = useNetworkStatus();
  const turn = useRef(0);

  const load = async (last: RoomReport | null) => {
    const mine = ++turn.current;
    setBusy(true);
    setProblem(null);
    const r = await listReports(passkey, status, last);
    // 그사이 다른 상태를 골랐거나 창을 닫았으면 버림
    if (mine !== turn.current) return;
    setBusy(false);
    if (!r.ok) return r.error === 'denied' ? onDenied() : setProblem(r.error);
    onCounts(() => r.data.counts);
    setRows((old) => (last && old ? [...old, ...r.data.reports] : r.data.reports));
    setMore(r.data.reports.length === REPORT_PAGE);
  };
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    void latest.current(null);
    return () => void turn.current++;
  }, [status, passkey, online]);

  const change = async (row: RoomReport, next: ReportStatus) => {
    if (row.status === next || saving.includes(row.id)) return;
    setSaving((ids) => [...ids, row.id]);
    const r = await setReportStatus(row.id, next, passkey);
    setSaving((ids) => ids.filter((id) => id !== row.id));
    if (!r.ok) {
      if (r.error === 'denied') return onDenied();
      return notify(r.error === 'offline' ? 'info' : 'error', r.error === 'not_found' ? '지워진 신고예요' : PROBLEMS[r.error]);
    }
    // 잘못 눌렀을 때 바로 되돌릴 수 있도록, 고른 상태와 달라져도 목록을 다시 받을 때까지 그 자리에 둠
    setRows((old) => old && old.map((x) => (x.id === row.id ? { ...x, status: next, handled_at: r.data.handled_at } : x)));
    onCounts((old) => ({ ...old, [row.status]: Math.max(0, (old[row.status] ?? 0) - 1), [next]: (old[next] ?? 0) + 1 }));
  };

  const total = REPORT_STATUSES.reduce((n, s) => n + (counts[s] ?? 0), 0);

  return (
    <>
      <div role="group" aria-label="처리 상태" className="flex flex-wrap gap-1.5">
        <Choice on={status === null} onClick={() => setStatus(null)}>
          전체 {total}
        </Choice>
        {REPORT_STATUSES.map((s) => (
          <Choice key={s} on={status === s} onClick={() => setStatus(s)}>
            {s} {counts[s] ?? 0}
          </Choice>
        ))}
      </div>

      <div aria-busy={busy} className="mt-3 flex flex-1 flex-col">
        {problem && (
          <div className="mb-3 flex flex-col items-center gap-3 rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-700">
            <p role="alert" className="break-keep">
              {problem === 'offline' ? '인터넷 연결 후 신고를 볼 수 있습니다.' : '신고를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'}
            </p>
            <button type="button" onClick={() => void load(null)} className={PLAIN}>
              다시 시도
            </button>
          </div>
        )}
        {rows === null && !problem && (
          <p role="status" className="flex flex-1 items-center justify-center gap-2 py-10 text-sm text-slate-600">
            <Spinner />
            신고를 불러오는 중...
          </p>
        )}
        {rows?.length === 0 && !busy && !problem && <p className="flex flex-1 items-center justify-center py-10 text-sm text-slate-600">{status ? `${status} 상태인 신고가 없어요.` : '받은 신고가 없어요.'}</p>}
        <ul className={`flex flex-col gap-2 transition-opacity ${busy && rows ? 'opacity-60' : ''}`}>
          {rows?.map((r) => (
            <li key={r.id} className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <p className="text-[15px] font-semibold leading-snug text-slate-900">{r.reason}</p>
              <p className="mt-1 text-xs text-slate-600">
                {dayTime(r.created_at)} · {r.by_member ? '회원' : '게스트'}
                {r.room_reports > 1 && <span className="font-semibold text-red-700"> · 같은 방 신고 {r.room_reports}건</span>}
              </p>
              {r.detail && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 [overflow-wrap:anywhere]">{r.detail}</p>}
              <div className="mt-2 flex items-center justify-between gap-3 min-h-12 rounded-lg bg-slate-50 py-1 pl-3 pr-1">
                <span className="min-w-0 truncate text-sm text-slate-700">{r.room_title ?? '지워진 방이에요'}</span>
                {r.room_title !== null && (
                  <a href={shareUrl(r.room_id)} target="_blank" rel="noreferrer" aria-label={`신고된 방 열기: ${r.room_title} (새 창)`} className="flex min-h-10 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-indigo-700 hover:bg-slate-100">
                    방 열기
                  </a>
                )}
              </div>
              <div role="group" aria-label="처리 상태 바꾸기" aria-busy={saving.includes(r.id)} className={`mt-2 grid grid-cols-4 gap-1.5 ${saving.includes(r.id) ? 'opacity-60' : ''}`}>
                {REPORT_STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={r.status === s}
                    onClick={() => void change(r, s)}
                    className={`min-h-10 whitespace-nowrap rounded-lg border px-1 text-xs font-semibold transition ${r.status === s ? ON[s] : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {r.handled_at && <p className="mt-1.5 text-right text-xs text-slate-500">{dayTime(r.handled_at)}에 바꿈</p>}
            </li>
          ))}
        </ul>
        {more && rows && !problem && (
          <button type="button" disabled={busy} onClick={() => void load(rows[rows.length - 1])} className={`${PLAIN} mt-2 w-full`}>
            {busy && <Spinner />}더 보기
          </button>
        )}
      </div>
    </>
  );
}
