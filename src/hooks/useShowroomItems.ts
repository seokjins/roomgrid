import { useMemo } from 'react';
import { useLayoutStore } from '../store/layoutStore';
import { buildShoppingList, type ShoppingItem } from '../utils/affiliateMatcher';
import { useAffiliateProducts } from './useAffiliateProducts';

/** 쇼룸에 놓인 상품. anchor = 핀을 꽂을 가구·액자 id (같은 가구가 여럿이면 첫 번째) */
export interface ShowroomItem extends ShoppingItem {
  anchor: string;
}

/** 지금 쇼룸의 상품 목록과 고른 상품. LayoutScope 안에서만 사용 */
export function useShowroomItems() {
  const room = useLayoutStore((s) => s.room);
  const furniture = useLayoutStore((s) => s.furniture);
  const wallFrames = useLayoutStore((s) => s.wallFrames);
  const selectedId = useLayoutStore((s) => s.selectedId);
  const select = useLayoutStore((s) => s.select);
  const products = useAffiliateProducts();

  const items = useMemo<ShowroomItem[]>(
    () => buildShoppingList(furniture, wallFrames, products ?? []).map((item) => ({ ...item, anchor: item.furniture?.id ?? wallFrames[0].id })),
    [furniture, wallFrames, products],
  );
  const type = furniture.find((f) => f.id === selectedId)?.type ?? (wallFrames.some((f) => f.id === selectedId) ? 'wallFrame' : null);
  const selected = items.find((i) => i.type === type) ?? null;

  return { items, selected, select, loading: !products, roomSize: `${room.width}x${room.depth}` };
}
