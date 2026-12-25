import { APP_ICON } from '../../lib/appIcon';
import { C, T } from './draw';

/** 상단 바와 같은 그림 (16×16 칸) */
const ICON = {
  folder: <path d="M1.8 12V4A1.2 1.2 0 0 1 3 2.8h3.2L7.8 4.6H13A1.2 1.2 0 0 1 14.2 5.8V12a1.2 1.2 0 0 1-1.2 1.2H3A1.2 1.2 0 0 1 1.8 12Z" />,
  share: <path d="M8 9.8V2.2M5.3 4.7 8 2.1l2.7 2.6M4.8 7.2H4A1.3 1.3 0 0 0 2.7 8.5v4A1.3 1.3 0 0 0 4 13.8h8a1.3 1.3 0 0 0 1.3-1.3v-4A1.3 1.3 0 0 0 12 7.2h-.8" />,
  bag: <path d="M2.8 5.5h10.4l.8 8.5H2l.8-8.5ZM5.5 7.5v-3a2.5 2.5 0 0 1 5 0v3" />,
  help: (
    <>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M6.2 6.3a1.85 1.85 0 1 1 2.7 1.65c-.6.32-.9.7-.9 1.35M8 11.5v.1" />
    </>
  ),
  ruler: <path d="M3.2 4.4h9.6A1.2 1.2 0 0 1 14 5.6v4.8a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 10.4V5.6a1.2 1.2 0 0 1 1.2-1.2ZM4.8 4.4v2.4M7.6 4.4V8M10.4 4.4v2.4" />,
  cube: <path d="M8 1.8 13.6 5v6L8 14.2 2.4 11V5ZM2.6 5.1 8 8.2l5.4-3.1M8 8.2v5.8" />,
  sofa: <path d="M2 7V3.5h12V7M3.5 7h9A1.5 1.5 0 0 1 14 8.5V12H2V8.5A1.5 1.5 0 0 1 3.5 7ZM3.5 12v1.5M12.5 12v1.5" />,
  more: <path d="M3.2 8h.01M8 8h.01M12.8 8h.01" strokeWidth={3} />,
} as const;
type IconName = keyof typeof ICON;

const LEGEND: { icon: IconName; name: string; what: string }[] = [
  { icon: 'folder', name: '내 방 저장함', what: '자동 저장 확인 · 여러 배치 저장/불러오기' },
  { icon: 'share', name: '공유 · 4컷', what: '링크 복사 · QR 공유 · 4컷 이미지 저장' },
  { icon: 'bag', name: '가구 찾기', what: '내 방 치수에 맞는 실물 가구 확인' },
  { icon: 'ruler', name: '방 크기', what: '가로·세로 치수와 천장 높이 변경' },
  { icon: 'cube', name: '2D / 3D', what: '평면도 편집과 3D 실시간 보기 전환' },
  { icon: 'sofa', name: '쇼룸', what: '완성된 인테리어 스타일 구경·적용' },
  { icon: 'more', name: '더보기', what: '로그인/계정 · 다크모드 · 문의 · 초기화' },
];

/** 단추마다: 그림 속 가운데 x, 번호 핀의 y, 지시선이 닿는 y */
const PINS: [x: number, pinY: number, toY: number][] = [
  [181, 13, 35],
  [217, 13, 35],
  [253, 13, 35],
  [84, 121, 101],
  [212, 121, 101],
  [308, 121, 101],
  [325, 13, 35],
];

/* ① 상단 바 */
export function SceneBar() {
  const at = (icon: IconName, x: number, y: number, k = 1.2, stroke = C.title) => (
    <g transform={`translate(${x - 8 * k} ${y - 8 * k}) scale(${k})`} fill="none" stroke={stroke} strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round">
      {ICON[icon]}
    </g>
  );
  return (
    <svg viewBox="0 0 360 134" role="img" aria-label="앱 상단 바 그림. 첫 줄에 내 방 저장함, 공유와 저장, 가구 찾기, 사용법, 더보기 버튼이, 둘째 줄에 방 크기, 2D와 3D 전환, 쇼룸 버튼이 있고 버튼마다 번호가 붙어 있음" className="block h-full w-full" fontFamily="inherit">
      <rect x="11" y="28" width="338" height="80" rx="13" fill="#312e81" opacity=".08" />
      <rect x="11" y="25" width="338" height="80" rx="13" fill="var(--ug-bar, #fff)" stroke={C.cardLine} strokeWidth="1.2" />
      {/* 첫 줄 */}
      <image href={APP_ICON} x="21" y="34" width="24" height="24" style={{ clipPath: 'inset(0 round 6px)' }} />
      <T x={52} y={51} size={14} bold fill={C.title} anchor="start">
        RoomGrid
      </T>
      {at('folder', 181, 46)}
      <circle cx="188.5" cy="53" r="5.6" fill="#047857" stroke="var(--ug-bar, #fff)" strokeWidth="1.6" />
      <path d="m186 53.1 1.8 1.8 3.2-3.6" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      {at('share', 217, 46)}
      {at('bag', 253, 46)}
      <circle cx="262" cy="38.5" r="6.4" fill={C.indigo} />
      <T x={262} y={42} size={9.5} bold fill="#fff">
        6
      </T>
      {at('help', 289, 46)}
      {at('more', 325, 46)}
      {/* 둘째 줄 */}
      <g fill="var(--ug-pill, #eef2f7)">
        <rect x="20" y="67" width="128" height="29" rx="9.5" />
        <rect x="155" y="67" width="114" height="29" rx="9.5" />
        <rect x="276" y="67" width="64" height="29" rx="9.5" />
      </g>
      {at('ruler', 34, 81.5, 1, C.accent)}
      <T x={88} y={85.5} size={11} bold fill={C.title}>
        방 크기 360×320
      </T>
      <path d="m137 80 2.8 2.8 2.8-2.8" fill="none" stroke={C.title} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="212" y="69" width="55" height="25" rx="8" fill="var(--ug-on, #fff)" stroke="#312e81" strokeOpacity=".1" />
      <T x={184} y={86} size={12} bold fill={C.sub}>
        2D
      </T>
      <T x={239.5} y={86} size={12} bold fill="var(--ug-ontext, #4338ca)">
        3D
      </T>
      {at('sofa', 292, 81.5, 1, C.accent)}
      <T x={318} y={85.5} size={11.5} bold fill={C.title}>
        쇼룸
      </T>
      {/* 번호 핀과 지시선 */}
      {PINS.map(([x, y, to], i) => (
        <g key={x}>
          <path d={`M${x} ${y}V${to}`} stroke={C.accent} strokeWidth="1.5" strokeDasharray="2.5 2.5" />
          <g className="ug-pop" style={{ animationDelay: `${i * 0.18}s` }}>
            <circle cx={x} cy={y} r="9" fill={C.indigo} />
            <T x={x} y={y + 4} size={11.5} bold fill="#fff">
              {String(i + 1)}
            </T>
          </g>
        </g>
      ))}
    </svg>
  );
}

/** 그림의 번호와 짝이 되는 설명 */
export function BarLegend() {
  return (
    <ol className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1 text-left md:gap-x-6 md:gap-y-1.5">
      {LEGEND.map((l, i) => (
        <li key={l.name} className={i === LEGEND.length - 1 ? 'col-span-2 md:col-span-1' : ''}>
          <span className="flex items-start gap-1.5 py-0.5">
            <span className="mt-px grid h-[17px] w-[17px] shrink-0 place-items-center rounded-full bg-indigo-600 text-[10.5px] font-bold leading-none text-white">{i + 1}</span>
            <span className="min-w-0">
              <span className="flex items-center gap-1 whitespace-nowrap text-[12.5px] font-bold leading-[18px] text-slate-900 md:text-[13.5px]">
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-indigo-600" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {ICON[l.icon]}
                </svg>
                {l.name}
              </span>
              <span className="block break-keep text-[11px] leading-[14.5px] text-slate-600 md:text-xs">{l.what}</span>
            </span>
          </span>
        </li>
      ))}
      {/* 넓은 화면의 상단 바는 [공유]와 [더보기] 없이 버튼이 모두 펼쳐져 있음 */}
      <li className="hidden break-keep rounded-lg bg-slate-50 px-3 py-1.5 text-xs leading-snug text-slate-600 md:block">그림은 휴대폰 화면이에요. PC에서는 공유와 더보기 안의 버튼이 상단 바에 펼쳐져 있어요.</li>
    </ol>
  );
}
