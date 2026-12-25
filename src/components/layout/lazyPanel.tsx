import { Suspense, lazy, useEffect, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from '../../hooks/useBackLayer';
import { fileMissing } from '../../lib/lateFile';
import { ErrorBoundary } from '../ErrorBoundary';

/** 이보다 오래 걸릴 때만 돌아가는 표시를 보임 (ms). 금방 열리면 깜빡이지 않게 */
const SPINNER_AFTER = 250;

/** 창 파일을 받는 동안: 창이 열렸을 때와 같은 어두운 배경만 먼저 깔아 둠. 누르면 취소 */
function PanelLoading({ onClose }: { onClose: () => void }) {
  const [slow, setSlow] = useState(false);
  useBackLayer(true, onClose);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SPINNER_AFTER);
    return () => window.clearTimeout(timer);
  }, []);
  return createPortal(
    <div role="status" aria-label="여는 중" onClick={onClose} className="fixed inset-0 z-50 grid place-items-center bg-black/40">
      {slow && <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-white/30 border-t-white" aria-hidden="true" />}
    </div>,
    document.body,
  );
}

/** 처음 열 때 파일을 받는 창. 받지 못하면 닫고 안내하며, 다시 누르면 처음부터 다시 받음 */
export function lazyPanel<P extends { onClose: () => void }>(load: () => Promise<ComponentType<P>>) {
  const make = () => lazy(() => load().then((component) => ({ default: component as ComponentType<{ onClose: () => void }> })));
  let Content = make();
  return function LazyPanel(props: P) {
    const [Panel] = useState(() => Content);
    return (
      <ErrorBoundary
        fallback={null}
        onError={(error) => {
          Content = make();
          fileMissing(error);
          props.onClose();
        }}
      >
        <Suspense fallback={<PanelLoading onClose={props.onClose} />}>
          <Panel {...props} />
        </Suspense>
      </ErrorBoundary>
    );
  };
}
