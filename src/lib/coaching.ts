import type { Facing, Furniture, Opening, Rect, Room } from '../types/layout';
import { footprint, wallFrame } from './geometry';

/**
 * 환경 코칭 (순수 함수, 외부 API 미사용).
 * - 책상: 창문을 정면으로 보거나 창을 등지면(역광·화면 반사) 직사광선 눈부심 경고
 * - 침대: 헤드가 창문 바로 아래 붙어 있으면 외풍·아침 햇빛 경고
 */

export interface Coaching {
  id: string;
  kind: 'glare' | 'draft';
  ids: string[];
  title: string;
  tip: string;
}

type Vec = { x: number; y: number };

/**
 * 가구 로컬 '앞쪽(-y)'을 회전시킨 평면 방향.
 * 책상: 앉은 사람이 바라보는 방향(모니터 쪽) / 침대: 머리(헤드) 방향
 */
function headingOf(rotation: number): Vec {
  const t = (rotation * Math.PI) / 180;
  return { x: Math.round(Math.sin(t)), y: Math.round(-Math.cos(t)) };
}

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

export function getCoaching(room: Room, openings: Opening[], furniture: Furniture[], facing: Facing): Coaching[] {
  const windows = openings.filter((o) => o.kind === 'window');
  const result = new Map<string, Coaching>();

  for (const f of furniture) {
    if (f.type !== 'desk' && f.type !== 'bed') continue;
    const rect = footprint(f);
    const heading = headingOf(f.rotation);

    for (const win of windows) {
      const { dir, normal } = wallFrame(win.wall, room);
      const outward = { x: -normal.x, y: -normal.y };
      const dot = heading.x * outward.x + heading.y * outward.y;
      const winSpan: [number, number] = [win.offset, win.offset + win.width];
      const span = spanOnWall(rect, dir);
      const dist = distanceToWall(rect, win.wall, room);

      if (f.type === 'desk') {
        // 북향 창은 직사광선이 거의 들지 않으므로 제외
        if (facing === 'N') continue;
        const facingWindow = dot > 0.7 && overlapLength(span, [winSpan[0] - 20, winSpan[1] + 20]) > 0 && dist <= 150;
        const backlit = dot < -0.7 && overlapLength(span, [winSpan[0] - 30, winSpan[1] + 30]) > 0 && dist <= 250;
        if (!facingWindow && !backlit) continue;
        const when = facing === 'E' ? '오전' : '오후';
        result.set(`glare:${f.id}`, {
          id: `glare:${f.id}`,
          kind: 'glare',
          ids: [f.id],
          title: `${when} 직사광선 눈부심 주의`,
          tip: facingWindow
            ? '책상이 창문을 정면으로 보고 있어요. 밝기 차이로 눈이 쉽게 피로하니 책상을 창과 직각(옆)으로 돌려 보세요.'
            : '창을 등지고 앉으면 모니터에 햇빛이 반사되는 역광 배치예요. 책상을 창과 직각으로 두거나 블라인드를 활용하세요.',
        });
      } else {
        const headTowardWindow = dot > 0.7 && dist <= 30 && overlapLength(span, winSpan) >= 10;
        if (!headTowardWindow) continue;
        result.set(`draft:${f.id}`, {
          id: `draft:${f.id}`,
          kind: 'draft',
          ids: [f.id],
          title: '동절기 외풍/아침 직사광선 주의',
          tip: '침대 헤드가 창문 바로 아래에 있어요. 겨울철 찬 공기와 이른 아침 햇빛이 수면을 방해할 수 있으니 헤드를 창이 없는 벽 쪽으로 옮겨 보세요.',
        });
      }
    }
  }

  return [...result.values()];
}
