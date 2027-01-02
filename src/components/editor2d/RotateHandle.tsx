import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { canTilt, isBathroom } from '../../data/furnitureCatalog';
import { useRotateTap } from '../../hooks/useRotateTap';
import { clamp, footprintSize, normalizeAngle, spin } from '../../lib/geometry';
import { SCREEN_ONLY_ATTR } from '../../lib/planCapture';
import { TAP_SLOP_PX } from '../../lib/touchTap';
import { useLayoutStore, type MoveStart } from '../../store/layoutStore';
import type { Furniture, Point } from '../../types/layout';

/** 가구 몸체에서 핸들 가운데까지 (화면 px): 44px 터치 원이 몸체를 덮지 않아 이동 드래그와 겹치지 않음 */
const REACH_PX = 26;
/** 90° 단위로만 도는 것의 버튼을 모서리에서 대각선으로 띄우는 거리 (22/√2 ≈ 16) */
const CORNER_PX = 16;
/** 도면 끝에서 이만큼은 안쪽에 (핸들이 잘리지 않게) */
const MARGIN_PX = 16;
/** 45° 배수에서 이 안쪽이면 딱 맞춤 */
const MAGNET = 45;
const MAGNET_RANGE = 3;

/** 45° 배수 가까이에서는 그 각도로 끌려감 */
export function magnet(deg: number): number {
  const near = Math.round(deg / MAGNET) * MAGNET;
  return normalizeAngle(Math.abs(deg - near) <= MAGNET_RANGE ? near : deg);
}

interface Props {
  item: Furniture;
  unit: number;
  viewBox: { x: number; y: number; w: number; h: number };
  /** 손가락으로 쓰는 화면인지: 90° 단위로만 도는 것의 버튼은 여기서만 보임 */
  touch: boolean;
}

const Knob = () => (
  <>
    <circle r={14} fill="#4f46e5" stroke="#ffffff" strokeWidth={2} />
    <path d="M5.2 2.4A5.6 5.6 0 1 1 3.9 -4" fill="none" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" />
    <path d="M5.4 -7.2 L4.4 -3.1 L0.4 -4.4" fill="none" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </>
);

/** 선택한 가구의 원형 회전 핸들. 벽에 맞춰 놓는 것(내부 벽·화장실·벽걸이 에어컨)은 누를 때마다 90° */
export function RotateHandle(props: Props) {
  if (canTilt(props.item.type)) return <TurnHandle {...props} />;
  return props.touch ? <QuarterButton {...props} /> : null;
}

function QuarterButton({ item, unit }: Props) {
  const tap = useRotateTap(item.id);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const { fw, fd } = footprintSize(item);
  const off = CORNER_PX * unit;
  return (
    <g
      transform={`translate(${item.x + fw / 2 + off} ${item.y - fd / 2 - off})`}
      role="button"
      tabIndex={0}
      aria-label={isBathroom(item.type) ? '화장실 90° 회전' : '90° 회전'}
      data-rotate-handle={item.id}
      {...{ [SCREEN_ONLY_ATTR]: '' }}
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
        <Knob />
      </g>
    </g>
  );
}

interface Turning {
  pointerId: number;
  /** 누른 자리 (화면 px). 여기서 조금 움직여야 돌리기 시작 */
  x: number;
  y: number;
  center: Point;
  /** 가구의 처음 각도 − 처음 잡은 방향: 핸들의 어디를 잡아도 튀지 않음 */
  lead: number;
  start: MoveStart | null;
}

/**
 * 가구 윗면에 달린 핸들: 끌면 1° 단위로 돌고 45° 배수에는 딱 붙음. 톡 누르면 90°.
 * 포인터를 핸들이 잡고 전파를 막으므로 이동 드래그·선택 해제와 섞이지 않고, 한 번 끈 것은 되돌리기 한 번.
 */
function TurnHandle({ item, unit, viewBox }: Props) {
  const turn = useLayoutStore((s) => s.turnFurniture);
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const { beginMove, commitMove } = useLayoutStore.getState();
  const turning = useRef<Turning | null>(null);
  const [active, setActive] = useState(false);

  const finish = () => {
    const t = turning.current;
    turning.current = null;
    setActive(false);
    if (t?.start) commitMove(item.id, t.start);
    return t;
  };
  // 끄는 도중 선택이 풀려 핸들이 사라져도 기록이 빠지지 않게
  const last = useRef(finish);
  last.current = finish;
  useEffect(() => () => void last.current(), []);

  const pointAt = (e: PointerEvent<SVGGElement>): Point => {
    const ctm = e.currentTarget.ownerSVGElement?.getScreenCTM();
    return ctm ? new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()) : { x: 0, y: 0 };
  };
  /** 가운데에서 본 방향 (위 = 0°, 시계 방향) */
  const bearing = (p: Point, c: Point) => (Math.atan2(p.x - c.x, c.y - p.y) * 180) / Math.PI;

  const up = spin({ x: 0, y: -1 }, item.rotation);
  const inView = (p: Point): Point => {
    const m = MARGIN_PX * unit;
    return { x: clamp(p.x, viewBox.x + m, viewBox.x + viewBox.w - m), y: clamp(p.y, viewBox.y + m, viewBox.y + viewBox.h - m) };
  };
  const reach = item.d / 2 + REACH_PX * unit;
  const knob = inView({ x: item.x + up.x * reach, y: item.y + up.y * reach });
  const foot = { x: item.x + (up.x * item.d) / 2, y: item.y + (up.y * item.d) / 2 };
  // 각도 뱃지는 핸들의 오른쪽, 도면 끝이면 왼쪽
  const side = knob.x + 62 * unit > viewBox.x + viewBox.w ? -1 : 1;

  return (
    <g {...{ [SCREEN_ONLY_ATTR]: '' }}>
      <line x1={foot.x} y1={foot.y} x2={knob.x} y2={knob.y} stroke="#4f46e5" strokeWidth={1.4 * unit} pointerEvents="none" />
      <g
        transform={`translate(${knob.x} ${knob.y})`}
        role="slider"
        tabIndex={0}
        aria-label="회전 핸들: 끌어서 돌리기, 누르면 90°"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={item.rotation}
        aria-valuetext={`${item.rotation}°`}
        data-rotate-handle={item.id}
        style={{ cursor: active ? 'grabbing' : 'grab', touchAction: 'none' }}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (e.button !== 0 || turning.current) return;
          const center = { x: item.x, y: item.y };
          turning.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, center, lead: item.rotation - bearing(pointAt(e), center), start: null };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* 이미 끝난 포인터 */
          }
        }}
        onPointerMove={(e) => {
          const t = turning.current;
          if (!t || t.pointerId !== e.pointerId) return;
          e.stopPropagation();
          if (!t.start) {
            if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < (e.pointerType === 'mouse' ? 4 : TAP_SLOP_PX)) return;
            t.start = beginMove();
            setActive(true);
          }
          turn(item.id, magnet(t.lead + bearing(pointAt(e), t.center)), t.start);
        }}
        onPointerUp={(e) => {
          if (turning.current?.pointerId !== e.pointerId) return;
          e.stopPropagation();
          // 움직이지 않고 뗀 것은 톡 누른 것
          if (!finish()?.start) rotateFurniture(item.id);
        }}
        onPointerCancel={(e) => {
          if (turning.current?.pointerId === e.pointerId) finish();
        }}
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
          if (!step && e.key !== 'Enter' && e.key !== ' ') return;
          // 방향키로 가구가 옮겨지지 않게
          e.preventDefault();
          e.stopPropagation();
          if (step) turn(item.id, item.rotation + step * (e.shiftKey ? 15 : 1));
          else rotateFurniture(item.id);
        }}
      >
        <circle r={22 * unit} fill="transparent" pointerEvents="all" />
        <g transform={`scale(${unit})`} pointerEvents="none">
          <Knob />
          {(active || item.rotation % 90 !== 0) && (
            <g transform={`translate(${side * 40} 0)`} data-angle-badge="">
              <rect x={-21} y={-11} width={42} height={22} rx={11} fill={active ? '#4f46e5' : '#ffffff'} stroke="#4f46e5" strokeWidth={1.2} />
              <text textAnchor="middle" dominantBaseline="central" fontSize={12.5} fontWeight={700} fill={active ? '#ffffff' : '#4338ca'} style={{ fontVariantNumeric: 'tabular-nums', userSelect: 'none' }}>
                {item.rotation}°
              </text>
            </g>
          )}
        </g>
      </g>
    </g>
  );
}
