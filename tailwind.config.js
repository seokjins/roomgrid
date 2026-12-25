import plugin from 'tailwindcss/plugin';
import { toneColors, toneVariables } from './tones.js';

/** @type {import('tailwindcss').Config} */
export default {
  // html.dark 일 때 다크 (src/lib/theme.ts)
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      ...toneColors,
      // 3D 준비 화면의 아이콘: 숨 쉬듯 은은하게
      // 시작 화면 카드: 로딩 화면에 이어 살짝 떠오름
      keyframes: { breathe: { '50%': { opacity: '0.72', transform: 'scale(0.94)' } }, rise: { from: { opacity: '0', transform: 'translateY(10px)' } } },
      animation: { breathe: 'breathe 1.8s ease-in-out infinite', rise: 'rise 0.35s ease-out both' },
    },
  },
  plugins: [
    plugin(({ addBase }) => addBase(toneVariables)),
    // coarse: 손가락 터치 기기(태블릿·휴대폰)에서만 적용 (예: coarse:h-11 → 44px 터치 영역)
    plugin(({ addVariant }) => {
      addVariant('coarse', '@media (pointer: coarse)');
      // 상단 줄은 폭에 따라 다른 버튼의 글자가 늘고 줄어 남는 자리가 들쭉날쭉함. 방 크기 버튼이 그 자리에 맞추는 구간 (실제로 재어 정함)
      // tight: 자 아이콘을 빼고 여백을 줄임 / roomy: '조정'까지 / spacious: 평수까지 표시
      addVariant('tight', '@media (max-width: 359.98px), (min-width: 640px) and (max-width: 699.98px), (min-width: 768px) and (max-width: 819.98px), (min-width: 1024px) and (max-width: 1099.98px), (min-width: 1536px) and (max-width: 1599.98px)');
      addVariant('roomy', '@media (min-width: 1366px) and (max-width: 1399.98px), (min-width: 1440px) and (max-width: 1535.98px), (min-width: 1680px) and (max-width: 1799.98px), (min-width: 1870px)');
      addVariant('spacious', '@media (min-width: 1480px) and (max-width: 1535.98px), (min-width: 1680px) and (max-width: 1799.98px), (min-width: 1870px)');
    }),
  ],
};
