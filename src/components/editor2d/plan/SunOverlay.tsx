import { memo } from 'react';
import { openingSegment, wallFrame } from '../../../lib/geometry';
import { wallShades } from '../../../lib/innerWalls';
import { treatmentOf } from '../../../lib/openings';
import { computeSun, sunHitsWall } from '../../../lib/sun';
import { clearWindow, curtainStateOf, hasBlackout } from '../../../lib/treatments';
import { useLayoutStore } from '../../../store/layoutStore';
import { beyond, sunWindows, verandaZone } from '../../../lib/veranda';
import type { Facing, Furniture, Opening, Point, Room, WindowOpening } from '../../../types/layout';
import { PLAN_ID } from './planStyle';

/** 낮은 해(일출·일몰)에 빛이 방 끝까지 닿아도 이보다 길게 그리지 않음 (cm) */
const MAX_REACH = 420;

/** 창마다 바닥으로 드리운 빛 띠와 방향 화살표 */
function Bands({ windows, room, d, tan, color, unit, mask, arrows = true }: { windows: WindowOpening[]; room: Room; /** 빛이 나아가는 방향 */ d: Point; /** 태양 고도의 탄젠트 */ tan: number; color: string; unit: number; mask?: string; arrows?: boolean }) {
  return (
    <>
      {windows.map((op) => {
        const { start, end } = openingSegment(op, room);
        const { normal } = wallFrame(op.wall, room);
        // 창 윗변을 지난 빛이 바닥에 닿는 거리
        const reach = Math.min((op.sillHeight + op.height) / tan, MAX_REACH);
        const depth = reach * (d.x * normal.x + d.y * normal.y);
        const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
        const id = `plan-sun-${arrows ? '' : 'out-'}${op.id}`;
        const arrow = Math.min(reach * 0.5, 62);
        const head = 5 * unit;
        const side = { x: -d.y, y: d.x };
        return (
          <g key={op.id} mask={mask}>
            <linearGradient
              id={id}
              gradientUnits="userSpaceOnUse"
              x1={mid.x}
              y1={mid.y}
              x2={mid.x + normal.x * depth}
              y2={mid.y + normal.y * depth}
            >
              <stop offset="0" stopColor={color} stopOpacity={0.22} />
              <stop offset="0.6" stopColor={color} stopOpacity={0.1} />
              <stop offset="1" stopColor={color} stopOpacity={0} />
            </linearGradient>
            <path
              d={`M ${start.x} ${start.y} L ${end.x} ${end.y} L ${end.x + d.x * reach} ${end.y + d.y * reach} L ${start.x + d.x * reach} ${start.y + d.y * reach} Z`}
              fill={`url(#${id})`}
            />
            {(arrows ? [0.1, 0.9] : []).map((k) => {
              const p = {
                x: start.x + (end.x - start.x) * k + d.x * 8,
                y: start.y + (end.y - start.y) * k + d.y * 8,
              };
              const q = { x: p.x + d.x * arrow, y: p.y + d.y * arrow };
              const b = { x: q.x - d.x * head, y: q.y - d.y * head };
              return (
                <path
                  key={k}
                  d={`M ${p.x} ${p.y} L ${q.x} ${q.y} M ${b.x + side.x * head * 0.55} ${b.y + side.y * head * 0.55} L ${q.x} ${q.y} L ${b.x - side.x * head * 0.55} ${b.y - side.y * head * 0.55}`}
                  fill="none"
                  stroke="#d97706"
                  strokeOpacity={0.5}
                  strokeWidth={1.1 * unit}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          </g>
        );
      })}
    </>
  );
}

/** 현재 방위·시각에 창으로 들어오는 햇빛: 창에서 바닥 쪽으로 옅어지는 웜 톤 띠 + 얇은 방향 화살표 */
export const SunOverlay = memo(function SunOverlay({
  room,
  openings,
  facing,
  unit,
  walls,
}: {
  room: Room;
  openings: Opening[];
  /** 햇빛을 가로막는 내부 벽 */
  walls: Furniture[];
  facing: Facing;
  unit: number;
}) {
  // 시각은 여기서만 읽음: 채광을 재생하는 동안 평면도 전체가 다시 그려지지 않게
  const hour = useLayoutStore((s) => s.hour);
  const sun = computeSun(hour, facing);
  const [sx, , sz] = sun.direction;
  const len = Math.hypot(sx, sz) || 1;
  // 빛이 나아가는 방향 (태양 반대쪽)
  const d = { x: -sx / len, y: -sz / len };
  const tan = Math.tan((Math.max(sun.elevation, 3) * Math.PI) / 180);
  const color = sun.elevation > 35 ? '#fbbf24' : sun.elevation > 15 ? '#f59e0b' : '#f97316';

  // 내부 벽 뒤는 그늘이라 빛 띠를 그리지 않음
  const shades = walls.flatMap((w) => wallShades(w, d, tan)).map((shade) => `M ${shade.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} Z`);

  // 유리 중문은 베란다 바깥창을 지난 햇살이 겹치는 부분만큼
  const door = beyond(openings);
  const zone = door && verandaZone(room, { wall: door.wall, depth: door.veranda.depth });
  // 암막 커튼은 친 만큼 빛 띠를 좁히고, 다 닫으면 그리지 않음 (쉬폰·블라인드는 빛이 드는 자리를 그대로 보여 줌)
  const lights = openings.flatMap((op) => {
    if (op.kind !== 'window' || !sunHitsWall(sun, op.wall)) return [];
    const shaded = hasBlackout(treatmentOf(op));
    if (shaded && curtainStateOf(op) === 'closed') return [];
    const seen: WindowOpening = shaded ? { ...op, treatment: 'blackout' } : { ...op, treatment: 'none' };
    return op.veranda ? sunWindows([seen], sun.direction) : [shaded ? clearWindow(seen) : op];
  });

  return (
    <>
    <g pointerEvents="none" clipPath={`url(#${PLAN_ID.roomClip})`} data-sun-overlay="">
      {shades.length > 0 && (
        <mask id={PLAN_ID.sunShade} maskUnits="userSpaceOnUse" x={0} y={0} width={room.width} height={room.depth}>
          <rect x={0} y={0} width={room.width} height={room.depth} fill="#ffffff" />
          <path d={shades.join(' ')} fill="#000000" />
        </mask>
      )}
      <Bands windows={lights} room={room} d={d} tan={tan} color={color} unit={unit} mask={shades.length > 0 ? `url(#${PLAN_ID.sunShade})` : undefined} />
    </g>
      {door && zone && sunHitsWall(sun, door.wall) && (
        <g pointerEvents="none" transform={`translate(${zone.x} ${zone.y})`} clipPath={`url(#${PLAN_ID.verandaClip})`} data-sun-veranda="">
          <Bands windows={door.veranda.outer} room={zone.room} d={d} tan={tan} color={color} unit={unit} arrows={false} />
        </g>
      )}
    </>
  );
});
