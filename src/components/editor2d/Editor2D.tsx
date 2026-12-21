import { useRef, useState, type PointerEvent } from 'react';
import { useCoaching } from '../../hooks/useCoaching';
import { useConflicts } from '../../hooks/useConflicts';
import { doorSwing, doorSwingPath, openingSegment, wallFrame } from '../../lib/geometry';
import { PLAN_SVG_ATTR } from '../../lib/planCapture';
import { FACING_AZIMUTH } from '../../lib/sun';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Opening, Room } from '../../types/layout';
import { FurnitureItem } from './FurnitureItem';

const PAD = 48;
const WALL = 8;

interface DragState {
  id: string;
  dx: number;
  dy: number;
}

function OpeningShape({ op, room, blocked }: { op: Opening; room: Room; blocked: boolean }) {
  const { start, end } = openingSegment(op, room);
  const { normal } = wallFrame(op.wall, room);
  // 벽 두께 방향(바깥쪽)으로 걸치는 사각형
  const ox = -normal.x * WALL;
  const oy = -normal.y * WALL;
  const xs = [start.x, end.x, start.x + ox, end.x + ox];
  const ys = [start.y, end.y, start.y + oy, end.y + oy];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const w = Math.max(...xs) - x;
  const h = Math.max(...ys) - y;
  const mid = { x: (start.x + end.x) / 2 - normal.x * (WALL + 14), y: (start.y + end.y) / 2 - normal.y * (WALL + 14) };

  if (op.kind === 'window') {
    return (
      <g pointerEvents="none">
        <rect x={x} y={y} width={w} height={h} fill="#e0f2fe" stroke="#0ea5e9" strokeWidth={1.5} />
        <line x1={start.x + ox / 2} y1={start.y + oy / 2} x2={end.x + ox / 2} y2={end.y + oy / 2} stroke="#0ea5e9" strokeWidth={1} />
        <text x={mid.x} y={mid.y} textAnchor="middle" dominantBaseline="central" fontSize={10} fill="#0369a1" fontWeight={600}>
          창문 {op.width}cm
        </text>
      </g>
    );
  }

  const swing = doorSwing(op, room);
  const color = blocked ? '#ef4444' : '#f59e0b';
  return (
    <g pointerEvents="none">
      <rect x={x} y={y} width={w} height={h} fill="#ffffff" />
      <path d={doorSwingPath(swing)} fill={color} fillOpacity={blocked ? 0.18 : 0.1} stroke={color} strokeWidth={1} strokeDasharray="4 3" />
      <line x1={swing.hinge.x} y1={swing.hinge.y} x2={swing.openTip.x} y2={swing.openTip.y} stroke="#78350f" strokeWidth={3} strokeLinecap="round" />
      <text x={mid.x} y={mid.y} textAnchor="middle" dominantBaseline="central" fontSize={10} fill="#92400e" fontWeight={600}>
        문 {op.width}cm
      </text>
    </g>
  );
}

export function Editor2D() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore((s) => s.openings);
  const furniture = useLayoutStore((s) => s.furniture);
  const selectedId = useLayoutStore((s) => s.selectedId);
  const select = useLayoutStore((s) => s.select);
  const moveFurniture = useLayoutStore((s) => s.moveFurniture);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const facing = useLayoutStore((s) => s.facing);
  const { conflictIds, doorBlocked } = useConflicts();
  const coaching = useCoaching();
  const coachIds = new Set(coaching.flatMap((c) => c.ids));

  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<DragState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const toLocal = (e: PointerEvent) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const handleItemDown = (e: PointerEvent<SVGGElement>, item: Furniture) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    select(item.id);
    const p = toLocal(e);
    drag.current = { id: item.id, dx: p.x - item.x, dy: p.y - item.y };
    setDraggingId(item.id);
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const handleMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = toLocal(e);
    moveFurniture(d.id, p.x - d.dx, p.y - d.dy);
  };

  const endDrag = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    drag.current = null;
    setDraggingId(null);
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
  };

  const { width: W, depth: D } = room;
  // 창문 바깥(+y)이 facing 방위일 때 평면에서 북쪽이 향하는 각도 (위=0°, 시계방향)
  const F = (FACING_AZIMUTH[facing] * Math.PI) / 180;
  const northAngle = Math.round((Math.atan2(Math.sin(F), -Math.cos(F)) * 180) / Math.PI);

  return (
    <svg
      ref={svgRef}
      {...{ [PLAN_SVG_ATTR]: '' }}
      className="h-full w-full touch-none select-none"
      viewBox={`${-PAD} ${-PAD} ${W + PAD * 2} ${D + PAD * 2}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerDown={() => select(null)}
      onPointerMove={handleMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <defs>
        <pattern id="grid-minor" width={10} height={10} patternUnits="userSpaceOnUse">
          <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#e2e8f0" strokeWidth={0.5} />
        </pattern>
        <pattern id="grid-major" width={50} height={50} patternUnits="userSpaceOnUse">
          <rect width={50} height={50} fill="url(#grid-minor)" />
          <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#cbd5e1" strokeWidth={0.8} />
        </pattern>
      </defs>

      {/* 벽 + 바닥 그리드 */}
      <rect x={-WALL} y={-WALL} width={W + WALL * 2} height={D + WALL * 2} rx={2} fill="#334155" />
      <rect x={0} y={0} width={W} height={D} fill="#ffffff" />
      <rect x={0} y={0} width={W} height={D} fill="url(#grid-major)" />

      {/* 치수 표시 */}
      <g fill="#64748b" fontSize={11} fontWeight={500} pointerEvents="none">
        <line x1={0} y1={-30} x2={W} y2={-30} stroke="#94a3b8" strokeWidth={0.8} />
        <line x1={0} y1={-34} x2={0} y2={-26} stroke="#94a3b8" strokeWidth={0.8} />
        <line x1={W} y1={-34} x2={W} y2={-26} stroke="#94a3b8" strokeWidth={0.8} />
        <text x={W / 2} y={-36} textAnchor="middle">{W} cm</text>
        <line x1={-30} y1={0} x2={-30} y2={D} stroke="#94a3b8" strokeWidth={0.8} />
        <line x1={-34} y1={0} x2={-26} y2={0} stroke="#94a3b8" strokeWidth={0.8} />
        <line x1={-34} y1={D} x2={-26} y2={D} stroke="#94a3b8" strokeWidth={0.8} />
        <text x={-36} y={D / 2} textAnchor="middle" transform={`rotate(-90 ${-36} ${D / 2})`}>{D} cm</text>
        {/* 나침반: 창문(남쪽 벽)이 바라보는 방위에 맞춰 북쪽 화살표 회전 */}
        <g transform={`translate(${W + 26} ${-26})`}>
          <circle r={11} fill="#ffffff" stroke="#cbd5e1" />
          <path d="M 0 -7 L 4 3 L 0 1 L -4 3 Z" fill="#ef4444" transform={`rotate(${northAngle})`} />
          <text
            x={Math.sin((northAngle * Math.PI) / 180) * 18}
            y={-Math.cos((northAngle * Math.PI) / 180) * 18}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={9}
            fontWeight={700}
            fill="#ef4444"
          >
            N
          </text>
        </g>
      </g>

      {openings.map((op) => (
        <OpeningShape key={op.id} op={op} room={room} blocked={op.kind === 'door' && doorBlocked} />
      ))}

      {furniture.map((f) => (
        <FurnitureItem
          key={f.id}
          item={f}
          selected={f.id === selectedId}
          conflict={conflictIds.has(f.id)}
          coached={coachIds.has(f.id)}
          dragging={f.id === draggingId}
          onPointerDown={handleItemDown}
          onDoubleClick={(item) => rotateFurniture(item.id)}
        />
      ))}
    </svg>
  );
}
