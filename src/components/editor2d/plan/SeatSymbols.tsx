import type { SymbolProps } from './CatalogSymbols';
import { LINE, THIN } from './planStyle';

/** 스툴·식탁 의자·1인 소파·빈백의 탑뷰 심볼 (좌표 기준은 CatalogSymbols 와 같음). 식탁 의자는 책상 의자처럼 등받이가 +y, 소파·빈백은 앞면이 +y */

/** 원형 스툴: 둥근 윤곽 + 안쪽 방석 링 */
export function RoundStool({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  return (
    <>
      {/* 작아서 잡기 어려운 둥근 가구는 네 귀까지 투명하게 채움 */}
      <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="#ffffff" fillOpacity={0.01} />
      <circle r={w / 2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <circle r={w / 2 - 3.5} fill="#ffffff" fillOpacity={0.35} stroke={LINE} strokeWidth={thin * 0.9} />
    </>
  );
}

/** 사각 스툴: 모서리가 둥근 사각형 + 안쪽 방석 테두리 */
export function SquareStool({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  return (
    <>
      <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      <rect x={-w / 2 + 3.5} y={-d / 2 + 3.5} width={w - 7} height={d - 7} rx={3.5} fill="#ffffff" fillOpacity={0.35} stroke={LINE} strokeWidth={thin * 0.9} />
    </>
  );
}

/** 등받이 두께: 도면에서 앞뒤가 바로 보이도록 실제(약 2cm)보다 두껍게 */
export const RAIL = 5;

/** 등받이 의자: 앞이 살짝 넓은 좌판 + 뒤쪽의 굵은 등받이 */
export function DiningChair({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  const seat = hd - RAIL - 1.5;
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} fill="#ffffff" fillOpacity={0.01} />
      <path
        d={`M ${-hw + 1} ${-hd + 5} Q ${-hw + 1} ${-hd + 0.6} ${-hw + 6} ${-hd + 0.6} H ${hw - 6} Q ${hw - 1} ${-hd + 0.6} ${hw - 1} ${-hd + 5} L ${hw - 3} ${seat} H ${-hw + 3} Z`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <path d={`M ${-hw + 5} ${-hd + 4.2} H ${hw - 5}`} stroke={THIN} strokeWidth={thin * 0.8} />
      {/* 좌판과 등받이를 잇는 기둥 */}
      <path d={`M ${-hw + 4} ${seat} V ${hd - RAIL} M ${hw - 4} ${seat} V ${hd - RAIL}`} stroke={stroke} strokeWidth={strokeWidth * 1.4} />
      <path
        d={`M ${-hw + 1} ${hd - RAIL - 1.5} Q 0 ${hd - RAIL + 2.5} ${hw - 1} ${hd - RAIL - 1.5} V ${hd - 2.5} Q 0 ${hd + 1.4} ${-hw + 1} ${hd - 2.5} Z`}
        fill={stroke}
        stroke={stroke}
        strokeWidth={strokeWidth * 0.6}
        strokeLinejoin="round"
      />
    </>
  );
}

/** 팔걸이·등받이 두께 (3D 와 같은 비율) */
export const armOf = (w: number) => Math.min(13, w * 0.165);
export const backOf = (d: number) => Math.min(17, d * 0.22);

/** 1인용 소파: 등받이와 양 팔걸이가 이어진 U 자 + 앞으로 조금 나온 좌방석 */
export function Armchair({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  const [arm, back] = [armOf(w), backOf(d)];
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} fill="#ffffff" fillOpacity={0.01} />
      <path
        d={`M ${-hw} ${hd - 6} V ${-hd + 14} Q ${-hw} ${-hd} ${-hw + 14} ${-hd} H ${hw - 14} Q ${hw} ${-hd} ${hw} ${-hd + 14} V ${hd - 6} Q ${hw} ${hd - 2} ${hw - 4} ${hd - 2} H ${hw - arm} V ${-hd + back + 6} Q ${hw - arm} ${-hd + back} ${hw - arm - 6} ${-hd + back} H ${-hw + arm + 6} Q ${-hw + arm} ${-hd + back} ${-hw + arm} ${-hd + back + 6} V ${hd - 2} H ${-hw + 4} Q ${-hw} ${hd - 2} ${-hw} ${hd - 6} Z`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <rect x={-hw + arm + 0.8} y={-hd + back + 0.8} width={w - arm * 2 - 1.6} height={d - back - 1.4} rx={6} fill="#ffffff" fillOpacity={0.9} />
      <rect x={-hw + arm + 0.8} y={-hd + back + 0.8} width={w - arm * 2 - 1.6} height={d - back - 1.4} rx={6} fill={fill} fillOpacity={0.45} stroke={LINE} strokeWidth={thin * 1.1} />
      {/* 등쿠션 앞선 */}
      <path d={`M ${-hw + arm + 5} ${-hd + back + 7} Q 0 ${-hd + back + 9.5} ${hw - arm - 5} ${-hd + back + 7}`} fill="none" stroke={THIN} strokeWidth={thin} />
    </>
  );
}

/** 빈백: 앞이 퍼진 둥근 윤곽 + 뒤쪽 꼭지로 모이는 주름 + 앉아서 눌린 자리 */
export function Beanbag({ w, d, fill, stroke, strokeWidth, thin }: SymbolProps) {
  const [hw, hd] = [w / 2, d / 2];
  const [x, y] = [(v: number) => v * hw, (v: number) => v * hd];
  const tip = y(-0.56);
  return (
    <>
      <rect x={-hw} y={-hd} width={w} height={d} fill="#ffffff" fillOpacity={0.01} />
      <path
        d={`M 0 ${y(-0.96)} C ${x(0.5)} ${y(-1)} ${x(0.86)} ${y(-0.6)} ${x(0.96)} ${y(-0.1)} C ${x(1.06)} ${y(0.5)} ${x(0.62)} ${y(0.99)} 0 ${y(0.99)} C ${x(-0.62)} ${y(0.99)} ${x(-1.06)} ${y(0.5)} ${x(-0.96)} ${y(-0.1)} C ${x(-0.86)} ${y(-0.6)} ${x(-0.5)} ${y(-1)} 0 ${y(-0.96)} Z`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <g fill="none" stroke={LINE} strokeWidth={thin} strokeLinecap="round">
        <circle cy={tip} r={2.6} fill="#ffffff" fillOpacity={0.6} />
        <path
          d={[-1, 1]
            .map((s) => `M ${x(0.09 * s)} ${tip} Q ${x(0.5 * s)} ${y(-0.62)} ${x(0.8 * s)} ${y(-0.3)} M ${x(0.06 * s)} ${tip - 2.5} Q ${x(0.2 * s)} ${y(-0.78)} ${x(0.36 * s)} ${y(-0.86)}`)
            .join(' ')}
        />
        {/* 앉는 자리 */}
        <path d={`M ${x(-0.62)} ${y(-0.12)} C ${x(-0.7)} ${y(0.42)} ${x(-0.36)} ${y(0.68)} 0 ${y(0.68)} C ${x(0.36)} ${y(0.68)} ${x(0.7)} ${y(0.42)} ${x(0.62)} ${y(-0.12)}`} />
        <path d={`M ${x(-0.34)} ${y(0.84)} Q 0 ${y(0.9)} ${x(0.34)} ${y(0.84)}`} stroke={THIN} />
      </g>
    </>
  );
}
