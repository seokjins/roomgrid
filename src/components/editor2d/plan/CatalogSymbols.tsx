import { FURNITURE_CATALOG } from '../../../data/furnitureCatalog';
import { cornerDeskParts, drawerColumns, flutedPanes, isRoundRug, mirrorLeans, sinkLayout, slatLayout, sofaSeats, wallMode } from '../../../lib/furnitureSize';
import { doorPillars, doorSpan, slidePanels, swingLeaves, type DoorSpan } from '../../../lib/innerDoor';
import { isBarLamp } from '../../../lib/tabletop';
import type { Furniture, FurnitureType, InnerDoor, LightTone, PlantStyle, Rect } from '../../../types/layout';
import { DiningTable, MobileTv, ShoeRack, Sink, StandAC, WallAC, Washer } from './HomeSymbols';
import { Armchair, Beanbag, DiningChair, RAIL, RoundStool, SquareStool, armOf, backOf } from './SeatSymbols';
import { DANGER, INK, LINE, PLAN_ID, THIN } from './planStyle';

/**
 * 확장 카탈로그 탑뷰 심볼 (회전 전 로컬 좌표, 중심 원점, 앞면 = +y, 단위 cm).
 * 다리·문짝·쿠션 같은 부재는 실제 크기로 그려 가구가 커져도 늘어나 보이지 않게 한다.
 */

export interface SymbolProps {
  w: number;
  d: number;
  /** 외곽 채움·선 (충돌·선택 색 포함) */
  fill: string;
  stroke: string;
  strokeWidth: number;
  /** 세부 선 굵기 (cm) */
  thin: number;
  plantStyle?: PlantStyle;
  /** 높이에 따라 모양이 달라지는 것(세탁기 타워·바 테이블)에만 씀 */
  h?: number;
  /** 내부 벽의 방문·개구부와, 여닫이가 도는 자리를 가구가 막고 있는지 */
  door?: InnerDoor;
  doorBlocked?: boolean;
  /** 책상 스탠드의 전원·빛 색 */
  isOn?: boolean;
  lightTone?: LightTone;
}

const LEAF = '#a9c79a';
const LEAF_LINE = '#5f7f55';

function Mattress({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const pillows = w >= 125 ? 2 : 1;
  const pw = Math.min(62, (w - 16) / pillows - 4);
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={3} fill="#f8fafc" stroke={stroke} strokeWidth={strokeWidth} />
      <rect x={-hw + 4} y={-hd + 4} width={w - 8} height={d - 8} rx={7} fill="#ffffff" stroke={LINE} strokeWidth={thin} />
      {Array.from({ length: pillows }, (_, i) => (
        <rect key={i} x={(pillows === 1 ? 0 : (i ? 1 : -1) * (pw / 2 + 3)) - pw / 2} y={-hd + 11} width={pw} height={33} rx={7} fill="#ffffff" stroke={LINE} strokeWidth={thin} />
      ))}
      <path d={`M ${-hw + 4} ${-hd + 56} H ${hw - 4} V ${hd - 11} Q ${hw - 4} ${hd - 4} ${hw - 11} ${hd - 4} H ${-hw + 11} Q ${-hw + 4} ${hd - 4} ${-hw + 4} ${hd - 11} Z`} fill={fill} stroke={LINE} strokeWidth={thin} />
      <line x1={-hw + 4} y1={-hd + 66} x2={hw - 4} y2={-hd + 66} stroke={THIN} strokeWidth={thin} />
    </>
  );
}

/** 소파·소파베드 공통: 뒤쪽 등받이 + (소파만) 양옆 팔걸이 + 좌방석 분할 */
function SofaBase({ w, d, fill, stroke, strokeWidth, thin, arm }: SymbolProps & { arm: number }) {
  const hw = w / 2;
  const hd = d / 2;
  const back = Math.min(20, d * 0.24);
  const seats = arm ? sofaSeats(w) : w < 130 ? 1 : 2;
  const sw = (w - arm * 2) / seats;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={7} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <line x1={-hw + arm} y1={-hd + back} x2={hw - arm} y2={-hd + back} stroke={LINE} strokeWidth={thin * 1.3} />
      {arm > 0 && [-1, 1].map((s) => <rect key={s} x={s < 0 ? -hw + 1.5 : hw - arm} y={-hd + 3} width={arm - 1.5} height={d - 6} rx={5} fill="#ffffff" fillOpacity={0.45} stroke={LINE} strokeWidth={thin} />)}
      {Array.from({ length: seats }, (_, i) => (
        <rect key={i} x={-hw + arm + sw * i + 1.5} y={-hd + back + 2} width={sw - 3} height={d - back - 5} rx={5} fill="#ffffff" fillOpacity={0.35} stroke={LINE} strokeWidth={thin} />
      ))}
      {Array.from({ length: seats }, (_, i) => (
        <rect key={`b${i}`} x={-hw + arm + sw * i + 2.5} y={-hd + 3} width={sw - 5} height={back - 4} rx={4} fill="none" stroke={THIN} strokeWidth={thin} />
      ))}
    </>
  );
}

const Sofa = (p: SymbolProps) => <SofaBase {...p} arm={sofaArm(p.w)} />;
const sofaArm = (w: number) => Math.min(16, w * 0.12);

function SofaBed(p: SymbolProps) {
  const { w, d, thin } = p;
  return (
    <>
      <SofaBase {...p} arm={0} />
      {/* 펼쳐지는 침대 좌판 */}
      <path d={`M ${-w / 2 + 6} ${d / 2 - 12} H ${w / 2 - 6}`} stroke={LINE} strokeWidth={thin} strokeDasharray="5 3" />
      <path d={`M -5 ${d / 2 - 9} H 5 L 0 ${d / 2 - 4} Z`} fill={LINE} />
    </>
  );
}

function CornerDesk({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const { main, side } = cornerDeskParts(w, d);
  const x1 = main.x + main.w;
  const y1 = main.y + main.h;
  const y2 = side.y + side.h;
  const cx = -side.w / 2;
  return (
    <>
      {/* 안쪽 빈 자리도 눌러서 잡을 수 있게 투명하게 채움 */}
      <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="#ffffff" fillOpacity={0.01} />
      <path d={`M ${main.x} ${main.y} H ${x1} V ${y2} H ${side.x} V ${y1} H ${main.x} Z`} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <line x1={side.x} y1={y1} x2={x1} y2={y1} stroke={THIN} strokeWidth={thin} />
      <g stroke={LINE} strokeWidth={thin}>
        <rect x={cx - 10} y={main.y + 5} width={20} height={11} rx={2} fill="#ffffff" />
        <rect x={cx - 27} y={main.y + 8} width={54} height={3.4} rx={1} fill="#334155" />
        <rect x={side.x + side.w / 2 - 9} y={side.y + 6} width={18} height={Math.min(24, side.h - 10)} rx={1} fill="#ffffff" />
      </g>
    </>
  );
}

function Trolley({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={4} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <rect x={-hw + 3} y={-hd + 3} width={w - 6} height={d - 6} rx={2.5} fill="none" stroke={LINE} strokeWidth={thin} />
      {[-1, 1].flatMap((x) => [-1, 1].map((y) => <circle key={`${x}${y}`} cx={x * (hw - 3)} cy={y * (hd - 3)} r={1.8} fill={LINE} />))}
      <line x1={-hw - 1} y1={-hd + 8} x2={-hw - 1} y2={hd - 8} stroke={LINE} strokeWidth={thin * 2} strokeLinecap="round" />
    </>
  );
}

function Hanger({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const n = Math.max(4, Math.floor((w - 24) / 9));
  const gap = (w - 24) / n;
  const half = Math.min(17, hd - 3);
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={2} fill={fill} fillOpacity={0.6} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray="7 3" />
      {/* 옷걸이: 봉에 걸린 짧은 사선과 고리 */}
      {Array.from({ length: n }, (_, i) => {
        const x = -hw + 12 + gap * (i + 0.5);
        const lean = i % 3 === 1 ? 1.8 : -1.4;
        return (
          <g key={i} stroke={LINE} strokeWidth={thin} fill="none">
            <line x1={x - lean} y1={-half} x2={x + lean} y2={half} />
            <circle cx={x} cy={0} r={1.5} fill="#ffffff" />
          </g>
        );
      })}
      <line x1={-hw + 4} y1={0} x2={hw - 4} y2={0} stroke={INK} strokeWidth={thin * 2.4} strokeLinecap="round" />
      {[-1, 1].map((s) => (
        <line key={s} x1={s * (hw - 4)} y1={-hd + 2} x2={s * (hw - 4)} y2={hd - 2} stroke={INK} strokeWidth={thin * 2} strokeLinecap="round" />
      ))}
    </>
  );
}

function Drawers({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const cols = drawerColumns(w);
  const cw = w / cols;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={1.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <line x1={-hw} y1={hd - 4} x2={hw} y2={hd - 4} stroke={LINE} strokeWidth={thin * 1.3} />
      {Array.from({ length: cols }, (_, i) => (
        <rect key={i} x={-hw + cw * (i + 0.5) - 8} y={hd - 2.8} width={16} height={1.8} rx={0.9} fill={LINE} />
      ))}
      {cols > 1 && <line x1={0} y1={-hd + 3} x2={0} y2={hd} stroke={THIN} strokeWidth={thin} />}
    </>
  );
}

function CafeTable({ w, fill, stroke, strokeWidth, thin }: SymbolProps) {
  return (
    <>
      <circle r={w / 2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <circle r={w / 2 - 3} fill="none" stroke={THIN} strokeWidth={thin} />
      <circle r={w * 0.24} fill="none" stroke={THIN} strokeWidth={thin} strokeDasharray="4 3" />
    </>
  );
}

function FloorTable({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={8} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <rect x={-hw + 3} y={-hd + 3} width={w - 6} height={d - 6} rx={5.5} fill="none" stroke={THIN} strokeWidth={thin} />
      {[-1, 1].flatMap((x) => [-1, 1].map((y) => <circle key={`${x}${y}`} cx={x * (hw - 9)} cy={y * (hd - 9)} r={2} fill="none" stroke={LINE} strokeWidth={thin} />))}
    </>
  );
}

function TvStand({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const tv = Math.min(124, w * 0.8);
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={1.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <rect x={-tv / 2} y={-hd + 5} width={tv} height={3.6} rx={1} fill="#334155" />
      <line x1={-hw} y1={hd - 3.5} x2={hw} y2={hd - 3.5} stroke={LINE} strokeWidth={thin * 1.3} />
      {[-1, 1].map((s) => (
        <line key={s} x1={(s * w) / 6} y1={hd - 3.5} x2={(s * w) / 6} y2={hd} stroke={LINE} strokeWidth={thin * 1.3} />
      ))}
    </>
  );
}

function Fridge({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  // 문이 열리는 자리: 오른쪽 경첩, 45°까지 열린 선과 짧은 호
  const r = Math.min(w * 0.5, 30);
  const k = r * Math.SQRT1_2;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <line x1={-hw} y1={hd - 6} x2={hw} y2={hd - 6} stroke={LINE} strokeWidth={thin * 1.4} />
      <line x1={-hw + 4} y1={hd - 3} x2={-hw + 13} y2={hd - 3} stroke={LINE} strokeWidth={thin * 2} strokeLinecap="round" />
      <g pointerEvents="none" fill="none" stroke={LINE} strokeWidth={thin}>
        <line x1={hw} y1={hd} x2={hw - k} y2={hd + k} />
        <path d={`M ${hw - r} ${hd} A ${r} ${r} 0 0 0 ${hw - k} ${hd + k}`} strokeDasharray="3 2.5" />
      </g>
      <text x={0} y={-hd + 9} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(11, w * 0.2)} fontWeight={700} letterSpacing={1} fill={LINE}>
        REF
      </text>
    </>
  );
}

function MicrowaveRack({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const cafe = w >= 72;
  const mx = cafe ? -hw + 28 : 0;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={1.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <line x1={-hw} y1={hd - 3.5} x2={hw} y2={hd - 3.5} stroke={LINE} strokeWidth={thin * 1.3} />
      <g fill="none" stroke={THIN} strokeWidth={thin}>
        <rect x={mx - 23} y={-hd + 4} width={46} height={d - 13} rx={2} strokeDasharray="4 2.5" />
        <line x1={mx + 13} y1={-hd + 4} x2={mx + 13} y2={hd - 9} strokeDasharray="4 2.5" />
        {cafe && <circle cx={hw - 13} cy={-2} r={7} />}
      </g>
    </>
  );
}

function Vanity({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const mw = Math.min(w * 0.72, 70);
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={3} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <rect x={-mw / 2} y={-hd + 2} width={mw} height={4} rx={2} fill="#cfe3ee" stroke={LINE} strokeWidth={thin} />
      <line x1={-hw} y1={hd - 3.5} x2={hw} y2={hd - 3.5} stroke={LINE} strokeWidth={thin * 1.3} />
      <rect x={-6} y={hd - 2.6} width={12} height={1.6} rx={0.8} fill={LINE} />
    </>
  );
}

function Mirror({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  if (mirrorLeans(d)) {
    // 벽에 기댄 거울: 앞쪽 거울면 이중선 + 반사 사선
    return (
      <>
        <rect x={-hw} y={-hd} width={w} height={d} rx={0.8} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        <line x1={-hw + 2} y1={hd - d * 0.28} x2={hw - 2} y2={hd - d * 0.28} stroke="#0284c7" strokeWidth={thin * 1.3} />
        <path d={[-0.3, 0, 0.3].map((k) => `M ${k * w - 1.5} ${hd - d * 0.36} L ${k * w + 2} ${-hd + d * 0.16}`).join(' ')} stroke={LINE} strokeWidth={thin} />
      </>
    );
  }
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} fill="#ffffff" fillOpacity={0.35} stroke={stroke} strokeWidth={strokeWidth * 0.7} strokeDasharray="4 3" />
      {/* 뒤로 기운 거울면(이중선 + 반사 사선)과 받침 다리 */}
      <rect x={-hw} y={hd - 9} width={w} height={8} rx={1} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <path d={[-0.3, 0, 0.3].map((k) => `M ${k * w - 2} ${hd - 2.5} L ${k * w + 3} ${hd - 7.5}`).join(' ')} stroke={LINE} strokeWidth={thin} />
      <path d={`M ${-hw + 5} ${hd - 9} L ${-hw + 9} ${-hd + 2} H ${hw - 9} L ${hw - 5} ${hd - 9}`} fill="none" stroke={LINE} strokeWidth={thin * 1.3} strokeLinejoin="round" />
    </>
  );
}

function DryingRack({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const rods = Math.max(5, Math.round(d / 8));
  const wing = w * 0.24;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={2} fill={fill} fillOpacity={0.55} stroke={stroke} strokeWidth={strokeWidth} />
      <path d={Array.from({ length: rods }, (_, i) => `M ${-hw + 2} ${-hd + (d * (i + 0.5)) / rods} H ${hw - 2}`).join(' ')} stroke={THIN} strokeWidth={thin * 1.2} />
      {/* 접히는 날개 경계 + X자 다리 */}
      <path d={`M ${-hw + wing} ${-hd} V ${hd} M ${hw - wing} ${-hd} V ${hd}`} stroke={LINE} strokeWidth={thin * 1.8} />
      <path d={`M ${-hw + wing} ${-hd} L ${hw - wing} ${hd} M ${hw - wing} ${-hd} L ${-hw + wing} ${hd}`} stroke={LINE} strokeWidth={thin} strokeDasharray="4 3" />
    </>
  );
}

/** 켜진 스탠드의 불빛: 전구색은 노란빛, 주백색은 하얀빛 */
const GLOW: Record<LightTone, { fill: string; ring: string }> = { warm: { fill: '#fde68a', ring: '#f59e0b' }, cool: { fill: '#f0f9ff', ring: '#38bdf8' } };

/** 책상 스탠드: 켜면 둘레에 은은한 빛 고리, 끄면 회색 */
function DeskLamp({ w, d, fill, stroke, strokeWidth, thin, isOn = true, lightTone = 'warm' }: SymbolProps) {
  const glow = GLOW[lightTone];
  const line = isOn ? LINE : '#94a3b8';
  const face = isOn ? glow.fill : '#e2e8f0';
  const halo = (r: number, y = 0) =>
    isOn && (
      <g pointerEvents="none" data-lamp-glow={lightTone}>
        <circle cy={y} r={r * 1.7} fill={glow.fill} fillOpacity={0.35} />
        <circle cy={y} r={r * 1.35} fill={glow.fill} fillOpacity={0.55} />
        <circle cy={y} r={r * 1.35} fill="none" stroke={glow.ring} strokeWidth={thin * 1.2} strokeOpacity={0.75} />
      </g>
    );
  if (isBarLamp({ w, d })) {
    const base = -d / 2 + 8.5;
    const head = d / 2 - 2.8;
    return (
      <>
        {halo(9, head - 3)}
        <circle cy={base} r={7.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        <path d={`M 0 ${base} V ${head}`} stroke={line} strokeWidth={thin * 2} strokeLinecap="round" />
        <circle cy={base} r={1.8} fill={line} />
        <rect x={-w / 2} y={head - 2.8} width={w} height={5.6} rx={2.2} fill={face} stroke={stroke} strokeWidth={strokeWidth} />
      </>
    );
  }
  const r = w / 2;
  return (
    <>
      {halo(r)}
      <circle r={r} fill={isOn ? fill : '#f1f5f9'} stroke={stroke} strokeWidth={strokeWidth} />
      <path d={`M ${-r * 0.66} 0 H ${r * 0.66} M 0 ${-r * 0.66} V ${r * 0.66}`} stroke={line} strokeWidth={thin} />
      <circle r={r * 0.4} fill={face} stroke={line} strokeWidth={thin * 1.2} />
    </>
  );
}

function FloorLamp({ w, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const r = w / 2;
  return (
    <>
      <circle r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <circle r={r * 0.68} fill="none" stroke={THIN} strokeWidth={thin} strokeDasharray="3 2" />
      {/* 조명 기호: 원 + 십자 */}
      <path d={`M ${-r * 0.4} 0 H ${r * 0.4} M 0 ${-r * 0.4} V ${r * 0.4}`} stroke={LINE} strokeWidth={thin * 1.3} />
      <circle r={r * 0.2} fill="#fde68a" stroke={LINE} strokeWidth={thin} />
    </>
  );
}

function Rug({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const dash = { stroke, strokeWidth: strokeWidth * 0.75, strokeDasharray: '4 3' };
  if (isRoundRug({ w, d })) {
    return (
      <>
        <circle r={w / 2} fill={fill} fillOpacity={0.55} {...dash} />
        <circle r={w / 2 - 7} fill="none" stroke={THIN} strokeWidth={thin} strokeDasharray="2 3" />
      </>
    );
  }
  return (
    <>
      <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={2} fill={fill} fillOpacity={0.55} {...dash} />
      <rect x={-w / 2 + 7} y={-d / 2 + 7} width={w - 14} height={d - 14} fill="none" stroke={THIN} strokeWidth={thin} strokeDasharray="2 3" />
    </>
  );
}

/** 잎 하나: 중심에서 각도 a 방향으로 r0~r1 */
function leafPath(a: number, r0: number, r1: number, half: number) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const p = (r: number, k: number) => `${(c * r - s * k).toFixed(2)} ${(s * r + c * k).toFixed(2)}`;
  const mid = r0 + (r1 - r0) * 0.45;
  return `M ${p(r0, 0)} Q ${p(mid, half * 1.9)} ${p(r1, 0)} Q ${p(mid, -half * 1.9)} ${p(r0, 0)} Z M ${p(r0, 0)} L ${p(r1 * 0.94, 0)}`;
}

function Plant({ w, fill, stroke, strokeWidth, thin, plantStyle = 'medium' }: SymbolProps) {
  const r = w / 2;
  const [n, half, pot] = plantStyle === 'mini' ? [9, r * 0.2, 0.62] : plantStyle === 'large' ? [7, r * 0.17, 0.5] : [8, r * 0.27, 0.56];
  return (
    <>
      <circle r={r} fill="#ffffff" fillOpacity={0.01} />
      <path
        d={Array.from({ length: n }, (_, i) => leafPath((i / n) * Math.PI * 2 + 0.3, r * 0.12, r * (i % 2 ? 0.86 : 0.99), half)).join(' ')}
        fill={LEAF}
        stroke={LEAF_LINE}
        strokeWidth={thin}
        strokeLinejoin="round"
      />
      {/* 화분 포트 */}
      <circle r={r * pot} fill={fill} fillOpacity={0.92} stroke={stroke} strokeWidth={strokeWidth} />
      <circle r={r * pot - 2} fill="none" stroke={THIN} strokeWidth={thin} />
      <path
        d={Array.from({ length: 5 }, (_, i) => leafPath((i / 5) * Math.PI * 2 + 0.9, 0, r * pot * 0.72, half * 0.6)).join(' ')}
        fill={LEAF}
        stroke={LEAF_LINE}
        strokeWidth={thin}
        strokeLinejoin="round"
      />
    </>
  );
}

/** 파티션 공통: 얇은 벽체 외곽 + 양 끝 기둥 단면 */
function PartitionBody({ w, d, fill, stroke, strokeWidth, post }: SymbolProps & { post: number }) {
  return (
    <>
      <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      {[-w / 2, w / 2 - post].map((x) => (
        <rect key={x} x={x} y={-d / 2} width={post} height={d} fill={stroke} />
      ))}
    </>
  );
}

/** 간살 파티션: 비어 있는 벽체 안에 살대 단면이 일정한 간격으로 늘어선 기호 */
function SlatPartition(p: SymbolProps) {
  const { w, d, fill, stroke, thin } = p;
  const { post, slat, xs } = slatLayout(w);
  const h = Math.max(2.4, d - 3);
  return (
    <>
      <PartitionBody {...p} fill="#ffffff" post={post * 0.75} />
      <path d={xs.map((x) => `M ${x - slat / 2} ${-h / 2} h ${slat} v ${h} h ${-slat} Z`).join(' ')} fill={fill} stroke={stroke} strokeWidth={thin * 0.8} />
    </>
  );
}

/** 모루유리 파티션: 벽체 가운데에 물결 모양 유리 선, 유리 칸마다 세로 기둥 */
function FlutedPartition(p: SymbolProps) {
  const { w, d, thin, stroke } = p;
  const post = 3;
  const inner = w - post * 2;
  const panes = flutedPanes(w);
  const waves = Math.max(4, Math.round(inner / 5));
  const step = inner / waves;
  const amp = Math.min(2.2, d * 0.2);
  const wave = Array.from({ length: waves }, () => `q ${step / 4} ${-amp} ${step / 2} 0 t ${step / 2} 0`).join(' ');
  return (
    <>
      <PartitionBody {...p} post={post} />
      <path d={`M ${-inner / 2} ${-d * 0.3} h ${inner} M ${-inner / 2} ${d * 0.3} h ${inner}`} stroke={THIN} strokeWidth={thin * 0.8} />
      <path d={`M ${-inner / 2} 0 ${wave}`} fill="none" stroke="#0284c7" strokeWidth={thin * 1.3} strokeLinejoin="round" />
      {Array.from({ length: panes - 1 }, (_, i) => (
        <rect key={i} x={-inner / 2 + (inner * (i + 1)) / panes - 1} y={-d * 0.3} width={2} height={d * 0.6} fill={stroke} />
      ))}
    </>
  );
}

/** 내부 벽: 바깥벽과 같은 단면 해칭. 천장에 닿지 않는 파티션은 해칭만, 반가벽은 가운데 점선으로 구분 */
function InnerWall({ w, d, h, fill, stroke, strokeWidth, thin, door, doorBlocked = false }: SymbolProps) {
  const height = h ?? FURNITURE_CATALOG.innerWall.h;
  const mode = wallMode(height);
  const span = doorSpan({ type: 'innerWall', w, h: height, door });
  const boxes = span ? doorPillars({ w, d }, span) : [{ x: -w / 2, y: -d / 2, w, h: d }];
  return (
    <>
      {boxes.map((r) => {
        const box = { x: r.x, y: r.y, width: r.w, height: r.h };
        return (
          <g key={r.x}>
            <rect {...box} fill={mode === 'full' ? fill : '#e6ebf1'} />
            {mode !== 'half' && <rect {...box} fill={`url(#${PLAN_ID.wallHatch})`} fillOpacity={mode === 'full' ? 0.55 : 0.35} />}
            {mode === 'half' && <path d={`M ${-w / 2 + 3} 0 H ${w / 2 - 3}`} stroke={LINE} strokeWidth={thin} strokeDasharray="6 4" />}
            <rect {...box} fill="none" stroke={stroke} strokeWidth={Math.max(strokeWidth, thin * 2)} />
          </g>
        );
      })}
      {span && <InnerDoorway d={d} span={span} stroke={stroke} thin={thin} blocked={doorBlocked} />}
    </>
  );
}

/** 내부 벽의 통로: 벽선이 끊긴 자리에 인방 점선, 여닫이는 문짝과 열림 호, 슬라이딩은 평행 레일과 유리 문짝 */
function InnerDoorway({ d, span, stroke, thin, blocked }: { d: number; span: DoorSpan; stroke: string; thin: number; blocked: boolean }) {
  const { door, from, to } = span;
  const W = to - from;
  if (door.type === 'open') return <path d={`M ${from} ${-d / 2} H ${to} M ${from} ${d / 2} H ${to}`} stroke={THIN} strokeWidth={thin} strokeDasharray="5 4" pointerEvents="none" />;
  if (door.type === 'slide') {
    const low = door.hinge !== 'right';
    const n = slidePanels(W);
    const pane = W / n + 2;
    const gap = Math.min(3, d / (n + 1));
    // 열어 두면 문짝이 한쪽에 겹쳐 서고, 닫으면 나란히 늘어섬
    const at = (i: number) => {
      const step = door.closed ? i * ((W - pane) / (n - 1)) : 0;
      return low ? from + step : to - pane - step;
    };
    return (
      <g pointerEvents="none">
        {Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * gap).map((y, i) => (
          <g key={i}>
            <path d={`M ${from} ${y} H ${to}`} stroke={THIN} strokeWidth={thin * 0.8} />
            <rect x={at(i)} y={y - 0.9} width={pane} height={1.8} fill="#bfe3f5" stroke={stroke} strokeWidth={thin * 0.9} />
          </g>
        ))}
      </g>
    );
  }
  const out = door.side === 'back' ? -1 : 1;
  const face = (out * d) / 2;
  const leaf = 3.6;
  const color = blocked ? DANGER : LINE;
  return (
    <g pointerEvents="none">
      <path d={`M ${from} ${-face} H ${to}`} stroke={THIN} strokeWidth={thin} strokeDasharray="5 4" />
      {swingLeaves(span).map(({ hinge, tip }) => {
        const R = Math.abs(tip - hinge);
        const open = face + out * R;
        const arc = `A ${R} ${R} 0 0 ${hinge < tip === out > 0 ? 0 : 1} ${tip} ${face}`;
        return (
          <g key={hinge}>
            {blocked && <path d={`M ${hinge} ${face} L ${hinge} ${open} ${arc} Z`} fill={`url(#${PLAN_ID.dangerHatch})`} fillOpacity={0.4} />}
            <path d={`M ${hinge} ${open} ${arc}`} fill="none" stroke={color} strokeWidth={thin * 1.1} strokeDasharray="5 4" />
            {door.closed ? (
              <rect x={Math.min(hinge, tip)} y={Math.min(face, face - out * leaf)} width={R} height={leaf} fill="#ffffff" stroke={stroke} strokeWidth={thin * 1.2} />
            ) : (
              <rect x={hinge < tip ? hinge : hinge - leaf} y={Math.min(face, open)} width={leaf} height={R} fill="#ffffff" stroke={blocked ? DANGER : stroke} strokeWidth={thin * 1.2} />
            )}
          </g>
        );
      })}
    </g>
  );
}

export const CATALOG_SYMBOLS: Record<Exclude<FurnitureType, 'bed' | 'desk' | 'chair' | 'wardrobe' | 'nightstand' | 'bookshelf' | 'bathroom'>, (p: SymbolProps) => JSX.Element> = {
  mattress: Mattress,
  sofabed: SofaBed,
  cornerDesk: CornerDesk,
  trolley: Trolley,
  hanger: Hanger,
  drawers: Drawers,
  sofa: Sofa,
  armchair: Armchair,
  beanbag: Beanbag,
  diningChair: DiningChair,
  roundStool: RoundStool,
  squareStool: SquareStool,
  cafeTable: CafeTable,
  floorTable: FloorTable,
  tvStand: TvStand,
  fridge: Fridge,
  microwaveRack: MicrowaveRack,
  vanity: Vanity,
  mirror: Mirror,
  dryingRack: DryingRack,
  floorLamp: FloorLamp,
  deskLamp: DeskLamp,
  rug: Rug,
  plant: Plant,
  slatPartition: SlatPartition,
  flutedPartition: FlutedPartition,
  sink: Sink,
  diningTable: DiningTable,
  mobileTv: MobileTv,
  washer: Washer,
  standAC: StandAC,
  wallAC: WallAC,
  shoeRack: ShoeRack,
  innerWall: InnerWall,
};

/** 이름·치수를 쓸 로컬 영역 (중심 원점 기준 좌상단 + 크기). 따로 정할 필요가 없으면 null */
export function catalogLabelArea({ type, w, d }: Pick<Furniture, 'type' | 'w' | 'd'>): Rect | null {
  const box = (left: number, top: number, right: number, bottom: number): Rect => ({ x: -w / 2 + left, y: -d / 2 + top, w: w - left - right, h: d - top - bottom });
  switch (type) {
    case 'mattress':
      return box(7, 70, 7, 8);
    case 'sofa':
      return box(sofaArm(w) + 3, Math.min(20, d * 0.24) + 4, sofaArm(w) + 3, 5);
    case 'sofabed':
      return box(5, Math.min(20, d * 0.24) + 4, 5, 14);
    case 'cornerDesk': {
      const { main } = cornerDeskParts(w, d);
      return { x: main.x + 4, y: main.y + 19, w: w - 8, h: main.h - 22 };
    }
    case 'drawers':
    case 'tvStand':
    case 'vanity':
      return box(3, type === 'drawers' ? 3 : 10, 3, 5);
    case 'fridge':
      return box(3, 16, 3, 8);
    case 'microwaveRack':
      return box(3, 3, 3, 5);
    case 'mirror':
      return box(9, 3, 9, 11);
    case 'sink': {
      // 쿡탑과 볼 사이가 넓으면 그 사이에, 좁으면 앞쪽 띠에 한 줄로
      const { cook, bowl } = sinkLayout(w, d);
      const from = cook.x + cook.w;
      return bowl.x - from >= 40 ? { x: from + 2, y: bowl.y, w: bowl.x - from - 4, h: bowl.h } : box(3, bowl.y + bowl.h + d / 2 + 0.4, 3, 3.4);
    }
    case 'diningTable':
      return box(9, 3, 9, 3);
    case 'mobileTv':
      return box(8, d * 0.35 + 5, 8, 7);
    case 'washer':
      return box(4, 4, 4, 8);
    case 'standAC':
      return box(1.5, 4, 1.5, 9);
    case 'wallAC':
      return box(3, 2, 3, 4.5);
    case 'shoeRack':
      return box(3, 3, 3, 5);
    case 'diningChair':
      return box(4, 5, 4, RAIL + 3);
    case 'armchair':
      return box(armOf(w) + 2, backOf(d) + 9, armOf(w) + 2, 4);
    case 'beanbag':
      return box(w * 0.18, d * 0.36, w * 0.18, d * 0.2);
    case 'squareStool':
      return box(4.5, 4.5, 4.5, 4.5);
    case 'roundStool':
      return box(w * 0.14, d * 0.2, w * 0.14, d * 0.2);
    case 'cafeTable':
    case 'floorLamp':
      return box(w * 0.13, d * 0.2, w * 0.13, d * 0.2);
    case 'plant':
      return box(w * 0.08, d * 0.3, w * 0.08, d * 0.3);
    default:
      return null;
  }
}
