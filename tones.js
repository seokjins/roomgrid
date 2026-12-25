/**
 * 라이트·다크 색표. 같은 이름(slate-600 등)이라도 배경·글자·테두리 쓰임에 따라 다크 색이 달라 따로 적음.
 * [라이트, 다크]. 여기에 없는 색은 두 테마에서 같음. tailwind.config.js 가 CSS 변수로 바꿔 씀.
 *
 * 다크 글자 대비(카드 #1E293B 위): 기본 #F8FAFC 14:1, 보조 #CBD5E1 9.8:1, 흐린 글자 #A9B6C8 7.1:1
 * 라이트의 slate-400·500 글자는 기본값(2.6:1·4.8:1)이 흐려서 한 단계씩 진하게 함
 */
export const TONES = {
  backgroundColor: {
    white: ['#ffffff', '#1e293b'],
    'slate-50': ['#f8fafc', '#243147'],
    'slate-100': ['#f1f5f9', '#2b3a52'],
    'slate-200': ['#e2e8f0', '#3b4a62'],
    'slate-300': ['#cbd5e1', '#52617a'],
    'slate-700': ['#334155', '#556479'],
    'slate-800': ['#1e293b', '#475569'],
    'indigo-50': ['#eef2ff', '#2b3163'],
    'indigo-100': ['#e0e7ff', '#363e7c'],
    'indigo-200': ['#c7d2fe', '#434c96'],
    'indigo-500': ['#5f62ef', '#5f62ef'],
    'indigo-600': ['#4f46e5', '#5f62ef'],
    'indigo-700': ['#4338ca', '#5254dc'],
    'emerald-50': ['#ecfdf5', '#123a30'],
    'emerald-100': ['#d1fae5', '#174b3d'],
    'emerald-600': ['#047857', '#047857'],
    'amber-50': ['#fffbeb', '#3b2d13'],
    'amber-100': ['#fef3c7', '#493817'],
    'amber-200': ['#fde68a', '#5d481c'],
    'red-50': ['#fef2f2', '#47212b'],
    'red-100': ['#fee2e2', '#5a2832'],
    'stone-100': ['#f5f5f4', '#141923'],
  },
  textColor: {
    'slate-300': ['#cbd5e1', '#94a3b8'],
    'slate-400': ['#5f6e84', '#a9b6c8'],
    'slate-500': ['#526074', '#cbd5e1'],
    'slate-600': ['#475569', '#cbd5e1'],
    'slate-700': ['#334155', '#e2e8f0'],
    'slate-800': ['#1e293b', '#f8fafc'],
    'slate-900': ['#0f172a', '#f8fafc'],
    'indigo-500': ['#4f46e5', '#a5b4fc'],
    'indigo-600': ['#4f46e5', '#a5b4fc'],
    'indigo-700': ['#4338ca', '#a5b4fc'],
    'indigo-800': ['#3730a3', '#c7d2fe'],
    'indigo-900': ['#312e81', '#c7d2fe'],
    'indigo-950': ['#1e1b4b', '#e0e7ff'],
    'emerald-700': ['#047857', '#6ee7b7'],
    'emerald-800': ['#065f46', '#6ee7b7'],
    'amber-700': ['#b45309', '#fcd34d'],
    'amber-800': ['#92400e', '#fcd34d'],
    'amber-900': ['#78350f', '#fde68a'],
    'amber-950': ['#451a03', '#fde68a'],
    'red-400': ['#b91c1c', '#fca5a5'],
    'red-600': ['#c81e1e', '#fca5a5'],
    'red-700': ['#b91c1c', '#fca5a5'],
    'red-800': ['#991b1b', '#fecaca'],
  },
  borderColor: {
    'slate-100': ['#f1f5f9', '#2d3a50'],
    'slate-200': ['#e2e8f0', '#334155'],
    'slate-300': ['#cbd5e1', '#52617a'],
    'indigo-200': ['#c7d2fe', '#4d56a8'],
    'indigo-300': ['#a5b4fc', '#6c74e0'],
    'indigo-400': ['#818cf8', '#818cf8'],
    'indigo-500': ['#6366f1', '#818cf8'],
    'indigo-600': ['#4f46e5', '#818cf8'],
    'amber-200': ['#fde68a', '#6b5320'],
    'amber-300': ['#fcd34d', '#8a6a22'],
    'red-200': ['#fecaca', '#7f3440'],
    'red-300': ['#fca5a5', '#a64a57'],
  },
  ringColor: {
    'slate-200': ['#e2e8f0', '#334155'],
    'slate-300': ['#cbd5e1', '#52617a'],
    'indigo-100': ['#e0e7ff', '#4d56a8'],
    'indigo-200': ['#c7d2fe', '#4d56a8'],
    'indigo-300': ['#a5b4fc', '#6c74e0'],
    'indigo-400': ['#818cf8', '#818cf8'],
    'indigo-500': ['#6366f1', '#818cf8'],
    'emerald-200': ['#a7f3d0', '#2b6b57'],
    'amber-200': ['#fde68a', '#6b5320'],
    'amber-300': ['#fcd34d', '#8a6a22'],
    'red-200': ['#fecaca', '#7f3440'],
  },
  accentColor: {
    'indigo-600': ['#4f46e5', '#818cf8'],
    'red-600': ['#dc2626', '#f87171'],
  },
};

const SHORT = { backgroundColor: 'bg', textColor: 'text', borderColor: 'line', ringColor: 'ring', accentColor: 'accent' };
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const entries = Object.entries(TONES).flatMap(([role, colors]) => Object.entries(colors).map(([name, pair]) => ({ role, name, pair, css: `--${SHORT[role]}-${name}` })));

/** 테마별 CSS 변수. .light 는 다크모드에서도 밝은 색을 그대로 써야 하는 자리(QR 등)용 */
export const toneVariables = {
  ':root, .light': Object.fromEntries(entries.map((e) => [e.css, channels(e.pair[0])])),
  '.dark': Object.fromEntries(entries.map((e) => [e.css, channels(e.pair[1])])),
};

/** tailwind theme.extend 에 넣을 색 (bg-slate-50/80 처럼 투명도도 그대로 쓸 수 있게) */
export const toneColors = Object.fromEntries(
  Object.keys(TONES).map((role) => {
    const out = {};
    for (const e of entries.filter((x) => x.role === role)) {
      const value = `rgb(var(${e.css}) / <alpha-value>)`;
      const [family, shade] = e.name.split('-');
      if (shade) (out[family] ??= {})[shade] = value;
      else out[family] = value;
    }
    return [role, out];
  }),
);
