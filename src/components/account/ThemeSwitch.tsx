import { useThemeStore, type Theme } from '../../lib/theme';

const OPTIONS: { id: Theme; label: string; icon: JSX.Element }[] = [
  {
    id: 'system',
    label: '시스템',
    icon: (
      <>
        <rect x="2" y="2.8" width="12" height="8" rx="1.4" />
        <path d="M5.5 13.5h5M8 10.8v2.7" />
      </>
    ),
  },
  {
    id: 'light',
    label: '라이트',
    icon: (
      <>
        <circle cx="8" cy="8" r="2.8" />
        <path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M12.5 3.5l-1 1M4.5 11.5l-1 1" />
      </>
    ),
  },
  { id: 'dark', label: '다크', icon: <path d="M13.4 9.6A5.7 5.7 0 0 1 6.4 2.6a5.7 5.7 0 1 0 7 7Z" /> },
];

/** 화면 테마: 시스템 | 라이트 | 다크 */
export function ThemeSwitch() {
  const { theme, setTheme } = useThemeStore();
  return (
    <div className="px-3.5 py-3">
      <p className="text-sm font-medium text-slate-800">화면 테마</p>
      <div role="radiogroup" aria-label="화면 테마" className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={theme === o.id}
            onClick={() => setTheme(o.id)}
            className={`flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-sm font-semibold ${
              theme === o.id ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {o.icon}
            </svg>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
