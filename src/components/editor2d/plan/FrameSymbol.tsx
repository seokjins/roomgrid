import { memo, type PointerEvent } from 'react';
import { frameColor, mixColor } from '../../../lib/colors';
import { wallFrame as wallAxes } from '../../../lib/geometry';
import { isHorizontalWall, wallLength } from '../../../lib/openings';
import { WALL_T } from '../../../lib/planLayout';
import type { Opening, Room, WallFrame } from '../../../types/layout';
import { ACCENT, DANGER, textEm } from './planStyle';

/** 벽 안쪽으로 그리는 프레임 바 두께 (cm) */
const BAR = 5;
const MIN_TOUCH_PX = 44;
const FONT_PX = 9;

interface Props {
  frame: WallFrame;
  /** 같은 벽의 다른 액자 (라벨이 서로 겹치지 않게) */
  siblings: WallFrame[];
  openings: Opening[];
  room: Room;
  selected: boolean;
  conflict: boolean;
  dragging: boolean;
  unit: number;
  onPointerDown: (e: PointerEvent<SVGGElement>, frame: WallFrame) => void;
}

/** 벽걸이 액자: 벽 안쪽 면에 붙은 얇은 프레임 바 + 벽 두께 안에 쓴 `액자 W×H` (방 안 가구 글자를 가리지 않음) */
export const FrameSymbol = memo(function FrameSymbol({ frame, siblings, openings, room, selected, conflict, dragging, unit, onPointerDown }: Props) {
  const { origin, dir, normal } = wallAxes(frame.wall, room);
  /** 벽을 따라 a, 벽 안쪽 면에서 방 쪽으로 t (cm) 인 사각형 */
  const rect = (a0: number, a1: number, t0: number, t1: number) => {
    const p = { x: origin.x + dir.x * a0 + normal.x * t0, y: origin.y + dir.y * a0 + normal.y * t0 };
    const q = { x: origin.x + dir.x * a1 + normal.x * t1, y: origin.y + dir.y * a1 + normal.y * t1 };
    return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y) };
  };
  const a0 = frame.offset;
  const a1 = a0 + frame.width;
  const mid = (a0 + a1) / 2;
  const color = frameColor(frame);
  const stroke = conflict ? DANGER : selected ? ACCENT : '#334155';

  const font = Math.min(FONT_PX * unit, WALL_T * 0.66);
  const L = wallLength(frame.wall, room);
  // 라벨이 쓸 수 있는 폭: 벽 끝과 옆 액자 중심까지의 절반
  const reach = Math.min(mid, L - mid, ...siblings.map((s) => Math.abs(s.offset + s.width / 2 - mid) / 2).filter((v) => v > 0.5)) * 2 - 8 * unit;
  const size = `${frame.width}×${frame.height}`;
  const label = [`액자 ${size}`, size].find((t) => textEm(t) * font <= reach) ?? (selected ? size : '');
  const lw = textEm(label) * font + 6 * unit;
  const lh = font * 1.35;
  // 문·창문 위쪽에 건 액자는 벽 안에 쓸 자리가 없으므로 방 안쪽에 표시
  const blocked = openings.some((o) => o.wall === frame.wall && o.offset < mid + lw / 2 && o.offset + o.width > mid - lw / 2);
  const at = blocked ? BAR + 2 * unit + lh / 2 : -WALL_T / 2;
  const cx = origin.x + dir.x * mid + normal.x * at;
  const cy = origin.y + dir.y * mid + normal.y * at;

  const touch = MIN_TOUCH_PX * unit;
  const extra = Math.max(0, (touch - frame.width) / 2);
  return (
    <g onPointerDown={(e) => onPointerDown(e, frame)} data-wall-frame={frame.id} aria-label={`액자 ${size}cm`}>
      <rect {...rect(a0, a1, 0.8, BAR)} fill={conflict ? '#fecaca' : mixColor(color, '#ffffff', 0.25)} stroke={stroke} strokeWidth={(selected || conflict ? 2 : 1.2) * unit} />
      {/* 그림 면 */}
      <rect {...rect(a0 + 3, a1 - 3, BAR - 1.7, BAR - 0.5)} fill="#ffffff" />
      {label && (
        <g transform={isHorizontalWall(frame.wall) ? `translate(${cx} ${cy})` : `translate(${cx} ${cy}) rotate(-90)`} pointerEvents="none">
          <rect x={-lw / 2} y={-lh / 2} width={lw} height={lh} rx={2 * unit} fill="#ffffff" fillOpacity={0.88} stroke={stroke} strokeOpacity={0.35} strokeWidth={0.7 * unit} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={font} fontWeight={600} fill={conflict ? '#b91c1c' : selected ? ACCENT : '#334155'} style={{ fontVariantNumeric: 'tabular-nums' }}>
            {label}
          </text>
        </g>
      )}
      {/* 잡는 영역: 방 안쪽은 조금만, 나머지는 벽 바깥쪽으로 넓혀 아래 가구를 가리지 않음 */}
      <rect {...rect(a0 - extra, a1 + extra, BAR + 5 - Math.max(touch, 24), BAR + 5)} fill="transparent" pointerEvents="all" style={{ cursor: dragging ? 'grabbing' : 'grab' }} />
    </g>
  );
});
