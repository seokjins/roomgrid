import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** node_modules 안의 파일이 어느 라이브러리 것인지 (예: '@react-three/fiber') */
const packageOf = (id: string) => id.replace(/\\/g, '/').match(/\/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1];

const VENDORS: Record<string, string[]> = {
  // 화면 틀에 바로 필요한 것
  'vendor-react': ['react', 'react-dom', 'scheduler', 'zustand', 'use-sync-external-store'],
  // three 와 그 위의 묶음은 반드시 한 덩어리로 (나뉘면 three 가 두 벌이 되거나 서로를 기다리다 멈춤)
  'vendor-three': ['three', 'three-stdlib', '@react-three/fiber', '@react-three/drei'],
  'vendor-postprocessing': ['postprocessing', '@react-three/postprocessing', 'n8ao', 'maath'],
  'vendor-pathtracer': ['three-gpu-pathtracer', 'three-mesh-bvh'],
};

/**
 * 거의 바뀌지 않는 라이브러리를 따로 묶어, 앱을 고쳐 배포해도 다시 받지 않게 함.
 * Supabase 는 통째로 쓸 때만 받으므로(src/lib/supabase.ts) 이름만 붙임.
 */
function manualChunks(id: string): string | undefined {
  // 동적 import 와 CommonJS 도우미가 무거운 묶음에 섞이면 첫 화면이 그 묶음까지 받게 됨
  if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'vendor-react';
  const name = packageOf(id);
  if (!name) return;
  if (name.startsWith('@supabase/')) return 'vendor-supabase';
  return Object.keys(VENDORS).find((chunk) => VENDORS[chunk].includes(name));
}

/**
 * 3D 칸(Scene3D)과 3D 엔진을 앱 파일과 동시에 내려받기 시작하게 index.html 에 적어 둠.
 * 없으면 앱이 켜진 뒤에야 받기 시작해 3D 가 그만큼 늦어짐. 화면 틀이 먼저 오도록 순위는 낮춤
 */
const preloadScene: Plugin = {
  name: 'preload-scene',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      const chunks = Object.values(bundle ?? {}).filter((c) => c.type === 'chunk');
      const scene = chunks.find((c) => c.name === 'Scene3D');
      if (!scene) return;
      return [scene.fileName, ...scene.imports]
        .filter((file) => !html.includes(file))
        .map((file) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, fetchpriority: 'low', href: `/${file}` }, injectTo: 'head' }));
    },
  },
};

/** 버튼을 누를 때만 받는 실사 렌더 파일 */
const RENDER_FILES = ['**/RenderStudio-*.js', '**/vendor-pathtracer-*.js'];

export default defineConfig({
  build: { rollupOptions: { output: { manualChunks } } },
  plugins: [
    react(),
    preloadScene,
    // 태블릿·모바일 홈 화면 설치용 PWA (manifest + 오프라인 앱 셸 서비스워커)
    VitePWA({
      registerType: 'autoUpdate',
      // 첫 화면이 뜬 뒤에 직접 등록 (src/lib/offline.ts)
      injectRegister: false,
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
        // 실사 렌더는 쓰는 사람만 받게 하고, 한 번 받으면 오프라인에서도 쓸 수 있게 아래 runtimeCaching 에서 저장
        globIgnores: RENDER_FILES,
        // 화면(HTML)은 열 때마다 서버에서 받아 배포한 새 버전이 바로 보이게 함.
        // 미리 저장한 HTML 을 먼저 주면, 배포 뒤 처음 열 때 예전 앱이 예전 규칙(상품 연결 등)대로 움직임.
        // 오프라인이거나 4초 안에 답이 없을 때만 저장해 둔 화면으로 대신함
        directoryIndex: null,
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(?:RenderStudio|vendor-pathtracer)-[\w-]+\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'render-studio', expiration: { maxEntries: 4 } },
          },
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
