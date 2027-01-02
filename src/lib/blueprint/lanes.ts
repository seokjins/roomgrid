import { isBuilt, isFloorDecor } from '../../data/furnitureCatalog';
import type { Furniture, Opening, Point, Rect, Room } from '../../types/layout';
import { beam, footprint, rectsOverlap } from '../geometry';
import { passageRuns, type PassageRun } from '../passage';

/** 도면에 화살표로 그릴 통로 하나 */
export interface Lane {
  /** 적는 폭 (cm). 화면의 공간 진단과 같은 값 */
  width: number;
  /** 화살표가 가로로 놓이는지 */
  across: boolean;
  /** 화살표 (cm): 통로를 가로지르는 선의 시작·끝과 놓인 자리 */
  from: number;
  to: number;
  at: number;
  /** 비스듬한 가구 옆의 통로: 가장 좁은 곳의 양 끝 (from·to·at 대신) */
  line?: readonly [Point, Point];
}

const MOST = 4;
/** 이보다 넓은 자리는 통로라기보다 빈 바닥이라, 통로가 적은 방에서만 적음 */
const WIDE = 160;
/** 나란한 통로끼리 이만큼은 떨어져야 따로 적음 (cm) */
const APART = 90;

const isAcross = (r: PassageRun) => r.side === 'E' || r.side === 'W';
const shared = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** 이미 고른 통로와 같은 자리를 잰 것인지 */
function twin(a: PassageRun, b: PassageRun) {
  if (isAcross(a) !== isAcross(b)) return false;
  const [p, q] = [center(a.area), center(b.area)];
  return shared(a.area, b.area) > Math.min(a.area.w * a.area.h, b.area.w * b.area.h) * 0.3 || Math.hypot(p.x - q.x, p.y - q.y) < APART;
}

/**
 * 도면에 적을 통로 2~4곳: 가장 좁은 통로(공간 진단의 '통로 최소')부터 좁은 순서로, 서로 떨어진 자리만.
 * fits 는 그 자리에 화살표와 숫자를 놓을 수 있는지 묻고, 놓이면 true 를 돌려주며 자리를 차지한다. tidy 가 0 이면 숫자를 화살표 위에 얹을 수 있을 때만, 1 이면 옆에도, 2 면 열린 문짝 위라도.
 */
export function pickLanes(room: Room, furniture: Furniture[], openings: Opening[], fits: (lane: Lane, tidy: number) => boolean): Lane[] {
  const runs = passageRuns(room, furniture, openings).sort((a, b) => a.width - b.width);
  // 의자·스툴은 통로를 잴 때 빼므로, 화살표가 그 위를 지나가지 않는 줄을 고름
  const things = furniture.filter((f) => !isFloorDecor(f.type) && !isBuilt(f.type)).map(footprint);
  const picked: { run: PassageRun; lane: Lane }[] = [];
  for (const run of runs) {
    if (picked.length >= MOST || (run.width > WIDE && picked.length >= 2)) break;
    if (picked.some((p) => twin(p.run, run))) continue;
    const across = isAcross(run);
    const { area } = run;
    const [from, to] = across ? [area.x, area.x + area.w] : [area.y, area.y + area.h];
    if (run.line) {
      // 가장 좁은 곳이 한 군데뿐이라 옮겨 볼 자리가 없음
      const lane: Lane = { width: Math.round(run.width), across, from, to, at: 0, line: run.line };
      if (!things.some((s) => rectsOverlap(s, beam(...run.line!, 3, 1))) && [0, 1, 2].some((tidy) => fits(lane, tidy))) picked.push({ run, lane });
      continue;
    }
    const [start, len] = across ? [area.y, area.h] : [area.x, area.w];
    // 구간의 가운데에서 양 끝으로 가며 자리를 찾음
    const steps = Math.floor((len / 2 - 8) / 6);
    const spots = [0, ...Array.from({ length: Math.max(0, steps) }, (_, i) => [(i + 1) * 6, -(i + 1) * 6]).flat()].map((k) => start + len / 2 + k);
    for (const [at, tidy] of [0, 1, 2].flatMap((level) => spots.map((v) => [v, level] as const))) {
      const strip: Rect = across ? { x: from + 1, y: at - 3, w: to - from - 2, h: 6 } : { x: at - 3, y: from + 1, w: 6, h: to - from - 2 };
      if (things.some((s) => rectsOverlap(s, strip))) continue;
      const lane: Lane = { width: Math.round(run.width), across, from, to, at };
      if (!fits(lane, tidy)) continue;
      picked.push({ run, lane });
      break;
    }
  }
  return picked.map((p) => p.lane);
}
