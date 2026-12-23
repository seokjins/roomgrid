import { memo, type PointerEvent } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { footprintSize } from '../../lib/geometry';
import type { Furniture } from '../../types/layout';
import { FurnitureSymbol, labelArea } from './plan/FurnitureSymbol';
import { ACCENT, DANGER, textEm } from './plan/planStyle';

interface Props {
  item: Furniture;
  selected: boolean;
  conflict: boolean;
  /** 환경 코칭 대상 (눈부심·외풍) */
  coached?: boolean;
  dragging: boolean;
  /** 화면 1px 이 몇 cm 인지 (글자·선 굵기를 화면 기준으로 유지) */
  unit: number;
  onPointerDown: (e: PointerEvent<SVGGElement>, item: Furniture) => void;
  onDoubleClick: (item: Furniture) => void;
}

/** 읽을 수 있는 최소 글자 크기 (화면 px) */
const MIN_NAME_PX = 7;
const MIN_SIZE_PX = 6.8;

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
 * 두 줄 → 한 줄(이름 + 치수) → 이름만(축소) → 말줄임 → 표시 안 함
 */
export function fitLabel(name: string, size: string, areaW: number, h: number, unit: number): LabelLine[] {
  const w = areaW * 0.95; // 글자 폭은 추정값이라 조금 여유를 둠
  const min = MIN_NAME_PX * unit;
  const minSub = MIN_SIZE_PX * unit;
  const want = Math.min(Math.max(Math.min(w, h) / 4, 11 * unit), 15 * unit);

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
  if (h / 1.1 >= min) {
    for (let n = name.length - 1; n > 0; n--) {
      const cut = `${name.slice(0, n)}…`;
      if (textEm(cut) * min <= w) return [{ text: cut, font: min, dy: 0, sub: false }];
    }
  }
  return [];
}

/** 로컬 좌표를 시계 방향 90° 단위로 회전 */
function turn(x: number, y: number, rotation: Furniture['rotation']) {
  switch (rotation) {
    case 90:
      return { x: -y, y: x };
    case 180:
      return { x: -x, y: -y };
    case 270:
      return { x: y, y: -x };
    default:
      return { x, y };
  }
}

export const FurnitureItem = memo(function FurnitureItem({
  item,
  selected,
  conflict,
  coached = false,
  dragging,
  unit,
  onPointerDown,
  onDoubleClick,
}: Props) {
  const meta = FURNITURE_CATALOG[item.type];
  const { fw, fd } = footprintSize(item);
  const stroke = conflict ? DANGER : selected ? ACCENT : '#334155';
  const fill = conflict ? '#fee2e2' : meta.fill;

  // 글자는 회전하지 않고, 놓을 영역만 가구와 함께 회전
  const area = labelArea(item);
  const center = turn(area.x + area.w / 2, area.y + area.h / 2, item.rotation);
  const sideways = item.rotation % 180 !== 0;
  const aw = sideways ? area.h : area.w;
  const ah = sideways ? area.w : area.h;
  const lines = fitLabel(meta.label, `${item.w}×${item.d}`, aw - 2 * unit, ah - 1 * unit, unit);
  const maskW = Math.min(aw, Math.max(0, ...lines.map((l) => textEm(l.text + (l.tail ?? '')) * l.font)) + 5 * unit);
  const maskH = Math.min(ah, lines.reduce((sum, l) => sum + l.font * 1.16, 0) + 2 * unit);

  return (
    <g
      transform={`translate(${item.x} ${item.y})`}
      onPointerDown={(e) => onPointerDown(e, item)}
      onDoubleClick={() => onDoubleClick(item)}
      style={{ cursor: dragging ? 'grabbing' : 'grab' }}
      data-furniture={item.id}
    >
      <g transform={`rotate(${item.rotation})`}>
        <FurnitureSymbol
          type={item.type}
          w={item.w}
          d={item.d}
          fill={fill}
          stroke={stroke}
          strokeWidth={(selected || conflict ? 2 : 1.3) * Math.max(unit, 0.8)}
          thin={Math.max(0.75 * unit, 0.6)}
        />
      </g>
      {coached && !conflict && (
        <rect
          x={-fw / 2 - 2}
          y={-fd / 2 - 2}
          width={fw + 4}
          height={fd + 4}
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
          <rect x={-maskW / 2} y={-maskH / 2} width={maskW} height={maskH} rx={1.5 * unit} fill={fill} fillOpacity={0.9} />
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
