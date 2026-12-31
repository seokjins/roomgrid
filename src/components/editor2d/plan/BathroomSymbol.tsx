import type { BathPlan } from '../../../lib/bathroom';
import { doorArcPath, doorSwingPath, type DoorSwing } from '../../../lib/geometry';
import { WALLS } from '../../../lib/openings';
import type { Furniture, Point, Rect, Wall } from '../../../types/layout';
import { ACCENT, DANGER, LINE, PLAN_ID, THIN } from './planStyle';

/** 바닥 타일 한 장 (cm) · 문짝 두께 */
const TILE = 20;
const LEAF = 3.6;
/** 방 벽과 만나는 자리에서 벽선이 끊기지 않게 벽 속으로 넣는 길이 */
const JOIN = 6;

const path = (list: Rect[]) => list.map((r) => `M ${r.x} ${r.y} h ${r.w} v ${r.h} h ${-r.w} Z`).join(' ');
const attrs = (r: Rect) => ({ x: r.x, y: r.y, width: r.w, height: r.h });

/** 문이 도는 부채꼴 (화장실 중심 기준) */
const swingOf = ({ door: { hinge, closedTip, openTip, width, outward } }: BathPlan): DoorSwing => {
  const xs = [hinge.x, closedTip.x, openTip.x];
  const ys = [hinge.y, closedTip.y, openTip.y];
  const box = { x: Math.min(...xs), y: Math.min(...ys), w: width, h: width };
  return { hinge, closedTip, openTip, radius: width, inward: outward, box };
};

const shared = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** 이름과 치수를 쓸 자리 (화장실 중심 기준): 변기·세면대와 문이 도는 자리를 피한 바닥. 빈자리가 좁으면 조금 줄임 */
export function bathLabelSpot(plan: BathPlan, w: number, h: number): Rect {
  const { inner, toilet, basin, door } = plan;
  const swing = door.outward ? null : swingOf(plan).box;
  let best = { r: inner, cost: Infinity };
  for (const k of [1, 0.86, 0.74]) {
    const [lw, lh] = [Math.min(w * k, inner.w - 4), Math.min(h * k, inner.h - 4)];
    const [nx, ny] = [Math.ceil((inner.w - lw) / 5), Math.ceil((inner.h - lh) / 5)];
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        const r = { x: inner.x + ((inner.w - lw) * i) / nx, y: inner.y + ((inner.h - lh) * j) / ny, w: lw, h: lh };
        const covered = (shared(r, toilet.rect) + shared(r, basin.rect)) * 3 + (swing ? shared(r, swing) : 0);
        const off = Math.hypot((r.x + lw / 2) / inner.w, (r.y + lh / 2) / inner.h);
        const cost = covered / (lw * lh) + off * 0.3 + (1 - k);
        if (cost < best.cost) best = { r, cost };
      }
    }
  }
  return best.r;
}

/** 등을 벽에 댄 기구를 그 벽 방향으로 돌려 그림. 그리는 좌표는 가운데가 원점, 위쪽(-y)이 벽 */
function AtWall({ wall, rect, children }: { wall: Wall; rect: Rect; children: (w: number, d: number) => JSX.Element }) {
  const flat = wall === 'N' || wall === 'S';
  return <g transform={`translate(${rect.x + rect.w / 2} ${rect.y + rect.h / 2}) rotate(${{ N: 0, E: 90, S: 180, W: 270 }[wall]})`}>{flat ? children(rect.w, rect.h) : children(rect.h, rect.w)}</g>;
}

/** 변기: 물탱크와 앞이 둥근 변좌 */
function Toilet({ w, d, thin }: { w: number; d: number; thin: number }) {
  const back = -d / 2;
  const tank = d * 0.27;
  const top = back + tank + 1;
  const L = d / 2 - top;
  return (
    <g fill="#ffffff" stroke={LINE} strokeWidth={thin * 1.1}>
      <path d={`M ${-w * 0.34} ${top} C ${-w * 0.61} ${top + L * 0.24} ${-w * 0.58} ${d / 2} 0 ${d / 2} C ${w * 0.58} ${d / 2} ${w * 0.61} ${top + L * 0.24} ${w * 0.34} ${top} Z`} strokeLinejoin="round" />
      <ellipse cx={0} cy={top + L * 0.55} rx={w * 0.29} ry={L * 0.33} fill="#e3edf5" strokeWidth={thin * 0.8} />
      <rect x={-w / 2} y={back} width={w} height={tank} rx={3} />
      <circle cx={0} cy={back + tank / 2} r={2.4} fill="none" strokeWidth={thin * 0.8} />
    </g>
  );
}

/** 세면대: 둥근 볼과 수전 */
function Basin({ w, d, thin }: { w: number; d: number; thin: number }) {
  const [hw, hd] = [w / 2, d / 2];
  const r = Math.min(15, d * 0.42);
  return (
    <g fill="#ffffff" stroke={LINE} strokeWidth={thin * 1.1}>
      <path d={`M ${-hw} ${-hd} H ${hw} V ${hd - r} Q ${hw} ${hd} ${hw - r} ${hd} H ${-hw + r} Q ${-hw} ${hd} ${-hw} ${hd - r} Z`} strokeLinejoin="round" />
      <ellipse cx={0} cy={d * 0.09} rx={w * 0.36} ry={d * 0.29} fill="#e3edf5" strokeWidth={thin * 0.8} />
      <circle cx={0} cy={d * 0.09} r={1.6} fill={LINE} stroke="none" />
      <line x1={0} y1={-hd + 2.5} x2={0} y2={-hd + d * 0.27} strokeWidth={Math.max(2, thin * 2)} strokeLinecap="round" />
    </g>
  );
}

/** 샤워 자리: 배수구로 모이는 물매와 벽에 달린 샤워기 */
function Shower({ plan, thin }: { plan: BathPlan; thin: number }) {
  const { rect, wall } = plan.shower;
  const c = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const { inner } = plan;
  // 벽에 닿지 않은 변만 점선으로
  const edges: string[] = [];
  if (rect.x > inner.x + 1) edges.push(`M ${rect.x} ${rect.y} v ${rect.h}`);
  if (rect.x + rect.w < inner.x + inner.w - 1) edges.push(`M ${rect.x + rect.w} ${rect.y} v ${rect.h}`);
  if (rect.y > inner.y + 1) edges.push(`M ${rect.x} ${rect.y} h ${rect.w}`);
  if (rect.y + rect.h < inner.y + inner.h - 1) edges.push(`M ${rect.x} ${rect.y + rect.h} h ${rect.w}`);
  const [r, drain] = [Math.min(7.5, Math.min(rect.w, rect.h) * 0.12), 3.6];
  return (
    <g fill="none" stroke={THIN} strokeWidth={thin * 0.8}>
      <rect {...attrs(rect)} fill="#d9e9f6" fillOpacity={0.75} stroke="none" />
      <path d={`M ${rect.x} ${rect.y} L ${c.x} ${c.y} L ${rect.x + rect.w} ${rect.y} M ${rect.x} ${rect.y + rect.h} L ${c.x} ${c.y} L ${rect.x + rect.w} ${rect.y + rect.h}`} strokeOpacity={0.45} />
      <path d={edges.join(' ')} stroke={LINE} strokeDasharray="5 3.5" />
      <circle cx={c.x} cy={c.y} r={drain} fill="#ffffff" stroke={LINE} />
      <path d={`M ${c.x - drain * 0.6} ${c.y} h ${drain * 1.2} M ${c.x} ${c.y - drain * 0.6} v ${drain * 1.2}`} stroke={LINE} />
      <AtWall wall={wall} rect={rect}>
        {(_, d) => (
          <g stroke={LINE} strokeWidth={thin * 1.1}>
            <line x1={0} y1={-d / 2} x2={0} y2={-d / 2 + 10} strokeWidth={thin * 2} />
            <circle cx={0} cy={-d / 2 + 10 + r} r={r} fill="#ffffff" />
            <circle cx={0} cy={-d / 2 + 10 + r} r={r * 0.5} strokeWidth={thin * 0.7} strokeDasharray="1.4 1.6" />
          </g>
        )}
      </AtWall>
    </g>
  );
}

interface Props {
  item: Furniture;
  plan: BathPlan;
  fill: string;
  stroke: string;
  strokeWidth: number;
  thin: number;
  /** 문이 도는 자리나 문 앞의 드나드는 자리가 막혔는지 */
  blocked: boolean;
  selected: boolean;
}

/** 도면의 화장실: 굵은 벽 단면, 타일 바닥, 변기·세면대·샤워, 문과 열림 호. 좌표는 화장실 중심 기준 */
export function BathroomSymbol({ item, plan, fill, stroke, strokeWidth, thin, blocked, selected }: Props) {
  const [hw, hd] = [item.w / 2, item.d / 2];
  const { flush, wall, inner, door, front } = plan;
  const grow = (side: Wall, by: number) => (flush[side] ? by : 0);
  /** 한 면의 벽 자리. 방 벽과 만나는 끝은 벽 속까지 */
  const band = (side: Wall, join: number): Rect => {
    const t = wall[side];
    if (side === 'N' || side === 'S') return { x: -hw - grow('W', join), y: side === 'N' ? -hd : hd - t, w: item.w + grow('W', join) + grow('E', join), h: t };
    return { x: side === 'W' ? -hw : hw - t, y: -hd - grow('N', join), w: t, h: item.d + grow('N', join) + grow('S', join) };
  };
  const free = WALLS.filter((side) => !flush[side]);
  const { gap } = door;
  const upright = door.side === 'W' || door.side === 'E';
  const bodies = free.flatMap((side): Rect[] => {
    const r = band(side, JOIN);
    if (side !== door.side) return [r];
    return upright
      ? [{ ...r, h: gap.y - r.y }, { ...r, y: gap.y + gap.h, h: r.y + r.h - gap.y - gap.h }]
      : [{ ...r, w: gap.x - r.x }, { ...r, x: gap.x + gap.w, w: r.x + r.w - gap.x - gap.w }];
  });
  const line = Math.max(strokeWidth, thin * 2);
  // 방 벽의 안쪽 선까지만 덮어, 화장실 벽이 방 벽에서 이어져 나온 것처럼 보이게
  const edge = (side: Wall) => (flush[side] ? thin * 1.7 : line * 2);
  const swing = swingOf(plan);
  const toward: Point = { x: Math.sign(swing.closedTip.x - swing.hinge.x), y: Math.sign(swing.closedTip.y - swing.hinge.y) };
  const leaf = { x: swing.openTip.x + toward.x * LEAF, y: swing.openTip.y + toward.y * LEAF };
  const doorColor = blocked || plan.cramped ? DANGER : selected ? ACCENT : LINE;
  return (
    <>
      <defs>
        <pattern id={PLAN_ID.bathTile} x={inner.x} y={inner.y} width={TILE} height={TILE} patternUnits="userSpaceOnUse">
          <path d={`M ${TILE} 0 L 0 0 0 ${TILE}`} fill="none" stroke="#b9c6d4" strokeWidth={thin * 0.9} />
        </pattern>
        <clipPath id={PLAN_ID.bathClip}>
          <rect x={-hw - edge('W')} y={-hd - edge('N')} width={item.w + edge('W') + edge('E')} height={item.d + edge('N') + edge('S')} />
        </clipPath>
      </defs>
      <rect x={-hw} y={-hd} width={item.w} height={item.d} fill={fill} />
      <rect {...attrs(inner)} fill={`url(#${PLAN_ID.bathTile})`} />
      <g pointerEvents="none">
        <Shower plan={plan} thin={thin} />
        {/* 방 벽 안쪽에 덧댄 타일 */}
        <path d={path(WALLS.filter((side) => flush[side]).map((side) => band(side, 0)))} fill="#dde4ec" />
        <path d={`M ${inner.x} ${inner.y} h ${inner.w} v ${inner.h} h ${-inner.w} Z`} fill="none" stroke={THIN} strokeWidth={thin} />
        <AtWall {...plan.toilet}>{(w, d) => <Toilet w={w} d={d} thin={thin} />}</AtWall>
        <AtWall {...plan.basin}>{(w, d) => <Basin w={w} d={d} thin={thin} />}</AtWall>
        <g clipPath={`url(#${PLAN_ID.bathClip})`}>
          <path d={path(bodies)} fill="none" stroke={stroke} strokeWidth={line * 2} />
          <path d={path(bodies)} fill="#b4bfcd" />
          <path d={path(bodies)} fill={`url(#${PLAN_ID.wallHatch})`} fillOpacity={0.55} />
        </g>
        {/* 문턱 */}
        <rect {...attrs(gap)} fill="#ffffff" />
        <path d={upright ? `M ${gap.x} ${gap.y} v ${gap.h} M ${gap.x + gap.w} ${gap.y} v ${gap.h}` : `M ${gap.x} ${gap.y} h ${gap.w} M ${gap.x} ${gap.y + gap.h} h ${gap.w}`} stroke={THIN} strokeWidth={thin} />
        {/* 안으로 열리는 문은 문 앞에 드나들 자리를 비워 둬야 함 */}
        {!door.outward && (
          <>
            {blocked && <rect {...attrs(front)} fill={`url(#${PLAN_ID.dangerHatch})`} fillOpacity={0.4} />}
            <rect {...attrs(front)} fill="none" stroke={blocked ? DANGER : '#a9b6c6'} strokeWidth={thin} strokeDasharray="2 4" />
          </>
        )}
        {door.outward && blocked && <path d={doorSwingPath(swing)} fill={`url(#${PLAN_ID.dangerHatch})`} fillOpacity={0.4} />}
        <path d={doorArcPath(swing)} fill="none" stroke={doorColor} strokeWidth={thin * 1.2} strokeDasharray="5 4" />
        <rect x={Math.min(swing.hinge.x, leaf.x)} y={Math.min(swing.hinge.y, leaf.y)} width={Math.abs(leaf.x - swing.hinge.x)} height={Math.abs(leaf.y - swing.hinge.y)} fill="#ffffff" stroke={blocked || plan.cramped ? DANGER : stroke} strokeWidth={thin * 1.4} />
      </g>
    </>
  );
}
