import { Fragment } from 'react';
import { CONTACT_EMAIL, POLICIES, type PolicyId } from '../../data/policies';
import { Panel } from '../layout/Panel';

/** 글 속의 문의 이메일을 누를 수 있게 */
function WithMail({ text }: { text: string }) {
  return text.split(CONTACT_EMAIL).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && (
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-indigo-700 underline underline-offset-2">
          {CONTACT_EMAIL}
        </a>
      )}
      {part}
    </Fragment>
  ));
}

/** 정책 문서 전문을 앱 안에서 보는 창. 같은 글을 /privacy, /terms 주소에서도 볼 수 있음 */
export function PolicyPanel({ id, onClose }: { id: PolicyId; onClose: () => void }) {
  const { title, since, intro, sections } = POLICIES[id];
  return (
    <Panel title={title} wide onClose={onClose}>
      <article className="break-keep pb-2 text-sm leading-relaxed text-slate-700">
        <p className="text-xs text-slate-500">시행일 {since}</p>
        <p className="mt-3">{intro}</p>
        {sections.map((s) => (
          <section key={s.title} className="mt-5">
            <h3 className="text-[15px] font-bold text-slate-900">{s.title}</h3>
            {s.body.map((block, i) =>
              typeof block === 'string' ? (
                <p key={i} className="mt-1.5">
                  <WithMail text={block} />
                </p>
              ) : (
                <ul key={i} className="mt-1.5 list-disc space-y-1 pl-5 marker:text-slate-400">
                  {block.map((item) => (
                    <li key={item}>
                      <WithMail text={item} />
                    </li>
                  ))}
                </ul>
              ),
            )}
          </section>
        ))}
      </article>
    </Panel>
  );
}
