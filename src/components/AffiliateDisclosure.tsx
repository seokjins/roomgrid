/** 공정거래위원회 추천·보증 심사지침에 따른 대가성 고지. 문구를 바꾸거나 접어 숨기지 않는다. */
export const AFFILIATE_DISCLOSURE = '이 영역은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';

const STYLES = {
  banner: 'rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] font-medium leading-snug text-amber-950',
  compact: 'text-xs leading-snug text-slate-600',
} as const;

/** 쿠팡 링크가 보이는 영역마다 함께 두는 고지 문구 */
export function AffiliateDisclosure({ variant, className = '' }: { variant: keyof typeof STYLES; className?: string }) {
  return (
    <p role="note" className={`break-keep ${STYLES[variant]} ${className}`}>
      {AFFILIATE_DISCLOSURE}
    </p>
  );
}
