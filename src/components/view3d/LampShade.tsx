import { LatheGeometry, Vector2, type BufferGeometry, type Material } from 'three';
import { flow } from './casing';
import { useSharedGeometry } from './geometryPool';
import type { V3 } from './parts';
import { WIDE } from './pieces';
import { smooth } from './skin';
import type { Pt } from './sweep';

/**
 * 스탠드 갓의 단면 (원점 = 갓 높이의 가운데, 아래에서 위로). 둘 다 안팎이 한 장인 얇은 면이라 안쪽의 빛이 그대로 비쳐 나온다.
 */

/** 천을 팽팽하게 씌운 원통 갓: 아래위 단을 접어 박은 두께만 살짝 나옴 */
export const drumShade = (top: number, bottom: number, height: number): Pt[] =>
  (
    [
      [0, -0.0022],
      [0, 0.0016],
      [0.036, 0.0016],
      [0.042, 0],
      [0.5, 0.0012],
      [0.958, 0],
      [0.964, 0.0016],
      [1, 0.0016],
      [1, -0.0022],
    ] as const
  ).map(([t, out]) => [bottom + (top - bottom) * t + out - 0.0018, (t - 0.5) * height]);

/** 입으로 분 듯 이음매 없이 둥근 오팔 유리 갓: 아래 입술은 안으로 말리고 꼭대기는 꼭지쇠 자리만 남음 */
export const opalShade = (r: number, height: number): Pt[] => [
  [r * 0.9, height * -0.465],
  [r * 0.925, height * -0.494],
  ...flow([[0.955, -0.5], [0.99, -0.45], [1, -0.3], [0.965, -0.04], [0.85, 0.21], [0.64, 0.39], [0.36, 0.478], [0.07, 0.5]], 14).map(([x, y]): Pt => [r * x, height * y]),
];

/** 단면을 돌려 깎음. 무늬 좌표의 세로는 높이(0~1)라 전구 높이가 가장 밝은 빛 그림과 맞음 */
function turned(line: readonly Pt[], seg: number): BufferGeometry {
  const g = new LatheGeometry(line.map(([r, y]) => new Vector2(r, y)), seg);
  const { uv, position: p } = g.attributes;
  const ys = line.map(([, y]) => y);
  const [low, high] = [Math.min(...ys), Math.max(...ys)];
  for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - low) / (high - low));
  return smooth(g, 0.6, true);
}

/** 스탠드 갓. 재질은 켜고 끌 때 혼자 밝아져야 해서 스탠드마다 따로 받음 */
export function LampShade({ line, seg = WIDE, position, material }: { line: readonly Pt[]; seg?: number; position: V3; material: Material }) {
  const geometry = useSharedGeometry(`shade|${line.flat().join()}|${seg}`, () => turned(line, seg));
  return <mesh geometry={geometry} position={position} material={material} castShadow />;
}
