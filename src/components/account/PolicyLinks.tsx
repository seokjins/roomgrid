import { useState, type ReactNode } from 'react';
import type { PolicyId } from '../../data/policies';
import { lazyPanel } from '../layout/lazyPanel';

const PolicyPanel = lazyPanel(() => import('./PolicyPanel').then((m) => m.PolicyPanel));

/** 누르면 정책 문서 전문을 여는 글자 버튼 */
export function PolicyLink({ id, className, label, children }: { id: PolicyId; className?: string; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={label} onClick={() => setOpen(true)} className={className ?? 'font-semibold text-indigo-700 underline underline-offset-2'}>
        {children}
      </button>
      {open && <PolicyPanel id={id} onClose={() => setOpen(false)} />}
    </>
  );
}
