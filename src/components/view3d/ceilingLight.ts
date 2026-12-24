import { useMemo } from 'react';
import { getLight } from '../../data/interiorCatalog';
import { mixColor } from '../../lib/colors';
import { useLayoutStore } from '../../store/layoutStore';

/** 간접등은 어떤 색온도를 골라도 조금 더 따뜻하게 (커튼박스 LED 바) */
const COVE_WARM = '#ffbe7d';

/** 천장 조명의 종류와 색. 켜진 정도는 시간에 따라 매 프레임 바뀌므로 useDaylight 의 level 로 받음 */
export function useCeilingLight() {
  const type = useLayoutStore((s) => s.interior.ceilingLight);
  const color = useLayoutStore((s) => getLight(s.interior.lightId).color);
  const cove = useMemo(() => mixColor(color, COVE_WARM, 0.6), [color]);
  return { type, color, cove };
}
