import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useCoaching } from '../../hooks/useCoaching';
import { useConflicts } from '../../hooks/useConflicts';
import { TOUCH_EDIT_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { useRotateTap } from '../../hooks/useRotateTap';
import { isBathroom, isBuilt, isFloorDecor, isTabletop, isWallMounted } from '../../data/furnitureCatalog';
import { floorShownColor } from '../../data/interiorCatalog';
import { bathPlan } from '../../lib/bathroom';
import { planFloorTint } from '../../lib/colors';
import { BATH_DOORWAY } from '../../lib/diagnostics';
import { isTable, rugLabelSpot, sideLabelSpot, surfaceUnder } from '../../lib/footprints';
import { isThin } from '../../lib/furnitureSize';
import { footprint, footprintSize } from '../../lib/geometry';
import { innerDoorLabelSpot, innerSwings } from '../../lib/innerWalls';
import { snapOffset } from '../../lib/openings';
import { PLAN_SVG_ATTR, SCREEN_ONLY_ATTR } from '../../lib/planCapture';
import { planLayout } from '../../lib/planLayout';
import { FACING_AZIMUTH } from '../../lib/sun';
import { forgetTap, rememberTap, repeatTapTarget, TAP_MAX_MS, TAP_SLOP_PX } from '../../lib/touchTap';
import { isTyping } from '../../lib/typing';
import { VERANDA_GAP, VERANDA_ID, beyond, roomItems, toZone, verandaZone, zoneOf } from '../../lib/veranda';
import { ENTRYWAY_ID, entrywayPlace } from '../../lib/entryway';
import { isHeldDoor, selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Opening, Point, Rect, Room, Veranda, Wall, WallFrame } from '../../types/layout';
import { FurnitureItem } from './FurnitureItem';
import { besideRiders } from './plan/riderLabel';
import { bathLabelSpot } from './plan/BathroomSymbol';
import { FrameSymbol } from './plan/FrameSymbol';
import { LockBadge } from './plan/LockBadge';
import { MoveGuides } from './plan/MoveGuides';
import { OpeningSymbol } from './plan/OpeningSymbol';
import { PlanBase } from './plan/PlanBase';
import { ACCENT } from './plan/planStyle';
import { PlanDimensions } from './plan/PlanDimensions';
import { SunOverlay } from './plan/SunOverlay';
import { EntrywayPlan } from './plan/EntrywayPlan';
import { VerandaPlan } from './plan/VerandaPlan';

/** 다른 벽이 지금 벽보다 이만큼(cm) 더 가까워야 벽을 바꿈 (모서리 근처에서 깜빡이지 않게) */
const WALL_SWITCH_HYSTERESIS = 15;
/** 마우스는 4px 만 움직여도 드래그 시작 (손가락·펜은 TAP_SLOP_PX = 10px) */
const DRAG_SLOP_MOUSE_PX = 4;
/** 회전 핸들을 가구 모서리에서 대각선으로 띄우는 거리(화면 px): 44px 터치 원이 가구 몸체를 덮지 않게 (22/√2 ≈ 16) */
const HANDLE_OFFSET_PX = 16;
/** 방향키로 옮긴 뒤 정렬선·이격 거리를 보여 두는 시간 */
const NUDGE_GUIDE_MS = 1500;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

type DragState =
  | { kind: 'furniture'; id: string; dx: number; dy: number }
  /** grab: 잡은 지점이 개구부·액자 시작점에서 벽을 따라 떨어진 거리 */
  | { kind: 'opening' | 'frame'; id: string; wall: Wall; grab: number };

/** 누르고 있는 동안의 상태. 임계값을 넘기 전까지는 drag 가 null (= 아직 탭) */
interface Press {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  time: number;
  target: { kind: 'furniture' | 'opening' | 'frame'; id: string };
  /** 누르기 전부터 선택돼 있던 가구인지 (다시 탭 → 회전) */
  wasSelected: boolean;
  drag: DragState | null;
}

/** 벽을 따라가는 좌표 (위·아래 벽은 x, 좌·우 벽은 y) */
const alongOf = (wall: Wall, p: Point) => (wall === 'N' || wall === 'S' ? p.x : p.y);

/** 포인터에 가장 가까운 벽 (지금 벽을 조금 더 선호) */
function pickWall(p: Point, current: Wall, room: Room, veranda: Veranda | null): Wall {
  const dist: Record<Wall, number> = {
    N: Math.abs(p.y),
    S: Math.abs(p.y - room.depth),
    W: Math.abs(p.x),
    E: Math.abs(p.x - room.width),
  };
  // 베란다가 붙은 벽의 창문은 베란다 바깥벽에 있으므로, 베란다 바깥쪽에서는 언제나 그 벽
  if (veranda) {
    const { wall, depth } = veranda;
    const out = { N: -p.y, S: p.y - room.depth, W: -p.x, E: p.x - room.width }[wall];
    if (out > VERANDA_GAP + depth / 2) dist[wall] = 0;
  }
  let best = current;
  for (const w of ['N', 'E', 'S', 'W'] as Wall[]) if (dist[w] < dist[best]) best = w;
  return best !== current && dist[best] + WALL_SWITCH_HYSTERESIS < dist[current] ? best : current;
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

/** 손가락·펜으로 같은 자리를 곧바로 다시 누르면 직전에 탭한 가구 (화면이 밀렸거나 회전으로 모양이 바뀌었어도) */
const repeatTarget = (e: PointerEvent<Element>) => (e.pointerType === 'mouse' ? null : repeatTapTarget(e));

export function Editor2D() {
  const room = useLayoutStore((s) => s.room);
  const openings = useLayoutStore((s) => s.openings);
  /** 방 안에서 본 문·창문 (베란다가 붙은 벽은 유리 중문) */
  const seen = useLayoutStore(selectRoomOpenings);
  const veranda = useLayoutStore((s) => s.veranda);
  const entryway = useLayoutStore((s) => s.entryway);
  const place = useMemo(() => entrywayPlace(entryway, room, openings), [entryway, room, openings]);
  const furniture = useLayoutStore((s) => s.furniture);
  const selectedId = useLayoutStore((s) => s.selectedId);
  const select = useLayoutStore((s) => s.select);
  const moveFurniture = useLayoutStore((s) => s.moveFurniture);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const moveOpening = useLayoutStore((s) => s.moveOpening);
  const wallFrames = useLayoutStore((s) => s.wallFrames);
  const moveWallFrame = useLayoutStore((s) => s.moveWallFrame);
  const nudgeFurniture = useLayoutStore((s) => s.nudgeFurniture);
  const facing = useLayoutStore((s) => s.facing);
  const floor = useLayoutStore((s) => planFloorTint(floorShownColor(s.interior)));
  const { conflicts, conflictIds, blockedDoors } = useConflicts();
  const coaching = useCoaching();
  const coachIds = new Set(coaching.flatMap((c) => c.ids));

  const touchEdit = useMediaQuery(TOUCH_EDIT_QUERY);
  const selectedItem = touchEdit ? furniture.find((f) => f.id === selectedId) ?? null : null;

  const svgRef = useRef<SVGSVGElement>(null);
  const press = useRef<Press | null>(null);
  /** 마지막으로 가구를 누른 입력 종류: 더블클릭 회전은 마우스일 때만 (터치 더블탭은 탭 회전이 담당) */
  const lastPointerType = useRef('mouse');
  const [draggingId, setDraggingId] = useState<string | null>(null);

  /** 방향키로 막 옮긴 가구 (잠시 뒤 사라짐) */
  const [nudgedId, setNudgedId] = useState<string | null>(null);

  // 도면은 cm, 치수·글자는 화면 px 기준이라 실제 표시 크기에 맞춰 viewBox 를 계산
  const [size, setSize] = useState({ w: 640, h: 560 });
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect();
      // 3D만 보기로 숨겨진 동안(0×0)에는 직전 크기 유지
      if (width < 1 || height < 1) return;
      setSize((s) => (Math.abs(s.w - width) < 0.5 && Math.abs(s.h - height) < 0.5 ? s : { w: width, h: height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);
  const layout = useMemo(() => planLayout(room, openings, size, veranda), [room, openings, size, veranda]);
  const { unit, viewBox } = layout;
  const walls = useMemo(() => furniture.filter((f) => isBuilt(f.type)), [furniture]);

  // 방향키: 선택한 가구를 10cm 눈금씩 (Shift 는 1cm)
  useEffect(() => {
    let timer = 0;
    const onKey = (e: KeyboardEvent) => {
      const dir = ARROWS[e.key];
      if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTyping(e) || (e.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return;
      const { selectedId: id, furniture: list } = useLayoutStore.getState();
      if (!id || press.current?.drag || !list.some((f) => f.id === id)) return;
      e.preventDefault();
      nudgeFurniture(id, dir[0], dir[1], e.shiftKey);
      setNudgedId(id);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setNudgedId(null), NUDGE_GUIDE_MS);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [nudgeFurniture]);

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
  const beginPress = useCallback((e: PointerEvent<Element>, kind: Press['target']['kind'], id: string) => {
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
  }, [select]);

  const handleItemDown = useCallback(
    (e: PointerEvent<SVGGElement>, item: Furniture) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      lastPointerType.current = e.pointerType;
      beginPress(e, 'furniture', repeatTarget(e) ?? item.id);
    },
    [beginPress],
  );

  const handleItemDoubleClick = useCallback(
    (item: Furniture) => {
      // 터치 더블탭은 탭 회전이 이미 처리 → 브라우저가 dblclick 을 또 보내도 180° 돌지 않게 마우스만
      if (lastPointerType.current === 'mouse') rotateFurniture(item.id);
    },
    [rotateFurniture],
  );

  const handleOpeningDown = useCallback(
    (e: PointerEvent<SVGGElement>, op: Opening) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const repeat = repeatTarget(e);
      if (repeat) beginPress(e, 'furniture', repeat);
      else beginPress(e, 'opening', op.id);
    },
    [beginPress],
  );

  const pressSpace = useCallback(
    (e: PointerEvent<SVGGElement>, id: string) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const repeat = repeatTarget(e);
      if (repeat) beginPress(e, 'furniture', repeat);
      else beginPress(e, 'opening', id);
    },
    [beginPress],
  );
  const handleVerandaDown = useCallback((e: PointerEvent<SVGGElement>) => pressSpace(e, VERANDA_ID), [pressSpace]);
  const handleEntrywayDown = useCallback((e: PointerEvent<SVGGElement>) => pressSpace(e, ENTRYWAY_ID), [pressSpace]);

  const handleFrameDown = useCallback(
    (e: PointerEvent<SVGGElement>, frame: WallFrame) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const repeat = repeatTarget(e);
      if (repeat) beginPress(e, 'furniture', repeat);
      else beginPress(e, 'frame', frame.id);
    },
    [beginPress],
  );

  /** 임계값을 넘은 순간의 화면 기준으로 잡은 위치 계산 → 선택 직후 미니 바가 떠서 평면이 움직였어도 가구가 튀지 않음 */
  const beginDrag = (e: PointerEvent<SVGSVGElement>, pr: Press): DragState | null => {
    const p = toLocal(e);
    const s = useLayoutStore.getState();
    if (pr.target.kind === 'furniture') {
      const f = s.furniture.find((x) => x.id === pr.target.id);
      if (f?.locked) {
        // 잠긴 것은 밀리지 않음: 한 번 알려 주고, 손을 뗄 때까지 아무 일도 하지 않음
        s.moveFurniture(f.id, f.x, f.y);
        return null;
      }
      s.beginMove(); // 지금 상판 위에 있는 스탠드만 함께 옮김
      return f ? { kind: 'furniture', id: f.id, dx: p.x - f.x, dy: p.y - f.y } : null;
    }
    if (pr.target.kind === 'opening' && isHeldDoor(s, pr.target.id)) {
      const door = s.openings.find((o) => o.id === pr.target.id);
      if (door) s.moveOpening(door.id, door.wall, door.offset);
      return null;
    }
    const op = (pr.target.kind === 'frame' ? s.wallFrames : s.openings).find((o) => o.id === pr.target.id);
    return op ? { kind: pr.target.kind, id: op.id, wall: op.wall, grab: alongOf(op.wall, p) - op.offset } : null;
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
      if (!pr.drag) {
        // 끌 수 없는 것을 끈 것도 탭은 아님
        press.current = null;
        forgetTap();
        return;
      }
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
    const s = useLayoutStore.getState();
    const { openings: ops, wallFrames: frames } = s;
    const op = (d.kind === 'frame' ? frames : ops).find((o) => o.id === d.id);
    if (!op) return;
    const move = d.kind === 'frame' ? moveWallFrame : moveOpening;
    // 같은 벽에서는 좌우로 밀고, 다른 벽에 더 가까워지면 그 벽으로 옮김 (잡은 지점은 가운데로)
    const target = pickWall(p, d.wall, room, s.veranda);
    if (target !== d.wall) {
      const grab = op.width / 2;
      if (move(d.id, target, snapOffset(alongOf(target, p) - grab))) {
        pr.drag = { ...d, wall: target, grab };
        return;
      }
    }
    move(d.id, d.wall, snapOffset(alongOf(d.wall, p) - d.grab));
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

  const door = beyond(seen);
  const zone = veranda && verandaZone(room, veranda);
  const movingItem = furniture.find((f) => f.id === draggingId || (f.id === nudgedId && f.id === selectedId)) ?? null;

  const movingZone = movingItem && zoneOf(movingItem, room, veranda);

  // 러그는 다른 가구 아래, 화장실은 그 위, 상판에 올린 미니 화분과 책상 스탠드는 받치는 가구 위에, 벽걸이 에어컨은 맨 위에
  const layerOf = (f: Furniture) => (isFloorDecor(f.type) ? 0 : isBathroom(f.type) ? 0.5 : isWallMounted(f.type) ? 3 : isTabletop(f.type) || surfaceUnder(f, furniture) ? 2 : 1);
  /** 안으로 열리는 화장실 문 앞의 드나드는 자리가 막혔는지 */
  const bathBlocked = conflicts.some((c) => c.id.startsWith(BATH_DOORWAY));
  const drawOrder = furniture.map((f) => ({ f, layer: layerOf(f) })).sort((a, b) => a.layer - b.layer);

  // 가구 안에 글자를 쓸 수 없는 것의 글자 자리: 러그는 가려지지 않는 구석, 파티션·벽에 기댄 거울은 몸체 옆 (이들끼리는 먼저 놓인 글자도 피함)
  const swings = walls.flatMap((f) => innerSwings(f).map((s) => s.box));
  const doorLabels = walls.flatMap((f) => innerDoorLabelSpot(f, furniture, room, 36 * unit, 12 * unit, 4 + 2 * unit) ?? []);
  const taken: Rect[] = [...swings, ...doorLabels.map((l) => l.box)];
  const labelSpots = new Map<string, Rect | null>();
  for (const f of furniture) {
    if (isBathroom(f.type)) labelSpots.set(f.id, bathLabelSpot(bathPlan(f, room, seen), 58 * unit, 30 * unit));
    // 스탠드는 작아서 이름 대신 켜짐·꺼짐이 보이게 하고, 받치는 가구의 이름은 스탠드 옆으로 비킴
    if (isTabletop(f.type)) labelSpots.set(f.id, null);
    else if (isTable(f.type)) {
      const spot = besideRiders(f, furniture);
      if (spot) labelSpots.set(f.id, spot);
    }
    if (isFloorDecor(f.type)) labelSpots.set(f.id, rugLabelSpot(f, furniture, 58 * unit, 30 * unit));
    if (!isThin(f)) continue;
    const zone = zoneOf(f, room, veranda);
    const spot = zone
      ? sideLabelSpot(toZone(f, zone), furniture.map((o) => toZone(o, zone)), zone.room, 66 * unit, 29 * unit, 5 * unit, taken.map((r) => toZone(r, zone)))
      : sideLabelSpot(f, furniture, room, 66 * unit, 29 * unit, 5 * unit, taken);
    labelSpots.set(f.id, spot);
    if (spot) taken.push({ ...spot, x: spot.x + f.x, y: spot.y + f.y });
  }

  return (
    <svg
      ref={svgRef}
      {...{ [PLAN_SVG_ATTR]: '' }}
      className="h-full w-full touch-none select-none"
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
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
      {veranda && <VerandaPlan room={room} veranda={veranda} unit={unit} selected={selectedId === VERANDA_ID} onPointerDown={handleVerandaDown} />}
      <PlanBase room={room} unit={unit} floor={floor} />
      {place && <EntrywayPlan place={place} room={room} unit={unit} selected={selectedId === ENTRYWAY_ID} onPointerDown={handleEntrywayDown} />}
      <PlanDimensions room={room} openings={openings} layout={layout} veranda={veranda} selectedId={selectedId} northAngle={northAngle} />

      {[...openings.filter((op) => op.wall !== veranda?.wall), ...(door ? [door] : [])].map((op) => (
        <OpeningSymbol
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

      {/* 베란다가 붙은 벽의 창문은 베란다 바깥벽에 */}
      {door && zone && (
        <g transform={`translate(${zone.x} ${zone.y})`}>
          {door.veranda.outer.map((op) => (
            <OpeningSymbol key={op.id} op={op} room={zone.room} blocked={false} selected={op.id === selectedId} dragging={op.id === draggingId} unit={unit} onPointerDown={handleOpeningDown} />
          ))}
        </g>
      )}

      {drawOrder.map(({ f }) => (
        <FurnitureItem
          key={f.id}
          item={f}
          selected={f.id === selectedId}
          conflict={conflictIds.has(f.id)}
          coached={coachIds.has(f.id)}
          dragging={f.id === draggingId}
          doorBlocked={blockedDoors.has(f.id) || (isBathroom(f.type) && bathBlocked)}
          bath={isBathroom(f.type) ? bathPlan(f, room, seen) : undefined}
          labelSpot={labelSpots.get(f.id)}
          unit={unit}
          onPointerDown={handleItemDown}
          onDoubleClick={handleItemDoubleClick}
        />
      ))}

      {/* 내부 벽 방문·개구부의 너비 */}
      {doorLabels.map(({ id, width, box, upright }) => {
        const [x, y] = [box.x + box.w / 2, box.y + box.h / 2];
        return (
          <text key={id} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={10 * unit} fontWeight={700} fill={id === selectedId ? ACCENT : '#334155'} stroke="#ffffff" strokeWidth={2.6 * unit} strokeLinejoin="round" paintOrder="stroke" transform={upright ? `rotate(-90 ${x} ${y})` : undefined} pointerEvents="none" data-inner-door-label="">
            {width}cm
          </text>
        );
      })}

      {wallFrames.map((f) => (
        <FrameSymbol
          key={f.id}
          frame={f}
          siblings={wallFrames.filter((o) => o.wall === f.wall && o.id !== f.id)}
          openings={seen}
          room={room}
          selected={f.id === selectedId}
          conflict={conflictIds.has(f.id)}
          dragging={f.id === draggingId}
          unit={unit}
          onPointerDown={handleFrameDown}
        />
      ))}

      <SunOverlay room={room} openings={seen} walls={walls} facing={facing} unit={unit} />

      {/* 잠금 배지: 화면에만 보이고 4컷 시트에는 찍지 않음 */}
      <g pointerEvents="none" {...{ [SCREEN_ONLY_ATTR]: '' }}>
        {furniture.map((f) => f.locked && <LockBadge key={f.id} id={f.id} rect={footprint(f)} unit={unit} />)}
        {entryway?.locked && place && <LockBadge id={ENTRYWAY_ID} rect={place.rect} unit={unit} />}
        {veranda?.locked && zone && <LockBadge id={VERANDA_ID} rect={{ x: zone.x, y: zone.y, w: zone.room.width, h: zone.room.depth }} unit={unit} />}
      </g>

      {/* 회전 핸들·이동 보조선은 다른 가구에 가리지 않게 맨 위에 (핸들은 끄는 중에는 숨김) */}
      {selectedItem && !selectedItem.locked && draggingId !== selectedItem.id && <RotateHandle item={selectedItem} unit={unit} />}
      {movingItem &&
        (movingZone ? (
          <g transform={`translate(${movingZone.x} ${movingZone.y})`}>
            <MoveGuides
              item={toZone(movingItem, movingZone)}
              room={movingZone.room}
              furniture={furniture.filter((f) => zoneOf(f, room, veranda)).map((f) => toZone(f, movingZone))}
              layout={{ ...layout, viewBox: { ...viewBox, x: viewBox.x - movingZone.x, y: viewBox.y - movingZone.y } }}
            />
          </g>
        ) : (
          <MoveGuides item={movingItem} room={room} furniture={roomItems(furniture, room)} layout={layout} />
        ))}
    </svg>
  );
}
