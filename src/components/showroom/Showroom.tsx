import { useEffect, useRef, type RefObject } from 'react';
import { SHOWROOMS, getShowroom, showroomStore, type ShowroomId } from '../../data/showrooms';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useShowroomItems } from '../../hooks/useShowroomItems';
import { useUiStore } from '../../store/uiStore';
import { itemName } from '../../utils/affiliateMatcher';
import { AffiliateDisclosure } from '../AffiliateDisclosure';
import { CoupangLink, CopyButton, Preview, SECURITY_NOTICE } from '../shopping/ProductParts';

/** 상품 창이 열려 있으면 그것만, 아니면 쇼룸을 닫음 */
function stepBack() {
  const { showroom, closeShowroom } = useUiStore.getState();
  const layout = showroom && showroomStore(showroom).getState();
  if (layout && layout.selectedId) layout.select(null);
  else closeShowroom();
}

/**
 * 쇼룸이 열려 있는 동안: Esc 로 상품 창 → 쇼룸 순서로 닫기, 뒤쪽 에디터의 단축키와 포커스 차단, 닫으면 누른 버튼으로 포커스 복귀
 */
export function useShowroomDialog(ref: RefObject<HTMLElement>) {
  const open = useUiStore((s) => s.showroom !== null);
  useBackLayer(open, stepBack);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const opener = document.activeElement;
    // 쇼룸을 감싼 줄기를 뺀 나머지 화면은 누르거나 읽을 수 없게
    const blocked: HTMLElement[] = [];
    for (let el: HTMLElement = dialog; el.parentElement && el !== document.body; el = el.parentElement) {
      for (const other of el.parentElement.children) {
        if (other !== el && other instanceof HTMLElement && !other.inert) blocked.push(other);
      }
    }
    blocked.forEach((el) => (el.inert = true));
    dialog.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return;
      e.stopPropagation();
      if (e.key !== 'Escape') return;
      stepBack();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      blocked.forEach((el) => (el.inert = false));
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [open, ref]);
}

/** 스타일을 바꾸거나 닫을 때 열려 있던 상품 창도 닫음 */
const leave = (id: ShowroomId) => showroomStore(id).getState().select(null);

/** 3D 위의 + 상품 태그 보기/숨기기. 숨기면 열려 있던 상품 창도 닫음 */
export function PinToggle({ id, className = '' }: { id: ShowroomId; className?: string }) {
  const show = useUiStore((s) => s.showShoppingPins);
  const setShow = useUiStore((s) => s.setShowShoppingPins);
  return (
    <button
      type="button"
      aria-pressed={show}
      onClick={() => {
        if (show) leave(id);
        setShow(!show);
      }}
      className={`touch-target whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm transition-colors ${
        show ? 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700' : 'border-slate-200 bg-white/85 text-slate-700 backdrop-blur-md hover:bg-white'
      } ${className}`}
    >
      + 상품 태그 {show ? '숨기기' : '보기'}
    </button>
  );
}

export function ShowroomHeader({ id }: { id: ShowroomId }) {
  const open = useUiStore((s) => s.openShowroom);
  const close = useUiStore((s) => s.closeShowroom);
  return (
    <header className="slim pt-safe px-safe shrink-0 max-md:[--touch:34px] border-b border-slate-200 bg-white [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
      <div className="flex flex-wrap items-center gap-x-4 max-sm:pt-1 sm:py-2">
        <div className="min-w-0 flex-1 basis-40 max-sm:flex max-sm:items-baseline max-sm:gap-2 max-sm:py-1.5">
          <h2 className="shrink-0 text-base font-bold leading-tight text-slate-900 max-sm:text-sm">스타일 쇼룸</h2>
          <p className="truncate text-xs text-slate-600">{getShowroom(id).description}</p>
        </div>
        <div role="radiogroup" aria-label="쇼룸 스타일" className="order-last grid w-full grid-cols-4 gap-0.5 rounded-lg bg-slate-100 p-0.5 max-sm:mb-1.5 sm:order-none sm:w-auto">
          {SHOWROOMS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.id === id}
              onClick={() => {
                if (s.id === id) return;
                leave(id);
                open(s.id);
              }}
              className={`touch-target whitespace-nowrap rounded-md px-1 py-1.5 text-xs font-semibold transition sm:px-3 ${
                s.id === id ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
        {/* 좁은 화면에서는 3D 위에 띄움 (Scene3D) */}
        <PinToggle id={id} className="shrink-0 max-lg:hidden" />
        <button
          type="button"
          onClick={() => {
            leave(id);
            close();
          }}
          className="touch-target shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          ✕ 닫기
        </button>
      </div>
    </header>
  );
}

/** 하단 가로 상품 바: 방에 놓인 모든 상품. 카드를 누르면 카메라가 그 가구로 다가가고 상품 창이 열림 */
export function ShowroomBar() {
  const { items, selected, select, loading, roomSize } = useShowroomItems();
  const focus = useUiStore((s) => s.focusShowroomItem);
  const list = useRef<HTMLUListElement>(null);
  const key = selected?.key;

  // 3D 에서 고른 상품이 바에서도 보이게 옆으로 넘김
  useEffect(() => {
    const ul = list.current;
    const li = key && ul?.querySelector<HTMLElement>('[data-selected="true"]');
    if (ul && li) ul.scrollTo({ left: li.offsetLeft - (ul.clientWidth - li.offsetWidth) / 2, behavior: 'smooth' });
  }, [key]);

  return (
    <section aria-label="이 방의 상품" className="shrink-0 border-t border-slate-200 bg-slate-50 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 max-md:pb-[max(0.375rem,env(safe-area-inset-bottom))] max-md:pt-1 [@media(max-height:500px)]:pt-1">
      <div className="px-safe [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
        <AffiliateDisclosure variant="compact" inline className="md:text-xs" />
      </div>
      <ul ref={list} aria-busy={loading} className="px-safe relative mt-2 flex gap-2 max-md:no-scrollbar max-md:mt-1 max-md:pb-1 [@media(max-height:500px)]:mt-1 overflow-x-auto overscroll-x-contain pb-2.5 [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
        {items.map((item) => (
          <li
            key={item.key}
            data-selected={item.key === key}
            className={`flex w-60 shrink-0 flex-col gap-2 rounded-xl max-md:w-auto max-md:flex-row max-md:items-center max-md:py-1 [@media(max-height:500px)]:w-auto [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-center border bg-white p-2 ${item.key === key ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-slate-200'}`}
          >
            <button
              type="button"
              onClick={() => {
                select(item.anchor);
                focus(item.anchor);
              }}
              aria-label={`${itemName(item)} 방에서 보기`}
              className="flex items-center gap-2.5 rounded-lg text-left"
            >
              {/* 휴대폰에서는 3D 가 넓게 보이도록 카드를 한 줄로 */}
              <span className="max-md:hidden [@media(max-height:500px)]:hidden">
                <Preview item={item} />
              </span>
              <span className="min-w-0 flex-1">
                {item.product?.badge && <span className="inline-block rounded bg-indigo-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">{item.product.badge}</span>}
                <span className="block truncate text-sm font-bold text-slate-900">
                  {itemName(item)}
                  {item.count > 1 && <span className="ml-1 text-xs font-semibold text-indigo-700">×{item.count}</span>}
                </span>
                <span className="block truncate text-xs tabular-nums text-slate-600">{item.size}</span>
              </span>
            </button>
            {loading ? (
              <div className="h-11 animate-pulse rounded-lg bg-slate-100" />
            ) : item.product ? (
              <CoupangLink item={item} product={item.product} source="showroom_bar" roomSize={roomSize} className="px-3 text-sm" />
            ) : (
              <CopyButton
                text={item.keyword}
                label="치수 검색어 복사"
                done="검색어를 복사했어요"
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              />
            )}
          </li>
        ))}
      </ul>
      <p className="px-safe break-keep text-[11px] leading-snug text-slate-600 max-md:leading-tight [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">{SECURITY_NOTICE}</p>
    </section>
  );
}
