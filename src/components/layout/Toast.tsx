import { useCloudStore } from '../../store/cloudStore';

const STYLES = {
  success: 'bg-emerald-600 text-white',
  error: 'bg-red-600 text-white',
  info: 'bg-slate-900 text-white',
} as const;

const ICONS = { success: '✓', error: '!', info: 'i' } as const;

export function Toast() {
  const toast = useCloudStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-[60] max-[768px]:bottom-[calc(7.75rem+env(safe-area-inset-bottom,0px))] flex justify-center px-4">
      <div
        key={toast.id}
        role="status"
        className={`flex max-w-lg items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium shadow-lg ${STYLES[toast.kind]}`}
      >
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/20 text-xs font-bold">
          {ICONS[toast.kind]}
        </span>
        <span className="break-all">{toast.text}</span>
      </div>
    </div>
  );
}
