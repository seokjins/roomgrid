/** 고른 테마를 기억하는 곳 (없으면 기기 설정을 따라감) */
export const THEME_KEY = 'roomgrid:theme';

/**
 * 첫 화면을 그리기 전에 html.dark 를 붙이는 스크립트. 앱 파일을 기다리면 밝은 화면이 번쩍이므로 HTML 에 직접 넣음.
 * vite.config.ts 가 앱, /contact, 정책 페이지 모두에 넣음. color-scheme 을 알려야 브라우저가 색을 마음대로 뒤집지 않음
 */
export const THEME_HEAD = `<meta name="color-scheme" content="light dark" />
<script>(function(){var t=null;try{t=localStorage.getItem('${THEME_KEY}')}catch(e){}if(t==='dark'||(t!=='light'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')})()</script>`;
