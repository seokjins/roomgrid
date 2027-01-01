import { useEffect, useRef, useState, type RefObject } from 'react';
import { ROOM_TEMPLATES, getTemplate, showroomStore, templateCount, templatePyeong, type TemplateId } from '../../data/templates';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useShowroomItems } from '../../hooks/useShowroomItems';
import { closeTopLayer } from '../../lib/backStack';
import { hasAnything, moveIn } from '../../lib/loadTemplate';
import { useUiStore } from '../../store/uiStore';
import { itemName } from '../../utils/affiliateMatcher';
import { AffiliateDisclosure } from '../AffiliateDisclosure';
import { Panel } from '../layout/Panel';
import { CoupangLink, CopyButton, Preview, SECURITY_NOTICE } from '../shopping/ProductParts';

/** 원룸을 바꾸거나 닫을 때 열려 있던 상품 창도 닫음 */
const leave = (id: TemplateId) => showroomStore(id).getState().select(null);

/** 상품 창이 열려 있으면 그것만, 아니면 쇼룸을 닫음 */
function stepBack() {
  const { showroom, closeShowroom } = useUiStore.getState();
  if (showroom && showroomStore(showroom).getState().selectedId) leave(showroom);
  else closeShowroom();
}

/**
 * 쇼룸이 열려 있는 동안: Esc 로 확인창 → 상품 창 → 쇼룸 순서로 닫기, 뒤쪽 에디터의 단축키와 포커스 차단, 닫으면 누른 버튼으로 포커스 복귀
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
      closeTopLayer();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      blocked.forEach((el) => (el.inert = false));
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [open, ref]);
}

/** 3D 위의 + 상품 태그 보기/숨기기. 숨기면 열려 있던 상품 창도 닫음 */
export function PinToggle({ id, className = '' }: { id: TemplateId; className?: string }) {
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

const sizeOf = (id: TemplateId) => {
  const { room } = getTemplate(id).layout;
  return `${room.width}×${room.depth}cm`;
};

export function ShowroomHeader({ id }: { id: TemplateId }) {
  const open = useUiStore((s) => s.openShowroom);
  const close = useUiStore((s) => s.closeShowroom);
  const tabs = useRef<HTMLDivElement>(null);

  // 휴대폰에서는 탭이 옆으로 넘치므로 고른 탭이 보이게 넘김
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (row && tab) row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
  }, [id]);

  return (
    <header className="slim pt-safe px-safe shrink-0 border-b border-slate-200 bg-white [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
      <div className="flex flex-wrap items-center gap-x-4 pt-1.5 lg:py-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold leading-tight text-slate-900">원룸 쇼룸</h2>
          <p className="truncate text-xs text-slate-600">{getTemplate(id).summary}</p>
        </div>
        <div
          ref={tabs}
          role="radiogroup"
          aria-label="둘러볼 원룸"
          className="no-scrollbar relative order-last my-1.5 flex w-full gap-0.5 overflow-x-auto overscroll-x-contain rounded-lg bg-slate-100 p-0.5 lg:order-none lg:my-0 lg:w-auto"
        >
          {ROOM_TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={t.id === id}
              data-showroom={t.id}
              onClick={() => {
                if (t.id === id) return;
                leave(id);
                open(t.id);
              }}
              className={`min-h-11 flex-1 shrink-0 whitespace-nowrap rounded-md px-3 py-1 text-center text-xs font-semibold leading-tight transition ${
                t.id === id ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.tab}
              <span className="mt-0.5 block text-[11px] font-medium tabular-nums opacity-80">
                {sizeOf(t.id)} · {templatePyeong(t)}
              </span>
            </button>
          ))}
        </div>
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

/** 3D 바로 아래: 지금 원룸의 평수·치수·가구 수와 [이 배치로 내 방 꾸미기]. 내 방에 놓은 것이 있을 때만 한 번 물어봄 */
export function ShowroomAction({ id }: { id: TemplateId }) {
  const [asking, setAsking] = useState(false);
  const template = getTemplate(id);
  const take = () => {
    setAsking(false);
    leave(id);
    moveIn(template);
  };
  return (
    <div className="px-safe flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white py-1.5 max-md:py-1 [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
      <p className="min-w-0 flex-1 break-keep text-xs font-semibold leading-snug tabular-nums text-slate-700 max-[389px]:text-[11px] max-[389px]:tracking-tight">
        <span className="whitespace-nowrap text-indigo-700">{templatePyeong(template)}</span> · <span className="whitespace-nowrap">{sizeOf(id)}</span> · <span className="whitespace-nowrap">가구 {templateCount(template)}개</span>
      </p>
      <button type="button" onClick={() => (hasAnything() ? setAsking(true) : take())} className="min-h-11 shrink-0 whitespace-nowrap rounded-lg bg-indigo-600 px-4 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 max-md:min-h-9 max-md:px-3.5 max-md:text-[13px]">
        이 배치로 내 방 꾸미기
      </button>
      {asking && (
        <Panel title={template.tab} onClose={() => setAsking(false)}>
          <p className="break-keep text-[15px] font-semibold text-slate-900">지금 내 방 배치가 이 원룸으로 바뀝니다. 불러올까요?</p>
          <p className="mt-1 break-keep text-xs leading-relaxed text-slate-600">불러온 뒤 되돌리기를 누르면 지금 방으로 바로 돌아와요.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setAsking(false)} className="min-h-11 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">
              취소
            </button>
            <button type="button" onClick={take} className="min-h-11 rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700">
              불러오기
            </button>
          </div>
        </Panel>
      )}
    </div>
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

  const notice = 'break-keep text-[11px] leading-snug text-slate-600 max-md:leading-tight';
  return (
    <section aria-label="이 방의 상품" className="shrink-0 border-t border-slate-200 bg-slate-50 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 max-md:pb-[max(0.25rem,env(safe-area-inset-bottom))] max-md:pt-1 [@media(max-height:500px)]:pt-1">
      <div className="px-safe [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
        <AffiliateDisclosure variant="compact" inline className="md:text-xs max-sm:text-[10.5px] max-sm:tracking-tight" />
      </div>
      <ul ref={list} aria-busy={loading} className="px-safe relative mt-2 flex gap-2 max-md:no-scrollbar max-md:mt-1 max-md:gap-1.5 max-md:pb-0.5 [@media(max-height:500px)]:mt-1 overflow-x-auto overscroll-x-contain pb-2.5 [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]">
        {items.map((item) => (
          <li
            key={item.key}
            data-selected={item.key === key}
            className={`flex w-60 shrink-0 flex-col gap-2 rounded-xl max-md:w-auto max-md:flex-row max-md:items-center max-md:gap-2.5 max-md:rounded-lg max-md:px-2 max-md:py-[3px] [@media(max-height:500px)]:w-auto [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-center border bg-white p-2 ${item.key === key ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-slate-200'}`}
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
              <span className="min-w-0 flex-1 max-md:grid max-md:grid-cols-[auto_auto] max-md:items-center max-md:justify-start max-md:gap-x-1.5 max-md:leading-tight">
                {item.product?.badge && <span className="inline-block rounded bg-indigo-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">{item.product.badge}</span>}
                <span className="block truncate text-sm font-bold text-slate-900 max-md:text-[13px] max-md:leading-tight">
                  {itemName(item)}
                  {item.count > 1 && <span className="ml-1 text-xs font-semibold text-indigo-700">×{item.count}</span>}
                </span>
                <span className="block truncate text-xs tabular-nums text-slate-600 max-md:col-span-2 max-md:text-[11px] max-md:leading-tight">{item.size}</span>
              </span>
            </button>
            {loading ? (
              <div className="h-11 animate-pulse rounded-lg bg-slate-100 max-md:h-9 max-md:w-24" />
            ) : item.product ? (
              <CoupangLink item={item} product={item.product} source="showroom_bar" roomSize={roomSize} className="px-3 text-sm max-md:!min-h-9 max-md:px-2.5 max-md:text-xs" />
            ) : (
              <CopyButton
                text={item.keyword}
                label="치수 검색어 복사"
                done="검색어를 복사했어요"
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 max-md:min-h-9 max-md:whitespace-nowrap max-md:px-2.5 max-md:text-xs"
              />
            )}
          </li>
        ))}
        {/* 휴대폰에서는 3D 를 넓히려고 목록 끝으로 */}
        <li className={`${notice} w-60 shrink-0 self-center md:hidden`}>{SECURITY_NOTICE}</li>
      </ul>
      <p className={`${notice} px-safe max-md:hidden [--safe-pad:0.75rem] sm:[--safe-pad:1.25rem]`}>{SECURITY_NOTICE}</p>
    </section>
  );
}
