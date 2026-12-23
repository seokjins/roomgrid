import { alignmentGuides, clearances } from '../../../lib/planGuides';
import { clamp } from '../../../lib/geometry';
import type { PlanLayout } from '../../../lib/planLayout';
import type { Furniture, Room } from '../../../types/layout';
import { CLEAR, GUIDE, textEm } from './planStyle';

/** 이동 중에만 보이는 보조선: 정렬 가이드(시안 점선)와 네 방향 이격 거리(가장 가까운 쪽 강조) */
export function MoveGuides({ item, room, furniture, layout }: { item: Furniture; room: Room; furniture: Furniture[]; layout: PlanLayout }) {
  const { unit: u, viewBox: vb } = layout;
  const font = 11.5;
  const pillH = 17;
  return (
    <g pointerEvents="none" data-move-guides={item.id} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {alignmentGuides(item, room, furniture).map((g) => (
        <line
          key={`${g.axis}${g.pos}`}
          data-align-guide={g.axis}
          {...(g.axis === 'x' ? { x1: g.pos, x2: g.pos, y1: g.from, y2: g.to } : { y1: g.pos, y2: g.pos, x1: g.from, x2: g.to })}
          stroke={GUIDE}
          strokeWidth={1.4 * u}
          strokeDasharray={`${5 * u} ${3 * u}`}
        />
      ))}
      {clearances(item, room, furniture).map((c) => {
        const horizontal = c.axis === 'x';
        const pt = (along: number, cross: number) => (horizontal ? { x: along, y: cross } : { x: cross, y: along });
        const a = pt(c.from, c.cross);
        const b = pt(c.to, c.cross);
        const label = `${Math.round(c.gap)}cm`;
        const pillW = textEm(label) * font + 10;
        // 틈이 좁으면 숫자를 상대(벽·가구) 쪽으로 비켜 표시해 옮기는 가구를 가리지 않음
        const tight = c.gap / u < (horizontal ? pillW : pillH) + 4;
        const beyond = (c.sign > 0 ? c.to : c.from) + c.sign * ((horizontal ? pillW : pillH) / 2 + 5) * u;
        const raw = pt(tight ? beyond : (c.from + c.to) / 2, c.cross);
        // 좁은 화면에서도 숫자가 도면 밖으로 잘리지 않게
        const mx = (pillW / 2 + 1) * u;
        const my = (pillH / 2 + 1) * u;
        const mid = { x: clamp(raw.x, vb.x + mx, vb.x + vb.w - mx), y: clamp(raw.y, vb.y + my, vb.y + vb.h - my) };
        const r = 3.4 * u;
        return (
          <g key={`${c.axis}${c.from}`} data-clearance={Math.round(c.gap)}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={CLEAR} strokeWidth={(c.nearest ? 1.5 : 1) * u} />
            {[a, b].map((p, i) => (
              <line key={i} x1={p.x - r} y1={p.y + r} x2={p.x + r} y2={p.y - r} stroke={CLEAR} strokeWidth={1.6 * u} strokeLinecap="round" />
            ))}
            <g transform={`translate(${mid.x} ${mid.y}) scale(${u})`}>
              <rect
                x={-pillW / 2}
                y={-pillH / 2}
                width={pillW}
                height={pillH}
                rx={4}
                fill={c.nearest ? CLEAR : '#ffffff'}
                fillOpacity={c.nearest ? 1 : 0.94}
                stroke={CLEAR}
                strokeWidth={0.9}
              />
              <text textAnchor="middle" dominantBaseline="central" fontSize={font} fontWeight={700} fill={c.nearest ? '#ffffff' : CLEAR}>
                {label}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}
