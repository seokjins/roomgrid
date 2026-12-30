import { memo, type PointerEvent } from 'react';
import { entrywayTile, placeAt, type EntrywayPlace } from '../../../lib/entryway';
import { wallLength } from '../../../lib/openings';
import type { Room } from '../../../types/layout';
import { ACCENT, LINE, PLAN_ID, textEm } from './planStyle';

/** 바닥 타일 한 장 (cm) */
const TILE = 15;

/** 도면의 현관 구역: 문 앞 타일 바닥과 방바닥과의 단차선. 누르면 고름 */
export const EntrywayPlan = memo(function EntrywayPlan({ place, room, unit, selected, onPointerDown }: { place: EntrywayPlace; room: Room; unit: number; selected: boolean; onPointerDown: (e: PointerEvent<SVGGElement>) => void }) {
  const { rect, wall, from, to, depth, step } = place;
  const tile = entrywayTile(place.tile);
  const at = placeAt(wall, room);
  const [left, right] = [from > 0, to < wallLength(wall, room)];
  /** 방바닥과 만나는 변만 잇는 선. inset 만큼 안쪽 */
  const edge = (inset: number) => {
    const [a0, a1, t] = [left ? from + inset : from, right ? to - inset : to, depth - inset];
    const points: [number, number][] = [...(left ? [[a0, 0] as [number, number]] : []), [a0, t], [a1, t], ...(right ? [[a1, 0] as [number, number]] : [])];
    return points.map(([a, u], i) => `${i ? 'L' : 'M'} ${at(a, u).x} ${at(a, u).y}`).join(' ');
  };
  const label = step ? `현관 -${step}cm` : '현관';
  const font = 10 * unit;
  const upright = rect.h > rect.w;
  // 문 이름·문짝과 겹치지 않게 방 쪽 끝에 적음
  const mid = at((from + to) / 2, depth - 6 - font * 0.6);
  const flat = wall === 'N' || wall === 'S';
  const turn = !flat || (upright && textEm(label) * font > rect.w - 8);
  return (
    <g onPointerDown={onPointerDown} data-entryway={wall} style={{ cursor: 'pointer' }} aria-label={label}>
      <defs>
        <pattern id={PLAN_ID.entrywayTile} x={rect.x} y={rect.y} width={TILE} height={TILE} patternUnits="userSpaceOnUse">
          <path d={`M ${TILE} 0 L 0 0 0 ${TILE}`} fill="none" stroke={tile.line} strokeOpacity={0.7} strokeWidth={0.8 * unit} />
        </pattern>
      </defs>
      <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={tile.color} fillOpacity={place.tile === 'charcoal' ? 0.5 : 0.6} />
      <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={`url(#${PLAN_ID.entrywayTile})`} />
      <path d={edge(0)} fill="none" stroke={LINE} strokeWidth={1.4 * unit} />
      {step > 0 && <path d={edge(3)} fill="none" stroke={LINE} strokeWidth={0.7 * unit} />}
      {selected && <rect x={rect.x + 1.5 * unit} y={rect.y + 1.5 * unit} width={rect.w - 3 * unit} height={rect.h - 3 * unit} fill={ACCENT} fillOpacity={0.08} stroke={ACCENT} strokeWidth={1.8 * unit} strokeDasharray={`${6 * unit} ${4 * unit}`} />}
      <text x={mid.x} y={mid.y} textAnchor="middle" dominantBaseline="central" fontSize={font} fontWeight={600} fill={selected ? ACCENT : place.tile === 'charcoal' ? '#0f172a' : '#475569'} transform={turn ? `rotate(-90 ${mid.x} ${mid.y})` : undefined} pointerEvents="none">
        {label}
      </text>
    </g>
  );
});
