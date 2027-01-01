import { BAR_TABLE_H, WASHER_TOWER_H } from '../../../data/furnitureCatalog';
import { shoeRackDoors, sinkDoors, sinkLayout } from '../../../lib/furnitureSize';
import type { SymbolProps } from './CatalogSymbols';
import { LINE, THIN } from './planStyle';

/** 주방·가전·현관 가구의 탑뷰 심볼 (좌표 기준은 CatalogSymbols 와 같음: 중심 원점, 앞면 = +y, 단위 cm) */

const WIND = '#0284c7';
const STEEL = '#e2e8f0';

/** 앞으로 나가는 바람: 물결 끝에 화살촉 */
function Wind({ xs, y, len, thin }: { xs: number[]; y: number; len: number; thin: number }) {
  return (
    <path
      d={xs.map((x) => `M ${x} ${y} q ${-len * 0.22} ${len * 0.25} 0 ${len * 0.5} t 0 ${len * 0.5} m ${-len * 0.2} ${-len * 0.24} l ${len * 0.2} ${len * 0.24} l ${len * 0.2} ${-len * 0.24}`).join(' ')}
      fill="none"
      stroke={WIND}
      strokeWidth={thin * 1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      pointerEvents="none"
    />
  );
}

/** 싱크대: 왼쪽 쿡탑(원형 화구) · 오른쪽 싱크볼(사각 + 배수구) · 수전 */
export function Sink({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  const { cook, bowl, burners, faucet } = sinkLayout(w, d);
  const doors = sinkDoors(w);
  const drain = { x: bowl.x + bowl.w / 2, y: bowl.y + bowl.h * 0.45 };
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={1.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <line x1={-hw} y1={hd - 3} x2={hw} y2={hd - 3} stroke={LINE} strokeWidth={thin * 1.3} />
      <path d={Array.from({ length: doors - 1 }, (_, i) => `M ${-hw + (w * (i + 1)) / doors} ${hd - 3} V ${hd}`).join(' ')} stroke={LINE} strokeWidth={thin * 1.3} />
      <g stroke={LINE} strokeWidth={thin}>
        <rect x={cook.x} y={cook.y} width={cook.w} height={cook.h} rx={2} fill="#475569" />
        {burners.map((b) => (
          <g key={`${b.x},${b.y}`} fill="none" stroke="#f1f5f9">
            <circle cx={b.x} cy={b.y} r={b.r} strokeWidth={thin * 1.3} />
            <circle cx={b.x} cy={b.y} r={b.r * 0.5} />
          </g>
        ))}
        <rect x={bowl.x} y={bowl.y} width={bowl.w} height={bowl.h} rx={4} fill={STEEL} strokeWidth={thin * 1.3} />
        <rect x={bowl.x + 3} y={bowl.y + 3} width={bowl.w - 6} height={bowl.h - 6} rx={3} fill="#ffffff" stroke={THIN} strokeWidth={thin * 0.8} />
        <circle cx={drain.x} cy={drain.y} r={3} fill={STEEL} />
        <circle cx={drain.x} cy={drain.y} r={1.1} fill={LINE} stroke="none" />
      </g>
      <line x1={faucet.x} y1={faucet.y} x2={faucet.x} y2={faucet.y + 12} stroke={LINE} strokeWidth={Math.max(2.2, thin * 2)} strokeLinecap="round" />
      <circle cx={faucet.x} cy={faucet.y} r={2.6} fill="#ffffff" stroke={LINE} strokeWidth={thin} />
    </>
  );
}

/** 식탁: 상판 + 나뭇결 + 네 다리. 바 테이블은 발받침 틀을 점선으로 */
export function DiningTable({ w, d, h = 0, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  const lines = Math.max(3, Math.round(d / 14));
  const inset = 6;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={3} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <path
        d={Array.from({ length: lines }, (_, i) => {
          const y = -hd + (d * (i + 0.5)) / lines;
          const a = -hw + 4 + ((i * 7) % 11);
          return `M ${a} ${y} C ${a + w * 0.25} ${y - 1.6} ${w * 0.05} ${y + 1.6} ${hw - 4 - ((i * 5) % 9)} ${y}`;
        }).join(' ')}
        fill="none"
        stroke={THIN}
        strokeWidth={thin * 0.8}
        strokeOpacity={0.5}
      />
      <rect x={-hw + 2} y={-hd + 2} width={w - 4} height={d - 4} rx={2} fill="none" stroke={THIN} strokeWidth={thin} />
      {h >= BAR_TABLE_H && <rect x={-hw + inset} y={-hd + inset} width={w - inset * 2} height={d - inset * 2} fill="none" stroke={LINE} strokeWidth={thin * 1.2} strokeDasharray="4 3" />}
      {[-1, 1].flatMap((x) => [-1, 1].map((y) => <rect key={`${x}${y}`} x={x * (hw - inset) - 1.8} y={y * (hd - inset) - 1.8} width={3.6} height={3.6} fill="#ffffff" stroke={LINE} strokeWidth={thin} />))}
    </>
  );
}

/** 이동식 TV: 원형 베이스 위의 얇은 화면. 화면이 향하는 앞쪽에 시야각 부채꼴과 삼각형 */
export function MobileTv({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  const r = Math.min(w, d) / 2 - 1;
  const y = -hd * 0.3;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} fill="#ffffff" fillOpacity={0.01} />
      <circle r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <circle r={r - 2.5} fill="none" stroke={THIN} strokeWidth={thin} />
      <path d={`M ${-hw + 4} ${y + 5} L ${-hw * 0.82} ${hd - 1} H ${hw * 0.82} L ${hw - 4} ${y + 5} Z`} fill="#7dd3fc" fillOpacity={0.22} />
      <rect x={-hw} y={y - 1} width={w} height={5} rx={1.2} fill="#1e293b" stroke={stroke} strokeWidth={strokeWidth * 0.6} />
      <line x1={-hw + 2} y1={y + 4.4} x2={hw - 2} y2={y + 4.4} stroke="#38bdf8" strokeWidth={thin * 1.8} />
      <circle cy={y - 4} r={2.4} fill={LINE} />
      <path d={`M -4 ${hd - 7} H 4 L 0 ${hd - 2} Z`} fill={LINE} />
    </>
  );
}

/** 드럼 세탁기 · 건조 타워: 앞면 둥근 문과 문이 열리는 자리. 타워는 안쪽 테두리를 한 겹 더 */
export function Washer({ w, d, h = 0, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  const r = Math.min(w * 0.62, 42);
  const k = r * Math.SQRT1_2;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={2.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      {h >= WASHER_TOWER_H && <rect x={-hw + 3} y={-hd + 3} width={w - 6} height={d - 11} rx={1.5} fill="none" stroke={LINE} strokeWidth={thin} strokeDasharray="5 2.5" />}
      <line x1={-hw} y1={hd - 6} x2={hw} y2={hd - 6} stroke={LINE} strokeWidth={thin * 1.4} />
      {/* 앞으로 볼록한 둥근 유리문 */}
      <path d={`M ${-r / 2} ${hd} Q 0 ${hd + 6} ${r / 2} ${hd}`} fill="#bae6fd" stroke={LINE} strokeWidth={thin * 1.2} />
      <g pointerEvents="none" fill="none" stroke={LINE} strokeWidth={thin}>
        <line x1={-r / 2} y1={hd} x2={-r / 2 + k} y2={hd + k} />
        <path d={`M ${r / 2} ${hd} A ${r} ${r} 0 0 1 ${-r / 2 + k} ${hd + k}`} strokeDasharray="3 2.5" />
      </g>
    </>
  );
}

/** 스탠드 에어컨: 둥근 몸체 + 앞면 송풍구 + 바람 */
export function StandAC({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={Math.min(w, d) * 0.24} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <path d={[-0.24, -0.08, 0.08, 0.24].map((k) => `M ${k * w} ${hd - 7} V ${hd - 2}`).join(' ')} stroke={LINE} strokeWidth={thin * 1.5} strokeLinecap="round" />
      <Wind xs={[-w * 0.24, 0, w * 0.24]} y={hd + 3} len={12} thin={thin} />
    </>
  );
}

/** 벽걸이 에어컨: 머리 위에 있으므로 점선 윤곽과 비치는 채움. 아래 놓인 가구가 그대로 보임 */
export function WallAC({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={3} fill={fill} fillOpacity={0.5} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray="6 3.5" />
      <line x1={-hw + 6} y1={hd - 3} x2={hw - 6} y2={hd - 3} stroke={WIND} strokeWidth={thin * 1.4} strokeLinecap="round" />
      <Wind xs={[-w * 0.3, 0, w * 0.3]} y={hd + 3} len={14} thin={thin} />
    </>
  );
}

/** 신발장: 문짝 분할 + 손잡이 + 상판 테두리 */
export function ShoeRack({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  const doors = shoeRackDoors(w);
  const dw = w / doors;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={1.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <rect x={-hw + 2.5} y={-hd + 2.5} width={w - 5} height={d - 8.5} rx={1} fill="none" stroke={THIN} strokeWidth={thin * 0.8} />
      <line x1={-hw} y1={hd - 3.5} x2={hw} y2={hd - 3.5} stroke={LINE} strokeWidth={thin * 1.3} />
      <path d={Array.from({ length: doors - 1 }, (_, i) => `M ${-hw + dw * (i + 1)} ${hd - 3.5} V ${hd}`).join(' ')} stroke={LINE} strokeWidth={thin * 1.5} />
      {Array.from({ length: doors }, (_, i) => (
        <rect key={i} x={-hw + dw * (i + 0.5) - 4} y={hd - 0.6} width={8} height={1.8} rx={0.9} fill={LINE} />
      ))}
    </>
  );
}
