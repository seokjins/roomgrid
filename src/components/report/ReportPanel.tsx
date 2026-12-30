import { useState, type FormEvent } from 'react';
import { CONTACT_EMAIL } from '../../data/policies';
import { useLock } from '../../hooks/useLock';
import { NETWORK_MESSAGE } from '../../lib/network';
import { alreadyReported, MAX_DETAIL, REPORT_REASONS, reportRoom, type ReportProblem, type ReportReason } from '../../lib/report';
import { extractLayoutId, shareUrl } from '../../lib/snapshot';
import { useCloudStore } from '../../store/cloudStore';
import { ErrorNote, FIELD, LABEL, PLAIN, PRIMARY, Spinner } from '../board/parts';
import { ContactPanel } from '../contact/ContactButton';
import { Panel } from '../layout/Panel';

const PROBLEMS: Record<ReportProblem, string> = {
  offline: NETWORK_MESSAGE,
  not_found: '이미 삭제되었거나 없는 방이에요. 링크를 확인해 주세요',
  too_many: '짧은 시간에 신고를 여러 번 했어요. 잠시 후 다시 시도해 주세요',
  failed: '신고를 접수하지 못했어요',
};
const DUPLICATE = '이미 신고한 방이에요. 검토 후 조치하겠습니다';

/** 공유된 방 신고. roomId 가 null 이면(내 방을 보는 중) 신고할 방의 공유 링크를 받음 */
export function ReportPanel({ roomId, onClose }: { roomId: string | null; onClose: () => void }) {
  const showToast = useCloudStore((s) => s.showToast);
  const [link, setLink] = useState('');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** 접수하지 못해 문의와 이메일을 안내하는 중 */
  const [stuck, setStuck] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, lock] = useLock();
  const [done] = useState(() => roomId !== null && alreadyReported(roomId));

  const target = roomId ?? extractLayoutId(link);
  const mail = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('RoomGrid 공유된 방 신고')}&body=${encodeURIComponent(
    [`방: ${target ? shareUrl(target) : ''}`, `사유: ${reason ?? ''}`, `상세 내용: ${detail.trim()}`].join('\n'),
  )}`;

  const fail = (text: string, contact = false) => {
    setError(text);
    setStuck(contact);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!target) return fail('신고할 방의 공유 링크를 붙여 넣어 주세요');
    if (alreadyReported(target)) return fail(DUPLICATE);
    if (!reason) return fail('신고 사유를 골라 주세요');
    void lock(async () => {
      setError(null);
      const problem = await reportRoom(target, reason, detail);
      if (problem) return fail(PROBLEMS[problem], problem === 'failed' || problem === 'too_many');
      showToast('success', '신고가 접수되었어요. 검토 후 조치하겠습니다.', 4000);
      onClose();
    });
  };

  if (done) {
    return (
      <Panel title="신고하기" onClose={onClose}>
        <p role="status" className="break-keep rounded-lg bg-slate-50 px-3 py-5 text-center text-sm text-slate-700">
          {DUPLICATE}
        </p>
        <button type="button" onClick={onClose} className={`${PRIMARY} mt-3 w-full`}>
          확인
        </button>
      </Panel>
    );
  }

  return (
    <Panel title="신고하기" onClose={onClose}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {roomId === null && (
          <label className={LABEL}>
            신고할 방의 공유 링크
            <input
              name="room-link"
              inputMode="url"
              autoComplete="off"
              maxLength={300}
              placeholder="https://roomgrid.kr/?id=..."
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setError(null);
              }}
              className={`${FIELD} mt-2 min-h-12 font-normal`}
            />
          </label>
        )}

        <fieldset>
          <legend className={LABEL}>신고 사유</legend>
          <div className="mt-2 flex flex-col gap-1.5">
            {REPORT_REASONS.map((r) => (
              <label
                key={r}
                className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 text-sm font-medium transition ${
                  reason === r ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  checked={reason === r}
                  onChange={() => {
                    setReason(r);
                    setError(null);
                  }}
                  className="h-4 w-4 shrink-0 accent-indigo-600"
                />
                {r}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="report-detail" className={LABEL}>
              상세 내용 <span className="font-normal text-slate-500">(선택)</span>
            </label>
            <span id="report-count" className="text-xs tabular-nums text-slate-500">
              {detail.length} / {MAX_DETAIL}자
            </span>
          </div>
          <textarea
            id="report-detail"
            rows={3}
            maxLength={MAX_DETAIL}
            aria-describedby="report-count"
            placeholder="어떤 점이 문제인지 알려 주시면 더 빨리 확인할 수 있어요"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            className={`${FIELD} mt-2 block min-h-20 resize-y py-3 leading-relaxed`}
          />
        </div>

        {error && (
          <ErrorNote>
            {error}
            {stuck && (
              <span className="mt-1 block">
                급한 신고는{' '}
                <button type="button" onClick={() => setAsking(true)} className="font-semibold underline underline-offset-2">
                  문의하기
                </button>
                나{' '}
                <a href={mail} className="break-all font-semibold underline underline-offset-2">
                  {CONTACT_EMAIL}
                </a>
                로 보내 주세요.
              </span>
            )}
          </ErrorNote>
        )}
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={PLAIN}>
            취소
          </button>
          <button type="submit" disabled={busy} className={`${PRIMARY} flex-1`}>
            {busy && <Spinner />}
            {busy ? '접수하는 중...' : '신고 접수'}
          </button>
        </div>
        <p className="break-keep text-xs leading-relaxed text-slate-500">신고 내용은 운영자만 볼 수 있고, 방을 공유한 사람에게 알리지 않아요.</p>
      </form>
      {asking && <ContactPanel onClose={() => setAsking(false)} />}
    </Panel>
  );
}
