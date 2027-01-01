import { useEffect, useState } from 'react';
import { AFFILIATE_FALLBACK, completeProducts, type AffiliateProduct } from '../data/affiliateCatalog';
import { isOnline } from '../lib/network';
import { getSupabase, isSupabaseConfigured } from '../lib/supabase';

/** 어디에서 눌렀는지. 예전 기록에는 없어진 쇼룸의 'showroom_pin' · 'showroom_bar' 도 남아 있음 */
export type AffiliateSource = 'shopping_list';

const COLUMNS = 'id, category_key, furniture_types, title, badge, description, partner_url, priority, variant_key, variant_label, target_width_cm, target_depth_cm, target_height_cm';
/** 이 시간 안에 다시 열면 새로 조회하지 않음 */
const FRESH_MS = 10 * 60_000;
/** 이보다 오래 걸리면 로컬 상품으로 먼저 보여 줌 */
const TIMEOUT_MS = 5000;

let cache: { at: number; products: readonly AffiliateProduct[] } | null = null;
let pending: Promise<readonly AffiliateProduct[]> | null = null;

const freshCache = () => (cache && Date.now() - cache.at < FRESH_MS ? cache.products : null);

/** 판매 중인 상품 조회. 실패·시간 초과면 로컬 상품으로 대체하고, 다음에 열 때 다시 시도 */
function fetchProducts(): Promise<readonly AffiliateProduct[]> {
  pending ??= (async () => {
    try {
      if (!isSupabaseConfigured) return AFFILIATE_FALLBACK;
      if (!isOnline()) return cache?.products ?? AFFILIATE_FALLBACK;
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .from('affiliate_products')
        .select(COLUMNS)
        .eq('is_active', true)
        .order('priority')
        .order('created_at')
        .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
        .returns<AffiliateProduct[]>();
      if (error) throw error;
      const products = completeProducts(data);
      cache = { at: Date.now(), products };
      return products;
    } catch {
      return cache?.products ?? AFFILIATE_FALLBACK;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** 쿠팡 파트너스 상품 목록 (불러오는 동안 null) */
export function useAffiliateProducts(): readonly AffiliateProduct[] | null {
  const [products, setProducts] = useState(freshCache);
  useEffect(() => {
    if (products) return;
    let alive = true;
    void fetchProducts().then((list) => alive && setProducts(list));
    return () => {
      alive = false;
    };
  }, [products]);
  return products;
}

/** 클릭 기록. 기다리지 않고 보내며, 실패해도 링크 열기에는 영향이 없음 */
export function trackAffiliateClick(click: { product: AffiliateProduct; furnitureType: string; source: AffiliateSource; roomSize: string }): void {
  if (!isSupabaseConfigured || !isOnline()) return;
  getSupabase()
    .then((supabase) =>
      supabase.from('affiliate_clicks').insert({
        product_id: click.product.id,
        category_key: click.product.category_key,
        furniture_type: click.furnitureType,
        source: click.source,
        room_size: click.roomSize,
      }),
    )
    .catch(() => {});
}
