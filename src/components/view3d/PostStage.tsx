import { useThree } from '@react-three/fiber';
import { Suspense, lazy, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useCloudStore } from '../../store/cloudStore';
import { ErrorBoundary } from '../ErrorBoundary';
import { gpuCaps } from './gpuCaps';
import { useLook, useLookStore } from './look';

/** 후처리 묶음은 첫 화면 용량에 넣지 않고 따로 불러옴 */
export const loadPostEffects = () => import('./PostEffects');
const PostEffects = lazy(loadPostEffects);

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

  useLayoutEffect(() => {
    useLookStore.setState({ fxPending: wanted });
    return () => useLookStore.setState({ fxPending: false });
  }, [wanted]);

  if (!wanted) return null;
  return (
    <ErrorBoundary fallback={null} onError={fail}>
      <Suspense fallback={null}>
        <PostEffects onFail={fail} />
      </Suspense>
    </ErrorBoundary>
  );
}
