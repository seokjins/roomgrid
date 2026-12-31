import { memo, type PointerEvent } from 'react';
import { DOORWAY_DEPTH } from '../../../lib/diagnostics';
import { clamp, doorArcPath, doorSwing, doorSwingPath, doorwayRect, openingSegment, wallFrame } from '../../../lib/geometry';
import { isFloorWindow, wallLength } from '../../../lib/openings';
import { WALL_T } from '../../../lib/planLayout';
import type { Opening, Point, Room } from '../../../types/layout';
import { ACCENT, DANGER, INK, PLAN_ID, textEm } from './planStyle';

/** 손가락·펜으로 잡기 쉬운 최소 터치 영역 (화면 px) */
const MIN_TOUCH_PX = 44;
/** 창틀·문틀 끝단 폭, 문짝 두께 (cm) */
const FRAME = 4;
const LEAF = 4;

interface Props {
  op: Opening;
  room: Room;
  blocked: boolean;
  selected: boolean;
  dragging: boolean;
  /** 화면 1px 이 몇 cm 인지 (터치 영역 계산) */
  unit: number;
  onPointerDown: (e: PointerEvent<SVGGElement>, op: Opening) => void;
}

/** 두 모서리로 만든 사각형 */
function box(p: Point, q: Point) {
  return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y) };
}

const doorLabel = (width: number) => `중문 ${Math.round(width)}cm`;

/** 베란다 쪽에 적는 중문 길이. 바닥 무늬 위에서도 읽히게 흰 테두리를 두름 */
function DoorLabel({ at, width, upright, unit, color }: { at: Point; width: number; upright: boolean; unit: number; color: string }) {
  const font = 10 * unit;
  return (
    <text x={at.x} y={at.y} textAnchor="middle" dominantBaseline="central" fontSize={font} fontWeight={700} fill={color} stroke="#ffffff" strokeWidth={2.6 * unit} strokeLinejoin="round" paintOrder="stroke" transform={upright ? `rotate(-90 ${at.x} ${at.y})` : undefined} pointerEvents="none" data-veranda-door-label="">
      {doorLabel(width)}
    </text>
  );
}

export const OpeningSymbol = memo(function OpeningSymbol({ op, room, blocked, selected, dragging, unit, onPointerDown }: Props) {
  const { start } = openingSegment(op, room);
  const { normal, dir } = wallFrame(op.wall, room);
  /** 개구부 시작점에서 벽을 따라 a, 벽 안쪽 면에서 바깥으로 t (cm) */
  const at = (a: number, t: number): Point => ({
    x: start.x + dir.x * a - normal.x * t,
    y: start.y + dir.y * a - normal.y * t,
  });
  const rect = (a0: number, a1: number, t0: number, t1: number) => box(at(a0, t0), at(a1, t1));
  const line = (a0: number, a1: number, t0: number, t1 = t0) => {
    const p = at(a0, t0);
    const q = at(a1, t1);
    return { x1: p.x, y1: p.y, x2: q.x, y2: q.y };
  };

  const T = WALL_T;
  const w = op.width;
  const ink = selected ? ACCENT : INK;
  const thin = Math.max(0.8, 0.8 * unit);

  // 터치 영역: 벽 두께 중앙 기준, 가로·세로 모두 최소 44px
  const touch = MIN_TOUCH_PX * unit;
  const extra = Math.max(0, (touch - w) / 2);
  const half = Math.max(touch, 24) / 2;
  const hit = (
    <rect
      {...rect(-extra, w + extra, T / 2 - half, T / 2 + half)}
      fill="transparent"
      pointerEvents="all"
      style={{ cursor: dragging ? 'grabbing' : 'grab' }}
      data-opening-hit={op.id}
    />
  );
  // 벽을 끊어 내는 빈 자리 + 양 끝 벽 마구리
  const cut = (
    <>
      <rect {...rect(0, w, -1.6, T + 1.4)} fill="#ffffff" />
      {[0, w].map((a) => (
        <line key={a} {...line(a, a, -1, T + 0.8)} stroke={ink} strokeWidth={2} />
      ))}
    </>
  );

  if (op.kind === 'window') {
    const glass = selected ? ACCENT : '#0284c7';
    const mid = T / 2;
    const floor = isFloorWindow(op);
    // 통창은 두 짝 미서기(가운데서 겹치는 두 유리), 일반 창은 한 줄 이중 유리
    // 길이를 정한 베란다 중문은 3D 와 같은 짝 수로 두 레일에 번갈아
    const count = op.veranda?.panes;
    const leaf = count ? (w - FRAME * 2) / count : 0;
    const panes: [number, number, number][] = count
      ? Array.from({ length: count }, (_, i) => [FRAME + leaf * i - (i ? 3 : 0), FRAME + leaf * (i + 1) + (i < count - 1 ? 3 : 0), mid + (i % 2 ? 2.4 : -2.4)])
      : floor
      ? [
          [FRAME, w / 2 + 3, mid - 2.4],
          [w / 2 - 3, w - FRAME, mid + 2.4],
        ]
      : [[FRAME, w - FRAME, mid]];
    // 좁은 중문의 글자가 벽 끝을 넘지 않게
    const label = (textEm(doorLabel(w)) * 10 * unit) / 2 + 2 * unit;
    const labelAt = clamp(op.offset + w / 2, label, Math.max(label, wallLength(op.wall, room) - label));
    return (
      <g onPointerDown={(e) => onPointerDown(e, op)} aria-label={`${op.veranda ? '베란다 중문' : '창문'} ${w}cm`}>
        {cut}
        <rect {...rect(0, w, 0, T)} fill={selected ? '#eef2ff' : '#f0f9ff'} />
        <line {...line(0, w, 0)} stroke={ink} strokeWidth={thin * 1.2} />
        <line {...line(0, w, T)} stroke={ink} strokeWidth={thin * 1.2} />
        {panes.map(([a, b, t]) => (
          <rect key={a} {...rect(a, b, t - 1.5, t + 1.5)} fill="#ffffff" stroke={glass} strokeWidth={thin} />
        ))}
        {/* 프레임 끝단 */}
        {[
          [0, FRAME],
          [w - FRAME, w],
        ].map(([a, b]) => (
          <rect key={a} {...rect(a, b, 2.5, T - 2.5)} fill={ink} />
        ))}
        {op.veranda && <DoorLabel at={at(labelAt - op.offset, T + 9 * unit)} width={w} upright={dir.x === 0} unit={unit} color={selected ? ACCENT : '#0369a1'} />}
        {hit}
      </g>
    );
  }

  const swing = doorSwing(op, room);
  const doorway = swing.inward ? null : doorwayRect(op, room, DOORWAY_DEPTH);
  // 문짝: 경첩에서 열린 끝까지, 두께는 개구부 안쪽으로
  const leafEnd = {
    x: swing.openTip.x + (Math.sign(swing.closedTip.x - swing.hinge.x) || 0) * LEAF,
    y: swing.openTip.y + (Math.sign(swing.closedTip.y - swing.hinge.y) || 0) * LEAF,
  };
  return (
    <g onPointerDown={(e) => onPointerDown(e, op)} aria-label={`문 ${w}cm`}>
      {cut}
      <line {...line(0, w, 0)} stroke="#94a3b8" strokeWidth={thin} />
      <line {...line(0, w, T)} stroke="#94a3b8" strokeWidth={thin} />
      {[
        [0, FRAME * 0.75],
        [w - FRAME * 0.75, w],
      ].map(([a, b]) => (
        <rect key={a} {...rect(a, b, 1, T - 1)} fill={ink} />
      ))}
      <g pointerEvents="none">
        {/* 충돌할 때만 붉은 해칭: 안여닫이는 문이 도는 자리, 밖여닫이는 문 앞 통로 */}
        {blocked &&
          (doorway ? (
            <>
              <rect x={doorway.x} y={doorway.y} width={doorway.w} height={doorway.h} fill={DANGER} fillOpacity={0.06} />
              <rect x={doorway.x} y={doorway.y} width={doorway.w} height={doorway.h} fill={`url(#${PLAN_ID.dangerHatch})`} fillOpacity={0.4} />
            </>
          ) : (
            <>
              <path d={doorSwingPath(swing)} fill={DANGER} fillOpacity={0.06} />
              <path d={doorSwingPath(swing)} fill={`url(#${PLAN_ID.dangerHatch})`} fillOpacity={0.4} />
            </>
          ))}
        {doorway && (
          <rect
            x={doorway.x}
            y={doorway.y}
            width={doorway.w}
            height={doorway.h}
            fill="none"
            stroke={blocked ? DANGER : '#cbd5e1'}
            strokeWidth={thin}
            strokeDasharray="2 4"
          />
        )}
        <path
          d={doorArcPath(swing)}
          fill="none"
          stroke={selected ? ACCENT : blocked ? DANGER : '#64748b'}
          strokeWidth={thin * 1.1}
          strokeDasharray="5 4"
        />
        <rect {...box(swing.hinge, leafEnd)} fill={selected ? '#e0e7ff' : '#ffffff'} stroke={ink} strokeWidth={thin * 1.4} />
      </g>
      {hit}
    </g>
  );
});
