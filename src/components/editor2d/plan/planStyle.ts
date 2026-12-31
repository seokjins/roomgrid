/** 2D 도면 공통 색 (선 굵기는 용도별로 cm 또는 화면 px × unit) */
export const INK = '#1e293b';
export const LINE = '#475569';
export const THIN = '#7c8aa0';
export const ACCENT = '#4f46e5';
export const DANGER = '#ef4444';
export const GUIDE = '#06b6d4';
export const CLEAR = '#2563eb';

export const PLAN_ID = {
  gridMinor: 'plan-grid-minor',
  gridMajor: 'plan-grid-major',
  wallHatch: 'plan-wall-hatch',
  dangerHatch: 'plan-danger-hatch',
  roomClip: 'plan-room-clip',
  sunShade: 'plan-sun-shade',
  verandaTile: 'plan-veranda-tile',
  verandaClip: 'plan-veranda-clip',
  entrywayTile: 'plan-entryway-tile',
  bathTile: 'plan-bath-tile',
  bathClip: 'plan-bath-clip',
} as const;

/** 글자 폭 추정 (em): 한글 1, 숫자·기호 약 0.6 */
export function textEm(text: string): number {
  let em = 0;
  for (const ch of text) em += /[ㄱ-힣]/.test(ch) ? 0.96 : ch === ' ' ? 0.3 : ch === '…' ? 0.8 : ch === '×' ? 0.62 : 0.58;
  return em;
}
