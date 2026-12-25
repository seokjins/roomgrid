import { Suspense, lazy, useState } from 'react';
import { fileMissing } from '../../lib/lateFile';
import { ErrorBoundary } from '../ErrorBoundary';

const make = () => lazy(() => import('./InteriorSearch').then((m) => ({ default: m.InteriorSearch })));
let Content = make();

/** [인테리어 서치] 탭. 마감재 견본을 3D 엔진의 텍스처로 그리므로 탭을 처음 열 때 받음 */
export function InteriorSearch({ wide }: { wide?: boolean }) {
  const [Search, setSearch] = useState(() => Content);
  return (
    <ErrorBoundary
      onError={(error) => {
        Content = make();
        fileMissing(error);
      }}
      fallback={(reset) => (
        <button
          type="button"
          onClick={() => {
            setSearch(() => Content);
            reset();
          }}
          className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          다시 불러오기
        </button>
      )}
    >
      <Suspense fallback={<div role="status" aria-label="여는 중" className="h-24 animate-pulse rounded-lg bg-slate-100" />}>
        <Search wide={wide} />
      </Suspense>
    </ErrorBoundary>
  );
}
