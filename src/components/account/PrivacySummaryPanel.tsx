import { PRIVACY_SUMMARY } from '../../data/policies';
import { Panel } from '../layout/Panel';
import { PolicyLink } from './PolicyLinks';

/** 회원가입의 [개인정보 수집 및 이용 동의] 옆 [보기]: 핵심 네 가지와 전문 링크 */
export function PrivacySummaryPanel({ onClose }: { onClose: () => void }) {
  return (
    <Panel title="개인정보 수집 및 이용 동의" onClose={onClose}>
      <dl className="break-keep text-sm leading-relaxed">
        {PRIVACY_SUMMARY.map(({ title, text }, i) => (
          <div key={title} className="border-b border-slate-200 py-2.5 first:pt-1">
            <dt className="font-bold text-slate-900">
              {i + 1}. {title}
            </dt>
            <dd className="mt-0.5 text-slate-700">
              {typeof text === 'string' ? (
                text
              ) : (
                <ul className="list-disc pl-5 marker:text-slate-400">
                  {text.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <PolicyLink id="privacy" className="mt-1 min-h-11 text-sm font-semibold text-indigo-700 underline underline-offset-2">
        개인정보처리방침 전문 보기
      </PolicyLink>
    </Panel>
  );
}
