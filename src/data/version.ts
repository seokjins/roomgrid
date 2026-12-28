import { APP_VERSION } from './policies';

/** 배포한 커밋 (vite.config.ts 가 빌드할 때 넣음). 오류가 어느 배포에서 났는지 알 수 있게 함 */
export const APP_BUILD = `${APP_VERSION} (${__COMMIT__})`;
