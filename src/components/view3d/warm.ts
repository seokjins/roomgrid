import { HalfFloatType, WebGLRenderTarget, type Camera, type Object3D, type Scene, type WebGLRenderer } from 'three';

/**
 * 셰이더 미리 준비하기. 그래픽 드라이버의 백그라운드 스레드에서 컴파일하므로 그동안에도 화면은 끊기지 않는다.
 * (KHR_parallel_shader_compile 미지원 브라우저에서는 isReady 가 바로 true → 처음 그릴 때 컴파일)
 */

/** 지금까지 만든 셰이더가 모두 준비됐는지 */
export const shadersReady = (gl: WebGLRenderer) => (gl.info.programs ?? []).every((p) => (p as unknown as { isReady: () => boolean }).isReady());

/** 셰이더가 준비되면(또는 시간이 다 되면) then 을 한 번 부름. 돌려주는 함수로 취소 */
export function whenReady(gl: WebGLRenderer, maxWait: number, then: () => void): () => void {
  const deadline = performance.now() + maxWait;
  let timer = window.setTimeout(function poll() {
    if (shadersReady(gl) || performance.now() > deadline) then();
    else timer = window.setTimeout(poll, 30);
  }, 0);
  return () => window.clearTimeout(timer);
}

/**
 * 후처리용 버퍼에 그릴 때 쓰는 셰이더를 컴파일 시작.
 * three 는 톤매핑·색공간 변환을 화면에 바로 그릴 때만 넣으므로, 같은 재질도 후처리용은 따로 만들어진다.
 */
export function compileForEffects(gl: WebGLRenderer, objects: Object3D, camera: Camera, lights: Scene | null = null) {
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
  const previous = gl.getRenderTarget();
  try {
    gl.setRenderTarget(target);
    gl.compile(objects, camera, lights);
  } finally {
    gl.setRenderTarget(previous);
    target.dispose();
  }
}
