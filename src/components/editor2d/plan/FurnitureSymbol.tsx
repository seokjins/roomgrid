import { bookshelfColumns, wardrobeDoorCount } from '../../../lib/furnitureSize';
import type { Furniture, Rect } from '../../../types/layout';
import { CATALOG_SYMBOLS, catalogLabelArea, type SymbolProps } from './CatalogSymbols';
import { LINE, THIN } from './planStyle';

/**
 * 가구 탑뷰 심볼 (회전 전 로컬 좌표, 중심 원점, 앞면 = +y, 단위 cm).
 * 3D 모델과 같은 기준(침대 125cm 이상 베개 2개, 책상 140cm 이상 모니터, 옷장 문짝 수, 책장 칸 수)을 쓰고
 * 소품은 실제 크기를 유지해 가구가 커져도 늘어나 보이지 않게 한다.
 */


/** 이 폭 이상이면 책상 소품을 왼쪽에 두고 글자는 오른쪽에 */
const DESK_SPLIT = 100;

/** 이름·치수를 쓸 로컬 영역 (중심 원점 기준 좌상단 + 크기) */
export function labelArea({ type, w, d }: Pick<Furniture, 'type' | 'w' | 'd'>): Rect {
  if (type === 'bed') return { x: -w / 2 + 5, y: -d / 2 + 74, w: w - 10, h: d - 82 };
  if (type === 'desk' && w >= DESK_SPLIT) {
    const left = deskDeviceX(w) + deviceWidth(w, d) / 2 + 3;
    return { x: left, y: -d / 2 + 3, w: w / 2 - 3 - left, h: d - 11 };
  }
  if (type === 'chair') return { x: -w / 2 + 5, y: -d / 2 + 2, w: w - 10, h: d - 13 };
  return catalogLabelArea({ type, w, d }) ?? { x: -w / 2 + 3, y: -d / 2 + 3, w: w - 6, h: d - 6 };
}

const hasMonitor = (w: number, d: number) => w >= 140 && d >= 60;
const deviceWidth = (w: number, d: number) => (hasMonitor(w, d) ? Math.min(66, w * 0.42) : 32);
const deskDeviceX = (w: number) => -w * 0.23;

function Bed({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const pillows = w >= 125 ? 2 : 1;
  const pw = Math.min(66, (w - 14) / pillows - 4);
  const fold = -hd + 52;
  const band = 15;
  const corner = Math.min(26, w * 0.24);
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={4} fill="#ffffff" stroke={stroke} strokeWidth={strokeWidth} />
      {/* 이불: 윗단을 접어 내린 띠 + 한쪽 모서리를 젖힌 선 */}
      <path
        d={`M ${-hw + 1.5} ${fold} H ${hw - 1.5} V ${hd - 5} Q ${hw - 1.5} ${hd - 1.5} ${hw - 5} ${hd - 1.5} H ${-hw + 5} Q ${-hw + 1.5} ${hd - 1.5} ${-hw + 1.5} ${hd - 5} Z`}
        fill={fill}
        stroke={LINE}
        strokeWidth={thin}
      />
      <rect x={-hw + 1.5} y={fold} width={w - 3} height={band} fill="#ffffff" stroke={LINE} strokeWidth={thin} />
      <path
        d={`M ${hw - 1.5 - corner} ${fold} L ${hw - 1.5} ${fold + corner} L ${hw - 1.5 - corner * 0.82} ${fold + corner * 0.82} Z`}
        fill="#f8fafc"
        stroke={LINE}
        strokeWidth={thin}
        strokeLinejoin="round"
      />
      <path d={`M ${-hw + 9} ${fold + band + 8} V ${hd - 12} M ${hw - 9} ${fold + corner + 8} V ${hd - 12}`} stroke={THIN} strokeWidth={thin * 0.8} strokeOpacity={0.6} fill="none" />
      {Array.from({ length: pillows }, (_, i) => {
        const cx = pillows === 1 ? 0 : (i === 0 ? -1 : 1) * (pw / 2 + 3);
        const x0 = cx - pw / 2;
        const x1 = cx + pw / 2;
        const y0 = -hd + 10;
        const y1 = y0 + 35;
        // 네 귀가 살짝 뾰족한 베개 윤곽
        return (
          <g key={i}>
            <path
              d={`M ${x0} ${y0} Q ${cx} ${y0 + 3.5} ${x1} ${y0} Q ${x1 - 3} ${(y0 + y1) / 2} ${x1} ${y1} Q ${cx} ${y1 - 3.5} ${x0} ${y1} Q ${x0 + 3} ${(y0 + y1) / 2} ${x0} ${y0} Z`}
              fill="#ffffff"
              stroke={LINE}
              strokeWidth={thin}
              strokeLinejoin="round"
            />
            <path d={`M ${cx - pw * 0.28} ${y1 - 9} Q ${cx} ${y1 - 13} ${cx + pw * 0.28} ${y1 - 9}`} stroke={THIN} strokeWidth={thin * 0.8} fill="none" />
          </g>
        );
      })}
      {/* 헤드보드 */}
      <rect x={-hw} y={-hd} width={w} height={7} rx={2} fill={stroke} fillOpacity={0.8} stroke={stroke} strokeWidth={strokeWidth * 0.6} />
    </>
  );
}

function Desk({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const monitor = hasMonitor(w, d);
  const split = w >= DESK_SPLIT;
  const dw = deviceWidth(w, d);
  const cx = split ? deskDeviceX(w) : 0;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      {/* 앉는 쪽(전면): 안쪽 이중선 + 방향 삼각형 */}
      <line x1={-hw + 4} y1={hd - 4} x2={hw - 4} y2={hd - 4} stroke={LINE} strokeWidth={thin * 1.3} />
      <path d={`M ${cx - 4.5} ${hd - 10} H ${cx + 4.5} L ${cx} ${hd - 5} Z`} fill={LINE} />
      {monitor ? (
        <g stroke={LINE} strokeWidth={thin}>
          <rect x={cx - 11} y={-hd + 6} width={22} height={13} rx={2} fill="#ffffff" />
          <rect x={cx - dw / 2} y={-hd + 9} width={dw} height={3.6} rx={1} fill="#334155" />
          <rect x={cx - 21} y={-hd + 26} width={42} height={13} rx={1.5} fill="#ffffff" />
          <path d={`M ${cx - 19} ${-hd + 30.3} H ${cx + 19} M ${cx - 19} ${-hd + 34.7} H ${cx + 19}`} fill="none" strokeWidth={thin * 0.7} />
        </g>
      ) : split ? (
        <g stroke={LINE} strokeWidth={thin}>
          {/* 노트북: 뒤로 젖힌 화면 + 본체 + 키보드·터치패드 */}
          <path d={`M ${cx - 16} ${-hd + 10} L ${cx - 14.5} ${-hd + 5} H ${cx + 14.5} L ${cx + 16} ${-hd + 10} Z`} fill="#334155" strokeLinejoin="round" />
          <rect x={cx - 16} y={-hd + 10} width={32} height={Math.min(21, d - 24)} rx={1.5} fill="#ffffff" />
          <rect x={cx - 13} y={-hd + 12.5} width={26} height={7.5} rx={0.8} fill="#cbd5e1" strokeWidth={thin * 0.6} />
          {d >= 50 && <rect x={cx - 4.5} y={-hd + 22.5} width={9} height={5.5} rx={0.8} fill="none" strokeWidth={thin * 0.7} />}
        </g>
      ) : (
        <rect x={-16} y={-hd + 4} width={32} height={3} rx={1} fill="#334155" />
      )}
    </>
  );
}

function Chair({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const t = Math.min(7, d * 0.15);
  // 등받이: 양 끝이 앞으로 감싸는 초승달 모양 (등받이가 +y 쪽)
  const wrap = d * 0.3;
  return (
    <>
      {/* 잡기 쉽게 점유 영역 전체를 투명하게 채움 */}
      <rect x={-hw} y={-hd} width={w} height={d} fill="#ffffff" fillOpacity={0.01} />
      <path
        d={`M ${-hw + 5} ${-hd + 7} Q ${-hw + 5} ${-hd + 0.6} ${-hw + 12} ${-hd + 0.6} H ${hw - 12} Q ${hw - 5} ${-hd + 0.6} ${hw - 5} ${-hd + 7} L ${hw - 3.5} ${hd - t - 6} Q ${hw - 4} ${hd - t} ${hw - 11} ${hd - t} H ${-hw + 11} Q ${-hw + 4} ${hd - t} ${-hw + 3.5} ${hd - t - 6} Z`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <path
        d={`M ${-hw + 9} ${-hd + 7} Q 0 ${-hd + 3.5} ${hw - 9} ${-hd + 7}`}
        fill="none"
        stroke={THIN}
        strokeWidth={thin * 0.8}
      />
      <path
        d={`M ${-hw + 0.6} ${hd - wrap} C ${-hw + 0.6} ${hd - 1} ${-hw * 0.55} ${hd - 0.6} 0 ${hd - 0.6} C ${hw * 0.55} ${hd - 0.6} ${hw - 0.6} ${hd - 1} ${hw - 0.6} ${hd - wrap} Q ${hw - 2.6} ${hd - wrap - 2.6} ${hw - 4.6} ${hd - wrap} C ${hw - 5} ${hd - t} ${hw * 0.5} ${hd - t} 0 ${hd - t} C ${-hw * 0.5} ${hd - t} ${-hw + 5} ${hd - t} ${-hw + 4.6} ${hd - wrap} Q ${-hw + 2.6} ${hd - wrap - 2.6} ${-hw + 0.6} ${hd - wrap} Z`}
        fill={stroke}
        fillOpacity={0.85}
        stroke={stroke}
        strokeWidth={strokeWidth * 0.6}
        strokeLinejoin="round"
      />
    </>
  );
}

function Wardrobe({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const doors = wardrobeDoorCount(w);
  const front = hd - 5;
  const hangers = Math.max(3, Math.floor((w - 16) / 9));
  const gap = (w - 16) / hangers;
  const hl = Math.min(17, d * 0.3);
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={1.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <path d={`M ${-hw + 3} ${front} V ${-hd + 3} H ${hw - 3} V ${front}`} fill="none" stroke={LINE} strokeWidth={thin} />
      {/* 행거 봉(점선)과 옷걸이 */}
      {Array.from({ length: hangers }, (_, i) => {
        const x = -hw + 8 + gap * (i + 0.5);
        const lean = i % 3 === 1 ? 1.6 : -1.2;
        return <line key={i} x1={x - lean} y1={-2 - hl} x2={x + lean} y2={-2 + hl} stroke={THIN} strokeWidth={thin * 0.8} strokeOpacity={0.6} />;
      })}
      <line x1={-hw + 3} y1={-2} x2={hw - 3} y2={-2} stroke={LINE} strokeWidth={thin * 1.3} strokeDasharray="5 3" />
      {/* 전면 도어: 3문은 앞뒤로 엇갈린 미닫이, 1~2문은 분할선과 손잡이 */}
      {Array.from({ length: doors }, (_, i) => {
        const dw = w / doors;
        const x = -hw + dw * i;
        const slide = doors === 3;
        const y = slide && i === 1 ? front - 0.5 : front + (slide ? 2 : 0);
        return (
          <rect
            key={i}
            x={slide ? x + (i === 1 ? -2 : 0.8) : x + 0.8}
            y={y}
            width={slide ? dw + (i === 1 ? 4 : -1.6) : dw - 1.6}
            height={slide ? 2.4 : 4}
            fill="#ffffff"
            stroke={LINE}
            strokeWidth={thin}
          />
        );
      })}
      {doors < 3 &&
        (doors === 2 ? [-5, 5] : [hw - 7]).map((x) => <line key={x} x1={x} y1={hd - 0.5} x2={x} y2={hd + 1.5} stroke={LINE} strokeWidth={1.8} />)}
    </>
  );
}

function Nightstand({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <rect x={-hw + 2.5} y={-hd + 2.5} width={w - 5} height={d - 8.5} rx={1} fill="none" stroke={THIN} strokeWidth={thin * 0.8} />
      {/* 서랍 전면 + 손잡이 */}
      <line x1={-hw} y1={hd - 4} x2={hw} y2={hd - 4} stroke={LINE} strokeWidth={thin * 1.3} />
      <rect x={-5} y={hd - 2.8} width={10} height={1.8} rx={0.9} fill={LINE} />
    </>
  );
}

function Bookshelf({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const hw = w / 2;
  const hd = d / 2;
  const cols = bookshelfColumns(w);
  const cw = (w - 4) / cols;
  // 책등 간격 (칸마다 조금씩 다른 두께)
  const widths = [3.2, 4.4, 2.8, 3.8, 5, 3];
  const spines: number[] = [];
  for (let c = 0; c < cols; c++) {
    const x0 = -hw + 2 + cw * c;
    let x = x0 + 2;
    for (let i = c; x < x0 + cw * 0.86; i++) {
      spines.push(x);
      x += widths[i % widths.length];
    }
  }
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} rx={1} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <line x1={-hw + 2} y1={-hd + 2.5} x2={hw - 2} y2={-hd + 2.5} stroke={LINE} strokeWidth={thin} />
      <path
        d={spines.map((x) => `M ${x} ${-hd + 4.5} V ${hd - 5}`).join(' ')}
        stroke={THIN}
        strokeWidth={thin * 0.8}
        strokeOpacity={0.65}
        fill="none"
      />
      {Array.from({ length: cols + 1 }, (_, i) => {
        const x = -hw + 2 + cw * i;
        return <line key={i} x1={x} y1={-hd + 2.5} x2={x} y2={hd} stroke={LINE} strokeWidth={thin * 1.4} />;
      })}
      {/* 열린 전면: 선반 앞선 이중선 */}
      <line x1={-hw + 2} y1={hd - 3} x2={hw - 2} y2={hd - 3} stroke={LINE} strokeWidth={thin * 1.2} />
    </>
  );
}

const SYMBOLS = { bed: Bed, desk: Desk, chair: Chair, wardrobe: Wardrobe, nightstand: Nightstand, bookshelf: Bookshelf, ...CATALOG_SYMBOLS };

/** 화장실은 놓인 자리에 따라 벽과 안쪽이 달라져 따로 그림 (BathroomSymbol) */
export function FurnitureSymbol({ type, ...rest }: SymbolProps & Pick<Furniture, 'type'>) {
  if (type === 'bathroom') return null;
  const Symbol = SYMBOLS[type];
  return <Symbol {...rest} />;
}
