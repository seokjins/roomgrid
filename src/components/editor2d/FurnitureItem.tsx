import { memo, type PointerEvent } from 'react';
import { isStructure, isTabletop, planName } from '../../data/furnitureCatalog';
import type { BathPlan } from '../../lib/bathroom';
import { planFill } from '../../lib/colors';
import { isThin } from '../../lib/furnitureSize';
import { footprintSize, isTilted, placeRect, spin, tiltNote, uprightInside } from '../../lib/geometry';
import type { Furniture, Rect } from '../../types/layout';
import { BathroomSymbol } from './plan/BathroomSymbol';
import { FurnitureSymbol, labelArea } from './plan/FurnitureSymbol';
import { ACCENT, DANGER, textEm } from './plan/planStyle';

interface Props {
  item: Furniture;
  selected: boolean;
  conflict: boolean;
  /** 환경 코칭 대상 (눈부심·외풍) */
  coached?: boolean;
  dragging: boolean;
  /** 내부 벽의 방문이나 화장실 문이 도는 자리(안으로 열리는 화장실은 문 앞)를 가구가 막고 있는지 */
  doorBlocked?: boolean;
  /** 화장실의 벽·문·기구 자리 (type 이 bathroom 일 때만) */
  bath?: BathPlan;
  /** 글자를 놓을 자리 (방 방향, 가구 중심 기준). null 이면 글자를 숨기고, 없으면 가구 종류별 기본 자리 */
  labelSpot?: Rect | null;
  /** 화면 1px 이 몇 cm 인지 (글자·선 굵기를 화면 기준으로 유지) */
  unit: number;
  onPointerDown: (e: PointerEvent<SVGGElement>, item: Furniture) => void;
  onDoubleClick: (item: Furniture) => void;
}

/** 읽을 수 있는 최소 글자 크기 (화면 px) */
const MIN_NAME_PX = 7;
const MIN_SIZE_PX = 6.8;
/** 이름을 줄여 쓰기 전에 허용하는 가장 작은 글자 */
const TIGHT_NAME_PX = 6.2;
/** 파티션처럼 얇은 가구도 손가락으로 잡을 수 있는 최소 폭 (화면 px) */
const MIN_GRAB_PX = 34;
/** 상판 위의 스탠드: 손가락으로 잡을 만큼 넓히되, 받치는 가구도 고를 수 있게 조금만 */
const TOP_GRAB_PX = 24;

interface LabelLine {
  text: string;
  font: number;
  dy: number;
  sub: boolean;
  /** 이름 뒤에 가늘게 이어 쓰는 치수 */
  tail?: string;
}

/**
 * 가로 w × 세로 h (cm) 안에 이름과 W×D 를 넣는 방법을 고름:
 * 두 줄 → 한 줄(이름 + 치수) → 이름만(축소) → 이름을 띄어쓰기에서 두 줄로 → 더 작은 이름 → 말줄임 → 표시 안 함
 * least: 자리만 되면 쓸 가장 작은 글자 (화면 px)
 */
export function fitLabel(name: string, size: string, areaW: number, h: number, unit: number, least = 11): LabelLine[] {
  const w = areaW * 0.95; // 글자 폭은 추정값이라 조금 여유를 둠
  const min = MIN_NAME_PX * unit;
  const minSub = MIN_SIZE_PX * unit;
  const want = Math.min(Math.max(Math.min(w, h) / 4, least * unit), 15 * unit);

  const two = Math.min(want, w / textEm(name), h / 2.05);
  const sub = Math.min(two * 0.84, w / textEm(size));
  if (two >= min && sub >= minSub) {
    return [
      { text: name, font: two, dy: -sub * 0.58, sub: false },
      { text: size, font: sub, dy: two * 0.58, sub: true },
    ];
  }
  const inline = `${name} ${size}`;
  const one = Math.min(want, w / textEm(inline), h / 1.1);
  if (one >= min) return [{ text: name, tail: ` ${size}`, font: one, dy: 0, sub: false }];
  const only = Math.min(want, w / textEm(name), h / 1.1);
  if (only >= min) return [{ text: name, font: only, dy: 0, sub: false }];
  const words = name.split(' ');
  const split = Math.min(want, w / Math.max(...words.map(textEm)), h / 2.2);
  if (words.length === 2 && split >= min) return words.map((text, i) => ({ text, font: split, dy: (i - 0.5) * split * 1.14, sub: false }));
  if (only >= TIGHT_NAME_PX * unit) return [{ text: name, font: only, dy: 0, sub: false }];
  if (h / 1.1 >= min) {
    // 한 글자만 남으면 알아볼 수 없으므로 두 글자까지만 줄임
    for (let n = name.length - 1; n > 1; n--) {
      const cut = `${name.slice(0, n)}…`;
      if (textEm(cut) * min <= w) return [{ text: cut, font: min, dy: 0, sub: false }];
    }
  }
  return [];
}

/** 비스듬한 가구의 글자 영역 안에 똑바로 쓸 자리: 납작한 것부터 네모난 것까지 대 보고 글자가 가장 잘 들어가는 것 */
function tiltedArea(item: Furniture, unit: number): Rect {
  const name = planName(item);
  const area = placeRect(labelArea(item), { x: 0, y: 0, rotation: item.rotation });
  const score = (r: Rect) => {
    const size = tiltedSize(item, r, unit);
    const lines = fitLabel(name, size, r.w - 2 * unit, r.h - unit, unit);
    const whole = lines.some((l) => l.sub || l.tail) ? size.length * 100 : 0;
    return lines.length ? whole + lines[0].font / unit : 0;
  };
  return [5, 3.5, 2.6, 2, 1.5, 1.1].map((aspect) => uprightInside(area, aspect)).reduce((a, b) => (score(b) > score(a) ? b : a));
}

/** 비스듬한 가구의 이름 아래에 쓸 글자: 치수와 각도, 좁으면 각도만 */
function tiltedSize(item: Furniture, r: Rect, unit: number): string {
  const full = `${item.w}×${item.d}${tiltNote(item)}`;
  return fitLabel(planName(item), full, r.w - 2 * unit, r.h - unit, unit).some((l) => l.sub || l.tail) ? full : `${item.rotation}°`;
}

export const FurnitureItem = memo(function FurnitureItem({
  item,
  selected,
  conflict,
  coached = false,
  dragging,
  doorBlocked = false,
  bath,
  labelSpot,
  unit,
  onPointerDown,
  onDoubleClick,
}: Props) {
  // 비스듬하면 둘레 표시도 가구와 함께 돌려 그림
  const { fw, fd } = isTilted(item) ? { fw: item.w, fd: item.d } : footprintSize(item);
  const stroke = conflict ? DANGER : selected ? ACCENT : '#334155';
  const fill = conflict ? '#fee2e2' : planFill(item);

  // 글자는 회전하지 않고, 놓을 영역만 가구와 함께 회전
  const tilted = isTilted(item);
  const name = planName(item);
  const upright = labelSpot ?? (tilted ? tiltedArea(item, unit) : null);
  const size = tilted && upright ? tiltedSize(item, upright, unit) : `${item.w}×${item.d}`;
  const area = upright ?? labelArea(item);
  const center = spin({ x: area.x + area.w / 2, y: area.y + area.h / 2 }, upright ? 0 : item.rotation);
  const sideways = !upright && item.rotation % 180 !== 0;
  const aw = sideways ? area.h : area.w;
  const ah = sideways ? area.w : area.h;
  const lines = labelSpot === null ? [] : fitLabel(name, size, aw - 2 * unit, ah - 1 * unit, unit, bath && 13);
  const maskW = Math.min(aw, Math.max(0, ...lines.map((l) => textEm(l.text + (l.tail ?? '')) * l.font)) + 5 * unit);
  const maskH = Math.min(ah, lines.reduce((sum, l) => sum + l.font * 1.16, 0) + 2 * unit);
  const pen = { fill, stroke, strokeWidth: (selected || conflict ? 2 : 1.3) * Math.max(unit, 0.8), thin: Math.max(0.75 * unit, 0.6) };
  const small = isTabletop(item.type);
  const reach = (small ? TOP_GRAB_PX : MIN_GRAB_PX) * unit;
  const grab = { w: Math.max(fw, reach), h: Math.max(fd, reach) };
  const around = tilted ? `rotate(${item.rotation})` : undefined;

  return (
    <g
      transform={`translate(${item.x} ${item.y})`}
      onPointerDown={(e) => onPointerDown(e, item)}
      onDoubleClick={() => onDoubleClick(item)}
      style={{ cursor: item.locked ? 'pointer' : dragging ? 'grabbing' : 'grab' }}
      data-furniture={item.id}
    >
      {(small || isThin(item)) && <rect x={-grab.w / 2} y={-grab.h / 2} width={grab.w} height={grab.h} fill="transparent" transform={around} />}
      <g transform={`rotate(${item.rotation})`}>
        {bath ? (
          <BathroomSymbol item={item} plan={bath} {...pen} blocked={doorBlocked} selected={selected} />
        ) : (
          <FurnitureSymbol type={item.type} w={item.w} d={item.d} h={item.h} plantStyle={item.plantStyle} door={item.door} isOn={item.isOn} lightTone={item.lightTone} rotation={item.rotation} doorBlocked={doorBlocked} {...pen} />
        )}
      </g>
      {coached && !conflict && (
        <rect
          x={-fw / 2 - 2}
          y={-fd / 2 - 2}
          width={fw + 4}
          height={fd + 4}
          transform={around}
          rx={3}
          fill="none"
          stroke="#f59e0b"
          strokeWidth={1.4 * unit}
          strokeDasharray={`${2.5 * unit} ${2.5 * unit}`}
          pointerEvents="none"
        />
      )}
      {selected && (
        <rect
          x={-fw / 2 - 4}
          y={-fd / 2 - 4}
          width={fw + 8}
          height={fd + 8}
          transform={around}
          rx={4}
          fill="none"
          stroke="#6366f1"
          strokeWidth={unit}
          strokeDasharray={`${4 * unit} ${3 * unit}`}
          pointerEvents="none"
        />
      )}
      {lines.length > 0 && (
        <g transform={`translate(${center.x} ${center.y})`} pointerEvents="none" data-label={item.id}>
          {/* 글자 뒤 심볼 선을 가리는 바탕 (도면의 문자 가리기) */}
          <rect x={-maskW / 2} y={-maskH / 2} width={maskW} height={maskH} rx={1.5 * unit} fill={isStructure(item.type) && !conflict ? '#f1f5f9' : fill} fillOpacity={0.9} />
          {lines.map((l) => (
            <text
              key={l.text}
              textAnchor="middle"
              dominantBaseline="central"
              y={l.dy}
              fontSize={l.font}
              fontWeight={l.sub ? 500 : 700}
              fill={conflict ? '#b91c1c' : l.sub ? '#475569' : '#1e293b'}
              style={{ userSelect: 'none', fontVariantNumeric: 'tabular-nums' }}
            >
              {l.text}
              {l.tail && (
                <tspan fontWeight={500} fill={conflict ? '#b91c1c' : '#475569'}>
                  {l.tail}
                </tspan>
              )}
            </text>
          ))}
        </g>
      )}
    </g>
  );
});
