import { useCloudStore } from '../../store/cloudStore';
import { ToastBubble } from './ToastBubble';

export function Toast() {
  const toast = useCloudStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-[60] max-[768px]:bottom-[calc(7.75rem+env(safe-area-inset-bottom,0px))] flex justify-center px-4">
      <ToastBubble key={toast.id} kind={toast.kind} text={toast.text} />
    </div>
  );
}
