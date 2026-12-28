import { execSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import { THEME_HEAD } from './src/data/themeBoot';
import { CONTACT_EMAIL, COUPANG_NOTICE, POLICIES, type PolicyId, type PolicyTable } from './src/data/policies';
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
    handler(html, { bundle, path }) {
      if (path !== '/index.html') return; // /contact 는 3D 를 쓰지 않음
      const chunks = Object.values(bundle ?? {}).filter((c) => c.type === 'chunk');
      const scene = chunks.find((c) => c.name === 'Scene3D');
      if (!scene) return;
      return [scene.fileName, ...scene.imports]
        .filter((file) => !html.includes(file))
        .map((file) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, fetchpriority: 'low', href: `/${file}` }, injectTo: 'head' }));
    },
  },
};

/** 라이트·다크를 첫 화면 전에 정함 (src/data/themeBoot.ts) */
const themeHead: Plugin = {
  name: 'theme-head',
  transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', (tag) => `${tag}\n${THEME_HEAD}`),
};

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const withMail = (text: string) => escapeHtml(text).replaceAll(CONTACT_EMAIL, `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`);

/** 좁은 화면에서는 한 줄이 카드 하나가 되고, 각 칸 위에 head 의 이름이 붙음 */
const tableHtml = ({ head, rows }: PolicyTable) =>
  `<table role="table"><thead role="rowgroup"><tr role="row">${head.map((h) => `<th role="columnheader" scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows
    .map((row) => `<tr role="row">${row.map((cell, i) => `<td role="cell">${i ? `<span class="label">${escapeHtml(head[i])}</span>${escapeHtml(cell)}` : `<b>${escapeHtml(cell)}</b>`}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;

/** 정책 문서 한 쪽. 심사하는 사람과 로봇이 스크립트 없이도 바로 읽도록 글을 HTML 에 넣음 */
function policyHtml(id: PolicyId) {
  const { title, since, intro, sections } = POLICIES[id];
  const other = id === 'privacy' ? 'terms' : 'privacy';
  const body = sections
    .map((s) => {
      const blocks = s.body.map((b) => (typeof b === 'string' ? `<p>${withMail(b)}</p>` : 'rows' in b ? tableHtml(b) : `<ul>${b.map((li) => `<li>${withMail(li)}</li>`).join('')}</ul>`));
      return `<section${s.id ? ` id="${s.id}"` : ''}><h2>${escapeHtml(s.title)}</h2>${blocks.join('')}</section>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
${THEME_HEAD}
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title} · RoomGrid</title>
<meta name="description" content="RoomGrid ${title}" />
<link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />
<style>
body{margin:0;background:#f8fafc;color:#334155;font:15px/1.7 Pretendard,'Apple SD Gothic Neo','Malgun Gothic',system-ui,-apple-system,'Segoe UI',sans-serif;word-break:keep-all;overflow-wrap:anywhere}
main{box-sizing:border-box;max-width:760px;margin:0 auto;padding:24px 20px 48px;background:#fff;min-height:100vh}
header{display:flex;align-items:center;gap:10px;padding-bottom:16px;border-bottom:1px solid #e2e8f0}
header img{border-radius:9px}
header a{color:#0f172a;font-weight:700;font-size:17px;text-decoration:none;display:flex;align-items:center;gap:10px}
h1{margin:24px 0 4px;font-size:26px;line-height:1.3;color:#0f172a}
h2{margin:32px 0 6px;font-size:17px;color:#0f172a}
p{margin:6px 0}
ul{margin:6px 0;padding-left:20px}
li{margin:4px 0}
table{width:100%;margin:14px 0;border-collapse:collapse;font-size:13px;line-height:1.6}
th,td{border:1px solid #cbd5e1;padding:9px 10px;text-align:left;vertical-align:top}
th{background:#f1f5f9;color:#0f172a}
th:first-child{width:23%}
td b,td .label{color:#0f172a}
td .label{display:none;font-weight:600}
@media (max-width:719px){
table,tbody,tr,td{display:block}
thead{display:none}
tr{margin-bottom:12px;padding:12px 14px;border:1px solid #cbd5e1;border-radius:12px}
td{padding:0;border:0}
td+td{margin-top:8px}
td b{font-size:15px}
td .label{display:block}
}
.since{color:#64748b;font-size:13px}
a{color:#4338ca}
footer{margin-top:40px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:13px;color:#475569}
footer nav{display:flex;gap:18px;margin-top:10px}
footer nav a{padding:10px 0}
html{color-scheme:only light}
html.dark{color-scheme:dark}
.dark body{background:#0f172a;color:#e2e8f0}
.dark main{background:#1e293b}
.dark header,.dark footer{border-color:#334155}
.dark header a,.dark h1,.dark h2{color:#f8fafc}
.dark .since,.dark footer{color:#cbd5e1}
.dark a{color:#a5b4fc}
.dark th,.dark td,.dark tr{border-color:#52617a}
.dark th{background:#2b3a52}
.dark th,.dark td b,.dark td .label{color:#f8fafc}
</style>
</head>
<body>
<main>
<header><a href="/"><img src="/pwa-192x192.png" width="36" height="36" alt="" />RoomGrid</a></header>
<h1>${title}</h1>
<p class="since">시행일 ${since}</p>
<p>${withMail(intro)}</p>
${body}
<footer>
<p>${COUPANG_NOTICE}</p>
<nav><a href="/${other}">${POLICIES[other].title}</a><a href="/contact">문의하기</a><a href="/">RoomGrid 열기</a></nav>
</footer>
</main>
</body>
</html>
`;
}

/** /privacy, /terms: 앱과 상관없이 바로 열리는 문서. 배포에서는 Vercel 은 vercel.json 의 rewrites 가, Cloudflare Pages 는 기본 동작이 주소를 파일로 연결함 */
const policyPages: Plugin = {
  name: 'policy-pages',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (/^\/contact\/?(?:\?|$)/.test(req.url ?? '')) req.url = '/contact.html';
      if (/^\/confirm-email\/?(?:\?|$)/.test(req.url ?? '')) req.url = '/confirm-email.html';
      if (/^\/reset-password\/?(?:\?|$)/.test(req.url ?? '')) req.url = '/reset-password.html';
      const id = req.url?.match(/^\/(privacy|terms)\/?(?:\?|$)/)?.[1] as PolicyId | undefined;
      if (!id) return next();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(policyHtml(id));
    });
  },
  generateBundle() {
    for (const id of Object.keys(POLICIES) as PolicyId[]) this.emitFile({ type: 'asset', fileName: `${id}.html`, source: policyHtml(id) });
  },
};

/** 버튼을 누를 때만 받는 실사 렌더 파일 */
const RENDER_FILES = ['**/RenderStudio-*.js', '**/vendor-pathtracer-*.js'];

/** 여러 페이지(index, contact, confirm-email, reset-password)가 함께 쓰는 묶음도 이름이 index 가 되면 앱 버전 확인(src/lib/appUpdate.ts)과 헷갈리므로 바꿈 */
const chunkFileNames = ({ name }: { name: string }) => `assets/${name === 'index' ? 'shared' : '[name]'}-[hash].js`;

/** 지금 빌드하는 커밋. Cloudflare Pages 가 알려 주는 값을 먼저 쓰고, 없으면 git 에서 읽음 */
function commit(): string {
  const given = process.env.CF_PAGES_COMMIT_SHA;
  if (given) return given.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'local';
  }
}

export default defineConfig({
  define: { __COMMIT__: JSON.stringify(commit()) },
  // three.js 는 나눌 수 없는 한 덩어리(약 1.08MB)이고 첫 화면 뒤에 따로 받으므로 그 크기까지는 경고하지 않음
  build: { chunkSizeWarningLimit: 1150, rollupOptions: { input: { index: 'index.html', contact: 'contact.html', 'confirm-email': 'confirm-email.html', 'reset-password': 'reset-password.html' }, output: { manualChunks, chunkFileNames } } },
  plugins: [
    react(),
    themeHead,
    preloadScene,
    policyPages,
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
        globIgnores: [...RENDER_FILES, 'assets/404.html'],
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
                const page = new URL(request.url).pathname.match(/^\/(privacy|terms|contact|confirm-email|reset-password)\/?$/)?.[1] ?? 'index';
                return (await caches.match(`/${page}.html`, { ignoreSearch: true })) ?? online;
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
