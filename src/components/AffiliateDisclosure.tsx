/** 공정거래위원회 추천·보증 심사지침에 따른 대가성 고지. 문구를 바꾸거나 접어 숨기지 않는다. */
export const AFFILIATE_DISCLOSURE = '이 영역은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';

/** 추천 상품이 3D 모델과 똑같지 않다는 안내. compact 는 좁은 자리에 쓰는 짧은 문구 */
const PRODUCT_NOTICE = {
  banner: '배치한 가구 크기(규격)에 맞춘 추천 상품으로, 3D 모델과 실제 디자인·색상은 다를 수 있습니다. 구매 전 상세 치수를 확인해 주세요.',
  compact: '규격 기준 추천 상품이며, 실제 디자인·색상은 3D와 다를 수 있습니다.',
} as const;

function InfoIcon() {
  return (
    <svg viewBox="0 0 16 16" className="mt-[0.2em] h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
      <circle cx="8" cy="8" r="6.4" />
      <path d="M8 7.4v3.6M8 4.9v.1" />
    </svg>
  );
}

interface Props {
  variant: 'banner' | 'compact';
  /** compact 두 문구를 구분점으로 이어 쓰기 (가로로 긴 상품 바). 첫 문구가 한 줄에 딱 맞는 휴대폰 폭에서는 위아래로 나눔 */
  inline?: boolean;
  className?: string;
}

/** 쿠팡 링크가 보이는 영역마다 한 번씩 두는 안내: 실물 디자인·치수 안내 + 대가성 고지 (고지를 더 진하게) */
export function AffiliateDisclosure({ variant, inline = false, className = '' }: Props) {
  if (variant === 'banner') {
    return (
      <div role="note" className={`break-keep rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-950 sm:px-3 sm:py-2 sm:text-xs ${className}`}>
        <p className="flex gap-1.5">
          <InfoIcon />
          <span>{PRODUCT_NOTICE.banner}</span>
        </p>
        <p className="mt-1 border-t border-amber-300 pt-1 font-semibold">{AFFILIATE_DISCLOSURE}</p>
      </div>
    );
  }
  return (
    <p role="note" className={`break-keep text-[11px] leading-tight text-slate-600 ${className}`}>
      <span className={inline ? '' : 'block'}>{PRODUCT_NOTICE.compact}</span>
      {inline && <span className="min-[380px]:max-sm:hidden"> · </span>}
      <span className={`font-semibold text-slate-800 ${inline ? 'min-[380px]:max-sm:block' : 'mt-0.5 block'}`}>{AFFILIATE_DISCLOSURE}</span>
    </p>
  );
}
