import { useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import type { Furniture } from '../../types/layout';

/** 한 번에 새로 세우는 가구 수. 이만큼만 바뀌었으면(가구 하나 추가 등) 나누지 않고 바로 세움 */
const STEP = 2;

/** 3D 모형을 다시 만들어야 하는 것이 무엇인지. 자리와 방향만 바뀐 가구는 만들어 둔 모형을 그대로 씀 */
const shapeOf = (f: Furniture) => [f.id, f.type, f.w, f.d, f.h].join('|');

/**
 * 방이 통째로 바뀌면(템플릿, 쇼룸의 원룸 전환, 저장한 방 열기) 가구를 몇 개씩 나눠 세운다.
 * 가구 스무 개의 형상을 한 번에 만들면 휴대폰에서 몇 초 동안 화면이 붙잡혀 터치가 먹지 않으므로,
 * 사이사이 브라우저에 차례를 넘겨 창이 닫히고 버튼이 눌리는 것이 먼저 처리되게 한다.
 *
 * all: 나누지 않고 모두 세움 (4컷·사진을 찍는 중). stamp: 바뀌면 처음부터 다시 (캔버스를 새로 만듦).
 * round 는 나눠 세우기를 시작할 때마다 하나씩 커짐
 */
export function useStaged(furniture: Furniture[], all: boolean, stamp: unknown) {
  const [, next] = useReducer((n: number) => n + 1, 0);
  const built = useRef({ shapes: new Set<string>(), stamp, round: 0, busy: false });
  const now = built.current;
  const known = now.stamp === stamp ? now.shapes : new Set<string>();
  const fresh = furniture.filter((f) => !known.has(shapeOf(f))).length;
  const done = all || fresh <= STEP;
  // 처음 한 번은 방(벽·바닥)만 세우고, 가구는 그다음부터
  let room = now.busy ? STEP : 0;
  const shown = done ? furniture : furniture.filter((f) => known.has(shapeOf(f)) || room-- > 0);
  const round = now.round + (!done && !now.busy ? 1 : 0);

  useLayoutEffect(() => {
    built.current = { shapes: new Set(shown.map(shapeOf)), stamp, round, busy: !done };
  });
  useEffect(() => {
    if (done) return;
    // 화면을 한 번 그리고 밀린 터치까지 처리한 뒤에. 뒤에 있는 탭은 그려지지 않으므로 오래 기다리지 않음
    let timer = window.setTimeout(next, 120);
    const frame = requestAnimationFrame(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(next, 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  });

  return { shown, done, round };
}
