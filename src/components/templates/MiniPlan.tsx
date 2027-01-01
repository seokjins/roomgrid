import { memo } from 'react';
import { isBathroom, isFloorDecor, isStructure, isTabletop, isWallMounted } from '../../data/furnitureCatalog';
import { floorShownColor } from '../../data/interiorCatalog';
import type { TemplateLayout } from '../../data/templates';
import { bathPlan } from '../../lib/bathroom';
import { planFill, planFloorTint } from '../../lib/colors';
import { entrywayPlace, entrywayTile } from '../../lib/entryway';
import { footprintParts } from '../../lib/footprints';
import { doorArcPath, doorSwing, footprint, openingSegment, wallFrame } from '../../lib/geometry';
import { roomOpenings, spaceRect } from '../../lib/veranda';
import type { Furniture, Opening, Point, Rect } from '../../types/layout';
import { FurnitureSymbol } from '../editor2d/plan/FurnitureSymbol';
import { INK, LINE } from '../editor2d/plan/planStyle';

/** 벽 두께 · 도면 둘레 여백 (cm) */
const WALL = 12;
const EDGE = 8;

const attrs = (r: Rect) => ({ x: r.x, y: r.y, width: r.w, height: r.h });

/** 벽에 난 문·창문: 벽을 끊고, 창은 푸른 유리, 문은 열림 호 */
function Gap({ op, layout }: { op: Opening; layout: TemplateLayout }) {
  const { start } = openingSegment(op, layout.room);
  const { dir, normal } = wallFrame(op.wall, layout.room);
  const at = (a: number, t: number): Point => ({ x: start.x + dir.x * a - normal.x * t, y: start.y + dir.y * a - normal.y * t });
  const box = (t0: number, t1: number) => {
    const [p, q] = [at(0, t0), at(op.width, t1)];
    return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y) };
  };
  if (op.kind === 'window') return <rect {...box(0, WALL)} fill="#bfe0fb" stroke="#3b82c4" strokeWidth={2.5} />;
  const swing = doorSwing(op, layout.room);
  return (
    <>
      <rect {...box(-0.5, WALL + 0.5)} fill="#ffffff" />
      <path d={doorArcPath(swing)} fill="none" stroke="#b45309" strokeOpacity={0.6} strokeWidth={2} />
      <path d={`M ${swing.hinge.x} ${swing.hinge.y} L ${swing.openTip.x} ${swing.openTip.y}`} stroke="#b45309" strokeWidth={4} />
    </>
  );
}

/** 화장실: 타일 바닥과 벽, 변기·세면대·샤워 자리, 문 */
function Bath({ item, layout }: { item: Furniture; layout: TemplateLayout }) {
  const { inner, toilet, basin, shower, door } = bathPlan(item, layout.room, layout.openings);
  return (
    <g transform={`translate(${item.x} ${item.y})`}>
      <rect x={-item.w / 2} y={-item.d / 2} width={item.w} height={item.d} fill={INK} />
      <rect {...attrs(inner)} fill="#dcecf8" />
      <rect {...attrs(door.gap)} fill="#dcecf8" />
      <rect {...attrs(shower.rect)} fill="#b9dbf2" />
      <g fill="#ffffff" stroke={LINE} strokeWidth={2}>
        <rect {...attrs(toilet.rect)} rx={14} />
        <rect {...attrs(basin.rect)} rx={8} />
      </g>
      <path d={`M ${door.hinge.x} ${door.hinge.y} L ${door.openTip.x} ${door.openTip.y}`} stroke="#b45309" strokeWidth={4} />
    </g>
  );
}

/** 내부 벽: 벽은 진하게, 방문 자리는 얇은 문선으로 */
function InnerWallMark({ item }: { item: Furniture }) {
  const r = footprint(item);
  const flat = r.w >= r.h;
  const mid = flat ? r.y + r.h / 2 : r.x + r.w / 2;
  return (
    <>
      {item.door && <path d={flat ? `M ${r.x} ${mid} h ${r.w}` : `M ${mid} ${r.y} v ${r.h}`} stroke="#60a5d8" strokeWidth={4} />}
      {footprintParts(item).map((p) => (
        <rect key={`${p.x}-${p.y}`} {...attrs(p)} fill={INK} />
      ))}
    </>
  );
}

/**
 * 템플릿의 미니 평면도. 그림 파일 없이 배치 데이터의 좌표로 바로 그리므로, 템플릿을 고치면 그림도 함께 바뀐다.
 * 편집 도면(Editor2D)과 같은 가구 심볼을 쓰고 글자·치수·격자는 뺌
 */
export const MiniPlan = memo(function MiniPlan({ layout, label, className }: { layout: TemplateLayout; label: string; className?: string }) {
  const { room, furniture, veranda, interior } = layout;
  const openings = roomOpenings(layout);
  const space = spaceRect(room, veranda);
  const entry = entrywayPlace(layout.entryway, room, layout.openings);
  // 밖으로 열리는 현관문의 문짝 자리까지
  const out = (wall: Opening['wall']) => Math.max(WALL, ...layout.openings.map((o) => (o.kind === 'door' && o.swing === 'outward' && o.wall === wall ? o.width : 0))) + EDGE;
  const [n, e, s, w] = [out('N'), out('E'), out('S'), out('W')];
  const thin = 2;
  const layer = (f: Furniture) => (isFloorDecor(f.type) ? 0 : isTabletop(f.type) || isWallMounted(f.type) ? 2 : 1);
  return (
    <svg viewBox={`${space.x - w} ${space.y - n} ${space.w + w + e} ${space.h + n + s}`} role="img" aria-label={label} className={className} preserveAspectRatio="xMidYMid meet">
      <rect x={space.x - WALL} y={space.y - WALL} width={space.w + WALL * 2} height={space.h + WALL * 2} fill={INK} />
      {veranda && <rect {...attrs(space)} fill="#e3e8ee" />}
      <rect x={0} y={0} width={room.width} height={room.depth} fill={planFloorTint(floorShownColor(interior))} />
      {entry && <rect {...attrs(entry.rect)} fill={entrywayTile(entry.tile).color} stroke={LINE} strokeWidth={thin} />}
      {openings.map((op) => (
        <Gap key={op.id} op={op} layout={layout} />
      ))}
      {[...furniture]
        .sort((a, b) => layer(a) - layer(b))
        .map((f) =>
          isBathroom(f.type) ? (
            <Bath key={f.id} item={f} layout={layout} />
          ) : isStructure(f.type) ? (
            <InnerWallMark key={f.id} item={f} />
          ) : (
            <g key={f.id} transform={`translate(${f.x} ${f.y}) rotate(${f.rotation})`}>
              <FurnitureSymbol type={f.type} w={f.w} d={f.d} h={f.h} plantStyle={f.plantStyle} isOn={f.isOn} fill={planFill(f)} stroke="#475569" strokeWidth={2.6} thin={1.4} />
            </g>
          ),
        )}
    </svg>
  );
});
