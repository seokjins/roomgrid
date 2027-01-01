import { Color, SRGBColorSpace } from 'three';
import { useMemo } from 'react';
import { toneColor } from '../../lib/colors';
import type { PlantStyle } from '../../types/layout';
import { flow, spun, type Groove } from './casing';
import { bladesOf, grow, stalksOf } from './foliage';
import { pebbles, soilGeometry } from './leaf';
import { Leg, Part, Stretcher } from './legs';
import { ceramicMat, leafMat, paintMat, woodMat } from './materials';
import { Ball } from './pieces';
import { ease } from './skin';
import { shaded } from './sweep';

/**
 * 크기를 조절하는 화분. 전체를 늘이지 않고 포트·받침·줄기 길이·잎 크기와 개수를 지름과 높이에서 다시 계산한다.
 * 포트 색만 바뀌고 잎은 늘 초록 톤을 유지한다.
 */

/** 그늘 쪽 잎 · 햇빛 쪽 잎 · 새로 난 잎 */
const GREENS: Record<PlantStyle, readonly string[]> = {
  mini: ['#4f8446', '#639a54', '#86b268'],
  medium: ['#35693a', '#437c44', '#5f9a50'],
  large: ['#447a3d', '#56904b', '#6da657'],
};
const STEM: Record<PlantStyle, string> = { mini: '#8fb070', medium: '#7ba062', large: '#8cac66' };

/** 잎이 지름 밖으로 나가도 되는 길이 (m). 벽 두께보다 짧아 벽에 붙여 놓아도 벽 너머로 삐져나오지 않음 */
const SPILL: Record<PlantStyle, number> = { mini: 0.032, medium: 0.068, large: 0.085 };

/** 흙 빛깔의 토분이면 유약 없이 보송하게, 그 밖의 색은 유약을 입힌 도자기 */
function clayMat(color: string) {
  const { h, s, l } = new Color(color).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  return h < 30 / 360 && s > 0.24 && l > 0.28 && l < 0.68 ? paintMat(color, 0.82) : ceramicMat(color);
}

/** 화분 크기: 지름에서 포트 반지름을, 높이와 반지름에서 포트 높이를 정해 어느 크기에서도 비율이 찌그러지지 않음 */
function potSize(style: PlantStyle, r: number, h: number) {
  const radius = r * (style === 'mini' ? 0.62 : style === 'medium' ? 0.56 : 0.5);
  const [share, slim] = style === 'mini' ? [0.42, 1.7] : style === 'medium' ? [0.32, 2] : [0.25, 1.9];
  const height = Math.min(h * share, radius * slim);
  // 대형은 우드 스탠드 위에 올림
  const stand = style === 'large' ? Math.min(0.16, h * 0.09) : 0;
  return { radius, height, stand, base: stand || 0.007 };
}

/** 포트의 단면: 바닥에서 바깥을 돌아 도톰한 입구를 넘어 흙까지. deep = 입구에서 흙까지의 깊이 */
function potLine(style: PlantStyle, r: number, h: number, deep: number): Groove[] {
  const lip = Math.max(0.004, r * 0.075);
  // 입구 안쪽은 흙에 가까울수록 그늘
  const mouth: Groove[] = [[r - 0.0008, h - 0.0028], [r - 0.0034, h - 0.0003], [r - lip + 0.0026, h - 0.0003], [r - lip, h - 0.0034, 0.12], [r - lip - 0.001, h - deep, 0.62], [r - lip - 0.002, h - deep - 0.006, 0.7]];
  if (style === 'mini') {
    // 토분: 곧게 벌어지는 몸통 위에 한 단 나온 띠
    return [[0, 0, 0.7], [r * 0.64, 0, 0.6], [r * 0.685, 0.0028, 0.2], [r * 0.7, 0.008], [r * 0.855, h * 0.71], [r * 0.862, h * 0.738, 0.3], [r * 0.962, h * 0.744, 0.34], [r * 0.985, h * 0.76], [r, h * 0.9], ...mouth];
  }
  const side = style === 'medium' ? [[0.6, 0], [0.74, 0.045], [0.865, 0.25], [0.945, 0.55], [0.985, 0.82], [0.997, 0.95]] : [[0.84, 0], [0.925, 0.02], [0.965, 0.075], [0.98, 0.4], [0.99, 0.72], [0.998, 0.95]];
  const body = flow(side.map(([x, y]) => [x * r, y * h]), style === 'medium' ? 10 : 8);
  return [[0, 0, 0.7], [body[0][0] - 0.004, 0, 0.6], ...body.map(([x, y], i): Groove => [x, y, i ? 0 : 0.3]), ...mouth];
}

export function PottedPlant({ w, h, pot, plantStyle }: { w: number; h: number; pot: string; plantStyle: PlantStyle }) {
  const r = w / 2;
  const { radius: R, height: H, stand, base } = potSize(plantStyle, r, h);
  const deep = Math.min(0.022, H * 0.12);
  const soil = base + H - deep;
  const lip = Math.max(0.004, R * 0.075);
  const key = `${plantStyle}|${w}|${h}`;
  const plant = useMemo(() => grow(plantStyle, r, h - soil, R, r + SPILL[plantStyle]), [plantStyle, r, h, soil, R]);
  const clay = clayMat(pot);
  const wood = woodMat('#a9794c', true);
  const leg = (R + 0.014) * Math.SQRT1_2;

  return (
    <>
      {stand > 0 ? (
        <>
          {/* 우드 스탠드: 포트 옆으로 올라온 네 다리 + 포트를 받치는 십자 가로대 */}
          {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <Leg key={`${sx}${sz}`} h={stand + H * 0.4} r={0.0132} foot={0.009} out={[sx * 0.008, sz * 0.008]} x={sx * leg} z={sz * leg} cap={0.02} dusk={0.02} dark={0.12} material={wood} />))}
          {[-1, 1].map((s) => (
            <Stretcher key={s} from={[-leg, stand - 0.0105, -s * leg]} to={[leg, stand - 0.0105, s * leg]} r={0.0105} material={wood} />
          ))}
        </>
      ) : (
        // 물받침
        <Part id={`saucer|${R}`} make={() => spun([[0, 0, 0.7], [R * 0.83, 0, 0.6], [R * 0.86, 0.0022, 0.1], [R * 0.985, 0.0125], [R * 0.99, 0.0146], [R * 0.968, 0.0152], [R * 0.95, 0.0128, 0.16], [R * 0.82, 0.0062, 0.45], [0, 0.0062, 0.6]], 24)} material={clayMat(toneColor(pot, -0.12))} />
      )}
      <Part id={`pot|${plantStyle}|${R}|${H}`} make={() => spun(potLine(plantStyle, R, H, deep), 24)} position={[0, base, 0]} material={clay} />
      {/* 울퉁불퉁한 흙(가장자리는 포트의 그늘) + 드문드문 놓인 마사토 */}
      <Part id={`soil|${R}|${lip}`} make={() => shaded(soilGeometry(R - lip), (x, _, z) => 0.5 * ease(R * 0.55, R - lip, Math.hypot(x, z)))} position={[0, soil - 0.002, 0]} material={paintMat('#3b2b20', 1)} />
      {pebbles(R - lip, 9).map(([x, z, k], i) => (
        <Ball key={i} r={k} seg={6} position={[x, soil + k * 0.35, z]} material={paintMat('#b0a28c', 0.9)} castShadow={false} />
      ))}
      <group position={[0, soil, 0]}>
        <Part id={`stalks|${key}`} make={() => stalksOf(plant)} material={leafMat(STEM[plantStyle])} />
        {GREENS[plantStyle].map((c, tone) => (
          <Part key={c} id={`leaves|${key}|${tone}`} make={() => bladesOf(plant, tone)} material={leafMat(c)} />
        ))}
      </group>
    </>
  );
}
