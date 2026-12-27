/** 화면이 움직이는 동안 기기 속도에 맞춰 해상도를 고르는 도구 (전체뷰·실내뷰 공용) */

/** 카메라나 가구가 움직이는 동안의 해상도 단계 (화면 배율 대비). 기기가 느리면 필요한 만큼만 낮춤 */
export const STEPS = [1, 0.85, 0.72, 0.6, 0.5];
/** 움직일 때 목표로 하는 프레임 간격 (ms) */
export const TARGET = 22;
/** 속도를 판단할 때 모아 보는 프레임 수. 가운데 값을 써서 한두 번 튀는 프레임은 무시 */
export const SAMPLE = 7;

/** 이 기기에서 찾아 둔 해상도 단계 [실내뷰 기본 렌더, 실내뷰 후처리, 전체뷰] (화면을 다시 열어도 이어서 사용) */
export const found = [0, 0, 0];

let asked = 0;
/** 배치·설정 스토어를 거치지 않은 변화(다 그려진 마감재 그림 등)로 화면을 다시 그려야 할 때 */
export const requestDraw = () => void asked++;
/** requestDraw 가 불린 횟수. 지난번과 다르면 다시 그림 */
export const drawsAsked = () => asked;

/** 지난번에 그린 시점과 달라졌는지 (화면에서 알아볼 수 없는 차이는 무시) */
export function changed(last: Float64Array, a: number[], b: number[]): boolean {
  let moved = false;
  for (let i = 0; i < 16; i++) {
    if (Math.abs(last[i] - a[i]) > 1e-4 || Math.abs(last[i + 16] - b[i]) > 1e-4) moved = true;
    last[i] = a[i];
    last[i + 16] = b[i];
  }
  return moved;
}

/** 이어서 움직이는 프레임의 간격으로 기기의 속도를 재고 해상도 단계를 맞춤 */
export function adapt(s: { gaps: number[]; fast: number }, gap: number, kind: number, lowest = STEPS.length - 1) {
  if (gap > 250) {
    s.gaps.length = 0;
    return;
  }
  s.gaps.push(gap);
  if (s.gaps.length < SAMPLE) return;
  const typical = s.gaps.sort((a, b) => a - b)[SAMPLE >> 1];
  s.gaps.length = 0;
  const step = found[kind];
  if (typical > TARGET * 1.2 && step < lowest) {
    // 픽셀 수에 비례한다고 보고 목표 간격에 맞는 단계로
    const want = STEPS[step] * Math.sqrt(TARGET / typical);
    const next = STEPS.findIndex((v) => v <= want + 0.03);
    found[kind] = Math.min(lowest, Math.max(step + 1, next < 0 ? lowest : next));
    s.fast = 0;
  } else if (typical < 18 && step > 0) {
    // 한참 여유가 있었으면 한 단계만 되돌려 봄
    if (++s.fast > 12) {
      found[kind] = step - 1;
      s.fast = -60;
    }
  } else s.fast = Math.min(s.fast, 0);
}
