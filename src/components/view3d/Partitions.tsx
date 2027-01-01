import { BufferGeometry, Float32BufferAttribute } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { flutedBase, flutedPanes, slatLayout } from '../../lib/furnitureSize';
import { boards, type Board, type Span } from './cabinetry';
import { Part } from './legs';
import { cabinetMat, flutedGlassMat, gapMat, paintMat, slimMat } from './materials';
import { useGeometry } from './pieces';
import { clamp01, ease, noise } from './skin';

/** 원룸 공간을 나누는 얇은 가벽 2종 (중심 바닥 원점, 길이 = x, 두께 = z, 단위 m) */

interface Props {
  w: number;
  d: number;
  h: number;
  tint?: string;
}

const around = (at: number, size: number): Span => [at - size / 2, at + size / 2];

/** 위아래 가로대와 만나는 세로 부재의 이음매 그늘 */
const joint = ([y0, y1]: Span, reach: number, low: number, high: number) => (y: number) => low * (1 - ease(0, reach, y - y0)) + high * (1 - ease(0, reach, y1 - y));

/** 간살의 프레임과 살대. 살대마다 결과 농담이 조금씩 다르고, 좁은 틈을 마주 보는 옆면은 안쪽일수록 어두움 */
function slatGeometry(w: number, d: number, h: number): BufferGeometry {
  const { post, slat, gap, xs } = slatLayout(w * 100);
  const [rail, foot] = [0.042, 0.01];
  const y: Span = [foot + rail, h - rail];
  const seam = joint(y, 0.045, 0.42, 0.55);
  const upright = (x: number, wide: number, deep: number, nth: number): Board => {
    const tone = 0.07 * noise(nth * 1.7, wide, 5);
    return {
      x: around(x, wide),
      y,
      z: around(0, deep),
      bevel: 0.003,
      cuts: [[], [y[0] + 0.022, y[0] + 0.045, y[1] - 0.045, y[1] - 0.022], [0]],
      shade: (p, n) => tone + Math.max(seam(p[1]), n[0] ? 0.5 * clamp01(deep / (gap / 100) / 3) * (1 - (p[2] / (deep / 2)) ** 2) : 0),
    };
  };
  return boards([
    { x: [-w / 2, w / 2], y: [foot, y[0]], z: around(0, d), grain: 'x', bevel: 0.003, shade: (_, n) => (n[1] > 0 ? 0.3 : n[1] ? 1 : 0) },
    { x: [-w / 2, w / 2], y: [y[1], h], z: around(0, d), grain: 'x', bevel: 0.003, shade: (_, n) => (n[1] < 0 ? 0.55 : 0) },
    // 양 끝 기둥은 가로대보다 한 단 들어가 맞춤선이 보임
    ...[-1, 1].map((s, i) => upright(s * (w / 2 - post / 200 - 0.0015), post / 100 - 0.003, d - 0.006, i + 90)),
    ...xs.map((x, i) => upright(x / 100, slat / 100, Math.max(0.03, d - 0.02), i)),
  ]);
}

/** 간살 우드 파티션: 상하 슬림 프레임 사이에 세로 살대. 틈으로 햇빛이 지나가 바닥에 줄무늬 그림자가 생김 */
export function SlatPartition({ w, d, h, tint }: Props) {
  return (
    <>
      <Part id={`slats|${w}|${d}|${h}`} make={() => slatGeometry(w, d, h)} material={cabinetMat(tint ?? FURNITURE_CATALOG.slatPartition.color)} />
      {/* 바닥에서 살짝 띄운 받침 */}
      <Part id={`slatfoot|${w}|${d}`} make={() => boards([{ x: around(0, w - 0.03), y: [0, 0.011], z: around(0, d * 0.62), bevel: 0.001 }])} material={gapMat()} />
    </>
  );
}

/** 모루(플루티드) 유리의 세로 골 간격 · 솟은 높이 (m) · 골 끝에서 면이 기운 정도 */
interface Flute {
  pitch: number;
  ridge: number;
  steep: number;
}
const DOOR_FLUTE: Flute = { pitch: 0.017, ridge: 0.0042, steep: 0.86 };
/** 파티션의 골은 중문보다 굵어 멀리서도 세로결이 읽힘 */
const WALL_FLUTE: Flute = { pitch: 0.021, ridge: 0.0056, steep: 0.93 };

/** 앞뒤 면이 반원기둥처럼 볼록한 골로 이어진 유리판. 골마다 빛이 다르게 맺히도록 법선을 식으로 구함. UV 가로는 골 한 칸이 1 (materials 의 fluteMap) */
export function flutedPane(w: number, h: number, { pitch, ridge, steep }: Flute = DOOR_FLUTE): BufferGeometry {
  const flutes = Math.max(2, Math.round(w / pitch));
  const seg = 6;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const side of [1, -1]) {
    for (let f = 0; f < flutes; f++) {
      const base = position.length / 3;
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        // 골 하나를 가로지르며 바깥으로 볼록한 곡면
        const a = (t - 0.5) * 2;
        const x = -w / 2 + ((f + t) * w) / flutes;
        const z = side * (0.002 + ridge * (1 - a * a));
        const nx = a * steep;
        const nz = Math.sqrt(1 - nx * nx) * side;
        for (const y of [0, h]) {
          position.push(x, y, z);
          normal.push(nx, 0, nz);
          uv.push(f + t, y);
        }
      }
      for (let i = 0; i < seg; i++) {
        const q = base + i * 2;
        if (side > 0) index.push(q, q + 2, q + 3, q, q + 3, q + 1);
        else index.push(q, q + 3, q + 2, q, q + 1, q + 3);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** 프레임과 그 안에서 유리를 앞뒤로 눌러 잡는 가는 몰딩의 폭 (m) */
const BAR = 0.024;
const BEAD = 0.007;

/** 유리 프레임: 선반턱 위로 선 기둥 · 상단 가로대 · 유리 둘레 몰딩. lights = 유리 칸의 좌우 */
function frameGeometry(w: number, d: number, h: number, base: number, lights: readonly Span[]): BufferGeometry {
  const depth = Math.min(0.05, d * 0.6);
  const y: Span = [base + BAR, h - BAR];
  const seam = joint(y, 0.04, 0.5, 0.45);
  const upright = (x: number): Board => ({ x: [x, x + BAR], y, z: around(0, depth), bevel: 0.002, cuts: [[], [y[0] + 0.02, y[0] + 0.04, y[1] - 0.04], []], shade: (p) => seam(p[1]) });
  const hold = WALL_FLUTE.ridge + 0.002;
  return boards([
    // 반가벽을 덮는 선반턱과 상단 가로대
    { x: [-w / 2, w / 2], y: [base + 0.003, base + BAR], z: around(0, d), grain: 'x', bevel: 0.004, shade: (_, n) => (n[1] < 0 ? 0.9 : 0) },
    { x: [-w / 2, w / 2], y: [h - BAR, h], z: around(0, depth), grain: 'x', bevel: 0.002, shade: (_, n) => (n[1] < 0 ? 0.45 : 0) },
    ...[-w / 2, ...lights.map(([, b]) => b)].map(upright),
    ...lights.flatMap(([x0, x1]) =>
      [-1, 1].flatMap((s): Board[] => {
        const z: Span = s > 0 ? [hold, hold + BEAD] : [-hold - BEAD, -hold];
        // 유리와 맞닿는 안쪽 변은 고무 패킹의 그늘
        const pack = { z, bevel: 0.0015, shade: (_: readonly number[], n: readonly number[]) => (n[2] * s < 0 ? 1 : n[2] ? 0.08 : 0.5) };
        return [
          { ...pack, x: [x0, x0 + BEAD], y },
          { ...pack, x: [x1 - BEAD, x1], y },
          { ...pack, x: [x0 + BEAD, x1 - BEAD], y: [y[0], y[0] + BEAD], grain: 'x' },
          { ...pack, x: [x0 + BEAD, x1 - BEAD], y: [y[1] - BEAD, y[1]], grain: 'x' },
        ];
      }),
    ),
  ]);
}

/** 아래쪽 반가벽: 선반턱 밑의 그늘 + 3mm 틈을 두고 덧댄 걸레받이 */
const KICK = 0.07;
const wallGeometry = (w: number, d: number, base: number) =>
  boards([
    { x: around(0, w - 0.008), y: [KICK, base + 0.004], z: around(0, d - 0.014), bevel: 0.002, cuts: [[], [KICK + 0.012, base - 0.05, base - 0.02], []], shade: (p) => Math.max(0.55 * (1 - ease(0, 0.05, base - p[1])), 0.5 * (1 - ease(0, 0.012, p[1] - KICK))) },
  ]);
const kickGeometry = (w: number, d: number) =>
  boards([
    { x: around(0, w - 0.018), y: [0, KICK + 0.002], z: around(0, d - 0.024), bevel: 0, shade: () => 0.9 },
    { x: around(0, w - 0.001), y: [0, KICK - 0.003], z: around(0, d - 0.001), grain: 'x', bevel: 0.003, cuts: [[], [0.02], []], shade: (p) => 0.35 * (1 - ease(0, 0.02, p[1])) },
  ]);

/** 모루유리 가벽: 하부 반가벽 + 슬림 프레임 + 유리 둘레 몰딩 + 세로 골 유리. 색을 고르면 프레임 색이 바뀜 */
export function FlutedPartition({ w, d, h, tint }: Props) {
  const { color, accent } = FURNITURE_CATALOG.flutedPartition;
  const base = flutedBase(h);
  const panes = flutedPanes(w * 100);
  const paneW = (w - BAR * (panes + 1)) / panes;
  const [glassB, glassH] = [base + BAR, h - base - BAR * 2];
  const pane = useGeometry(() => flutedPane(paneW, glassH, WALL_FLUTE), [paneW, glassH]);
  const lights = Array.from({ length: panes }, (_, i): Span => [-w / 2 + BAR + i * (paneW + BAR), -w / 2 + (i + 1) * (paneW + BAR)]);
  const size = `${w}|${d}|${h}`;
  return (
    <>
      <Part id={`halfwall|${size}`} make={() => wallGeometry(w, d, base)} material={paintMat(accent, 0.8)} />
      <Part id={`halfkick|${size}`} make={() => kickGeometry(w, d)} material={paintMat(toneColor(accent, -0.08), 0.6)} />
      <Part id={`glassframe|${size}`} make={() => frameGeometry(w, d, h, base, lights)} material={slimMat(tint ?? color)} />
      {lights.map(([x0, x1]) => (
        <mesh key={x0} geometry={pane} position={[(x0 + x1) / 2, glassB, 0]} material={flutedGlassMat()} renderOrder={2} receiveShadow />
      ))}
    </>
  );
}
