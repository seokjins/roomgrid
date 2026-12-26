export type ToastKind = 'success' | 'error' | 'info';

const STYLES: Record<ToastKind, string> = {
  success: 'bg-emerald-600 text-white',
  error: 'bg-red-600 text-white',
  info: 'bg-slate-900 text-white dark:bg-slate-800 dark:ring-1 dark:ring-white/15',
};

const ICONS: Record<ToastKind, string> = { success: '✓', error: '!', info: 'i' };

export function ToastBubble({ kind, text, action }: { kind: ToastKind; text: string; action?: { label: string; run: () => void } }) {
  return (
    <div role="status" className={`flex max-w-lg items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium shadow-lg ${STYLES[kind]}`}>
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-black/20 text-xs font-bold">{ICONS[kind]}</span>
      <span className="break-all">{text}</span>
      {action && (
        <button type="button" onClick={action.run} className="pointer-events-auto -my-1 shrink-0 rounded-md bg-black/20 px-2.5 py-1.5 text-xs font-bold hover:bg-black/30">
          {action.label}
        </button>
      )}
    </div>
  );
}
