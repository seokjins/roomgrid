import type { ReactNode } from 'react';
import { C, Card, Dim, Hand, IsoBed, IsoChair, IsoDesk, IsoRoom, PlanBed, PlanDesk, T, iso } from './draw';

/** 그림 공통 틀. 글자까지 그림 안에 있으므로 읽어 주는 설명은 label 한 줄로 */
function Scene({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 360 250" role="img" aria-label={label} className="block h-full w-full" fontFamily="inherit">
      <defs>
        <radialGradient id={`${id}-bg`} cx="50%" cy="38%" r="70%">
          <stop offset="0" stopColor="var(--ug-glow, #fff)" />
          <stop offset="1" stopColor="var(--ug-glow, #fff)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="360" height="250" fill={`url(#${id}-bg)`} />
      {children}
    </svg>
  );
}

/* ② 방 크기 & 벽·바닥 */
export function SceneRoom() {
  return (
    <Scene id="ug1" label="가로 360cm, 세로 320cm 치수가 붙은 방 평면과, 바닥과 벽을 바꾸는 우드 마루, 포세린 타일, 템바보드 견본">
      <defs>
        <pattern id="ug1-wood" width="44" height="22" patternUnits="userSpaceOnUse">
          <rect width="44" height="22" fill="#e4c597" />
          <rect width="44" height="11" fill="#dbb985" />
          <path d="M0 0H44M0 11H44M14 0V11M34 11V22" stroke="#c39c66" strokeWidth=".9" />
          <path d="M18 4q9-2 20 0M2 7h9M4 16q12 2 24 0" stroke="#cba775" strokeWidth=".7" fill="none" />
        </pattern>
        <pattern id="ug1-tile" width="30" height="30" patternUnits="userSpaceOnUse">
          <rect width="30" height="30" fill="#edeff3" />
          <path d="M3 24Q12 18 15 8T27 3" stroke="#d6dbe4" strokeWidth="1.2" fill="none" />
          <path d="M0 0H30M0 0V30" stroke="#c6ccd8" strokeWidth="1.3" />
        </pattern>
        <linearGradient id="ug1-rib" x1="0" x2="1">
          <stop offset="0" stopColor="#a87443" />
          <stop offset=".35" stopColor="#dbab74" />
          <stop offset=".8" stopColor="#b98350" />
          <stop offset="1" stopColor="#7d5530" />
        </linearGradient>
        <pattern id="ug1-ribs" width="7" height="60" patternUnits="userSpaceOnUse">
          <rect width="7" height="60" fill="url(#ug1-rib)" />
        </pattern>
      </defs>

      {/* 방 평면 */}
      <g>
        <rect x="44" y="50" width="164" height="150" rx="3" fill="#a3b1c6" />
        <rect className="ug-tambour" x="44" y="50" width="164" height="9" fill="url(#ug1-ribs)" />
        <rect x="53" y="59" width="146" height="132" fill="url(#ug1-wood)" />
        <rect className="ug-tile" x="53" y="59" width="146" height="132" fill="url(#ug1-tile)" opacity="0" />
        <PlanBed x={56} y={62} k={38} />
        <PlanDesk x={138} y={62} k={38} />
        {/* 창문과 문 */}
        <rect x="104" y="190" width="56" height="11" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1.4" />
        <path d="M104 195.5h56" stroke="#38bdf8" strokeWidth="1.2" />
        <rect x="198" y="140" width="11" height="38" fill="#f8fafc" />
        <path d="M199 140h-37a38 38 0 0 0 37 38" fill="#fff" fillOpacity=".55" stroke="#64748b" strokeWidth="1.1" strokeDasharray="3.5 3" />
        <path d="M199 140h-37" stroke={C.ink} strokeWidth="2.2" />
      </g>
      <Dim x1={44} y1={31} x2={208} y2={31} label="가로 360" />
      <path d="M44 24v20M208 24v20" stroke={C.accent} strokeWidth="1" opacity=".45" />
      <Dim x1={25} y1={50} x2={25} y2={200} label="세로 320" />
      <path d="M18 50h20M18 200h20" stroke={C.accent} strokeWidth="1" opacity=".45" />
      {/* 벽을 끄는 손잡이 */}
      <g className="ug-nudge">
        <circle cx="208" cy="104" r="9" fill={C.indigo} stroke="#fff" strokeWidth="2" />
        <path d="M205 100.5l-3.5 3.5 3.5 3.5M211 100.5l3.5 3.5-3.5 3.5" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* 견본 카드 */}
      {(
        [
          ['우드 마루', 'ug1-wood', 26],
          ['포세린 타일', 'ug1-tile', 93],
          ['템바보드', 'ug1-ribs', 160],
        ] as const
      ).map(([name, fill, y]) => (
        <Card key={name} x={238} y={y} w={104} h={58}>
          <path d="M5 12a7 7 0 0 1 7-7h80a7 7 0 0 1 7 7v24H5Z" fill={`url(#${fill})`} />
          <T x={52} y={50.5} size={12} bold>
            {name}
          </T>
        </Card>
      ))}
      <g className="ug-pick">
        <rect x="236" y="24" width="108" height="62" rx="11" fill="none" stroke={C.accent} strokeWidth="2.6" />
        <circle cx="341" cy="28" r="8.5" fill={C.indigo} stroke="#fff" strokeWidth="1.6" />
        <path d="m337.2 28.2 2.7 2.7 5-5.3" stroke="#fff" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path d="M233 122q-12 10-20 6" stroke={C.accent} strokeWidth="2" fill="none" strokeLinecap="round" strokeDasharray="1 5" />
      <T x={126} y={225} size={12} fill={C.sub}>
        눌러서 바로 바꿔 보기
      </T>
    </Scene>
  );
}

const GESTURES: { name: string; what: string; art: ReactNode }[] = [
  {
    name: '가구 톡',
    what: '선택 → ↻ 90°',
    art: (
      <>
        <rect x="24" y="9" width="22" height="16" rx="2" fill={C.wood} stroke={C.accent} strokeWidth="1.8" />
        <circle className="ug-tap" cx="35" cy="19" r="7" fill="none" stroke={C.accent} strokeWidth="1.8" />
        <path d="M65 22a7 7 0 1 1 1.5-7M67 9.5v6h-6" stroke={C.accent} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Hand x={35} y={19} k={0.95} />
      </>
    ),
  },
  {
    name: '가구 끌기',
    what: '고른 뒤 옮기기',
    art: (
      <>
        <rect x="11" y="9" width="20" height="15" rx="2" fill="none" stroke={C.line} strokeWidth="1.3" strokeDasharray="3 2.5" />
        <path d="M34 16.5h13" stroke={C.accent} strokeWidth="1.8" strokeDasharray="3 3" />
        <g className="ug-slide-x">
          <rect x="50" y="9" width="20" height="15" rx="2" fill={C.wood} stroke={C.accent} strokeWidth="1.8" />
          <Hand x={60} y={18} k={0.95} />
        </g>
      </>
    ),
  },
  {
    name: '빈 곳 끌기',
    what: '화면 돌리기',
    art: (
      <>
        <path d="M22 14 40 6l18 8-18 8Z" fill={C.indigoPale} stroke={C.accent} strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M15 17c3 14 47 14 50 0" stroke={C.accent} strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="m10.5 21 4.3-5 4.7 4.5M60.5 20.5l4.7-4.5 4.3 5" stroke={C.accent} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <g className="ug-swing">
          <Hand x={40} y={24} k={0.8} />
        </g>
      </>
    ),
  },
  {
    name: '두 손가락 · 휠',
    what: '크게, 작게',
    art: (
      <>
        <g className="ug-pinch-a">
          <circle cx="27" cy="26" r="5.5" fill={C.indigoSoft} stroke={C.accent} strokeWidth="1.6" />
        </g>
        <g className="ug-pinch-b">
          <circle cx="45" cy="11" r="5.5" fill={C.indigoSoft} stroke={C.accent} strokeWidth="1.6" />
        </g>
        <path d="m18 34-5 4M13 33v5h5M54 3.5l4-3.5" stroke="none" />
        <path d="M20 32l-6 5M14 31.5V37h5.5M52 5.5 58 .5M52.5.5H58V6" stroke={C.accent} strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="59" y="14" width="13" height="21" rx="6.5" fill="#fff" stroke={C.ink} strokeWidth="1.4" />
        <path className="ug-wheel" d="M65.5 18.5v5" stroke={C.accent} strokeWidth="2.2" strokeLinecap="round" />
      </>
    ),
  },
];

/* ③ 2D · 3D 배치와 조작 */
export function ScenePlace() {
  const r = { x: 268, y: 53, s: 22 };
  return (
    <Scene id="ug2" label="2D 평면에서 책상을 끌면 3D 방에서도 같은 자리로 움직이는 모습과, 가구 톡, 가구 끌기, 빈 곳 끌기, 두 손가락 또는 휠 조작법">
      <Card x={12} y={10} w={152} h={144} r={11}>
        <rect x="8" y="8" width="26" height="16" rx="8" fill={C.indigo} />
        <T x={21} y={20} size={11} bold fill="#fff">
          2D
        </T>
        <g transform="translate(17 31)">
          <rect width="118" height="105" rx="2" fill="#a3b1c6" />
          <rect x="5" y="5" width="108" height="95" fill="#f7ecdb" />
          <path d="M35 5v95M65 5v95M95 5v95M5 35h108M5 65h108" stroke="#e8d8bd" strokeWidth=".8" />
          <rect x="56" y="-.5" width="36" height="6" fill="#e0f2fe" stroke="#38bdf8" />
          <PlanBed x={7} y={7} k={29} />
          <rect x="56" y="8" width="35" height="17.5" rx="2" fill="none" stroke={C.accent} strokeWidth="1.2" strokeDasharray="3 2.5" />
          <g className="ug-plan-move">
            <PlanDesk x={56} y={8} k={29} />
            <rect x="53.5" y="5.5" width="40" height="22.5" rx="3.5" fill="none" stroke={C.accent} strokeWidth="2" />
            <Hand x={76} y={17} k={1.25} />
          </g>
        </g>
      </Card>

      {/* 2D ↔ 3D */}
      <g>
        <circle cx="180" cy="82" r="17" fill={C.indigo} />
        <path d="M171 78h16M183 73.5l4.5 4.5M189 86h-16M177 90.5l-4.5-4.5" stroke="#fff" strokeWidth="2.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle className="ug-ring" cx="180" cy="82" r="17" fill="none" stroke={C.accent} strokeWidth="2" />
      </g>

      <Card x={196} y={10} w={152} h={144} r={11}>
        <rect x="118" y="8" width="26" height="16" rx="8" fill={C.indigo} />
        <T x={131} y={20} size={11} bold fill="#fff">
          3D
        </T>
      </Card>
      <IsoRoom {...r} h={1.55}>
        <IsoBed {...r} />
        <g className="ug-iso-move">
          <IsoDesk {...r} />
          <IsoChair {...r} />
        </g>
      </IsoRoom>

      {GESTURES.map((g, i) => (
        <Card key={g.name} x={12 + i * 85.3} y={164} w={80} h={78} r={9}>
          {g.art}
          <T x={40} y={56.5} size={11} bold fill={C.title}>
            {g.name}
          </T>
          <T x={40} y={70.5} size={10.5} fill={C.sub}>
            {g.what}
          </T>
        </Card>
      ))}
    </Scene>
  );
}

/* ④ 실내뷰와 채광 */
export function SceneSun() {
  return (
    <Scene id="ug3" label="방 안에서 창문을 바라본 모습. 해가 아침, 한낮, 노을 자리로 움직이며 바닥의 햇빛이 옮겨 가고, 밤에는 커튼박스 간접등이 켜짐">
      <defs>
        {(
          [
            ['noon', '#7cc4fb', '#dff1ff'],
            ['dawn', '#fcd9a6', '#fff3dc'],
            ['dusk', '#7c6bd6', '#fb9a63'],
            ['night', '#0f1b3d', '#33407a'],
          ] as const
        ).map(([n, a, b]) => (
          <linearGradient key={n} id={`ug3-${n}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        ))}
        <linearGradient id="ug3-ray" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd66b" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffd66b" stopOpacity=".12" />
        </linearGradient>
        <linearGradient id="ug3-cove" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd9a0" stopOpacity=".95" />
          <stop offset="1" stopColor="#ffd9a0" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="ug3-day" x1="0" x2="1">
          <stop offset="0" stopColor="#fcd9a6" />
          <stop offset=".4" stopColor="#ffd84d" />
          <stop offset=".72" stopColor="#fb8a5c" />
          <stop offset="1" stopColor="#1e2a5a" />
        </linearGradient>
        <clipPath id="ug3-room">
          <path d="M40 72H320V212H40Z" />
        </clipPath>
        <clipPath id="ug3-win">
          <rect x="136" y="98" width="88" height="54" />
        </clipPath>
      </defs>

      {/* 해가 지나는 길 */}
      <path d="M52 66Q180 -28 308 66" stroke="#f0b429" strokeWidth="1.7" strokeDasharray="2 5" fill="none" strokeLinecap="round" />
      {(
        [
          ['아침', 69, 54, 62, 32],
          ['한낮', 180, 19, 180, 42],
          ['노을', 291, 54, 300, 32],
        ] as const
      ).map(([n, cx, cy, tx, ty]) => (
        <g key={n}>
          <circle cx={cx} cy={cy} r="6" fill="#fff" stroke="#f0b429" strokeWidth="1.6" />
          <T x={tx} y={ty + 4} size={12} bold fill="var(--ug-sun, #b45309)">
            {n}
          </T>
        </g>
      ))}
      <g className="ug-sun">
        <g className="ug-sunbody">
          <circle cx="180" cy="19" r="15" fill="#ffd84d" opacity=".35" />
          <circle cx="180" cy="19" r="9.5" fill="#fbbf24" stroke="#fff" strokeWidth="1.8" />
        </g>
      </g>

      {/* 방: 천장, 옆벽, 뒷벽, 바닥 */}
      <g clipPath="url(#ug3-room)">
        <path d="M40 72H320L272 88H88Z" fill="#fbfcff" />
        <path d="M40 72 88 88v84L40 212Z" fill="#dfe4f0" />
        <path d="M320 72 272 88v84l48 40Z" fill="#e8ecf5" />
        <rect x="88" y="88" width="184" height="84" fill="#f3f5fa" />
        <path d="M88 172h184l48 40H40Z" fill="#e3c394" />
        <path d="M111 172 75 212M134 172l-24 40M157 172l-12 40M180 172v40M203 172l12 40M226 172l24 40M249 172l36 40" stroke="#c9a26c" strokeWidth=".9" />
        {/* 창밖 */}
        <g clipPath="url(#ug3-win)">
          <rect x="136" y="98" width="88" height="54" fill="url(#ug3-noon)" />
          <rect className="ug-dawn" x="136" y="98" width="88" height="54" fill="url(#ug3-dawn)" opacity="0" />
          <rect className="ug-dusk" x="136" y="98" width="88" height="54" fill="url(#ug3-dusk)" opacity="0" />
          <g className="ug-night" opacity="0">
            <rect x="136" y="98" width="88" height="54" fill="url(#ug3-night)" />
            <path d="M208 107a7 7 0 1 0 6 10 6 6 0 0 1-6-10Z" fill="#fef3c7" />
            <path d="M150 108v.1M166 116v.1M189 106v.1M156 122v.1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <path d="M136 152v-13h11v-7h12v9h10v-5h13v8h11v-14h12v9h9v-5h10v18Z" fill="#8ea4c4" opacity=".6" />
        </g>
        {/* 바닥에 떨어지는 빛 */}
        <g className="ug-light">
          <path d="M136 152h88l22 52H114Z" fill="url(#ug3-ray)" />
          <path d="M130 178h100l9 22H121Z" fill="#fff3b0" opacity=".85" />
          <path d="M180 178v22" stroke="#d9b574" strokeWidth="2.4" />
        </g>
        <rect x="136" y="98" width="88" height="54" fill="none" stroke="#fff" strokeWidth="4" />
        <path d="M180 98v54" stroke="#fff" strokeWidth="3" />
        <path d="M133 154.5h94" stroke="#cbd5e1" strokeWidth="3" />
        {/* 커튼 */}
        <path d="M110 93h22q-3 40 1 78h-23Z" fill="#c9d2e6" />
        <path d="M250 93h-22q3 40-1 78h23Z" fill="#c9d2e6" />
        <path d="M117 94v76M124 94q-1 40 0 76M243 94v76M236 94q1 40 0 76" stroke="#aab7d2" strokeWidth="1" fill="none" />
        {/* 침대와 화분 */}
        <path d="M40 176 92 168l10 9-28 35H40Z" fill="#a9bfd6" />
        <path d="M40 166l50-7 2 9-52 8Z" fill="#fff" />
        <path d="M74 212 102 177v9l-20 26Z" fill="#7f9ab8" />
        <path d="M262 184h16l-2.5 13h-11Z" fill="#fff" stroke="#cbd5e1" strokeWidth=".8" />
        <path d="M270 184q-13-7-10-22 9 6 10 20 1-17 12-23 4 17-12 25Z" fill="#5f9e76" />
        {/* 밤: 방은 어두워지고 커튼박스에서 빛이 내려옴 */}
        <g className="ug-night" opacity="0">
          <path d="M40 72H320V212H40Z" fill="#141c3f" opacity=".62" />
          <path d="M92 91h176l-10 50H102Z" fill="url(#ug3-cove)" />
          <path d="M88 88h184v4H88Z" fill="#fff1d6" />
          <path d="M100 172h160l28 26H72Z" fill="#ffcf8a" opacity=".16" />
        </g>
        <path d="M88 83.5h184v5H88Z" fill="#fff" stroke="#d5dbe8" strokeWidth=".6" />
      </g>
      <path d="M40 72H320V212H40Z" fill="none" stroke="#cbd5e1" strokeWidth="1.2" />
      <g>
        <rect x="46" y="78" width="46" height="19" rx="9.5" fill={C.indigo} />
        <T x={69} y={91.5} size={11.5} bold fill="#fff">
          실내뷰
        </T>
      </g>

      {/* 재생 막대 */}
      <circle cx="54" cy="231" r="11.5" fill={C.indigo} />
      <path d="m50.5 225.5 9 5.5-9 5.5Z" fill="#fff" />
      <rect x="76" y="227.5" width="210" height="7" rx="3.5" fill="url(#ug3-day)" />
      <g className="ug-knob">
        <circle cx="160" cy="231" r="8" fill="#fff" stroke={C.accent} strokeWidth="3" />
      </g>
      <T x={307} y={235.5} size={12} bold fill={C.title}>
        밤
      </T>
    </Scene>
  );
}

/* ⑤ 원룸 템플릿과 가구 찾기 */
export function SceneShop() {
  const r = { x: 86, y: 148, s: 50 };
  const { at } = iso(r.x, r.y, r.s);
  const p = (v: [number, number, number]) => at(v).split(',').map(Number) as [number, number];
  const [ax, ay] = p([0, -0.14, 0.74]);
  const [bx, by] = p([1.2, -0.14, 0.74]);
  const [cx, cy] = p([1.34, 0, 0.74]);
  const [dx, dy] = p([1.34, 0.6, 0.74]);
  return (
    <Scene id="ug4" label="원룸 템플릿의 방을 불러와 놓은 책상에 120×60cm 치수가 붙고, 같은 크기의 실제 상품 카드로 이어지는 모습">
      <T x={12} y={19} size={12} bold fill={C.title} anchor="start">
        원룸 템플릿
      </T>
      {(
        [
          ['#fdf6ec', '#ead2ae', C.wood],
          ['#eef0f5', '#c3cad8', '#64748b'],
          ['#f3efe9', '#b98a56', '#6b8f71'],
        ] as const
      ).map(([wall, floor, deco], i) => (
        <Card key={wall} x={12 + i * 57} y={27} w={51} h={42} r={7}>
          <path d="M3 9a6 6 0 0 1 6-6h33a6 6 0 0 1 6 6v18H3Z" fill={wall} />
          <path d="M3 27h45v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6Z" fill={floor} />
          <rect x="8" y="20" width="19" height="11" rx="2" fill="#fff" stroke="#cbd5e1" strokeWidth=".7" />
          <rect x="8" y="24" width="19" height="7" rx="1.5" fill={deco} />
          <rect x="33" y="8" width="9" height="11" rx="1" fill="#bfe0fb" stroke="#fff" />
          <path d="M37.5 31v-7M34 24h7l-1.5-5h-4Z" stroke={deco} strokeWidth="1.3" fill={deco} />
        </Card>
      ))}
      <g className="ug-pick-room">
        <rect x="10" y="25" width="55" height="46" rx="9" fill="none" stroke={C.accent} strokeWidth="2.4" />
      </g>
      <path className="ug-flow" d="M24 77q-8 38 14 58" stroke={C.accent} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeDasharray="5 5" />

      {/* 놓은 책상 */}
      <ellipse cx="98" cy="180" rx="80" ry="36" fill="#e9d3b0" />
      <ellipse cx="98" cy="180" rx="80" ry="36" fill="none" stroke="#d8bb8d" />
      <IsoDesk {...r} at={[0, 0, 0]} />
      <IsoChair {...r} at={[0.42, 0.62, 0]} />
      <path d={`M${ax} ${ay}L${bx} ${by}M${cx} ${cy}L${dx} ${dy}`} stroke={C.accent} strokeWidth="2" strokeLinecap="round" />
      {[ax, bx, cx, dx].map((v, i) => (
        <circle key={i} cx={v} cy={[ay, by, cy, dy][i]} r="2.6" fill={C.accent} />
      ))}
      <g className="ug-tag">
        <path d="M108 108v-9" stroke={C.accent} strokeWidth="1.8" />
        <rect x="64" y="77" width="88" height="23" rx="11.5" fill={C.indigo} />
        <T x={108} y={93} size={13} bold fill="#fff">
          120×60cm
        </T>
      </g>
      <T x={98} y={238} size={12} fill={C.sub}>
        내가 놓은 책상
      </T>

      <path className="ug-flow" d="M176 160h25" stroke={C.accent} strokeWidth="3" strokeLinecap="round" strokeDasharray="6 6" />
      <path d="m199 151 11 9-11 9Z" fill={C.accent} />

      {/* 상품 카드 */}
      <Card x={217} y={22} w={131} h={216} r={13}>
        <path d="M6 18A12 12 0 0 1 18 6h95a12 12 0 0 1 12 12v80H6Z" fill="#f6f1ea" />
        <g transform="translate(-169 -53)">
          <IsoDesk x={222} y={118} s={35} at={[0, 0, 0]} top={['#e8cfa9', '#a97b49', '#c89c69']} />
        </g>
        <rect x="12" y="12" width="78" height="20" rx="10" fill={C.indigo} />
        <T x={51} y={26} size={11.5} bold fill="#fff">
          RoomGrid 픽
        </T>
        <T x={12} y={119} size={13} bold fill={C.title} anchor="start">
          원목 책상
        </T>
        <rect x="12" y="128" width="107" height="24" rx="7" fill="#ecfdf5" />
        <path className="ug-check" d="m19 140 3.5 3.5 6.5-7" stroke="#059669" strokeWidth="2.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <T x={31} y={144} size={10.5} bold fill="#047857" anchor="start">
          120×60 크기 맞음
        </T>
        <rect x="12" y="172" width="107" height="31" rx="9" fill={C.indigo} />
        <T x={65.5} y={192} size={12.5} bold fill="#fff">
          상품 보러 가기
        </T>
        <path d="M12 162h60" stroke={C.cardLine} strokeWidth="5" strokeLinecap="round" />
      </Card>
    </Scene>
  );
}

function QrMark({ x, y, k }: { x: number; y: number; k: number }) {
  const eye = (a: number, b: number) => (
    <g key={`${a}${b}`}>
      <rect x={a} y={b} width="7" height="7" rx="1" fill={C.ink} />
      <rect x={a + 1.5} y={b + 1.5} width="4" height="4" fill="#fff" />
      <rect x={a + 2.5} y={b + 2.5} width="2" height="2" fill={C.ink} />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <rect x="-2" y="-2" width="23" height="23" rx="2.5" fill="#fff" />
      {eye(0, 0)}
      {eye(12, 0)}
      {eye(0, 12)}
      <path d="M9 0h1v3H9zM8 5h3v1H8zM0 9h3v1H0zM5 9h2v2H5zM9 8h2v3H9zM13 9h2v1h-2zM17 8h2v3h-2zM9 13h2v2H9zM12 12h3v3h-3zM17 13h2v2h-2zM8 17h3v2H8zM13 17h2v2h-2zM16 16h3v1h-3zM17 18h2v1h-2z" fill={C.ink} />
    </g>
  );
}

/* ⑥ 저장 · 4컷 · 공유 */
export function SceneShare() {
  return (
    <Scene id="ug5" label="평면도와 3D 화면 세 장을 모은 4컷 이미지, 여러 방을 모아 둔 내 방 저장함, 링크와 QR 공유">
      {/* 4컷 시트 */}
      <g className="ug-float">
        <g transform="rotate(-3 105 122)">
          <Card x={16} y={20} w={178} h={204} r={11}>
            <rect x="11" y="10" width="14" height="14" rx="4" fill={C.indigo} />
            <path d="m18 13 4.5 2.4v4L18 21.5l-4.5-2.1v-4Z" fill="#fff" />
            <T x={31} y={21.5} size={12} bold fill={C.title} anchor="start">
              내 방 4컷
            </T>
            <g transform="translate(10 32)">
              <rect width="76" height="76" rx="5" fill="#f1f5f9" />
              <rect x="7" y="9" width="62" height="58" fill="#a3b1c6" />
              <rect x="10" y="12" width="56" height="52" fill="#f7ecdb" />
              <PlanBed x={11} y={13} k={16} />
              <PlanDesk x={41} y={13} k={16} />
            </g>
            <g transform="translate(92 32)">
              <rect width="76" height="76" rx="5" fill="#e0e7ff" />
              <IsoRoom x={38} y={22} s={12} h={1.3}>
                <IsoBed x={38} y={22} s={12} />
                <IsoDesk x={38} y={22} s={12} />
              </IsoRoom>
            </g>
            <g transform="translate(10 114)">
              <rect width="76" height="76" rx="5" fill="#ede9fe" />
              <rect x="10" y="9" width="56" height="58" rx="2" fill="#ead2ae" stroke="#fff" strokeWidth="3" />
              <path d="M12 24h52M12 38h52M12 52h52" stroke="#d3b283" strokeWidth=".8" />
              <rect x="13" y="12" width="18" height="33" rx="2" fill="#fff" />
              <rect x="13" y="24" width="18" height="21" rx="2" fill={C.cloth} />
              <rect x="42" y="13" width="20" height="10" rx="1.5" fill={C.woodDark} />
              <circle cx="52" cy="29" r="4.5" fill="#6366f1" />
              <path d="M36 64 66 46v18Z" fill="#fff3b0" opacity=".8" />
            </g>
            <g transform="translate(92 114)">
              <rect width="76" height="76" rx="5" fill="#f3f5fa" />
              <path d="M0 52h76v19a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5Z" fill="#e3c394" />
              <rect x="22" y="13" width="34" height="25" fill="#bfe0fb" stroke="#fff" strokeWidth="3" />
              <path d="M39 13v25" stroke="#fff" strokeWidth="2" />
              <path d="M30 56h28l9 16H26Z" fill="#fff3b0" opacity=".85" />
              <rect x="14" y="44" width="34" height="4" fill={C.woodDark} />
              <path d="M17 48v14M45 48v14" stroke={C.woodDeep} strokeWidth="2.4" />
              <rect x="26" y="35" width="12" height="8" rx="1" fill="#334155" />
            </g>
          </Card>
        </g>
      </g>

      {/* 저장함 */}
      <T x={214} y={27} size={12} bold fill={C.title} anchor="start">
        내 방 저장함
      </T>
      {(
        [
          ['창가 책상', 35, '#e0e7ff'],
          ['넓은 침대', 79, '#fdf0dc'],
        ] as const
      ).map(([name, y, bg], i) => (
        <Card key={name} x={212} y={y} w={136} h={39} r={9}>
          <rect x="5" y="5" width="36" height="29" rx="5" fill={bg} />
          <IsoRoom x={23} y={12} s={5.2} h={1.1} planks={false}>
            {i === 0 ? <IsoDesk x={23} y={12} s={5.2} /> : <IsoBed x={23} y={12} s={5.2} at={[1.2, 0.05, 0]} />}
          </IsoRoom>
          <T x={49} y={18} size={12} bold fill={C.title} anchor="start">
            {name}
          </T>
          <T x={49} y={31} size={10.5} fill={C.ok} anchor="start">
            ✓ 저장됨
          </T>
        </Card>
      ))}
      <g className="ug-pop">
        <rect x="262" y="122" width="86" height="20" rx="10" fill="#d1fae5" />
        <T x={305} y={136} size={11.5} bold fill="#047857">
          ✓ 자동 저장
        </T>
      </g>

      {/* 공유 */}
      <Card x={212} y={150} w={64} h={76} r={11}>
        <circle cx="32" cy="29" r="19" fill={C.indigoPale} />
        <g transform="rotate(-45 32 29)" stroke={C.accent} strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M29 23.5h-5a5.5 5.5 0 0 0 0 11h5M35 23.5h5a5.5 5.5 0 0 1 0 11h-5M27 29h10" />
        </g>
        <T x={32} y={65} size={12} bold>
          링크
        </T>
      </Card>
      <Card x={284} y={150} w={64} h={76} r={11}>
        <QrMark x={14} y={11} k={1.9} />
        <T x={32} y={65} size={12} bold>
          QR
        </T>
      </Card>
    </Scene>
  );
}

/** 움직임. 지금 보는 장만 움직이고, 움직임을 줄이도록 설정한 기기에서는 멈춘 그림 */
export const SCENE_CSS = `
.dark{--ug-fill:#5f62ef;--ug-accent:#818cf8;--ug-pale:#363e7c;--ug-title:#f8fafc;--ug-text:#e2e8f0;--ug-sub:#cbd5e1;--ug-ok:#6ee7b7;--ug-card:#1e293b;--ug-card-line:#46566f;--ug-glow:#26314a;--ug-sun:#fcd34d;--ug-bar:#0f172a;--ug-pill:#2b3a52;--ug-on:#5f62ef;--ug-ontext:#fff}
@keyframes ug-pick{0%,28%{transform:translateY(0)}34%,61%{transform:translateY(67px)}67%,94%{transform:translateY(134px)}100%{transform:translateY(0)}}
@keyframes ug-tile{0%,29%,95%,100%{opacity:0}34%,90%{opacity:1}}
@keyframes ug-tambour{0%,62%,96%,100%{opacity:0}67%,92%{opacity:1}}
@keyframes ug-nudge{0%,100%{transform:translateX(-3px)}50%{transform:translateX(3px)}}
@keyframes ug-plan{0%,15%,92%,100%{transform:translate(0,0)}45%,75%{transform:translate(0,38px)}}
@keyframes ug-iso{0%,15%,92%,100%{transform:translate(0,0)}45%,75%{transform:translate(-24.96px,14.41px)}}
@keyframes ug-ring{0%{transform:scale(1);opacity:.7}70%,100%{transform:scale(1.6);opacity:0}}
@keyframes ug-tap{0%{transform:scale(.4);opacity:1}70%,100%{transform:scale(1.7);opacity:0}}
@keyframes ug-slide-x{0%,12%{transform:translateX(-30px)}60%,100%{transform:translateX(0)}}
@keyframes ug-swing{0%,100%{transform:translateX(-13px)}50%{transform:translateX(13px)}}
@keyframes ug-pa{0%,100%{transform:translate(5px,-4px)}50%{transform:translate(-2px,2px)}}
@keyframes ug-pb{0%,100%{transform:translate(-5px,4px)}50%{transform:translate(2px,-2px)}}
@keyframes ug-wheel{0%,100%{transform:translateY(-1px)}50%{transform:translateY(5px)}}
@keyframes ug-sun{0%{offset-distance:7%}62%,100%{offset-distance:93%}}
@keyframes ug-sunfade{0%,58%{opacity:1}66%,97%{opacity:0}100%{opacity:1}}
@keyframes ug-knob{0%{transform:translateX(-78px)}62%{transform:translateX(66px)}72%,97%{transform:translateX(120px)}100%{transform:translateX(-78px)}}
@keyframes ug-light{0%{transform:skewX(34deg);opacity:.75}31%{transform:skewX(0);opacity:1}58%{transform:skewX(-34deg);opacity:.8}66%,97%{transform:skewX(-36deg);opacity:0}100%{transform:skewX(34deg);opacity:.75}}
@keyframes ug-dawn{0%{opacity:1}22%,97%{opacity:0}100%{opacity:1}}
@keyframes ug-dusk{0%,38%{opacity:0}56%,64%{opacity:1}74%,100%{opacity:0}}
@keyframes ug-night{0%,60%{opacity:0}72%,94%{opacity:1}100%{opacity:0}}
@keyframes ug-pickroom{0%,30%{transform:translateX(0)}36%,63%{transform:translateX(57px)}69%,95%{transform:translateX(114px)}100%{transform:translateX(0)}}
@keyframes ug-flow{to{stroke-dashoffset:-20}}
@keyframes ug-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes ug-check{0%{stroke-dashoffset:16}25%,100%{stroke-dashoffset:0}}
@keyframes ug-pop{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
[data-on] .ug-pick{animation:ug-pick 9s ease-in-out infinite}
[data-on] .ug-tile{animation:ug-tile 9s ease-in-out infinite}
.ug-tambour{opacity:0}
[data-on] .ug-tambour{animation:ug-tambour 9s ease-in-out infinite}
[data-on] .ug-nudge{animation:ug-nudge 1.6s ease-in-out infinite}
[data-on] .ug-plan-move{animation:ug-plan 4.5s ease-in-out infinite}
[data-on] .ug-iso-move{animation:ug-iso 4.5s ease-in-out infinite}
.ug-ring,.ug-tap,.ug-pop{transform-box:fill-box;transform-origin:center}
[data-on] .ug-ring{animation:ug-ring 1.8s ease-out infinite}
[data-on] .ug-tap{animation:ug-tap 1.8s ease-out infinite}
[data-on] .ug-slide-x{animation:ug-slide-x 2.4s ease-in-out infinite}
[data-on] .ug-swing{animation:ug-swing 2.6s ease-in-out infinite}
[data-on] .ug-pinch-a{animation:ug-pa 2.2s ease-in-out infinite}
[data-on] .ug-pinch-b{animation:ug-pb 2.2s ease-in-out infinite}
[data-on] .ug-wheel{animation:ug-wheel 1.4s ease-in-out infinite}
.ug-sun{transform:none}
[data-on] .ug-sun{offset-path:path('M-128 47Q0 -47 128 47');offset-rotate:0deg;transform-origin:0 0;animation:ug-sun 12s linear infinite}
[data-on] .ug-sunbody{animation:ug-sunfade 12s linear infinite}
[data-on] .ug-knob{animation:ug-knob 12s linear infinite}
.ug-light{transform-box:view-box;transform-origin:180px 152px}
[data-on] .ug-light{animation:ug-light 12s linear infinite}
[data-on] .ug-dawn{animation:ug-dawn 12s linear infinite}
[data-on] .ug-dusk{animation:ug-dusk 12s linear infinite}
[data-on] .ug-night{animation:ug-night 12s linear infinite}
[data-on] .ug-pick-room{animation:ug-pickroom 7.5s ease-in-out infinite}
[data-on] .ug-flow{animation:ug-flow 1.2s linear infinite}
[data-on] .ug-tag,[data-on] .ug-float{animation:ug-bob 3s ease-in-out infinite}
.ug-check{stroke-dasharray:16}
[data-on] .ug-check{animation:ug-check 3s ease-out infinite}
[data-on] .ug-pop{animation:ug-pop 2.4s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){[data-on] [class*=ug-]{animation:none!important}}
`;
