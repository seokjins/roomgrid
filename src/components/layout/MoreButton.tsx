import { useState } from 'react';
import { resetRoom } from '../../lib/resetRoom';
import { useAuthStore } from '../../store/authStore';
import { useCloudStore } from '../../store/cloudStore';
import { AccountPanel } from '../account/AccountButton';
import { PolicyLink } from '../account/PolicyLinks';
import { ThemeSwitch } from '../account/ThemeSwitch';
import { ContactPanel } from '../contact/ContactButton';
import { GHOST } from './ghost';
import { Panel } from './Panel';
import { SheetRow } from './SheetRow';

/** 휴대폰 상단 맨 오른쪽 [더보기]: 자주 쓰지 않는 기능을 한곳에 */
export function MoreButton() {
  const email = useAuthStore((s) => s.member?.email);
  const [open, setOpen] = useState<'menu' | 'account' | 'contact' | null>(null);
  const close = () => setOpen(null);

  return (
    <>
      <button type="button" onClick={() => setOpen('menu')} aria-haspopup="dialog" aria-label="더보기" title="계정 · 테마 · 문의 · 초기화" className={GHOST}>
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden="true">
          <circle cx="4" cy="10" r="1.7" />
          <circle cx="10" cy="10" r="1.7" />
          <circle cx="16" cy="10" r="1.7" />
        </svg>
      </button>

      {open === 'menu' && (
        <Panel title="더보기" onClose={close}>
          <div className="-mx-2">
            <SheetRow
              title={email === undefined ? '로그인 및 앱 정보' : '내 계정 및 앱 정보'}
              note={email ?? '로그인하면 휴대폰과 PC에서 방을 이어서 써요'}
              onClick={() => setOpen('account')}
              icon={
                <>
                  <circle cx="10" cy="6.8" r="3.2" />
                  <path d="M3.8 16.8a6.3 6.3 0 0 1 12.4 0" />
                </>
              }
            />
            <SheetRow
              title="문의하기"
              note="불편한 점이나 바라는 기능을 개발자에게"
              onClick={() => setOpen('contact')}
              icon={
                <>
                  <rect x="2.5" y="4.2" width="15" height="11.6" rx="2" />
                  <path d="m3.2 5.6 6.8 5 6.8-5" />
                </>
              }
            />
            <SheetRow
              title="방 초기화"
              note="기본 방으로 시작. 하던 방은 저장함에 남겨 둬요"
              onClick={() => {
                close();
                resetRoom();
                useCloudStore.getState().showToast('info', '기본 방으로 초기화했어요', 2200);
              }}
              icon={
                <>
                  <path d="M4 10a6 6 0 1 0 1.9-4.4" />
                  <path d="M3.6 3.2v3.6h3.6" />
                </>
              }
            />
          </div>
          <div className="mt-2 rounded-xl border border-slate-200">
            <ThemeSwitch />
          </div>
          <div className="mt-2 flex justify-center gap-2 text-sm font-medium text-slate-700">
            <PolicyLink id="privacy" className="min-h-11 px-3 underline underline-offset-2">
              개인정보처리방침
            </PolicyLink>
            <PolicyLink id="terms" className="min-h-11 px-3 underline underline-offset-2">
              이용약관
            </PolicyLink>
          </div>
        </Panel>
      )}
      {open === 'account' && <AccountPanel onClose={close} />}
      {open === 'contact' && <ContactPanel onClose={close} />}
    </>
  );
}
