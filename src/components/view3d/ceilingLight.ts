import { getLight } from '../../data/interiorCatalog';
import { COVE_COLOR } from '../../lib/ceiling';
import { useLayoutStore } from '../../store/layoutStore';

/** 천장 조명의 종류와 색, 커튼박스 간접조명(어떤 색온도를 골라도 웜화이트). 켜진 정도는 시간에 따라 매 프레임 바뀌므로 useDaylight 의 level 로 받음 */
export function useCeilingLight() {
  const type = useLayoutStore((s) => s.interior.ceilingLight);
  const color = useLayoutStore((s) => getLight(s.interior.lightId).color);
  const coveOn = useLayoutStore((s) => s.interior.coveOn);
  return { type, color, cove: COVE_COLOR, coveOn };
}
