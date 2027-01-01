import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from '../../hooks/useBackLayer';

interface Props {
  title: string;
  /** 제목 오른쪽에 붙는 짧은 정보 */
  aside?: ReactNode;
  /** 긴 글이나 그림을 보는 창: 휴대폰에서는 더 높게, PC 에서는 더 넓게. grid 는 카드를 두 줄로 늘어놓는 창 */
  wide?: boolean | 'grid';
  onClose: () => void;
  children: ReactNode;
}

/**
 * 상단 버튼에서 여는 창. 휴대폰은 화면 아래에서 올라오는 시트, 태블릿·PC 는 가운데 창.
 * 버튼 위치와 상관없이 화면 기준으로 놓여 옆이 잘리지 않는다. 바깥을 누르거나 ✕, Esc 로 닫음.
 */
export function Panel({ title, aside, wide = false, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  useBackLayer(true, onClose);

  // 열려 있는 동안 뒤 화면은 누르거나 포커스할 수 없게. 닫으면 누른 버튼으로 포커스 복귀
  useEffect(() => {
    const opener = document.activeElement;
    const root = document.getElementById('root')!;
    // 창 위에 창을 겹쳐 열었다 닫을 때는 아래 창이 열려 있으므로 막아 둔 채로
    const blocked = root.inert;
    root.inert = true;
    ref.current?.focus({ preventScroll: true });
    return () => {
      root.inert = blocked;
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  // 누른 버튼이 사라지면(방 삭제, 화면 넘김 등) 포커스가 창 밖으로 빠져 Esc 가 듣지 않으므로 창으로 되돌림
  useEffect(() => {
    const dialog = ref.current!;
    const watch = new MutationObserver(() => {
      if (document.activeElement === document.body) dialog.focus({ preventScroll: true });
    });
    watch.observe(dialog, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center md:px-4 md:pb-[calc(1rem+env(safe-area-inset-bottom,0px))] md:pt-[calc(1rem+env(safe-area-inset-top,0px))]"
      // 창 안에서 누른 채 바깥에서 뗀 경우(글자 선택)는 닫지 않음
      onPointerDown={(e) => (pressed.current = e.target === e.currentTarget)}
      onClick={(e) => pressed.current && e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        // 뒤쪽 에디터 단축키(R·Delete·Ctrl+Z)가 함께 움직이지 않게
        e.stopPropagation();
        if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement && e.target.type === 'number')) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`${wide ? 'max-h-[92dvh]' : 'max-h-[80dvh]'} w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl outline-none md:max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] md:rounded-2xl ${wide === 'grid' ? 'md:max-w-3xl' : wide ? 'md:max-w-2xl' : 'md:max-w-md'}`}
      >
        <header className="sticky top-0 z-10 flex items-center gap-2 bg-white pb-1 pl-4 pr-2 pt-2">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <div className="ml-auto text-xs font-semibold tabular-nums text-indigo-600">{aside}</div>
          <button type="button" onClick={onClose} aria-label="닫기" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-lg text-slate-500 hover:bg-slate-100">
            ✕
          </button>
        </header>
        <div className="px-4 pt-1">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
