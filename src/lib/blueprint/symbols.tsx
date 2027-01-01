import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { BathroomSymbol } from '../../components/editor2d/plan/BathroomSymbol';
import { FurnitureSymbol } from '../../components/editor2d/plan/FurnitureSymbol';
import { PLAN_ID } from '../../components/editor2d/plan/planStyle';
import { isBathroom, isBuilt, isFloorDecor, isTabletop, isWallMounted } from '../../data/furnitureCatalog';
import type { Furniture, Opening, Rect, Room } from '../../types/layout';
import { bathPlan } from '../bathroom';
import { surfaceUnder } from '../footprints';
import { drawSvg } from '../svgCanvas';
import { INK } from './style';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 그리는 순서: 러그 → 화장실·내부 벽·가구 → 상판 위의 소품 → 벽걸이 */
const layerOf = (f: Furniture, all: Furniture[]) => (isFloorDecor(f.type) ? 0 : isBuilt(f.type) ? 1 : isWallMounted(f.type) ? 4 : isTabletop(f.type) || surfaceUnder(f, all) ? 3 : 2);

/** 심볼의 색을 흑백으로. 푸른빛이 도는 회색(선·음영)은 그대로 둬 도면의 차콜 선과 어울리게 */
function toGray(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if (b >= r && Math.max(r, g, b) - Math.min(r, g, b) < 50) return hex;
  const v = Math.round(r * 0.299 + g * 0.587 + b * 0.114).toString(16).padStart(2, '0');
  return `#${v}${v}${v}`;
}

/** 도면에 필요 없는 편집용 표시: 좁다는 경고색, 문 앞을 비워 두라는 점선 */
const PLAIN = { cramped: false, front: { x: 0, y: 0, w: 0, h: 0 } };

interface Props {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  /** px → cm */
  unit: number;
}

function Symbols({ room, openings, furniture, unit }: Props) {
  const thin = 2 * unit;
  return (
    <>
      <defs>
        <pattern id={PLAN_ID.wallHatch} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={5} stroke="#64748b" strokeWidth={0.9} />
        </pattern>
      </defs>
      {furniture
        .map((f) => ({ f, layer: layerOf(f, furniture) }))
        .sort((a, b) => a.layer - b.layer)
        .map(({ f }) => (
          <g key={f.id} transform={`translate(${f.x} ${f.y}) rotate(${f.rotation})`}>
            {isBathroom(f.type) ? (
              <BathroomSymbol item={f} plan={{ ...bathPlan(f, room, openings), ...PLAIN }} fill="#ffffff" stroke={INK} strokeWidth={6 * unit} thin={thin} blocked={false} selected={false} />
            ) : (
              // 스탠드의 불빛 표시는 도면에 필요 없어 꺼진 모습으로
              <FurnitureSymbol type={f.type} w={f.w} d={f.d} h={f.h} plantStyle={f.plantStyle} door={f.door} isOn={false} fill={isBuilt(f.type) ? '#b4bfcd' : isFloorDecor(f.type) ? '#fbfbfc' : '#f1f3f5'} stroke={INK} strokeWidth={(isBuilt(f.type) ? 6 : 3.6) * unit} thin={thin} />
            )}
          </g>
        ))}
    </>
  );
}

/**
 * 가구·화장실·내부 벽의 심볼을 배치 데이터에서 새로 그림. area(cm)를 캔버스의 at 자리에 맞춤.
 * 편집 도면과 같은 심볼을 쓰되 화면의 도면은 건드리지 않으므로, 3D 를 보는 중에도 되고 선택 표시나 자물쇠가 섞이지 않는다.
 */
export function drawSymbols(ctx: CanvasRenderingContext2D, props: Omit<Props, 'unit'>, area: Rect, at: Rect) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const root = createRoot(svg);
  flushSync(() => root.render(<Symbols {...props} unit={area.w / at.w} />));
  // 심볼 속 글자(냉장고의 REF)는 가구와 함께 돌아가므로 뺌
  svg.querySelectorAll('text').forEach((t) => t.remove());
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(at.w / area.w, at.h / area.h);
  ctx.translate(-area.x, -area.y);
  drawSvg(ctx, svg, toGray);
  ctx.restore();
  root.unmount();
}
