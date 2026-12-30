import { useEffect, useState } from 'react';
import type { AffiliateProduct } from '../../data/affiliateCatalog';
import { trackAffiliateClick, type AffiliateSource } from '../../hooks/useAffiliateProducts';
import { copyText } from '../../lib/clipboard';
import { planFill } from '../../lib/colors';
import { requireOnline } from '../../lib/requireOnline';
import { useCloudStore } from '../../store/cloudStore';
import type { ShoppingItem } from '../../utils/affiliateMatcher';
import { FurnitureSymbol } from '../editor2d/plan/FurnitureSymbol';

/** [이 배치 가구 찾기]와 [스타일 쇼룸]이 함께 쓰는 상품 표시 */

export const SECURITY_NOTICE = '쿠팡 보안 화면이 표시되면 와이파이를 끄고 모바일 데이터로 접속하거나 링크를 복사해 새 탭에서 열어보세요.';

/** 2D 도면과 같은 심볼로 그린 미리보기 (상품 사진 대신 사용) */
export function Preview({ item }: { item: ShoppingItem }) {
  const f = item.furniture;
  const w = f?.w ?? 60;
  const d = f?.d ?? 80;
  const side = Math.max(w, d) * 1.12;
  return (
    <span className="grid h-16 w-16 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 dark:bg-[#dbe2ec]" aria-hidden="true">
      <svg viewBox={`${-side / 2} ${-side / 2} ${side} ${side}`} className="h-14 w-14">
        {f ? (
          <FurnitureSymbol type={f.type} w={w} d={d} h={f.h} plantStyle={f.plantStyle} fill={planFill({ type: f.type, color: item.color })} stroke="#334155" strokeWidth={side / 45} thin={side / 90} />
        ) : (
          <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="#f8fafc" stroke={item.color} strokeWidth={6} />
        )}
      </svg>
    </span>
  );
}

export function CopyButton({ text, label, done, className }: { text: string; label: string; done: string; className: string }) {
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

interface LinkProps {
  item: ShoppingItem;
  product: AffiliateProduct;
  source: AffiliateSource;
  roomSize: string;
  /** 3D 화면을 가리지 않게 낮은 버튼으로 (쇼룸 상품 창) */
  compact?: boolean;
  className?: string;
}

/** 쿠팡 링크. 이동은 브라우저 기본 동작에 맡기고, 클릭 기록은 기다리지 않고 따로 보냄 */
export function CoupangLink({ item, product, source, roomSize, compact, className = '' }: LinkProps) {
  const track = () => trackAffiliateClick({ product, furnitureType: item.type, source, roomSize });
  return (
    <a
      href={product.partner_url}
      target="_blank"
      rel="noopener noreferrer sponsored"
      referrerPolicy="no-referrer"
      onClick={(e) => {
        // 끊긴 채로 열면 브라우저의 오류 화면이 뜨므로 안내만
        if (requireOnline()) track();
        else e.preventDefault();
      }}
      // 가운데 버튼으로 새 탭에 여는 경우
      onAuxClick={(e) => e.button === 1 && track()}
      className={`flex ${compact ? 'min-h-9' : 'min-h-11'} items-center justify-center whitespace-nowrap rounded-lg bg-indigo-600 font-semibold text-white hover:bg-indigo-700 ${className}`}
    >
      쿠팡에서 보기 ↗
    </a>
  );
}

/** [쿠팡에서 보기] + [링크 복사] */
export function ProductActions({ className = '', ...link }: LinkProps) {
  return (
    <div className={`flex ${link.compact ? 'gap-1.5' : 'gap-2'} ${className}`}>
      <CoupangLink {...link} className={`min-w-0 flex-1 ${link.compact ? 'px-2 text-xs' : 'px-4 text-sm'}`} />
      <CopyButton
        text={link.product.partner_url}
        label="링크 복사"
        done="쿠팡 링크가 복사되었습니다"
        className={`shrink-0 whitespace-nowrap rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 ${link.compact ? 'min-h-9 min-w-[4.25rem] px-2 text-xs' : 'min-h-11 min-w-[5.25rem] px-3 text-sm'}`}
      />
    </div>
  );
}

/** 등록된 상품이 없을 때: 치수와 색이 들어간 검색어 복사 */
export function KeywordCopy({ item, className = '' }: { item: ShoppingItem; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 ${className}`}>
      <p className="min-w-0 flex-1 basis-40 select-all text-sm text-slate-800">{item.keyword}</p>
      <CopyButton
        text={item.keyword}
        label="내 치수 검색어 복사"
        done="검색어를 복사했어요"
        className="min-h-11 flex-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 sm:flex-none"
      />
    </div>
  );
}
