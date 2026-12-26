import { createPortal } from 'react-dom';
import { useCloudStore, type ToastAction } from '../../store/cloudStore';
import { ToastBubble } from './ToastBubble';

/** 창이 열려 있으면 앱 화면(#root)은 읽어 주는 기능에서도 가려지므로 그 밖에 띄움 */
export function Toast() {
  const toast = useCloudStore((s) => s.toast);
  if (!toast) return null;
  const act = (action: ToastAction) => {
    useCloudStore.setState({ toast: null });
    action.run();
  };
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-[60] max-[768px]:bottom-[calc(7.75rem+env(safe-area-inset-bottom,0px))] flex justify-center px-4">
      <ToastBubble key={toast.id} kind={toast.kind} text={toast.text} action={toast.action && { label: toast.action.label, run: () => act(toast.action!) }} />
    </div>,
    document.body,
  );
}
