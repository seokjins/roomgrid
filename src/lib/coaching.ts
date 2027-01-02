import type { Facing, Furniture, Opening, Rect, Room } from '../types/layout';
import { footprintParts, rectGap } from './footprints';
import { footprint, spin, wallFrame } from './geometry';
import { WALL_PLAN_LABEL } from './openings';
import { FACING_LABEL, wallFacing } from './sun';
import { roomItems } from './veranda';

/**
 * 환경 코칭 (순수 함수, 외부 API 미사용).
 * - 책상: 창문을 정면으로 보거나 창을 등지면(역광·화면 반사) 직사광선 눈부심 경고
 * - 침대: 헤드가 창문 바로 아래 붙어 있으면 외풍·아침 햇빛 경고
 * - 냉장고: 침대(매트리스·소파베드 포함)와 80cm 이내면 컴프레서 소음 경고
 */

export interface Coaching {
  id: string;
  kind: 'glare' | 'draft' | 'noise';
  ids: string[];
  title: string;
  tip: string;
}

type Vec = { x: number; y: number };

/**
 * 가구 로컬 '앞쪽(-y)'을 회전시킨 평면 방향.
 * 책상: 앉은 사람이 바라보는 방향(모니터 쪽) / 침대: 머리(헤드) 방향
 */
const headingOf = (rotation: number): Vec => spin({ x: 0, y: -1 }, rotation);
/** 이만큼(약 41° 이내) 창 쪽을 향해야 마주 본 것으로 봄. 45° 로 비스듬한 책상은 어느 벽도 마주 보지 않음 */
const TOWARD = 0.75;

function spanOnWall(rect: Rect, dir: Vec): [number, number] {
  return dir.x !== 0 ? [rect.x, rect.x + rect.w] : [rect.y, rect.y + rect.h];
}

function overlapLength(a: [number, number], b: [number, number]) {
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
}

/** 가구 사각형과 창이 있는 벽 사이 거리 (cm) */
function distanceToWall(rect: Rect, wall: Opening['wall'], room: Room) {
  switch (wall) {
    case 'N':
      return rect.y;
    case 'S':
      return room.depth - (rect.y + rect.h);
    case 'W':
      return rect.x;
    case 'E':
      return room.width - (rect.x + rect.w);
  }
}

/** 냉장고 소음이 잠자리에 거슬리기 시작하는 거리 (cm) */
const NOISE_RANGE = 80;

/** 창 방위별 직사광이 드는 시간대 (북향은 직사광 거의 없음) */
const GLARE_WHEN: Record<Facing, string | null> = { E: '오전', S: '한낮', W: '오후', N: null };
/** 침대 헤드 쪽 창 방위별 수면 방해 요인 */
const DRAFT_TEXT: Record<Facing, { title: string; light: string }> = {
  E: { title: '동절기 외풍/아침 직사광선 주의', light: '겨울철 찬 공기와 이른 아침 햇빛이' },
  S: { title: '동절기 외풍/아침 직사광선 주의', light: '겨울철 찬 공기와 아침·낮 햇빛이' },
  W: { title: '동절기 외풍/저녁 햇빛 주의', light: '겨울철 찬 공기와 늦은 오후 햇빛·열기가' },
  N: { title: '동절기 외풍 주의', light: '북향 창의 차가운 공기와 결로가' },
};

/**
 * @param facing 방 방위 (아래쪽 벽 방위). 창마다 실제로 놓인 벽으로 방위를 다시 계산한다.
 */
export function getCoaching(room: Room, openings: Opening[], all: Furniture[], facing: Facing): Coaching[] {
  const furniture = roomItems(all, room);
  const windows = openings.filter((o) => o.kind === 'window');
  const result = new Map<string, Coaching>();

  for (const f of furniture) {
    const isDesk = f.type === 'desk' || f.type === 'cornerDesk';
    const isBed = f.type === 'bed' || f.type === 'mattress';
    if (!isDesk && !isBed) continue;
    const rect = footprint(f);
    const heading = headingOf(f.rotation);

    for (const win of windows) {
      const winFacing = wallFacing(win.wall, facing);
      const { dir, normal } = wallFrame(win.wall, room);
      const outward = { x: -normal.x, y: -normal.y };
      const dot = heading.x * outward.x + heading.y * outward.y;
      // 창이 실제로 놓인 벽 위 구간(옮겨진 위치·폭 반영)
      const winSpan: [number, number] = [win.offset, win.offset + win.width];
      const span = spanOnWall(rect, dir);
      const dist = distanceToWall(rect, win.wall, room);
      const label = `${WALL_PLAN_LABEL[win.wall].replace(' 벽', '')} ${FACING_LABEL[winFacing]} 창`;

      if (isDesk) {
        // 북향 창은 직사광선이 거의 들지 않으므로 제외
        const when = GLARE_WHEN[winFacing];
        if (!when) continue;
        const facingWindow = dot > TOWARD && overlapLength(span, [winSpan[0] - 20, winSpan[1] + 20]) > 0 && dist <= 150;
        const backlit = dot < -TOWARD && overlapLength(span, [winSpan[0] - 30, winSpan[1] + 30]) > 0 && dist <= 250;
        if (!facingWindow && !backlit) continue;
        if (result.has(`glare:${f.id}`)) continue;
        result.set(`glare:${f.id}`, {
          id: `glare:${f.id}`,
          kind: 'glare',
          ids: [f.id],
          title: `${when} 직사광선 눈부심 주의`,
          tip: facingWindow
            ? `책상이 ${label}을 정면으로 보고 있어요. 밝기 차이로 눈이 쉽게 피로하니 책상을 창과 직각(옆)으로 돌려 보세요.`
            : `${label}을 등지고 앉으면 모니터에 햇빛이 반사되는 역광 배치예요. 책상을 창과 직각으로 두거나 블라인드를 활용하세요.`,
        });
      } else {
        const headTowardWindow = dot > TOWARD && dist <= 30 && overlapLength(span, winSpan) >= 10;
        if (!headTowardWindow || result.has(`draft:${f.id}`)) continue;
        const text = DRAFT_TEXT[winFacing];
        result.set(`draft:${f.id}`, {
          id: `draft:${f.id}`,
          kind: 'draft',
          ids: [f.id],
          title: text.title,
          tip: `${f.type === 'bed' ? '침대 헤드가' : '매트리스 머리맡이'} ${label} 바로 아래에 있어요. ${text.light} 수면을 방해할 수 있으니 헤드를 창이 없는 벽 쪽으로 옮겨 보세요.`,
        });
      }
    }
  }

  const beds = furniture.filter((f) => f.type === 'bed' || f.type === 'mattress' || f.type === 'sofabed');
  for (const f of furniture) {
    if (f.type !== 'fridge') continue;
    const near = beds.map((b) => rectGap(footprintParts(f)[0], footprintParts(b)[0])).sort((a, b) => a - b)[0];
    if (near === undefined || near > NOISE_RANGE) continue;
    result.set(`noise:${f.id}`, {
      id: `noise:${f.id}`,
      kind: 'noise',
      ids: [f.id],
      title: '냉장고 컴프레서 소음 주의',
      tip: `냉장고와 잠자리 사이가 ${Math.round(near)}cm예요. 컴프레서 소리가 밤에 거슬릴 수 있으니 ${NOISE_RANGE}cm보다 멀리 떼어 놓아 보세요.`,
    });
  }

  return [...result.values()];
}
