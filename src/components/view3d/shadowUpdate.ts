/** 다음 몇 프레임 동안 그림자 맵을 다시 그릴지 (ShadowGate 가 소비) */
let pending = 0;

/** 그림자에 영향을 주는 변화가 생겼을 때 호출. 형상이 한 박자 늦게 붙는 경우까지 덮도록 두 프레임 */
export function requestShadowUpdate(frames = 2) {
  pending = Math.max(pending, frames);
}

export function takeShadowUpdate(): boolean {
  if (pending <= 0) return false;
  pending--;
  return true;
}
