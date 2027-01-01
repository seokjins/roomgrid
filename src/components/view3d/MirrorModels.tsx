import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { mirrorLeans } from '../../lib/furnitureSize';
import { boards } from './cabinetry';
import type { PieceProps } from './CatalogModels';
import { Leg, Part, Stretcher, capMat } from './legs';
import { mirrorMat, paintMat, plasticMat, slimMat } from './materials';
import type { V3 } from './parts';
import { Cyl, roundedRect } from './pieces';
import { Skin } from './skin';
import { loft } from './sweep';

/** 전신거울 2종: 뒤 받침 다리로 서는 것과 벽에 기대는 것. 두께(d)가 둘을 가름 (mirrorLeans) */

/** 테 안으로 들어간 거울면의 깊이 · 거울 둘레를 비스듬히 깎은 폭 (m) */
const SINK = 0.0045;
const CUT = 0.012;

/** 가는 테를 두른 거울 한 짝. 원점 = 아랫변의 가운데, 앞 = +z. bar · t = 테의 폭과 두께 */
function FramedMirror({ w, h, bar, t, color }: { w: number; h: number; bar: number; t: number; color: string }) {
  const key = `${w}|${h}|${bar}|${t}`;
  const front = t / 2;
  const line = (inset: number) => roundedRect(w - inset * 2, h - inset * 2, Math.max(0.0015, 0.01 - inset), 3).map(([x, y]): [number, number] => [x, y + h / 2]);
  return (
    <>
      <Part
        id={`mirrorframe|${key}`}
        make={() => {
          const ring = (inset: number, z: number) => line(inset).map(([x, y]): V3 => [x, y, z]);
          return loft(
            [ring(0.0015, -front), ring(0, 0.0015 - front), ring(0, front - 0.004), ring(0.0012, front - 0.0012), ring(0.004, front), ring(bar - 0.0035, front), ring(bar - 0.001, front - 0.001), ring(bar, front - 0.003), ring(bar, front - SINK - 0.001)],
            { open: 'both', crease: 0.8, round: false, shade: ([, , z]) => (z > 0 && z < front - SINK + 0.001 ? 0.6 : 0) },
          );
        }}
        material={slimMat(color)}
      />
      {/* 뒤판 + 가로 보강목 */}
      <Part
        id={`mirrorback|${key}`}
        make={() => boards([{ x: [0.0015 - w / 2, w / 2 - 0.0015], y: [0.0015, h - 0.0015], z: [-front, 0.004 - front], bevel: 0 }])}
        material={paintMat('#8a7660', 0.85)}
      />
      {/* 둘레를 비스듬히 깎은 거울면. 무늬(옅은 방의 비침)는 가운데를 기준으로 미터 단위 */}
      <Part
        id={`mirrorglass|${key}`}
        make={() => {
          const z = front - SINK;
          const rings = [line(bar - 0.0006), line(bar + CUT), line(bar + CUT)];
          const n = rings[0].length;
          const skin = new Skin();
          for (const j0 of [0, 2]) {
            skin.grid(n, 1, (i, j) => {
              const [x, y] = j0 + j > 2 ? [0, h / 2] : rings[j0 + j][i % n];
              return [x, y, j0 + j ? z : z - 0.0011, x, y - h / 2, j0 + j ? 0 : 0.45];
            }, true);
          }
          return skin.build(0.998, false);
        }}
        material={mirrorMat(0.92, 0.08)}
      />
    </>
  );
}

/** 바닥에 닿는 얇은 고무 받침의 높이 (m) */
const PAD = 0.004;

/** 기운 테의 아래 모서리가 받침에 닿고 위 모서리가 정확히 높이에 닿게 하는 자리 */
function seat(h: number, t: number, lean: number) {
  const dip = (t / 2) * Math.sin(lean);
  return { y: PAD + dip, len: (h - PAD - dip * 2) / Math.cos(lean) };
}

/** 벽에 기댄 슬림 전신거울: 받침 다리 없이 두께(d) 안에서 살짝 기울임 */
function LeaningMirror({ w, d, h, color }: PieceProps & { color: string }) {
  const [bar, t] = [0.018, 0.02];
  const lean = Math.asin(Math.max(0.004, d - t - 0.004) / h);
  const { y, len } = seat(h, t, lean);
  return (
    <>
      <group position={[0, y, d / 2 - t / 2 - 0.001]} rotation={[-lean, 0, 0]}>
        <FramedMirror w={w} h={len} bar={bar} t={t} color={color} />
      </group>
      <Pads w={w} z={d / 2 - t / 2 - 0.001} />
    </>
  );
}

const Pads = ({ w, z }: { w: number; z: number }) => (
  <>
    {[-1, 1].map((s) => (
      <Cyl key={s} r={0.0075} h={PAD + 0.001} seg={12} position={[s * (w / 2 - 0.03), (PAD + 0.001) / 2, z]} material={plasticMat('#1b1e22', 0.8)} />
    ))}
  </>
);

/** 뒤 받침 다리로 서는 전신거울: 벌어진 두 다리와 가로대, 황동 경첩 */
function StandingMirror({ w, d, h, color }: PieceProps & { color: string }) {
  const [bar, t] = [0.026, 0.026];
  const lean = Math.asin(0.08 / h);
  const { y, len } = seat(h, t, lean);
  const front = d / 2 - t / 2 - 0.001;
  // 경첩의 높이와, 거기서 바닥으로 벌어지는 다리
  const hinge = len * 0.74;
  const hy = y + hinge * Math.cos(lean);
  const hz = front - hinge * Math.sin(lean) - t / 2 - 0.011;
  const [x, out] = [w / 2 - 0.05, -d / 2 + 0.016 - hz];
  const bar1 = hy * 0.3;
  const at = (s: number): V3 => [s * (x + 0.014 * 0.7), bar1, hz + out * 0.7];
  return (
    <>
      <group position={[0, y, front]} rotation={[-lean, 0, 0]}>
        <FramedMirror w={w} h={len} bar={bar} t={t} color={color} />
      </group>
      <Pads w={w} z={front} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Leg h={hy} r={0.0115} foot={0.0085} out={[s * 0.014, out]} x={s * x} z={hz} cap={0.02} dusk={0.05} material={slimMat(color)} />
          <Cyl r={0.0062} h={0.034} seg={12} position={[s * x, hy - 0.004, hz + 0.006]} rotation={[0, 0, Math.PI / 2]} material={capMat()} />
        </group>
      ))}
      <Stretcher from={at(-1)} to={at(1)} r={0.0075} material={slimMat(color)} />
    </>
  );
}

export function Mirror(p: PieceProps) {
  const color = p.tint ?? FURNITURE_CATALOG.mirror.color;
  return mirrorLeans(p.d * 100) ? <LeaningMirror {...p} color={color} /> : <StandingMirror {...p} color={color} />;
}
