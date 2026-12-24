import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // 태블릿·모바일 홈 화면 설치용 PWA (manifest + 오프라인 앱 셸 서비스워커)
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'room-isometric.webp'],
      manifest: {
        id: '/',
        name: 'RoomGrid',
        short_name: 'RoomGrid',
        description: '자취방·기숙사 가구 배치를 2D 평면과 3D로 함께 설계하는 시뮬레이터',
        lang: 'ko',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#0e1626',
        background_color: '#0e1626',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 앱 셸(JS·CSS·HTML)만 미리 저장. 아이콘·manifest 는 includeAssets·manifest 설정으로 자동 포함,
        // 공유 썸네일(og-image.png)은 앱 실행에 필요 없어 제외
        globPatterns: ['**/*.{js,css,html}'],
        // 3D 엔진이 포함된 메인 번들(약 1.4MB)도 오프라인 캐시에 들어가도록
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // 화면(HTML)은 열 때마다 서버에서 받아 배포한 새 버전이 바로 보이게 함.
        // 미리 저장한 HTML 을 먼저 주면, 배포 뒤 처음 열 때 예전 앱이 예전 규칙(상품 연결 등)대로 움직임.
        // 오프라인이거나 4초 안에 답이 없을 때만 저장해 둔 화면으로 대신함
        directoryIndex: null,
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            // 이 함수는 글자 그대로 sw.js 에 들어가므로 바깥 변수를 쓰지 않음
            handler: async ({ request }) => {
              const online = fetch(request);
              try {
                return await Promise.race([online, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('slow')), 4000))]);
              } catch {
                return (await caches.match('/index.html', { ignoreSearch: true })) ?? online;
              }
            },
          },
        ],
        cleanupOutdatedCaches: true,
        // Supabase 등 외부 요청은 가로채지 않음 (저장·불러오기는 항상 네트워크)
      },
    }),
  ],
  server: {
    port: 5173,
  },
});
