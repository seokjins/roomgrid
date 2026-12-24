/**
 * 손가락·펜 탭 판정 (2D 평면·3D 뷰 공통).
 * 누른 뒤 10px 미만으로 움직이고 300ms 안에 떼면 탭, 그 이상 움직이면 드래그.
 */
export const TAP_SLOP_PX = 10;
export const TAP_MAX_MS = 300;
/** 3D 화면: 이보다 많이 움직였으면 선택이 아니라 카메라 회전 */
export const PICK_SLOP_PX = 8;

/**
 * 같은 자리를 곧바로 다시 탭하면 직전에 탭한 가구로 이어서 본다.
 * 첫 탭으로 선택되면 아래에 미니 바가 생겨 화면이 28px쯤 밀리고, 회전하면 가구 모양이 바뀌어서
 * 같은 자리의 다음 탭이 바닥·창문·다른 가구에 떨어질 수 있기 때문 (빠른 연속 탭이 씹히거나 선택이 풀리지 않게).
 */
const REPEAT_MS = 400;
const REPEAT_PX = 44;

interface TapPoint {
  clientX: number;
  clientY: number;
  timeStamp: number;
}

let last: { id: string; x: number; y: number; time: number } | null = null;

/** 손가락·펜 탭이 끝난 가구와 위치를 기억 */
export function rememberTap(id: string, at: TapPoint) {
  last = { id, x: at.clientX, y: at.clientY, time: at.timeStamp };
}

/** 드래그·길게 누르기·다른 곳 탭 뒤에는 이어 보지 않음 */
export function forgetTap() {
  last = null;
}

/** 직전 탭과 같은 자리(44px 이내)를 0.4초 안에 다시 누르면 그 가구 id, 아니면 null */
export function repeatTapTarget(at: TapPoint): string | null {
  if (!last) return null;
  const near = Math.hypot(at.clientX - last.x, at.clientY - last.y) <= REPEAT_PX;
  return near && at.timeStamp - last.time <= REPEAT_MS ? last.id : null;
}
