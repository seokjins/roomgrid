import { Color, SRGBColorSpace } from 'three';
import { lightness, mixColor } from '../../lib/colors';

/**
 * 가구의 주 색에 어울리는 보조 색. 사용자가 색을 바꾸면 파이핑·포인트 쿠션·블랭킷이 같은 계열로 따라간다.
 * 밝은 색에는 한 톤 짙게, 짙은 색에는 한 톤 밝게 잡아 어느 색을 골라도 겹친 천이 서로 구분된다.
 * 검정을 섞으면 색이 탁해지므로 색상과 색의 진하기는 두고 명도만 내린다.
 */
export function partner(color: string, amount: number): string {
  if (lightness(color) < 0.34) return mixColor(color, '#ffffff', amount);
  const { h, s, l } = new Color(color).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  const [vivid, dark] = [s * (1 - Math.abs(2 * l - 1)), l * (1 - amount)];
  return `#${new Color().setHSL(h, Math.min(1, vivid / (1 - Math.abs(2 * dark - 1))), dark, SRGBColorSpace).getHexString()}`;
}

/** 주 색보다 밝은 짝 (쿠션 한 벌의 밝은 쪽) */
export const pale = (color: string, amount: number) => mixColor(color, '#f6f1e8', amount);
