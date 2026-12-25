import { useEffect, useRef, type RefObject } from 'react';
import { useBackLayer } from './useBackLayer';

/**
 * 떠 있는 창(팝오버)이 열려 있는 동안 바깥을 누르거나 Esc 를 누르면 닫음.
 * 3D 화면을 눌러 닫을 때: 끌면 바로 시점이 돌아가고, 그냥 톡 누른 것은 닫기로만 써서 뒤의 가구가 선택되지 않게 함.
 */
export function useDismiss(ref: RefObject<HTMLElement>, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useBackLayer(open, onClose);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      close.current();
      if (!(e.target instanceof HTMLCanvasElement)) return;
      const swallow = (click: MouseEvent) => click.stopPropagation();
      window.addEventListener('click', swallow, { capture: true, once: true });
      // 끌기로 끝나 click 이 오지 않았으면 다음 터치부터는 그대로 통과
      window.addEventListener('pointerdown', () => window.removeEventListener('click', swallow, true), { capture: true, once: true });
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, ref]);
}
