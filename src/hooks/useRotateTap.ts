import { useCallback, useRef, type MouseEvent, type PointerEvent } from 'react';
import { useLayoutStore } from '../store/layoutStore';

/** 한 번의 탭에서 click 이 겹쳐 들어와도(일부 모바일 브라우저) 한 번만 회전 */
const DUPLICATE_MS = 150;

/**
 * [↻ 90°] 버튼 공통 처리 (치수 패널·모바일 미니 바).
 * - 누르는 순간·클릭 모두 전파를 막아 패널 닫힘, 2D 선택 해제와 섞이지 않음
 * - 아주 짧은 간격으로 겹친 클릭은 무시해 터치 한 번이 두 번 회전되지 않게 함
 * 회전 자체는 store 의 rotateFurniture: (rotation + 90) % 360, 방 밖으로 나가면 안쪽으로 보정, 되돌리기 기록.
 */
export function useRotateTap(id: string | null | undefined) {
  const rotateFurniture = useLayoutStore((s) => s.rotateFurniture);
  const lastTap = useRef(Number.NEGATIVE_INFINITY);

  const onClick = useCallback(
    (e: MouseEvent<Element>) => {
      e.stopPropagation();
      if (!id || e.timeStamp - lastTap.current < DUPLICATE_MS) return;
      lastTap.current = e.timeStamp;
      rotateFurniture(id);
    },
    [id, rotateFurniture],
  );
  const onPointerDown = useCallback((e: PointerEvent<Element>) => e.stopPropagation(), []);

  return { onClick, onPointerDown };
}
