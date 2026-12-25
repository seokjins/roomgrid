import { useEffect, useRef, useState, type ReactNode } from 'react';
import { APP_VERSION, CONTACT_EMAIL, COUPANG_NOTICE } from '../../data/policies';
import { useLock } from '../../hooks/useLock';
import { authMessage, deleteAccount, signOut } from '../../lib/auth';
import { copyText } from '../../lib/clipboard';
import { syncRooms, unsavedCount } from '../../lib/myRooms';
import { isNetworkError } from '../../lib/network';
import { requireOnline, showNetworkToast } from '../../lib/requireOnline';
import { useAuthStore } from '../../store/authStore';
import { useCloudStore } from '../../store/cloudStore';
import { Panel } from '../layout/Panel';
import { PolicyLink } from './PolicyLinks';
import { ThemeSwitch } from './ThemeSwitch';

const ROW = 'flex min-h-12 w-full items-center justify-between gap-3 px-3.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50';
const WIDE = 'min-h-12 w-full rounded-xl text-sm font-semibold transition disabled:opacity-60';

const Chevron = () => (
  <span className="text-slate-400" aria-hidden="true">
    ›
  </span>
);

const List = ({ children }: { children: ReactNode }) => <div className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">{children}</div>;

/** 회원 탈퇴: 안내를 읽고 [계속], 한 번 더 확인하고 [영구 삭제] */
export function DeletePanel({ email, onClose, onDone }: { email: string; onClose: () => void; onDone: () => void }) {
  const [last, setLast] = useState(false);
  /** [계속]을 두 번 눌러 바로 지워지지 않게, 마지막 단계에서 직접 확인해야 버튼이 켜짐 */
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 탈퇴에 성공하면 창이 닫힐 때까지 잠근 채로 둠
  const running = useRef(false);
  const remove = async () => {
    if (running.current || !requireOnline()) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
      useCloudStore.getState().showToast('success', '탈퇴했습니다. 계정과 저장한 방을 모두 삭제했어요', 4000);
      onDone();
    } catch (e) {
      console.error(e);
      if (isNetworkError(e)) showNetworkToast();
      else setError((e as { code?: string }).code === '42501' ? '로그인이 만료되었어요. 다시 로그인한 뒤 탈퇴해 주세요' : `탈퇴하지 못했어요. ${authMessage(e)}`);
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <Panel title={last ? '정말 탈퇴할까요?' : '회원 탈퇴'} onClose={() => !busy && onClose()}>
      <p className="break-keep rounded-xl bg-red-50 px-3.5 py-3 text-sm font-semibold leading-relaxed text-red-800">탈퇴 시 저장된 모든 방과 계정 정보가 즉시 삭제되며 복구할 수 없습니다.</p>
      {last ? (
        <>
          <p className="mt-3 break-keep text-sm leading-relaxed text-slate-700">
            <b className="break-all">{email}</b> 계정을 지금 영구 삭제합니다.
          </p>
          <label className="mt-2 flex min-h-11 items-center gap-2.5 break-keep text-sm font-medium text-slate-800">
            <input type="checkbox" checked={sure} disabled={busy} onChange={(e) => setSure(e.target.checked)} className="h-5 w-5 shrink-0 accent-red-600" />
            모두 삭제되고 되돌릴 수 없다는 것을 이해했어요
          </label>
        </>
      ) : (
        <ul className="mt-3 list-disc space-y-1 break-keep pl-5 text-sm leading-relaxed text-slate-700 marker:text-slate-400">
          <li>모든 기기에서 [내 방 저장함]의 방을 다시 볼 수 없어요.</li>
          <li>이미 만든 공유 링크는 계정과 연결되어 있지 않아 남아요. 지우고 싶으면 개발자에게 링크를 보내 주세요.</li>
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-3 break-keep text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={onClose} className={`${WIDE} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
          취소
        </button>
        {last ? (
          <button type="button" disabled={busy || !sure} onClick={() => void remove()} className={`${WIDE} bg-red-600 text-white hover:bg-red-700`}>
            {busy ? '삭제하는 중...' : '영구 삭제'}
          </button>
        ) : (
          <button type="button" onClick={() => setLast(true)} className={`${WIDE} border border-red-300 bg-white text-red-700 hover:bg-red-50`}>
            계속
          </button>
        )}
      </div>
    </Panel>
  );
}

function MemberSection({ email, onDelete }: { email: string; onDelete: () => void }) {
  const [busy, lock] = useLock();
  // 아직 계정에 올리지 못한 방이 있으면 한 번 더 물음 (로그아웃하면 이 기기에서 지워지므로)
  const [unsaved, setUnsaved] = useState(0);

  const leave = async () => {
    try {
      if (!unsaved && unsavedCount()) {
        await syncRooms();
        const left = unsavedCount();
        if (left) return setUnsaved(left);
      }
      await signOut();
      useCloudStore.getState().showToast('info', '로그아웃했습니다', 1800);
    } catch (e) {
      useCloudStore.getState().showToast('error', authMessage(e));
    }
  };

  return (
    <>
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-indigo-600 text-lg font-bold uppercase text-white" aria-hidden="true">
          {email[0] ?? '?'}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">{email}</p>
          <p className="break-keep text-xs text-slate-600">저장한 방을 휴대폰과 PC에서 이어서 쓸 수 있어요</p>
        </div>
      </div>
      {unsaved > 0 && (
        <p role="alert" className="mt-3 break-keep rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          아직 계정에 올리지 못한 방이 {unsaved}개 있어요. 지금 로그아웃하면 이 방은 사라져요. 인터넷 연결을 확인하고 저장함을 다시 열어 보세요.
        </p>
      )}
      <button type="button" disabled={busy} onClick={() => void lock(leave)} className={`${WIDE} mt-4 border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
        {busy ? '로그아웃하는 중...' : unsaved ? '그래도 로그아웃' : '로그아웃'}
      </button>
      <List>
        <button type="button" aria-haspopup="dialog" disabled={busy} onClick={onDelete} className={`${ROW} !text-red-700 disabled:opacity-60`}>
          회원 탈퇴 (계정 및 데이터 삭제)
          <Chevron />
        </button>
      </List>
    </>
  );
}

/** [계정/앱 정보]: 로그인 상태, 정책 문서, 문의, 버전 */
export function AccountPanel({ onClose }: { onClose: () => void }) {
  const member = useAuthStore((s) => s.member);
  const showToast = useCloudStore((s) => s.showToast);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = () =>
    void copyText(CONTACT_EMAIL).then(
      () => setCopied(true),
      () => showToast('error', '복사하지 못했어요. 주소를 길게 눌러 복사해 주세요'),
    );

  return (
    <Panel title="계정/앱 정보" onClose={onClose}>
      {member ? (
        <MemberSection email={member.email} onDelete={() => requireOnline() && setDeleting(true)} />
      ) : (
        <>
          <p className="break-keep text-sm text-slate-600">지금은 게스트로 이용 중이에요. 로그인하면 저장한 방을 휴대폰과 PC에서 이어서 쓸 수 있어요.</p>
          <button
            type="button"
            onClick={() => {
              onClose();
              // 이 창이 닫히며 돌려주는 포커스보다 뒤에 열리게
              window.setTimeout(() => useAuthStore.setState({ gate: 'menu', problem: null }));
            }}
            className={`${WIDE} mt-3 bg-indigo-600 text-white hover:bg-indigo-700`}
          >
            로그인 / 회원가입
          </button>
        </>
      )}

      <List>
        <ThemeSwitch />
        <PolicyLink id="privacy" className={ROW}>
          개인정보처리방침
          <Chevron />
        </PolicyLink>
        <PolicyLink id="terms" className={ROW}>
          이용약관
          <Chevron />
        </PolicyLink>
        <div className="flex items-center pr-2">
          <a href={`mailto:${CONTACT_EMAIL}`} className="flex min-h-14 min-w-0 flex-1 flex-col justify-center px-3.5 py-1.5 hover:bg-slate-50">
            <span className="text-sm font-medium text-slate-800">개발자 문의하기</span>
            <span className="truncate text-xs text-slate-600">{CONTACT_EMAIL}</span>
          </a>
          <button type="button" onClick={copy} className="min-h-11 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
            {copied ? '✓ 복사됨' : '이메일 복사'}
          </button>
        </div>
        <p className="flex min-h-12 items-center justify-between px-3.5 text-sm font-medium text-slate-800">
          앱 버전
          <span className="font-normal tabular-nums text-slate-600">v{APP_VERSION}</span>
        </p>
      </List>
      <p className="mt-3 break-keep text-[11px] leading-relaxed text-slate-600">{COUPANG_NOTICE}</p>

      {deleting && member && <DeletePanel email={member.email} onClose={() => setDeleting(false)} onDone={onClose} />}
    </Panel>
  );
}
