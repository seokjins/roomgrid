/**
 * 그래픽 장치의 속도 재기. 고화질 한 장을 그리는 데 걸린 시간을 재 두었다가,
 * 채광을 재생할 때 매 프레임 새로 그려도 되는지(빠른 장치) 나눠 그려야 하는지(내장 그래픽·휴대폰) 정한다.
 */

/** 고화질 한 장의 시간 (ms, 100만 픽셀당). 아직 재지 못했으면 null */
let perMega: number | null = null;

/** 이만한 픽셀을 고화질로 그리는 데 걸릴 시간 (ms). 모르면 null */
export const gpuCost = (pixels: number) => (perMega === null ? null : (perMega * pixels) / 1e6);

const GIVE_UP = 1500;

/** 시간 재기 확장 (크롬·엣지). 없으면 끝났다는 신호(fence)가 올 때까지의 시간으로 대신함 */
interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

let busy = false;

/** draw 가 시킨 일을 그래픽 장치가 끝내는 데 걸린 시간을 잼. 화면은 기다리지 않음 */
export function timeGpu(gl: WebGL2RenderingContext, pixels: number, draw: () => void) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  const query = ext && !busy ? gl.createQuery() : null;
  if (busy) return draw();
  busy = true;
  if (ext && query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
  try {
    draw();
  } finally {
    if (ext && query) gl.endQuery(ext.TIME_ELAPSED_EXT);
  }
  const fence = query ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const from = performance.now();
  const done = (ms: number | null) => {
    busy = false;
    if (query) gl.deleteQuery(query);
    if (fence) gl.deleteSync(fence);
    if (ms !== null && ms > 0) perMega = (ms * 1e6) / pixels;
  };
  const poll = () => {
    if (gl.isContextLost() || performance.now() - from > GIVE_UP) return done(null);
    if (ext && query) {
      if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return done(gl.getParameter(ext.GPU_DISJOINT_EXT) ? null : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
    } else if (fence) {
      const state = gl.clientWaitSync(fence, 0, 0);
      if (state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED) return done(performance.now() - from);
    } else return done(null);
    window.setTimeout(poll, 4);
  };
  window.setTimeout(poll, 4);
}
