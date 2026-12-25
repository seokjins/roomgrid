import type { ReactNode } from 'react';

/**
 * 사용법 그림의 색: 인디고 · 웜 우드 · 화이트.
 * var(...) 는 다크모드에서 바뀌는 색(scenes.tsx 의 .dark), 쉼표 뒤가 라이트. 방과 가구처럼 그려진 물건의 색은 두 테마에서 같음
 */
export const C = {
  /** 흰 글자나 흰 그림을 얹는 바탕 */
  indigo: 'var(--ug-fill, #4f46e5)',
  /** 선과 화살표 */
  accent: 'var(--ug-accent, #4f46e5)',
  indigoSoft: '#c7d2fe',
  indigoPale: 'var(--ug-pale, #eef2ff)',
  /** 물건의 윤곽선 */
  ink: '#1e293b',
  /** 카드와 바탕 위의 글자: 제목 · 본문 · 보조 */
  title: 'var(--ug-title, #1e293b)',
  text: 'var(--ug-text, #334155)',
  sub: 'var(--ug-sub, #526074)',
  ok: 'var(--ug-ok, #047857)',
  card: 'var(--ug-card, #fff)',
  cardLine: 'var(--ug-card-line, #dbe2ee)',
  line: '#94a3b8',
  pale: '#e2e8f0',
  wood: '#d9b382',
  woodDark: '#b98a56',
  woodDeep: '#8f6538',
  cloth: '#a9bfd6',
  clothDark: '#86a1bd',
  white: '#ffffff',
};

type P3 = [number, number, number];
type Faces = [top: string, right: string, left: string];

/** 비스듬히 내려다본 3D 좌표. x 는 오른쪽 아래, y 는 왼쪽 아래, z 는 위 (단위 m) */
export function iso(ox: number, oy: number, s: number) {
  const at = ([x, y, z]: P3) => `${(ox + (x - y) * 0.866 * s).toFixed(1)},${(oy + (x + y) * 0.5 * s - z * s).toFixed(1)}`;
  const face = (points: P3[], fill: string, key: string) => <polygon key={key} points={points.map(at).join(' ')} fill={fill} stroke={fill} strokeWidth={0.4} strokeLinejoin="round" />;
  /** 상자: 놓인 자리 x, y, z 와 크기 w, d, h */
  const box = ([x, y, z]: P3, [w, d, h]: P3, [top, right, left]: Faces, key = `${x},${y},${z}`) => (
    <g key={key}>
      {face([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], right, 'r')}
      {face([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], left, 'l')}
      {face([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], top, 't')}
    </g>
  );
  return { at, face, box };
}

const WOOD: Faces = [C.wood, C.woodDeep, C.woodDark];
const LEG: Faces = ['#475569', '#334155', '#475569'];

/** 방 한 칸: 바닥, 두 벽, 창문. 가구는 children 으로 */
export function IsoRoom({ x, y, s, w = 3.6, d = 3.2, h = 1.7, floor = '#ead2ae', planks = true, children }: { x: number; y: number; s: number; w?: number; d?: number; h?: number; floor?: string; planks?: boolean; children?: ReactNode }) {
  const { at, face } = iso(x, y, s);
  return (
    <g>
      {face([[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]], floor, 'floor')}
      {planks &&
        Array.from({ length: 7 }, (_, i) => ((i + 1) * d) / 8).map((v) => <polyline key={v} points={`${at([0, v, 0])} ${at([w, v, 0])}`} stroke="#d3b283" strokeWidth={0.7} fill="none" />)}
      {face([[0, 0, 0], [w, 0, 0], [w, 0, h], [0, 0, h]], '#f4f5fa', 'wallA')}
      {face([[0, 0, 0], [0, d, 0], [0, d, h], [0, 0, h]], '#e3e7f2', 'wallB')}
      <polyline points={`${at([0, d, h])} ${at([0, 0, h])} ${at([w, 0, h])}`} fill="none" stroke="#fff" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
      <polyline points={`${at([0, d, 0])} ${at([0, 0, 0])} ${at([w, 0, 0])}`} fill="none" stroke="#cbd5e1" strokeWidth={0.8} />
      <polygon points={[[1.7, 0, 0.75], [2.9, 0, 0.75], [2.9, 0, 1.45], [1.7, 0, 1.45]].map((p) => at(p as P3)).join(' ')} fill="#bfe0fb" stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
      <polyline points={`${at([2.3, 0, 0.75])} ${at([2.3, 0, 1.45])}`} stroke="#fff" strokeWidth={1.6} />
      {children}
    </g>
  );
}

export function IsoBed({ x, y, s, at = [0.05, 0.05, 0] }: { x: number; y: number; s: number; at?: P3 }) {
  const { box } = iso(x, y, s);
  const [a, b] = at;
  return (
    <g>
      {box([a, b, 0], [1.05, 0.1, 0.85], WOOD)}
      {box([a, b + 0.1, 0.05], [1.05, 1.9, 0.2], WOOD, 'frame')}
      {box([a + 0.02, b + 0.1, 0.25], [1.01, 1.86, 0.2], ['#ffffff', '#d8dfea', '#e8edf5'], 'mattress')}
      {box([a + 0.01, b + 0.75, 0.27], [1.03, 1.23, 0.2], [C.cloth, '#6f8ba9', C.clothDark], 'blanket')}
      {box([a + 0.2, b + 0.18, 0.45], [0.66, 0.36, 0.1], ['#ffffff', '#cfd8e6', '#e2e8f0'], 'pillow')}
    </g>
  );
}

export function IsoDesk({ x, y, s, at = [1.7, 0.12, 0], top = WOOD }: { x: number; y: number; s: number; at?: P3; top?: Faces }) {
  const { box } = iso(x, y, s);
  const [a, b] = at;
  const legs: P3[] = [[a + 0.04, b + 0.04, 0], [a + 1.1, b + 0.04, 0], [a + 0.04, b + 0.5, 0], [a + 1.1, b + 0.5, 0]];
  return (
    <g>
      {legs.map((p) => box(p, [0.06, 0.06, 0.68], LEG))}
      {box([a, b, 0.68], [1.2, 0.6, 0.06], top, 'top')}
      {box([a + 0.38, b + 0.1, 0.74], [0.46, 0.04, 0.3], ['#475569', '#1e293b', '#334155'], 'screen')}
      {box([a + 0.36, b + 0.24, 0.74], [0.5, 0.2, 0.02], ['#cbd5e1', '#94a3b8', '#94a3b8'], 'keys')}
      {box([a + 0.98, b + 0.16, 0.74], [0.1, 0.1, 0.14], ['#ffffff', '#c7d2fe', '#e0e7ff'], 'cup')}
    </g>
  );
}

export function IsoChair({ x, y, s, at = [2.1, 0.85, 0] }: { x: number; y: number; s: number; at?: P3 }) {
  const { box } = iso(x, y, s);
  const [a, b] = at;
  return (
    <g>
      {box([a + 0.18, b + 0.16, 0], [0.08, 0.08, 0.4], LEG, 'leg')}
      {box([a, b, 0.4], [0.44, 0.42, 0.08], ['#6366f1', '#3730a3', '#4338ca'], 'seat')}
      {box([a, b + 0.38, 0.48], [0.44, 0.06, 0.42], ['#818cf8', '#3730a3', '#4f46e5'], 'back')}
    </g>
  );
}

/** 위에서 본 가구 (평면도) */
export function PlanBed({ x, y, k }: { x: number; y: number; k: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={1.05 * k} height={2 * k} rx={2} fill="#fff" stroke={C.ink} strokeWidth={1.1} />
      <rect width={1.05 * k} height={0.1 * k} fill={C.woodDark} />
      <rect x={0.17 * k} y={0.2 * k} width={0.7 * k} height={0.36 * k} rx={3} fill="#eef2f7" stroke={C.line} strokeWidth={0.8} />
      <path d={`M0 ${0.75 * k}h${1.05 * k}v${1.22 * k}a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2Z`} fill={C.cloth} stroke={C.ink} strokeWidth={1.1} />
    </g>
  );
}

export function PlanDesk({ x, y, k }: { x: number; y: number; k: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={0.4 * k} y={0.66 * k} width={0.42 * k} height={0.4 * k} rx={4} fill="#818cf8" stroke={C.ink} strokeWidth={1} />
      <rect width={1.2 * k} height={0.6 * k} rx={2} fill={C.wood} stroke={C.ink} strokeWidth={1.1} />
      <rect x={0.36 * k} y={0.1 * k} width={0.5 * k} height={0.07 * k} fill="#475569" />
      <rect x={0.38 * k} y={0.28 * k} width={0.44 * k} height={0.16 * k} rx={1} fill="#f1f5f9" stroke={C.line} strokeWidth={0.6} />
    </g>
  );
}

/** 치수선: 양 끝 화살표와 가운데 글자 */
export function Dim({ x1, y1, x2, y2, label, size = 12 }: { x1: number; y1: number; x2: number; y2: number; label: string; size?: number }) {
  const a = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const w = [...label].reduce((sum, c) => sum + (c > '가' ? 0.95 : 0.6), 0) * size + 14;
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={C.accent} strokeWidth={1.6} />
      <path d="M0 0l6-3.4v6.8Z" fill={C.accent} transform={`translate(${x1} ${y1}) rotate(${a})`} />
      <path d="M0 0l-6-3.4v6.8Z" fill={C.accent} transform={`translate(${x2} ${y2}) rotate(${a})`} />
      <g transform={`translate(${mx} ${my}) rotate(${Math.abs(a) === 90 ? -90 : a})`}>
        <rect x={-w / 2} y={-size * 0.75} width={w} height={size * 1.5} rx={size * 0.75} fill={C.indigo} />
        <text textAnchor="middle" y={size * 0.36} fontSize={size} fontWeight={700} fill="#fff">
          {label}
        </text>
      </g>
    </g>
  );
}

export function Card({ x, y, w, h, r = 9, children, fill = C.card, stroke = C.cardLine }: { x: number; y: number; w: number; h: number; r?: number; children?: ReactNode; fill?: string; stroke?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={0} y={2.5} width={w} height={h} rx={r} fill="#312e81" opacity={0.09} />
      <rect width={w} height={h} rx={r} fill={fill} stroke={stroke} />
      {children}
    </g>
  );
}

export function T({ x, y, size = 12, bold = false, fill = C.text, anchor = 'middle', children }: { x: number; y: number; size?: number; bold?: boolean; fill?: string; anchor?: 'start' | 'middle' | 'end'; children: string }) {
  return (
    <text x={x} y={y} fontSize={size} fontWeight={bold ? 700 : 500} fill={fill} textAnchor={anchor}>
      {children}
    </text>
  );
}

/** 검지로 누르는 손. (x, y) 가 손끝 */
export function Hand({ x, y, k = 1, className }: { x: number; y: number; k?: number; className?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k}) translate(-10.7 -4)`}>
      <path
        className={className}
        d="M9 15.4V5.5a1.75 1.75 0 0 1 3.5 0v5a1.6 1.6 0 0 1 3.2.2v.6a1.6 1.6 0 0 1 3.2.2v4a6 6 0 0 1-6 6h-1.6a6 6 0 0 1-4.7-2.3l-2.9-3.6a1.7 1.7 0 0 1 2.6-2.1Z"
        fill="#fff"
        stroke={C.ink}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </g>
  );
}
