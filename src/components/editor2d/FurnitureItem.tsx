import type { PointerEvent } from 'react';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { footprintSize } from '../../lib/geometry';
import type { Furniture } from '../../types/layout';

interface Props {
  item: Furniture;
  selected: boolean;
  conflict: boolean;
  /** 환경 코칭 대상 (눈부심·외풍) */
  coached?: boolean;
  dragging: boolean;
  onPointerDown: (e: PointerEvent<SVGGElement>, item: Furniture) => void;
  onDoubleClick: (item: Furniture) => void;
}

/** 타입별 평면 디테일 (회전 전 로컬 좌표, 중심 원점, 앞면 = +y) */
function Detail({ item }: { item: Furniture }) {
  const { w, d } = item;
  const hw = w / 2;
  const hd = d / 2;
  const line = { stroke: '#94a3b8', strokeWidth: 1, fill: 'none' } as const;

  switch (item.type) {
    case 'bed':
      return (
        <>
          <rect x={-hw + 8} y={-hd + 8} width={w - 16} height={30} rx={6} fill="#ffffff" stroke="#cbd5e1" />
          <line x1={-hw} y1={-hd + 46} x2={hw} y2={-hd + 46} {...line} />
        </>
      );
    case 'desk':
      return <line x1={-hw + 6} y1={hd - 6} x2={hw - 6} y2={hd - 6} {...line} />;
    case 'chair':
      return <rect x={-hw + 4} y={hd - 9} width={w - 8} height={5} rx={2} fill="#64748b" />;
    case 'wardrobe':
      return (
        <>
          <line x1={0} y1={-hd + 4} x2={0} y2={hd} {...line} />
          <line x1={-hw} y1={hd - 4} x2={hw} y2={hd - 4} stroke="#64748b" strokeWidth={2} />
        </>
      );
    case 'nightstand':
      return <line x1={-hw + 5} y1={hd - 5} x2={hw - 5} y2={hd - 5} stroke="#64748b" strokeWidth={2} />;
    case 'bookshelf':
      return (
        <>
          {[-0.25, 0, 0.25].map((t) => (
            <line key={t} x1={w * t} y1={-hd + 4} x2={w * t} y2={hd - 4} {...line} />
          ))}
          <line x1={-hw} y1={hd - 3} x2={hw} y2={hd - 3} stroke="#64748b" strokeWidth={2} />
        </>
      );
  }
}

export function FurnitureItem({ item, selected, conflict, coached = false, dragging, onPointerDown, onDoubleClick }: Props) {
  const meta = FURNITURE_CATALOG[item.type];
  const { fw, fd } = footprintSize(item);
  const stroke = conflict ? '#ef4444' : selected ? '#4f46e5' : '#64748b';
  const showCoach = coached && !conflict;

  return (
    <g
      transform={`translate(${item.x} ${item.y})`}
      onPointerDown={(e) => onPointerDown(e, item)}
      onDoubleClick={() => onDoubleClick(item)}
      style={{ cursor: dragging ? 'grabbing' : 'grab' }}
    >
      <g transform={`rotate(${item.rotation})`}>
        <rect
          x={-item.w / 2}
          y={-item.d / 2}
          width={item.w}
          height={item.d}
          rx={3}
          fill={conflict ? '#fee2e2' : meta.fill}
          stroke={stroke}
          strokeWidth={selected || conflict ? 2.5 : 1.2}
        />
        <Detail item={item} />
      </g>
      {showCoach && (
        <rect
          x={-fw / 2 - 2}
          y={-fd / 2 - 2}
          width={fw + 4}
          height={fd + 4}
          rx={4}
          fill="none"
          stroke="#f59e0b"
          strokeWidth={1.5}
          strokeDasharray="2 2"
          pointerEvents="none"
        />
      )}
      {selected && (
        <rect
          x={-fw / 2 - 4}
          y={-fd / 2 - 4}
          width={fw + 8}
          height={fd + 8}
          rx={5}
          fill="none"
          stroke="#6366f1"
          strokeWidth={1}
          strokeDasharray="4 3"
          pointerEvents="none"
        />
      )}
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={Math.min(12, Math.max(8, Math.min(fw, fd) / 4))}
        fontWeight={600}
        fill={conflict ? '#b91c1c' : '#334155'}
        pointerEvents="none"
        style={{ userSelect: 'none' }}
      >
        {meta.label}
      </text>
    </g>
  );
}
