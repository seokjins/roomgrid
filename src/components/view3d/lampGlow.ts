import { useEffect, useMemo } from 'react';
import { Color, DoubleSide, MeshStandardMaterial } from 'three';
import { createTexture, lampShadeTexture, opalGlowTexture } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import { useDaylight, type Daylight } from './daylight';
import { ease } from './skin';

interface Glow {
  /** 갓: 팽팽한 천 · 이음매 없는 오팔 유리. 없으면 전구(확산판)만 */
  shade?: 'linen' | 'opal';
  /** 꺼졌을 때의 갓 색 */
  color?: string;
  /** 켰을 때의 빛 색 */
  light: string;
  /** 다 켰을 때 갓과 전구의 밝기 */
  power: { shade: number; bulb: number };
  /** 지금 켜진 정도 0~1. 0 이면 발광이 전혀 없어 평범한 천과 유리로 보임 */
  level: (d: Daylight) => number;
}

/** 빛이 갓을 지나며 짙어지는 정도. 전구 앞은 화면에서 희게 타오르고, 빛이 옅은 위아래에는 이 짙은 색이 남아 안에서 비치는 것으로 읽힘 */
const DEEP = { linen: 1.5, opal: 2.6 };
const deepen = ({ r, g, b }: Color, k: number) => new Color().setRGB(r ** k, g ** k, b ** k);

/**
 * 스탠드의 갓과 전구 재질. 켜고 끌 때 혼자 밝아지므로 공유 재질이 아니라 스탠드마다 한 벌씩 갖고, 사라질 때 함께 내린다.
 * 재질 구성(양면 + 발광맵)은 다른 재질과 같아 셰이더는 늘지 않는다. deps = level 이 읽는 값
 */
export function useLampGlow({ shade, color = '#ffffff', light, power, level }: Glow, deps: unknown[]) {
  const own = useMemo(() => {
    const map = createTexture(shade === 'opal' ? opalGlowTexture() : lampShadeTexture());
    return {
      map,
      shade: new MeshStandardMaterial({ color, emissiveMap: map, roughness: shade === 'opal' ? 0.28 : 0.95, side: DoubleSide, userData: { trace: 'shade' satisfies TraceTag } }),
      // 꺼진 전구와 확산판은 우윳빛 회색이라, 한낮에도 켜진 것과 또렷이 갈림
      bulb: new MeshStandardMaterial({ color: '#cbc8c0', roughness: 0.5, userData: { trace: 'bulb' satisfies TraceTag } }),
    };
  }, [shade, color]);
  useEffect(() => () => Object.values(own).forEach((o) => o.dispose()), [own]);
  useDaylight(
    (d) => {
      const on = level(d);
      const tone = new Color(light);
      own.bulb.emissive.copy(tone);
      own.bulb.emissiveIntensity = power.bulb * on;
      own.shade.emissive.copy(deepen(tone, DEEP[shade ?? 'linen']));
      own.shade.emissiveIntensity = power.shade * on;
      // 켜진 갓은 겉에서 되비치는 햇빛보다 안에서 새어 나오는 빛이 앞섬. 흰 불빛일수록 갓의 제 색을 더 남김
      own.shade.color.set(color).lerp(tone.multiplyScalar(0.36 + 0.4 * tone.b), ease(0, 0.66, on));
    },
    [own, shade, color, light, power.shade, power.bulb, ...deps],
  );
  return own;
}
