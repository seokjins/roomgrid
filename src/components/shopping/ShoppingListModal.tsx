import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AffiliateProduct } from '../../data/affiliateCatalog';
import { trackAffiliateClick, useAffiliateProducts } from '../../hooks/useAffiliateProducts';
import { copyText } from '../../lib/clipboard';
import { planFill } from '../../lib/colors';
import { useCloudStore } from '../../store/cloudStore';
import { useLayoutStore } from '../../store/layoutStore';
import { buildShoppingList, sizeTableText, type ShoppingItem } from '../../utils/affiliateMatcher';
import { AffiliateDisclosure } from '../AffiliateDisclosure';
import { FurnitureSymbol } from '../editor2d/plan/FurnitureSymbol';

/** 2D 도면과 같은 심볼로 그린 미리보기 (상품 사진 대신 사용) */
function Preview({ item }: { item: ShoppingItem }) {
  const f = item.furniture;
  const w = f?.w ?? 60;
  const d = f?.d ?? 80;
  const side = Math.max(w, d) * 1.12;
  return (
    <span className="grid h-16 w-16 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50" aria-hidden="true">
      <svg viewBox={`${-side / 2} ${-side / 2} ${side} ${side}`} className="h-14 w-14">
        {f ? (
          <FurnitureSymbol type={f.type} w={w} d={d} plantStyle={f.plantStyle} fill={planFill({ type: f.type, color: item.color })} stroke="#334155" strokeWidth={side / 45} thin={side / 90} />
        ) : (
          <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="#f8fafc" stroke={item.color} strokeWidth={6} />
        )}
      </svg>
    </span>
  );
}

function CopyButton({ text, label, done, className }: { text: string; label: string; done: string; className: string }) {
  const [copied, setCopied] = useState(false);
  const showToast = useCloudStore((s) => s.showToast);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    try {
      await copyText(text);
      setCopied(true);
      showToast('success', done);
    } catch {
      showToast('error', '복사에 실패했어요. 브라우저의 클립보드 권한을 확인해 주세요');
    }
  };

  return (
    <button type="button" onClick={() => void copy()} className={className}>
      {copied ? '✓ 복사됨' : label}
    </button>
  );
}

function ProductLink({ item, product, roomSize }: { item: ShoppingItem; product: AffiliateProduct; roomSize: string }) {
  const track = () => trackAffiliateClick({ product, furnitureType: item.type, source: 'shopping_list', roomSize });
  return (
    <div className="mt-3 rounded-lg bg-slate-50 p-3">
      {product.badge && <span className="inline-block rounded bg-indigo-600 px-1.5 py-0.5 text-[11px] font-bold text-white">{product.badge}</span>}
      <p className="mt-1 text-sm font-semibold text-slate-900">{product.title}</p>
      {product.description && <p className="mt-0.5 break-keep text-xs leading-relaxed text-slate-600">{product.description}</p>}
      <div className="mt-2.5 flex gap-2">
        {/* 이동은 브라우저 기본 동작에 맡기고, 클릭 기록은 기다리지 않고 따로 보냄 */}
        <a
          href={product.partner_url}
          target="_blank"
          rel="noopener noreferrer sponsored"
          referrerPolicy="no-referrer"
          onClick={track}
          // 가운데 버튼으로 새 탭에 여는 경우
          onAuxClick={(e) => e.button === 1 && track()}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          쿠팡에서 보기 ↗
        </a>
        <CopyButton
          text={product.partner_url}
          label="링크 복사"
          done="쿠팡 링크가 복사되었습니다"
          className="min-h-11 min-w-[5.25rem] shrink-0 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
        />
      </div>
    </div>
  );
}

function ItemCard({ item, roomSize, loading }: { item: ShoppingItem; roomSize: string; loading: boolean }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3" data-shopping-item={item.type}>
      <div className="flex items-center gap-3">
        <Preview item={item} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-slate-900">
            {item.label}
            {item.count > 1 && <span className="ml-1.5 text-sm font-semibold text-indigo-700">{item.count}개</span>}
          </p>
          <p className="mt-0.5 text-sm tabular-nums text-slate-700">{item.size}</p>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600">
            <span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ backgroundColor: item.color }} />
            {item.colorName}
          </p>
        </div>
      </div>
      {loading ? (
        <div className="mt-3 h-11 animate-pulse rounded-lg bg-slate-100" />
      ) : item.product ? (
        <ProductLink item={item} product={item.product} roomSize={roomSize} />
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3">
          <p className="min-w-0 flex-1 basis-40 select-all text-sm text-slate-800">{item.keyword}</p>
          <CopyButton
            text={item.keyword}
            label="내 치수 검색어 복사"
            done="검색어를 복사했어요"
            className="min-h-11 flex-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 sm:flex-none"
          />
        </div>
      )}
    </li>
  );
}

/** [이 배치 가구 찾기]: PC 는 우측 드로어, 휴대폰은 바텀시트. 버튼을 눌렀을 때만 열린다 */
export function ShoppingListModal({ onClose }: { onClose: () => void }) {
  const room = useLayoutStore((s) => s.room);
  const furniture = useLayoutStore((s) => s.furniture);
  const wallFrames = useLayoutStore((s) => s.wallFrames);
  const products = useAffiliateProducts();
  const items = useMemo(() => buildShoppingList(furniture, wallFrames, products ?? []), [furniture, wallFrames, products]);
  const total = furniture.length + wallFrames.length;

  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // 열려 있는 동안: Esc 로 닫기, 뒤쪽 에디터 단축키(R·Delete 등) 차단, 배경 스크롤 잠금, 닫으면 누른 버튼으로 포커스 복귀
  useEffect(() => {
    const opener = document.activeElement;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return;
      e.stopPropagation();
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-slate-900/50 sm:items-stretch" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shopping-title"
        tabIndex={-1}
        className="flex max-h-[88dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl outline-none sm:max-h-none sm:max-w-md sm:rounded-none"
      >
        <header className="shrink-0 border-b border-slate-200 px-4 pb-3 pt-4 sm:pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h2 id="shopping-title" className="text-lg font-bold text-slate-900">
                내 방 배치 맞춤 가구 찾기
              </h2>
              <p className="mt-0.5 text-sm tabular-nums text-slate-600">
                {room.width}×{room.depth}cm · 배치 가구 {total}개
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="닫기" className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-xl text-slate-500 hover:bg-slate-100">
              ✕
            </button>
          </div>
          <AffiliateDisclosure variant="banner" className="mt-3" />
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {items.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-600">방에 가구를 놓으면 치수에 맞춰 여기에 정리해 드려요.</p>
          ) : (
            <ul className="flex flex-col gap-3" aria-busy={!products}>
              {items.map((item) => (
                <ItemCard key={item.key} item={item} roomSize={`${room.width}x${room.depth}`} loading={!products} />
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <footer className="shrink-0 border-t border-slate-200 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
            {items.some((i) => i.product) && (
              <p className="mb-2.5 break-keep text-xs leading-relaxed text-slate-600">
                쿠팡 보안 화면이 표시되면 와이파이를 끄고 모바일 데이터로 접속하거나 링크를 복사해 새 탭에서 열어보세요.
              </p>
            )}
            <CopyButton
              text={sizeTableText(items)}
              label="내 방 가구 치수표 전체 복사"
              done="가구 치수표를 복사했어요"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            />
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
