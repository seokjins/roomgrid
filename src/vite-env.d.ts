/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** 공유 링크·QR에 넣을 앱 주소 (예: https://roomgrid.kr). 없으면 지금 열린 주소 */
  readonly VITE_PUBLIC_APP_URL?: string;
  /** '1' 이면 화면에서 난 오류를 Supabase 에 남김 (src/lib/errorReport.ts) */
  readonly VITE_ERROR_REPORT?: string;
}

/** 빌드한 커밋의 앞 7자 (vite.config.ts) */
declare const __COMMIT__: string;

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
