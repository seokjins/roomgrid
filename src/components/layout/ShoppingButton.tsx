import { useState } from 'react';
import { countItems } from '../../data/furnitureCatalog';
import { useLayoutStore } from '../../store/layoutStore';
import { GHOST } from './ghost';
import { lazyPanel } from './lazyPanel';

const ShoppingListModal = lazyPanel(() => import('../shopping/ShoppingListModal').then((m) => m.ShoppingListModal));

function BagIcon({ phone }: { phone: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className={`${phone ? 'h-5 w-5' : 'h-4 w-4'} shrink-0`} fill="none" stroke="currentColor" strokeWidth={phone ? 1.3 : 1.5} strokeLinejoin="round" aria-hidden="true">
      <path d="M2.8 5.5h10.4l.8 8.5H2l.8-8.5Z" />
      <path d="M5.5 7.5v-3a2.5 2.5 0 0 1 5 0v3" strokeLinecap="round" />
    </svg>
  );
}

/** 상단 [이 배치 가구 찾기]: 배치한 가구의 치수·색으로 쇼핑 리스트를 엶 */
export function ShoppingButton({ phone }: { phone: boolean }) {
  const count = useLayoutStore((s) => countItems(s.furniture, s.wallFrames));
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`이 배치 가구 찾기, 배치 가구 ${count}개`}
        title="배치한 가구의 치수와 색으로 비슷한 가구 찾기"
        className={
          phone
            ? GHOST
            : 'touch-target relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-100 sm:px-3'
        }
      >
        <BagIcon phone={phone} />
        {!phone && <span className="hidden xl:inline">이 배치 가구 찾기</span>}
        <span
          className={`min-w-[18px] rounded-full bg-indigo-600 px-1 text-center text-[11px] font-bold leading-[18px] tabular-nums text-white ${
            phone ? 'absolute right-0 top-0.5 !min-w-4 !text-[10px] !leading-4' : 'max-xl:absolute max-xl:-right-1.5 max-xl:-top-1.5'
          }`}
        >
          {count}
        </span>
      </button>
      {open && <ShoppingListModal onClose={() => setOpen(false)} />}
    </>
  );
}
