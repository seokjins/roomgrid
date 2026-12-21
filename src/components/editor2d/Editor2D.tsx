import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useCoaching } from '../../hooks/useCoaching';
import { useConflicts } from '../../hooks/useConflicts';
import { TOUCH_EDIT_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { useRotateTap } from '../../hooks/useRotateTap';
import { DOORWAY_DEPTH } from '../../lib/diagnostics';
import { doorSwing, doorSwingPath, doorwayRect, footprintSize, openingSegment, wallFrame } from '../../lib/geometry';
import { isFloorWindow, snapOffset } from '../../lib/openings';
import { PLAN_SVG_ATTR } from '../../lib/planCapture';
import { FACING_AZIMUTH } from '../../lib/sun';
import { forgetTap, rememberTap, repeatTapTarget, TAP_MAX_MS, TAP_SLOP_PX } from '../../lib/touchTap';
import { useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Opening, Point, Room, Wall } from '../../types/layout';
import { FurnitureItem } from './FurnitureItem';

const PAD = 48;
const WALL = 8;
/** 손가락·펜으로 잡기 쉬운 최소 터치 영역 (화면 px) */
const MIN_TOUCH_PX = 44;
/** 다른 벽이 지금 벽보다 이만큼(cm) 더 가까워야 벽을 바꿈 (모서리 근처에서 깜빡이지 않게) */
const WALL_SWITCH_HYSTERESIS = 15;
/** 마우스는 4px 만 움직여도 드래그 시작 (손가락·펜은 TAP_SLOP_PX = 10px) */
const DRAG_SLOP_MOUSE_PX = 4;
/** 회전 핸들을 가구 모서리에서 대각선으로 띄우는 거리(화면 px): 44px 터치 원이 가구 몸체를 덮지 않게 (22/√2 ≈ 16) */
const HANDLE_OFFSET_PX = 16;

type DragState =
  | { kind: 'furniture'; id: string; dx: number; dy: number }
  /** grab: 잡은 지점이 개구부 시작점에서 벽을 따라 떨어진 거리 */
  | { kind: 'opening'; id: string; wall: Wall; grab: number };

/** 누르고 있는 동안의 상태. 임계값을 넘기 전까지는 drag 가 null (= 아직 탭) */
interface Press {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  time: number;
  target: { kind: 'furniture' | 'opening'; id: string };
  /** 누르기 전부터 선택돼 있던 가구인지 (다시 탭 → 회전) */
  wasSelected: boolean;
  drag: DragState | null;
}

/** 벽을 따라가는 좌표 (위·아래 벽은 x, 좌·우 벽은 y) */
const alongOf = (wall: Wall, p: Point) => (wall === 'N' || wall === 'S' ? p.x : p.y);

/** 포인터에 가장 가까운 벽 (지금 벽을 조금 더 선호) */
function pickWall(p: Point, current: Wall, room: Room): Wall {
  const dist: Record<Wall, number> = {
    N: Math.abs(p.y),
    S: Math.abs(p.y - room.depth),
    W: Math.abs(p.x),
    E: Math.abs(p.x - room.width),
  };
  let best = current;
  for (const w of ['N', 'E', 'S', 'W'] as Wall[]) if (dist[w] < dist[best]) best = w;
  return best !== current && dist[best] + WALL_SWITCH_HYSTERESIS < dist[current] ? best : current;
}

/** 벽 위 구간을 벽 두께 방향으로 [from, to] 만큼 펼친 사각형 (to 가 바깥쪽 음수) */
function wallBand(start: Point, end: Point, normal: Point, from: number, to: number) {
  const xs = [start.x + normal.x * from, end.x + normal.x * from, start.x + normal.x * to, end.x + normal.x * to];
  const ys = [start.y + normal.y * from, end.y + normal.y * from, start.y + normal.y * to, end.y + normal.y * to];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

interface OpeningShapeProps {
  op: Opening;
  room: Room;
  blocked: boolean;
  selected: boolean;
  dragging: boolean;
  /** 화면 1px 이 몇 cm 인지 (터치 영역 계산) */
  unit: number;
  onPointerDown: (e: PointerEvent<SVGGElement>, op: Opening) => void;
}

function OpeningShape({ op, room, blocked, selected, dragging, unit, onPointerDown }: OpeningShapeProps) {
  const { start, end } = openingSegment(op, room);
  const { normal, dir } = wallFrame(op.wall, room);
  const body = wallBand(start, end, normal, 0, -WALL);
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };

  // 터치 영역: 벽 두께 중앙 기준, 가로·세로 모두 최소 44px
  const touch = MIN_TOUCH_PX * unit;
  const extra = Math.max(0, (touch - op.width) / 2);
  const hs = { x: start.x - dir.x * extra, y: start.y - dir.y * extra };
  const he = { x: end.x + dir.x * extra, y: end.y + dir.y * extra };
  const half = Math.max(touch, 24) / 2;
  const hit = wallBand(hs, he, normal, -WALL / 2 + half, -WALL / 2 - half);

  const accent = selected ? '#4f46e5' : null;
  // 좌·우 벽의 라벨은 벽을 따라 세로로 (치수선 글자와 겹치지 않게)
  const rot = op.wall === 'W' ? -90 : op.wall === 'E' ? 90 : 0;
  const labelTransform = (p: Point) => (rot ? `rotate(${rot} ${p.x} ${p.y})` : undefined);
  const handle = (
    <rect
      {...hit}
      fill="transparent"
      pointerEvents="all"
      style={{ cursor: dragging ? 'grabbing' : 'grab' }}
      data-opening-hit={op.id}
    />
  );

  if (op.kind === 'window') {
    const floor = isFloorWindow(op);
    const label = { x: mid.x - normal.x * (WALL + 14), y: mid.y - normal.y * (WALL + 14) };
    const line = (t: number) => ({
      x1: start.x - normal.x * WALL * t,
      y1: start.y - normal.y * WALL * t,
      x2: end.x - normal.x * WALL * t,
      y2: end.y - normal.y * WALL * t,
    });
    return (
      <g onPointerDown={(e) => onPointerDown(e, op)} aria-label={`창문 ${op.width}cm`}>
        <rect {...body} fill={floor ? '#cffafe' : '#e0f2fe'} stroke={accent ?? '#0ea5e9'} strokeWidth={accent ? 2.5 : 1.5} />
        {floor ? (
          <>
            <line {...line(0.33)} stroke="#0ea5e9" strokeWidth={1} />
            <line {...line(0.67)} stroke="#0ea5e9" strokeWidth={1} />
          </>
        ) : (
          <line {...line(0.5)} stroke="#0ea5e9" strokeWidth={1} />
        )}
        <text
          x={label.x}
          y={label.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={10}
          fill={accent ?? '#0369a1'}
          fontWeight={600}
          pointerEvents="none"
          transform={labelTransform(label)}
        >
          {floor ? '통창' : '창문'} {op.width}
          {!floor && <tspan fontWeight={400}> · 창대 {op.sillHeight}</tspan>}
        </text>
        {handle}
      </g>
    );
  }

  const swing = doorSwing(op, room);
  const color = blocked ? '#ef4444' : '#f59e0b';
  // 안여닫이는 라벨을 벽 바깥에, 밖여닫이는 부채꼴이 바깥에 있으므로 라벨을 방 안쪽에
  const labelOff = swing.inward ? -(WALL + 14) : 14;
  const label = { x: mid.x + normal.x * labelOff, y: mid.y + normal.y * labelOff };
  const doorway = swing.inward ? null : doorwayRect(op, room, DOORWAY_DEPTH);
  return (
    <g onPointerDown={(e) => onPointerDown(e, op)} aria-label={`문 ${op.width}cm`}>
      <rect {...body} fill="#ffffff" stroke={accent ?? 'none'} strokeWidth={accent ? 2.5 : 0} />
      {doorway && (
        <rect
          {...doorway}
          fill={color}
          fillOpacity={blocked ? 0.12 : 0.05}
          stroke={color}
          strokeWidth={0.8}
          strokeDasharray="2 3"
          pointerEvents="none"
        />
      )}
      <path
        d={doorSwingPath(swing)}
        fill={color}
        fillOpacity={blocked ? 0.18 : 0.1}
        stroke={accent ?? color}
        strokeWidth={accent ? 1.5 : 1}
        strokeDasharray="4 3"
        pointerEvents="none"
      />
      <line
        x1={swing.hinge.x}
        y1={swing.hinge.y}
        x2={swing.openTip.x}
        y2={swing.openTip.y}
        stroke={accent ?? '#78350f'}
        strokeWidth={3}
        strokeLinecap="round"
        pointerEvents="none"
      />
      <circle cx={swing.hinge.x} cy={swing.hinge.y} r={2.5} fill={accent ?? '#78350f'} pointerEvents="none" />
      <text
        x={label.x}
        y={label.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={10}
        fill={accent ?? '#92400e'}
        fontWeight={600}
        pointerEvents="none"
        transform={labelTransform(label)}
      >
        문 {op.width}
        <tspan fontWeight={400}> · {swing.inward ? '안' : '밖'}여닫이</tspan>
      </text>
      {handle}
    </g>
  );
}

/**
 * 선택한 가구 오른쪽 위 모서리의 원형 회전 핸들 (휴대폰·터치 기기).
 * 화면 기준 지름 28px 아이콘 + 44px 터치 영역. 터치 원이 가구 몸체를 덮지 않게 모서리에서 띄워 두고,
 * 누르는 순간·클릭 모두 전파를 막아 드래그·선택 해제와 겹치지 않음 (겹친 클릭은 한 번만 회전).
 */
function RotateHandle({ item, unit }: { item: Furniture; unit: number }) {
  const tap = useRotateTap(item.id);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const { fw, fd } = footprintSize(item);
  const off = HANDLE_OFFSET_PX * unit;
  const cx = item.x + fw / 2 + off;
  const cy = item.y - fd / 2 - off;
  return (
    <g
      transform={`translate(${cx} ${cy})`}
      role="button"
      tabIndex={0}
      aria-label="90° 회전"
      data-rotate-handle={item.id}
      style={{ cursor: 'pointer' }}
      onPointerDown={(e) => {
        tap.onPointerDown(e);
        e.preventDefault();
      }}
      onClick={tap.onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          rotateFurniture(item.id);
        }
      }}
    >
      <circle r={22 * unit} fill="transparent" pointerEvents="all" />
      <g transform={`scale(${unit})`} pointerEvents="none">
        <circle r={14} fill="#4f46e5" stroke="#ffffff" strokeWidth={2} />
        <path d="M5.2 2.4A5.6 5.6 0 1 1 3.9 -4" fill="none" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" />
        <path d="M5.4 -7.2 L4.4 -3.1 L0.4 -4.4" fill="none" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
}

/** viewBox: 방 + 여백, 바깥으로 열리는 문의 부채꼴이 잘리지 않게 확장 */
function planBounds(room: Room, openings: Opening[]) {
  let x0 = -PAD;
  let y0 = -PAD;
  let x1 = room.width + PAD;
  let y1 = room.depth + PAD;
  for (const op of openings) {
    if (op.kind !== 'door' || op.swing !== 'outward') continue;
    const b = doorSwing(op, room).box;
    x0 = Math.min(x0, b.x - 16);
    y0 = Math.min(y0, b.y - 16);
    x1 = Math.max(x1, b.x + b.w + 16);
    y1 = Math.max(y1, b.y + b.h + 16);
  }
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

export function Editor2D() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore((s) => s.openings);
  const furniture = useLayoutStore((s) => s.furniture);
  const selectedId = useLayoutStore((s) => s.selectedId);
  const select = useLayoutStore((s) => s.select);
  const moveFurniture = useLayoutStore((s) => s.moveFurniture);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const moveOpening = useLayoutStore((s) => s.moveOpening);
  const facing = useLayoutStore((s) => s.facing);
  const { conflicts, conflictIds } = useConflicts();
  const coaching = useCoaching();
  const coachIds = new Set(coaching.flatMap((c) => c.ids));
  const blockedDoors = new Set(conflicts.filter((c) => c.type === 'door').map((c) => c.id.split(':')[1]));

  const touchEdit = useMediaQuery(TOUCH_EDIT_QUERY);
  const selectedItem = touchEdit ? furniture.find((f) => f.id === selectedId) ?? null : null;

  const svgRef = useRef<SVGSVGElement>(null);
  const press = useRef<Press | null>(null);
  /** 마지막으로 가구를 누른 입력 종류: 더블클릭 회전은 마우스일 때만 (터치 더블탭은 탭 회전이 담당) */
  const lastPointerType = useRef('mouse');
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const { width: W, depth: D } = room;
  const bounds = planBounds(room, openings);

  // 화면 1px 당 cm (터치 영역을 화면 크기 기준 44px 이상으로 유지)
  const [unit, setUnit] = useState(1);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const ctm = svg.getScreenCTM();
      if (ctm && ctm.a > 0) setUnit(1 / ctm.a);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(svg);
    return () => ro.disconnect();
  }, [bounds.w, bounds.h]);

  const toLocal = (e: PointerEvent) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  /**
   * 누르는 순간에는 선택만 하고 시작 좌표·시간만 기록한다.
   * (예전처럼 여기서 바로 setPointerCapture 하면 click·dblclick 이 <svg> 로 넘어가 가구의 더블클릭 회전이 실행되지 않음)
   */
  const beginPress = (e: PointerEvent<Element>, kind: Press['target']['kind'], id: string) => {
    const wasSelected = useLayoutStore.getState().selectedId === id;
    select(id);
    press.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      time: e.timeStamp,
      target: { kind, id },
      wasSelected,
      drag: null,
    };
  };

  /** 손가락·펜으로 같은 자리를 곧바로 다시 누르면 직전에 탭한 가구 (화면이 밀렸거나 회전으로 모양이 바뀌었어도) */
  const repeatTarget = (e: PointerEvent<Element>) => (e.pointerType === 'mouse' ? null : repeatTapTarget(e));

  const handleItemDown = (e: PointerEvent<SVGGElement>, item: Furniture) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    lastPointerType.current = e.pointerType;
    beginPress(e, 'furniture', repeatTarget(e) ?? item.id);
  };

  const handleOpeningDown = (e: PointerEvent<SVGGElement>, op: Opening) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const repeat = repeatTarget(e);
    if (repeat) beginPress(e, 'furniture', repeat);
    else beginPress(e, 'opening', op.id);
  };

  /** 임계값을 넘은 순간의 화면 기준으로 잡은 위치 계산 → 선택 직후 미니 바가 떠서 평면이 움직였어도 가구가 튀지 않음 */
  const beginDrag = (e: PointerEvent<SVGSVGElement>, pr: Press): DragState | null => {
    const p = toLocal(e);
    const s = useLayoutStore.getState();
    if (pr.target.kind === 'furniture') {
      const f = s.furniture.find((x) => x.id === pr.target.id);
      return f ? { kind: 'furniture', id: f.id, dx: p.x - f.x, dy: p.y - f.y } : null;
    }
    const op = s.openings.find((o) => o.id === pr.target.id);
    return op ? { kind: 'opening', id: op.id, wall: op.wall, grab: alongOf(op.wall, p) - op.offset } : null;
  };

  const handleMove = (e: PointerEvent<SVGSVGElement>) => {
    const pr = press.current;
    if (!pr || e.pointerId !== pr.pointerId) return;
    if (e.buttons === 0 && pr.pointerType !== 'touch') {
      // 마우스·펜을 뗀 신호를 놓친 경우 (창 밖에서 놓기 등): 버튼 없이 움직이는 포인터로 끌지 않음
      press.current = null;
      setDraggingId(null);
      return;
    }
    if (!pr.drag) {
      const slop = pr.pointerType === 'mouse' ? DRAG_SLOP_MOUSE_PX : TAP_SLOP_PX;
      if (Math.hypot(e.clientX - pr.startX, e.clientY - pr.startY) < slop) return; // 아직 탭: 움직이지 않음
      pr.drag = beginDrag(e, pr);
      if (!pr.drag) return;
      forgetTap();
      setDraggingId(pr.drag.id);
      // 실제로 끌기 시작할 때만 포인터를 잡아 손가락이 가구 밖으로 나가도 계속 따라오게
      try {
        svgRef.current?.setPointerCapture(e.pointerId);
      } catch {
        /* 이미 끝난 포인터 */
      }
      return;
    }
    const d = pr.drag;
    const p = toLocal(e);
    if (d.kind === 'furniture') {
      moveFurniture(d.id, p.x - d.dx, p.y - d.dy);
      return;
    }
    const op = useLayoutStore.getState().openings.find((o) => o.id === d.id);
    if (!op) return;
    // 같은 벽에서는 좌우로 밀고, 다른 벽에 더 가까워지면 그 벽으로 옮김 (잡은 지점은 가운데로)
    const target = pickWall(p, d.wall, room);
    if (target !== d.wall) {
      const grab = op.width / 2;
      if (moveOpening(d.id, target, snapOffset(alongOf(target, p) - grab))) {
        pr.drag = { ...d, wall: target, grab };
        return;
      }
    }
    moveOpening(d.id, d.wall, snapOffset(alongOf(d.wall, p) - d.grab));
  };

  const endPress = (e: PointerEvent<SVGSVGElement>) => {
    const pr = press.current;
    if (!pr || e.pointerId !== pr.pointerId) return;
    press.current = null;
    if (pr.drag) {
      // 드래그였으면 이동만 하고 회전은 하지 않음
      setDraggingId(null);
      if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
      forgetTap();
      return;
    }
    if (pr.pointerType === 'mouse') return; // 마우스는 기존대로 더블클릭으로 회전
    // 손가락·펜: 이미 선택된 가구를 짧게 다시 탭 → 시계 방향 90°
    const isTap =
      e.type === 'pointerup' &&
      e.timeStamp - pr.time < TAP_MAX_MS &&
      Math.hypot(e.clientX - pr.startX, e.clientY - pr.startY) < TAP_SLOP_PX;
    if (!isTap || pr.target.kind !== 'furniture') {
      forgetTap();
      return;
    }
    if (pr.wasSelected) rotateFurniture(pr.target.id);
    rememberTap(pr.target.id, e);
  };

  // 아래쪽 벽 바깥(+y)이 facing 방위일 때 평면에서 북쪽이 향하는 각도 (위=0°, 시계방향)
  const F = (FACING_AZIMUTH[facing] * Math.PI) / 180;
  const northAngle = Math.round((Math.atan2(Math.sin(F), -Math.cos(F)) * 180) / Math.PI);

  return (
    <svg
      ref={svgRef}
      {...{ [PLAN_SVG_ATTR]: '' }}
      className="h-full w-full touch-none select-none"
      viewBox={`${bounds.x0} ${bounds.y0} ${bounds.w} ${bounds.h}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerDown={(e) => {
        // 방금 탭한 가구를 빠르게 다시 탭했는데 화면이 밀려 바닥에 떨어진 경우 → 그 가구를 누른 것으로
        const repeat = repeatTarget(e);
        if (repeat) {
          lastPointerType.current = e.pointerType;
          beginPress(e, 'furniture', repeat);
          return;
        }
        press.current = null;
        forgetTap();
        select(null);
      }}
      onPointerMove={handleMove}
      onPointerUp={endPress}
      onPointerCancel={endPress}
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
        {/* 나침반: 방 방위(아래쪽 벽이 바라보는 방위)에 맞춰 북쪽 화살표 회전 */}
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
        <OpeningShape
          key={op.id}
          op={op}
          room={room}
          blocked={op.kind === 'door' && blockedDoors.has(op.id)}
          selected={op.id === selectedId}
          dragging={op.id === draggingId}
          unit={unit}
          onPointerDown={handleOpeningDown}
        />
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
          onDoubleClick={(item) => {
            // 터치 더블탭은 위 탭 회전이 이미 처리 → 브라우저가 dblclick 을 또 보내도 180° 돌지 않게 마우스만
            if (lastPointerType.current === 'mouse') rotateFurniture(item.id);
          }}
        />
      ))}

      {/* 회전 핸들은 다른 가구에 가리지 않게 맨 위에 (끄는 중에는 숨김) */}
      {selectedItem && draggingId !== selectedItem.id && <RotateHandle item={selectedItem} unit={unit} />}
    </svg>
  );
}
