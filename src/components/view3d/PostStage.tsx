import { useThree } from '@react-three/fiber';
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCloudStore } from '../../store/cloudStore';
import { ErrorBoundary } from '../ErrorBoundary';
import { gpuCaps } from './gpuCaps';
import { stillFor, useLook, useLookStore } from './look';
import { isMobileGPU } from '../../lib/gpuProfile';

/** 후처리 묶음은 첫 화면 용량에 넣지 않고 따로 불러옴 */
export const loadPostEffects = () => import('./PostEffects');
const PostEffects = lazy(loadPostEffects);

/** 화질 준비가 끝나고 이만큼 지난 뒤, 화면이 이만큼 멈춰 있을 때 후처리를 미리 만듦 (ms) */
const EARLY_DELAY = 5000;
const EARLY_STILL = 1500;

/**
 * 고화질 실내뷰에서만 후처리(접촉 음영·블룸)를 켠다.
 * 불러오기나 실행에 실패하면 이번에는 후처리 없이 기본 렌더로 계속 보여 준다.
 */
export function PostStage({ enabled }: { enabled: boolean }) {
  const inside = useLook() === 'inside';
  const [failed, setFailed] = useState(false);
  const gl = useThree((s) => s.gl);
  const plain = useLookStore((s) => s.plain);
  const on = useRef(false);
  // 후처리 없이 찍는 동안에는 이미 켜져 있던 것만 그대로 두고 새로 준비하지 않음
  const wanted = enabled && inside && !failed && (!plain || on.current) && gpuCaps(gl).effects;
  on.current = wanted;

  const fail = useCallback((error: unknown) => {
    console.warn('post effects disabled', error);
    setFailed(true);
    useCloudStore.getState().showToast('info', '이 기기에서는 빛 번짐·접촉 음영 효과를 빼고 보여 드려요.');
  }, []);

  // PC 에서는 전체뷰를 보는 동안 후처리를 미리 만들어 둬, 실내뷰에 들어간 뒤 한참 있다가 그늘이 생기지 않게 함.
  // 모바일 GPU 는 메모리가 빠듯해 들어갈 때 만듦
  const [early, setEarly] = useState(false);
  const usable = enabled && !failed && gpuCaps(gl).effects;
  useEffect(() => {
    if (!usable || early || isMobileGPU()) return;
    let timer = window.setTimeout(function wait() {
      if (stillFor() > EARLY_STILL && !document.hidden) setEarly(true);
      else timer = window.setTimeout(wait, 300);
    }, EARLY_DELAY);
    return () => window.clearTimeout(timer);
  }, [usable, early]);

  useLayoutEffect(() => {
    useLookStore.setState({ fxPending: wanted });
    return () => useLookStore.setState({ fxPending: false });
  }, [wanted]);

  if (!wanted && !(early && usable)) return null;
  return (
    <ErrorBoundary fallback={null} onError={fail}>
      <Suspense fallback={null}>
        <PostEffects active={wanted} onFail={fail} />
      </Suspense>
    </ErrorBoundary>
  );
}
