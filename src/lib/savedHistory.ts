import type { LayoutSummary } from './layoutApi';
import { toOptionName } from './snapshot';

/** 이 브라우저에서 저장·열람한 레이아웃 목록 (로그인이 없으므로 '내 저장 목록'은 로컬에 보관) */
const KEY = 'roomgrid:saved-layouts';
const MAX = 20;

export function readHistory(): LayoutSummary[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((h): h is LayoutSummary => !!h && typeof h.id === 'string' && typeof h.title === 'string')
      .map((h) => ({ ...h, option_name: toOptionName(h.option_name) }));
  } catch {
    return [];
  }
}

export function pushHistory(item: LayoutSummary): LayoutSummary[] {
  const next = [item, ...readHistory().filter((h) => h.id !== item.id)].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 저장 공간이 없거나 차단된 경우 목록만 메모리에 유지
  }
  return next;
}
