import { memo } from 'react';
import { WALL_T } from '../../../lib/planLayout';
import type { Room } from '../../../types/layout';
import { DANGER, INK, PLAN_ID } from './planStyle';

/** 보조선 한 칸이 이보다 좁아지면(px) 선이 뭉개져 회색 바탕처럼 보임 */
const FINEST = 3.4;
/** 격자 간격 [보조, 주] (cm). 8~10m 방을 작은 화면에 담을 때는 50cm · 1m 로 성기게 */
const gridOf = (unit: number) => (10 / unit >= FINEST ? [10, 50] : [50, 100]);

/** 바닥 그리드(10cm 보조 · 50cm 주)와 두께 있는 벽체(이중선 + 솔리드 필 + 미세 해칭) */
export const PlanBase = memo(function PlanBase({ room, unit, floor }: { room: Room; unit: number; /** 바닥 배경색 (3D 바닥 색을 옅게) */ floor: string }) {
  const { width: W, depth: D } = room;
  const T = WALL_T;
  const [fine, bold] = gridOf(unit);
  // 바깥 사각형 - 안쪽 사각형 = 벽 단면
  const band = `M ${-T} ${-T} H ${W + T} V ${D + T} H ${-T} Z M 0 0 V ${D} H ${W} V 0 Z`;
  return (
    <>
      <defs>
        <pattern id={PLAN_ID.gridMinor} width={fine} height={fine} patternUnits="userSpaceOnUse">
          <path d={`M ${fine} 0 L 0 0 0 ${fine}`} fill="none" stroke="#e9eef5" strokeWidth={0.6 * unit} />
        </pattern>
        <pattern id={PLAN_ID.gridMajor} width={bold} height={bold} patternUnits="userSpaceOnUse">
          <path d={`M ${bold} 0 L 0 0 0 ${bold}`} fill="none" stroke="#c9d4e3" strokeWidth={unit} />
        </pattern>
        <pattern id={PLAN_ID.wallHatch} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={5} stroke="#64748b" strokeWidth={0.9} />
        </pattern>
        <pattern id={PLAN_ID.dangerHatch} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={7} stroke={DANGER} strokeWidth={1.4} />
        </pattern>
        <clipPath id={PLAN_ID.roomClip}>
          <rect x={0} y={0} width={W} height={D} />
        </clipPath>
      </defs>

      <rect x={0} y={0} width={W} height={D} fill={floor} />
      <rect x={0} y={0} width={W} height={D} fill={`url(#${PLAN_ID.gridMinor})`} />
      <rect x={0} y={0} width={W} height={D} fill={`url(#${PLAN_ID.gridMajor})`} />

      <path d={band} fill="#b4bfcd" fillRule="evenodd" />
      <path d={band} fill={`url(#${PLAN_ID.wallHatch})`} fillOpacity={0.55} fillRule="evenodd" />
      <rect x={-T} y={-T} width={W + T * 2} height={D + T * 2} fill="none" stroke={INK} strokeWidth={Math.max(1.6, 1.4 * unit)} />
      {/* 방 외곽선(벽 안쪽 면)을 가장 굵게 */}
      <rect x={0} y={0} width={W} height={D} fill="none" stroke={INK} strokeWidth={Math.max(2.2, 1.9 * unit)} />
    </>
  );
});
