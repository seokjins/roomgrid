import { memo } from 'react';
import { wallFrame } from '../../../lib/geometry';
import { isFloorWindow, isHorizontalWall, wallLength, WALLS } from '../../../lib/openings';
import type { PlanLayout } from '../../../lib/planLayout';
import { VERANDA_GAP } from '../../../lib/veranda';
import type { Opening, Room, Veranda, Wall } from '../../../types/layout';
import { textEm } from './planStyle';

/** 벽 바깥은 카드 바탕 위라 테마를 따름 (index.css 의 .dark). 4컷 이미지에는 이 변수가 없어 언제나 쉼표 뒤의 밝은 테마 색으로 그려짐 */
const ACCENT = 'var(--plan-accent, #4f46e5)';
const DIM = 'var(--plan-dim, #475569)';
const DIM_LINE = 'var(--plan-line, #94a3b8)';
const EXT = 'var(--plan-ext, #cbd5e1)';
const TITLE = 'var(--plan-title, #334155)';
const WINDOW = 'var(--plan-window, #0369a1)';
const DOOR = 'var(--plan-door, #92400e)';

interface Props {
  room: Room;
  openings: Opening[];
  layout: PlanLayout;
  veranda?: Veranda | null;
  selectedId: string | null;
  /** 북쪽이 향하는 각도 (위=0°, 시계방향) */
  northAngle: number;
}

/** 개구부 이름: 폭에 들어가는 가장 자세한 표기 */
function openingLabel(op: Opening, widthPx: number, font: number): string {
  const options =
    op.kind === 'window'
      ? isFloorWindow(op)
        ? ['통창']
        : [`창문 · 창대 ${op.sillHeight}`, `창대 ${op.sillHeight}`, '창']
      : [`문 · ${op.swing === 'inward' ? '안' : '밖'}여닫이`, `${op.swing === 'inward' ? '안' : '밖'}여닫이`, '문'];
  return options.find((t) => textEm(t) * font <= widthPx) ?? '';
}

function WallDims({ wall, room, openings, layout, selectedId }: Omit<Props, 'northAngle' | 'veranda'> & { wall: Wall }) {
  const { unit: u, metrics: m, base } = layout;
  const L = wallLength(wall, room);
  const { origin, dir, normal } = wallFrame(wall, room);
  /** 벽을 따라 a(cm), 벽 바깥면에서 px 만큼 떨어진 점 */
  const at = (a: number, px: number) => {
    const t = base[wall] + px * u;
    return { x: origin.x + dir.x * a - normal.x * t, y: origin.y + dir.y * a - normal.y * t };
  };
  const vertical = !isHorizontalWall(wall);

  const line = (a0: number, px0: number, a1: number, px1: number, key: string, color = DIM_LINE, w = 0.9) => {
    const p = at(a0, px0);
    const q = at(a1, px1);
    return <line key={key} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={color} strokeWidth={w * u} />;
  };
  /** 건축 치수 틱: 치수선과 45° 로 교차하는 짧은 사선 */
  const tick = (a: number, px: number, key: string) => {
    const p = at(a, px);
    const r = 3.2 * u;
    return <line key={key} x1={p.x - r} y1={p.y + r} x2={p.x + r} y2={p.y - r} stroke={DIM} strokeWidth={1.5 * u} strokeLinecap="round" />;
  };
  const text = (a: number, px: number, value: string, key: string, font: number, color: string, weight: number) => {
    const p = at(a, px);
    return (
      <text
        key={key}
        x={p.x}
        y={p.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={font * u}
        fontWeight={weight}
        fill={color}
        transform={vertical ? `rotate(-90 ${p.x} ${p.y})` : undefined}
      >
        {value}
      </text>
    );
  };

  const list = openings.filter((o) => o.wall === wall).sort((a, b) => a.offset - b.offset);
  const stops = [0, ...list.flatMap((o) => [o.offset, o.offset + o.width]), L];
  /** 구간 i 의 숫자가 차지하는 자리 [시작, 끝] (cm) */
  const numberSpan = (i: number): [number, number] => {
    const mid = (stops[i] + stops[i + 1]) / 2;
    const half = (textEm(String(Math.round(stops[i + 1] - stops[i]))) * m.font * u) / 2;
    return [mid - half, mid + half];
  };
  /** 좁은 빈 구간의 숫자가 옆 문·창문의 숫자와 닿으면 적지 않음 (치수선 눈금은 그대로) */
  const crowded = (i: number) => {
    const [a, b] = numberSpan(i);
    return (i > 0 && numberSpan(i - 1)[1] > a - u) || (i < stops.length - 2 && numberSpan(i + 1)[0] < b + u);
  };
  const hasOverall = wall === 'N' || wall === 'W';

  return (
    <g>
      {list.length > 0 && (
        <g data-dim-chain={wall}>
          {stops.map((a, i) => line(a, 3, a, m.chain + 3, `e${i}`, EXT, 0.8))}
          {line(0, m.chain, L, m.chain, 'chain')}
          {stops.map((a, i) => tick(a, m.chain, `t${i}`))}
          {stops.slice(1).map((b, i) => {
            const a = stops[i];
            if (b - a < 0.5 || (i % 2 === 0 && crowded(i))) return null;
            const op = i % 2 === 1 ? list[(i - 1) / 2] : null;
            const color = op && op.id === selectedId ? ACCENT : DIM;
            return text((a + b) / 2, m.chainText, String(Math.round(b - a)), `n${i}`, m.font, color, op ? 700 : 500);
          })}
          {list.map((op) => {
            const label = openingLabel(op, op.width / u, m.font * 0.9);
            const color = op.id === selectedId ? ACCENT : op.kind === 'window' ? WINDOW : DOOR;
            return label ? text(op.offset + op.width / 2, m.label, label, `l${op.id}`, m.font * 0.9, color, 600) : null;
          })}
        </g>
      )}
      {hasOverall && (
        <g data-dim-overall={wall}>
          {[0, L].map((a) => line(a, list.length ? m.chainText + 5.5 : 3, a, m.overall + 3, `oe${a}`, EXT, 0.8))}
          {line(0, m.overall, L, m.overall, 'overall')}
          {[0, L].map((a) => tick(a, m.overall, `ot${a}`))}
          {text(L / 2, m.overallText, `${L} cm`, 'on', m.font + 0.5, TITLE, 700)}
        </g>
      )}
    </g>
  );
}

/** 베란다 깊이 치수: 방 전체 치수와 같은 줄에 이어서 */
function VerandaDims({ veranda: { wall, depth }, room, layout: { unit: u, metrics: m, base } }: { veranda: Veranda; room: Room; layout: PlanLayout }) {
  const upright = isHorizontalWall(wall);
  const L = upright ? room.depth : room.width;
  const [a, b] = wall === 'S' || wall === 'E' ? [L + VERANDA_GAP, L + VERANDA_GAP + depth] : [-VERANDA_GAP - depth, -VERANDA_GAP];
  /** 깊이 방향으로 v, 벽 바깥면에서 px 만큼 떨어진 점 */
  const at = (v: number, px: number) => (upright ? { x: -base.W - px * u, y: v } : { x: v, y: -base.N - px * u });
  const line = (v0: number, px0: number, v1: number, px1: number, color: string, w: number) => {
    const [p, q] = [at(v0, px0), at(v1, px1)];
    return <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={color} strokeWidth={w * u} />;
  };
  const font = m.font + 0.5;
  const value = [`${depth} cm`, `${depth}`].find((t) => textEm(t) * font * u <= depth - 2 * u) ?? '';
  const mid = at((a + b) / 2, m.overallText);
  const r = 3.2 * u;
  return (
    <g data-dim-veranda={depth}>
      {[a, b].map((v) => (
        <g key={v}>{line(v, 3, v, m.overall + 3, EXT, 0.8)}</g>
      ))}
      {line(a, m.overall, b, m.overall, DIM_LINE, 0.9)}
      {[a, b].map((v) => {
        const p = at(v, m.overall);
        return <line key={v} x1={p.x - r} y1={p.y + r} x2={p.x + r} y2={p.y - r} stroke={DIM} strokeWidth={1.5 * u} strokeLinecap="round" />;
      })}
      {value && (
        <text x={mid.x} y={mid.y} textAnchor="middle" dominantBaseline="central" fontSize={font * u} fontWeight={700} fill={TITLE} transform={upright ? `rotate(-90 ${mid.x} ${mid.y})` : undefined}>
          {value}
        </text>
      )}
    </g>
  );
}

/** 벽 바깥 치수: 개구부가 있는 벽의 구간 치수 + 방 전체 가로·세로 + 방위 표시 */
export const PlanDimensions = memo(function PlanDimensions({ room, openings, layout, veranda, selectedId, northAngle }: Props) {
  const { unit: u, base, metrics } = layout;
  const k = metrics.padSide < 28 ? 0.86 : 1;
  const rad = (northAngle * Math.PI) / 180;
  // 북쪽이 왼쪽이면 N 글자가 위쪽 치수 숫자와 겹치지 않게 오른쪽으로 조금 옮김
  const shift = 8 + 9 * Math.max(0, -Math.sin(rad));
  return (
    <g pointerEvents="none" style={{ fontVariantNumeric: 'tabular-nums' }}>
      {WALLS.map((w) => (
        <WallDims key={w} wall={w} room={room} openings={openings} layout={layout} selectedId={selectedId} />
      ))}
      {veranda && <VerandaDims veranda={veranda} room={room} layout={layout} />}
      {/* 방위표: 방 방위(아래쪽 벽이 바라보는 방위)에 맞춰 북쪽 화살표 회전 */}
      <g transform={`translate(${room.width + base.E + shift * u} ${-base.N - 25 * u * k}) scale(${u * k})`}>
        <circle r={8} fill="var(--plan-dial, #ffffff)" stroke={DIM_LINE} strokeWidth={0.9} />
        <g transform={`rotate(${northAngle})`}>
          <path d="M 0 -8 L 3.6 5 L 0 2.4 Z" fill={TITLE} />
          <path d="M 0 -8 L -3.6 5 L 0 2.4 Z" fill="var(--plan-dial, #ffffff)" stroke={TITLE} strokeWidth={0.8} strokeLinejoin="round" />
        </g>
        <text
          x={Math.sin(rad) * 13.5}
          y={-Math.cos(rad) * 13.5}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={9}
          fontWeight={700}
          fill={TITLE}
        >
          N
        </text>
      </g>
    </g>
  );
});
