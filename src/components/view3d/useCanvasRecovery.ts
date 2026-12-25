import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { WebGLRenderer } from 'three';
import { useCloudStore } from '../../store/cloudStore';
import { useUiStore } from '../../store/uiStore';

/** 브라우저가 연결을 되돌려 주기를 기다리는 시간. 넘으면 캔버스를 새로 만듦 (ms) */
const RESTORE_WAIT = 2500;
/** 이 시간 안에 되풀이된 것만 셈 (ms). 다른 앱을 오래 오가며 가끔 끊기는 것은 문제로 보지 않음 */
const CALM = 60_000;
/** 이만큼 되풀이되면 표준 화질로 낮춤 (저장된 화질 설정은 건드리지 않음) */
const LIGHT_AT = 2;
/** 이만큼 되풀이되면 자동으로 켜는 것을 멈추고 안내와 버튼 */
const GIVE_UP_AT = 4;

interface State {
  /** 바뀌면 캔버스를 새로 만듦 */
  canvasMountKey: number;
  /** ok · 끊김(브라우저를 기다리는 중) · 끊겼다가 바로 새로 만들어도 됨 */
  context: 'ok' | 'lost' | 'back';
  light: boolean;
  broken: boolean;
}

/**
 * 그래픽 장치 연결(WebGL 컨텍스트)이 끊긴 3D 캔버스를 되살린다.
 * 휴대폰에서 다른 앱에 다녀오면 브라우저가 연결을 거둬 가 화면이 검게 굳는다.
 * 연결만 돌아오면 구워 둔 그림자·환경맵이 비어 있으므로, 항상 캔버스를 새로 만들어 지금 배치로 다시 그린다.
 * 배치·마감재·시점은 캔버스 밖에 있어 그대로 남는다.
 *
 * hold: 새로 만들기를 미룸 (실사 렌더가 그래픽 장치를 쓰는 동안)
 * beforeRemount: 캔버스를 없애기 직전에 부름 (캔버스 안에만 있는 시점을 챙김)
 */
export function useCanvasRecovery({ hold, beforeRemount }: { hold: boolean; beforeRemount: () => void }) {
  const [state, setState] = useState<State>({ canvasMountKey: 0, context: 'ok', light: false, broken: false });
  const { canvasMountKey, context, broken } = state;
  const watched = useRef<{ gl: WebGLRenderer; stop: () => void } | null>(null);
  const remounts = useRef<number[]>([]);
  const before = useRef(beforeRemount);
  before.current = beforeRemount;

  const unwatch = useCallback(() => {
    watched.current?.stop();
    watched.current = null;
  }, []);

  /** Canvas 의 onCreated 에서 부름 */
  const watch = useCallback(
    (gl: WebGLRenderer) => {
      unwatch();
      const canvas = gl.domElement;
      const lost = (e: Event) => {
        // 막지 않으면 브라우저가 연결을 되돌려 주지 않음
        e.preventDefault();
        setState((s) => ({ ...s, context: 'lost' }));
      };
      const restored = () => setState((s) => ({ ...s, context: 'back' }));
      canvas.addEventListener('webglcontextlost', lost);
      canvas.addEventListener('webglcontextrestored', restored);
      watched.current = {
        gl,
        stop: () => {
          canvas.removeEventListener('webglcontextlost', lost);
          canvas.removeEventListener('webglcontextrestored', restored);
        },
      };
    },
    [unwatch],
  );

  // 캔버스가 사라지면 귀를 뗌. R3F 가 정리하면서 일부러 끊는 것을 고장으로 여기지 않게
  useLayoutEffect(() => unwatch, [canvasMountKey, broken, unwatch]);

  const remount = useCallback(() => {
    before.current();
    unwatch();
    setState((s) => ({ ...s, canvasMountKey: s.canvasMountKey + 1, context: 'ok', broken: false }));
  }, [unwatch]);

  /** 저절로 되살리기. 짧은 사이에 되풀이되면 화질을 낮추고, 그래도 안 되면 멈춤 */
  const revive = useCallback(() => {
    const now = performance.now();
    remounts.current = [...remounts.current.filter((t) => now - t < CALM), now];
    const times = remounts.current.length;
    if (times >= GIVE_UP_AT) {
      unwatch();
      return setState((s) => ({ ...s, context: 'ok', broken: true }));
    }
    if (times === LIGHT_AT && useUiStore.getState().quality === 'high') {
      setState((s) => ({ ...s, light: true }));
      useCloudStore.getState().showToast('info', '그래픽 메모리가 부족해 3D 화면을 표준 화질로 다시 켰어요.');
    }
    remount();
  }, [remount, unwatch]);

  useEffect(() => {
    if (context === 'ok' || hold) return;
    // 보이지 않는 동안 만들면 또 거둬 갈 수 있으므로 돌아왔을 때
    const go = () => document.visibilityState === 'visible' && revive();
    const timer = window.setTimeout(go, context === 'back' ? 0 : RESTORE_WAIT);
    document.addEventListener('visibilitychange', go);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', go);
    };
  }, [context, hold, revive]);

  // 다른 앱에서 돌아왔을 때: 끊겼다는 알림을 받지 못한 채 죽어 있으면 바로 새로 만듦
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible' && watched.current?.gl.getContext().isContextLost()) setState((s) => ({ ...s, context: 'back' }));
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
    };
  }, []);

  const broke = useCallback((error: unknown) => {
    console.error(error);
    setState((s) => ({ ...s, context: 'ok', broken: true }));
  }, []);
  /** 안내의 버튼으로 처음부터 다시 */
  const retry = useCallback(() => {
    remounts.current = [];
    remount();
  }, [remount]);
  /** 사용자가 화질을 직접 고르면 다시 그 화질로 */
  const trust = useCallback(() => setState((s) => ({ ...s, light: false })), []);

  return { canvasMountKey, isContextLost: context !== 'ok', light: state.light, broken, watch, remount, broke, retry, trust };
}
