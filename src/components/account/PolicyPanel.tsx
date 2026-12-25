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
              ) : 'rows' in block ? (
                // 좁은 화면에서는 한 줄을 카드 하나로 쌓음 (vite.config.ts 의 policyHtml 과 같은 모양)
                <table key={i} role="table" className="mt-3 block w-full border-collapse text-xs leading-relaxed md:table">
                  <thead role="rowgroup" className="hidden md:table-header-group">
                    <tr role="row">
                      {block.head.map((h) => (
                        <th key={h} role="columnheader" scope="col" className="border border-slate-300 bg-slate-100 p-2 text-left font-semibold text-slate-900 first:w-[24%]">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody role="rowgroup" className="block md:table-row-group">
                    {block.rows.map((row) => (
                      <tr key={row[0]} role="row" className="mb-3 block rounded-xl border border-slate-300 p-3 md:table-row">
                        {row.map((cell, c) => (
                          <td key={c} role="cell" className="block align-top [overflow-wrap:anywhere] md:table-cell md:border md:border-slate-300 md:p-2 [&:not(:first-child)]:mt-2">
                            {c === 0 ? (
                              <b className="text-sm text-slate-900 md:text-xs">{cell}</b>
                            ) : (
                              <>
                                <span className="block font-semibold text-slate-900 md:hidden">{block.head[c]}</span>
                                {cell}
                              </>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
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
