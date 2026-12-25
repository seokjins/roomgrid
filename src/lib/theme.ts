import { create } from 'zustand';
import { THEME_KEY } from '../data/themeBoot';

/** 화면 테마. system 은 기기 설정을 따라감 */
export type Theme = 'system' | 'light' | 'dark';

const system = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function read(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

/** 고른 테마는 이 기기에만 기억함. 첫 화면이 뜨기 전의 적용은 HTML 안의 스크립트(src/data/themeBoot.ts)가 맡음 */
export const useThemeStore = create<ThemeState>()((set) => ({
  theme: read(),
  setTheme: (theme) => {
    set({ theme });
    try {
      if (theme === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* 저장할 수 없으면 이번에만 */
    }
  },
}));

/** html.dark 를 고른 테마와 기기 설정에 맞춤. 기기 설정이나 다른 탭에서 바뀌어도 바로 따라감 */
export function startTheme() {
  const apply = () => {
    const { theme } = useThemeStore.getState();
    document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && !!system?.matches));
  };
  apply();
  useThemeStore.subscribe(apply);
  system?.addEventListener('change', apply);
  window.addEventListener('storage', (e) => {
    if (e.key === THEME_KEY || e.key === null) useThemeStore.setState({ theme: read() });
  });
}
