/** 다음 몇 프레임 동안 그림자 맵을 다시 그릴지 (ShadowGate 가 소비) */
let pending = 0;

/** 그림자에 영향을 주는 변화가 생겼을 때 호출. 형상이 한 박자 늦게 붙는 경우까지 덮도록 두 프레임 */
export function requestShadowUpdate(frames = 2) {
  pending = Math.max(pending, frames);
}

export const shadowPending = () => pending > 0;

/**
 * 가구를 이어서 끄는 동안 그림자 맵과 접지 그늘을 다시 그리는 간격. 둘 다 방 전체를 한 번 더 그리는 일이라 무거움.
 * 빠른 기기는 시간(ms)이, 느린 기기는 장 수가 정함
 */
export const DRAG_EVERY = { ms: 45, frames: 3 };
/** 배치가 이만큼 안에 다시 바뀌면 이어서 끄는 중으로 봄 (ms) */
const STREAK = 120;
let edited = -Infinity;
let dragging = false;
let drawn = -Infinity;
/** 그림자 맵을 그린 뒤 지나간 장 수 */
let passed = 0;
let baked = false;

/** 가구·액자·문·창문의 배치가 바뀜 */
export function layoutMoved() {
  const now = performance.now();
  dragging = now - edited < STREAK;
  edited = now;
  requestShadowUpdate();
}

/** 가구를 이어서 끄는 중인지 */
export const isDragging = () => dragging && performance.now() - edited < STREAK;

/** 접지 그늘을 이번 장에 구웠음. 같은 장에 그림자 맵까지 겹쳐 그리지 않게 */
export const markBaked = () => void (baked = true);

/** 끄는 동안이라 그림자 맵을 다음 장으로 미룰지. 미룬 것은 남아 있다가 손이 멈추면 마지막 자리로 그려짐 */
export function holdShadow(): boolean {
  const now = performance.now();
  const together = baked;
  baked = false;
  if (isDragging() && pending > 0 && (together || ++passed < DRAG_EVERY.frames || now - drawn < DRAG_EVERY.ms)) return true;
  if (pending > 0) {
    drawn = now;
    passed = 0;
  }
  return false;
}

let kept = false;

/** draw 가 장면을 그리는 동안 그림자 맵은 그대로 둠 (다른 시각의 장면을 미리 그릴 때) */
export function keepShadowMap(draw: () => void) {
  kept = true;
  try {
    draw();
  } finally {
    kept = false;
  }
}

export function takeShadowUpdate(): boolean {
  if (kept || pending <= 0) return false;
  pending--;
  return true;
}
