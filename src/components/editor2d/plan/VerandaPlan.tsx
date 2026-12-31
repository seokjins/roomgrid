import { memo, type PointerEvent } from 'react';
import { wallFrame } from '../../../lib/geometry';
import { wallLength } from '../../../lib/openings';
import { WALL_T } from '../../../lib/planLayout';
import { VERANDA_GAP } from '../../../lib/veranda';
import { verandaFloor } from '../../../lib/verandaFloors';
import type { Room, Veranda } from '../../../types/layout';
import { FloorMarks } from './FloorMarks';
import { ACCENT, INK, PLAN_ID, textEm } from './planStyle';

/** 도면의 베란다: 고른 바닥재 색과 무늬 + 세 면의 벽체. 바닥을 누르면 고름 */
export const VerandaPlan = memo(function VerandaPlan({ room, veranda, unit, selected, onPointerDown }: { room: Room; veranda: Veranda; unit: number; selected: boolean; onPointerDown: (e: PointerEvent<SVGGElement>) => void }) {
  const { origin, dir, normal } = wallFrame(veranda.wall, room);
  const L = wallLength(veranda.wall, room);
  const end = VERANDA_GAP + veranda.depth;
  const T = WALL_T;
  /** 벽을 따라 a, 방 안쪽 면에서 바깥으로 t 인 점 */
  const at = (a: number, t: number) => ({ x: origin.x + dir.x * a - normal.x * t, y: origin.y + dir.y * a - normal.y * t });
  const path = (points: [number, number][]) => points.map(([a, t], i) => `${i ? 'L' : 'M'} ${at(a, t).x} ${at(a, t).y}`).join(' ');
  const [p, q] = [at(0, T), at(L, end)];
  const floor = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y) };
  // ㄷ자 벽체: 바깥 윤곽을 돌아 안쪽 윤곽으로 되돌아옴
  const outer: [number, number][] = [[-T, T], [-T, end + T], [L + T, end + T], [L + T, T]];
  const inner: [number, number][] = [[0, T], [0, end], [L, end], [L, T]];
  const band = `${path([...outer, ...[...inner].reverse()])} Z`;
  const label = `베란다 ${veranda.depth}cm`;
  const ground = verandaFloor(veranda.floorMaterial);
  const upright = floor.height > floor.width;
  const font = 11 * unit;
  // 중문 길이(OpeningSymbol)가 벽 바로 바깥에 적히므로 그 아래로. 두 줄이 들어가지 않으면 생략 (깊이는 옆 치수선에 있음)
  const row = Math.max((T + end) / 2, T + 22 * unit);
  const mid = at(L / 2, row);
  return (
    <g onPointerDown={onPointerDown} data-veranda={veranda.wall} style={{ cursor: 'pointer' }} aria-label={label}>
      <defs>
        <pattern id={PLAN_ID.verandaTile} x={floor.x} y={floor.y} width={ground.cell} height={ground.cell} patternUnits="userSpaceOnUse">
          <FloorMarks floor={ground} line={ground.plan.line} width={0.9 * unit} />
        </pattern>
        <clipPath id={PLAN_ID.verandaClip}>
          {/* 베란다 왼쪽 위 모서리를 원점으로 본 좌표 */}
          <rect x={0} y={0} width={floor.width - (floor.width > floor.height ? 0 : VERANDA_GAP - T)} height={floor.height - (floor.width > floor.height ? VERANDA_GAP - T : 0)} />
        </clipPath>
      </defs>
      <rect {...floor} fill={ground.plan.fill} />
      <rect {...floor} fill={`url(#${PLAN_ID.verandaTile})`} />
      <path d={band} fill="#b4bfcd" />
      <path d={band} fill={`url(#${PLAN_ID.wallHatch})`} fillOpacity={0.55} />
      <path d={path(outer)} fill="none" stroke={INK} strokeWidth={Math.max(1.6, 1.4 * unit)} />
      <path d={path(inner)} fill="none" stroke={INK} strokeWidth={Math.max(2.2, 1.9 * unit)} />
      {selected && <rect x={floor.x + 2 * unit} y={floor.y + 2 * unit} width={floor.width - 4 * unit} height={floor.height - 4 * unit} fill={ACCENT} fillOpacity={0.06} stroke={ACCENT} strokeWidth={1.8 * unit} strokeDasharray={`${6 * unit} ${4 * unit}`} />}
      {row + font * 0.6 < end && textEm(label) * font < Math.max(floor.width, floor.height) - 10 && (
        <text x={mid.x} y={mid.y} textAnchor="middle" dominantBaseline="central" fontSize={font} fontWeight={600} fill={selected ? ACCENT : ground.plan.text} transform={upright ? `rotate(-90 ${mid.x} ${mid.y})` : undefined} pointerEvents="none">
          {label}
        </text>
      )}
    </g>
  );
});
