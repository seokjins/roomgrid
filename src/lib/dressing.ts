import type { Opening, Veranda, WindowDressing, WindowOpening } from '../types/layout';
import { dressingOf, treatmentOf } from './openings';
import { mainWindow } from './sun';
import { hasBlackout, isCurtain } from './treatments';
import { VERANDA_ID } from './veranda';

/**
 * 커튼·블라인드를 바꿀 창 고르기 (순수 함수).
 * id 가 없으면 방의 모든 창, 베란다면 그 중문. 중문은 같은 벽의 창문이 가진 값을 따르고, 창문이 없는 벽이면 베란다가 직접 가짐.
 */
interface Layout {
  openings: Opening[];
  veranda: Veranda | null;
}

const isWindow = (o: Opening): o is WindowOpening => o.kind === 'window';
const chosen = (o: Opening, veranda: Veranda | null, id?: string): o is WindowOpening => isWindow(o) && (!id || o.id === id || (id === VERANDA_ID && o.wall === veranda?.wall));
/** 중문의 커튼을 베란다가 직접 가지는지 */
const own = ({ openings, veranda }: Layout, id?: string) => veranda !== null && (!id || id === VERANDA_ID) && !openings.some((o) => isWindow(o) && o.wall === veranda.wall);

/** 고른 창들의 지금 값 */
export function dressingsOf(s: Layout, id?: string): WindowDressing[] {
  const list: WindowDressing[] = s.openings.filter((o) => chosen(o, s.veranda, id)) as WindowOpening[];
  return own(s, id) && s.veranda ? [...list, s.veranda] : list;
}

function dress<T extends WindowDressing>(cur: T, patch: WindowDressing): T {
  // 개폐와 색은 그 값을 쓰는 창에만
  const { treatment = treatmentOf(cur), curtainColor, curtainState } = patch;
  const { treatment: _t, curtainColor: _c, curtainState: _s, ...rest } = cur;
  const next = dressingOf({
    ...dressingOf(cur),
    ...(patch.treatment && { treatment }),
    ...(curtainColor && hasBlackout(treatment) && { curtainColor }),
    ...(curtainState && isCurtain(treatment) && { curtainState }),
  });
  if (next.curtainState === 'open') delete next.curtainState;
  if ((next.treatment ?? 'none') === treatmentOf(cur) && next.curtainColor === cur.curtainColor && next.curtainState === cur.curtainState) return cur;
  return { ...rest, ...next } as T;
}

/** 바뀐 문·창문과 베란다. 바뀐 것이 없으면 null */
export function dressWindows(s: Layout, patch: WindowDressing, id?: string): Layout | null {
  const openings = s.openings.map((o) => (chosen(o, s.veranda, id) ? dress(o, patch) : o));
  const veranda = own(s, id) && s.veranda ? dress(s.veranda, patch) : s.veranda;
  const same = veranda === s.veranda && openings.every((o, i) => o === s.openings[i]);
  return same ? null : { openings: openings.every((o, i) => o === s.openings[i]) ? s.openings : openings, veranda };
}

/** 색을 끄는 동안 3D 에서 함께 물들일 창 id */
export function dyedIds(s: Layout, id?: string): string[] {
  const ids = s.openings.filter((o) => chosen(o, s.veranda, id)).map((o) => o.id);
  const main = mainWindow(s.openings.filter((o) => o.wall === s.veranda?.wall));
  return own(s, id) || (main && ids.includes(main.id)) ? [...ids, VERANDA_ID] : ids;
}
