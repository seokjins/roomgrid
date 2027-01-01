import type { Rect } from '../../../types/layout';

/** 배지의 반지름 (화면 px) */
const R = 7.5;

/** 잠긴 것의 왼쪽 위 모서리에 걸치는 작은 자물쇠. 이름과 몸체를 되도록 덮지 않게 */
export function LockBadge({ id, rect, unit }: { id: string; rect: Rect; unit: number }) {
  const inset = (len: number) => Math.min(3 * unit, Math.max(0, (len - 4 * R * unit) / 2));
  return (
    <g transform={`translate(${rect.x + inset(rect.w)} ${rect.y + inset(rect.h)}) scale(${unit})`} data-lock-badge={id}>
      <circle r={R} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.4} />
      <rect x={-3.2} y={-0.9} width={6.4} height={4.6} rx={1} fill="#ffffff" />
      <path d="M-1.9 -0.9V-2.2a1.9 1.9 0 0 1 3.8 0V-0.9" fill="none" stroke="#ffffff" strokeWidth={1.3} />
    </g>
  );
}
