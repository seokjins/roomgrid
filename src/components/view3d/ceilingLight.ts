import { useMemo } from 'react';
import { getLight } from '../../data/interiorCatalog';
import { ceilingLevel } from '../../lib/ceiling';
import { mixColor } from '../../lib/colors';
import { useLayoutStore } from '../../store/layoutStore';

/** 간접등은 어떤 색온도를 골라도 조금 더 따뜻하게 (커튼박스 LED 바) */
const COVE_WARM = '#ffbe7d';

/** 지금 천장 조명이 켜진 정도·종류·색 (시간 슬라이더를 끌 때 불필요하게 다시 그리지 않도록 2% 단위) */
export function useCeilingLight() {
  const level = useLayoutStore((s) => Math.round(ceilingLevel(s.interior.lightPower, s.hour) * 50) / 50);
  const type = useLayoutStore((s) => s.interior.ceilingLight);
  const color = useLayoutStore((s) => getLight(s.interior.lightId).color);
  const cove = useMemo(() => mixColor(color, COVE_WARM, 0.6), [color]);
  return { level, type, color, cove };
}
