import { useState, type ReactNode } from 'react';
import { lazyPanel } from '../layout/lazyPanel';
import { PolicyLink } from './PolicyLinks';

const PrivacySummaryPanel = lazyPanel(() => import('./PrivacySummaryPanel').then((m) => m.PrivacySummaryPanel));

export interface Consent {
  age: boolean;
  terms: boolean;
  privacy: boolean;
}
export const NO_CONSENT: Consent = { age: false, terms: false, privacy: false };
export const hasConsent = (c: Consent) => c.age && c.terms && c.privacy;

const VIEW = 'min-h-10 shrink-0 px-2 text-xs font-semibold text-indigo-700 underline underline-offset-2';

/** 한 줄. [보기]는 label 밖에 두어 눌러도 체크가 바뀌지 않음 */
function Row({ checked, onChange, strong = false, view, children }: { checked: boolean; onChange: (checked: boolean) => void; strong?: boolean; view?: ReactNode; children: string }) {
  return (
    <div className={`flex items-center pl-3 pr-1 ${strong ? 'bg-indigo-50' : ''}`}>
      <label className={`flex flex-1 cursor-pointer items-center gap-2.5 break-keep text-sm leading-snug ${strong ? 'min-h-11 font-bold text-indigo-950' : 'min-h-10 text-slate-800'}`}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 shrink-0 accent-indigo-600" />
        {children}
      </label>
      {view}
    </div>
  );
}

/** 회원가입 동의: 전체 동의 + 필수 세 가지를 따로 받음 */
export function ConsentList({ value, onChange }: { value: Consent; onChange: (next: Consent) => void }) {
  const [summary, setSummary] = useState(false);
  const set = (key: keyof Consent) => (checked: boolean) => onChange({ ...value, [key]: checked });
  return (
    <div role="group" aria-label="약관 동의" className="overflow-hidden rounded-xl border border-slate-300">
      <Row strong checked={hasConsent(value)} onChange={(all) => onChange({ age: all, terms: all, privacy: all })}>
        전체 동의
      </Row>
      <Row checked={value.age} onChange={set('age')}>
        [필수] 만 14세 이상입니다
      </Row>
      <Row
        checked={value.terms}
        onChange={set('terms')}
        view={
          <PolicyLink id="terms" className={VIEW} label="서비스 이용약관 보기">
            보기
          </PolicyLink>
        }
      >
        [필수] 서비스 이용약관 동의
      </Row>
      <Row
        checked={value.privacy}
        onChange={set('privacy')}
        view={
          <button type="button" aria-haspopup="dialog" aria-label="개인정보 수집 및 이용 내용 보기" onClick={() => setSummary(true)} className={VIEW}>
            보기
          </button>
        }
      >
        [필수] 개인정보 수집 및 이용 동의
      </Row>
      {summary && <PrivacySummaryPanel onClose={() => setSummary(false)} />}
    </div>
  );
}
