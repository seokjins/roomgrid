import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import type { PieceProps } from './CatalogModels';
import { extrudeX, seamShade, seamTicks, type Cut } from './casing';
import { Part } from './legs';
import { ledMat, paintMat, plasticMat, pullMat } from './materials';
import type { V3 } from './parts';
import { Dot } from './pieces';
import { Skin, clamp01, ease, lerp } from './skin';
import { join, loft, type Pt } from './sweep';

/**
 * 에어컨 두 종류: 기둥처럼 선 스탠드형과 벽걸이형.
 * 겉은 이음매 없이 휘는 곡면 한 장이고, 송풍구는 그 면이 실제로 안으로 꺾여 들어가 어두워지며 그 안에 날개가 선다.
 */

/** 상태 표시: 아주 작은 빛 점 하나 */
const Lamp = ({ at }: { at: V3 }) => <Dot r={0.0021} seg={12} position={at} material={ledMat('#9fe3f2')} />;

/* ---------- 벽걸이 ---------- */

/** 옆면 두께: 송풍구가 막히는 자리까지 · 앞판의 세로 이음선까지 · 양 끝이 둥글게 마무리되는 폭 */
const CHEEK = 0.04;
const PANEL = 0.027;
const ROUND = 0.014;

/** 옆에서 본 몸통. 위 → 부드럽게 휜 앞판 → 아래 송풍구 → 밑면 → 등. open = 송풍구가 트인 정도, slots = 윗면 흡입구의 그늘 */
function wallSection(d: number, h: number, open: number, slots: number): Cut[] {
  const [back, front] = [-d / 2, d / 2 - 0.0006];
  const [belly, bend] = [h * 0.4, d * 0.02];
  // 윗면의 흡입구: 가는 틈 다섯
  const grille = Array.from({ length: 5 }, (_, i) => back + d * 0.16 + i * d * 0.072).flatMap((z): Cut[] => [[h, z, 0], [h, z, slots], [h, z + d * 0.036, slots], [h, z + d * 0.036, 0]]);
  // 앞판: 윗면에서 앞배까지 네모에 가까운 타원을 따라 흐름
  const curve = Array.from({ length: 9 }, (_, i): Cut => {
    const a = ((1 - i / 8) * Math.PI) / 2;
    const k = (Math.cos(a) ** 2.7 + Math.sin(a) ** 2.7) ** (-1 / 2.7);
    return [belly + (h - belly) * Math.sin(a) * k, bend + (front - bend) * Math.cos(a) * k, 0];
  });
  const [lip, sole]: [Pt, Pt] = [[h * 0.215, front - d * 0.05], [0.007, front - d * 0.3]];
  // 송풍구 안쪽. 막히는 자리(open 0)에서는 위아래 입술을 잇는 겉면이 됨
  const inner: [number, number, number][] = [[lip[0] + 0.006, lip[1] - 0.012, 0.96], [lip[0] + 0.004, lip[1] - d * 0.24, 1], [h * 0.1, lip[1] - d * 0.36, 1], [sole[0] + 0.004, sole[1] - 0.012, 0.95]];
  const mouth = inner.map(([y, z, s], i): Cut => {
    const t = (i + 1) / 5;
    return [lerp(lerp(lip[0], sole[0], t), y, open), lerp(lerp(lip[1], sole[1], t) + Math.sin(t * Math.PI) * 0.006, z, open), s * open];
  });
  return [[h, back + 0.006], ...grille, ...curve, [h * 0.3, front - d * 0.012], [lip[0], lip[1], open * 0.12], ...mouth, [sole[0], sole[1], open * 0.2], [0, sole[1] - 0.009], [0, back + 0.006], [0.006, back], [h - 0.006, back]];
}

/** 벽걸이 에어컨 본체 (원점 = 아랫면 가운데, 등 = -z). 벽 위 자리는 WallUnit3D 가 정함 */
export function WallAC({ w, d, h, tint }: PieceProps) {
  const shell = paintMat(tint ?? FURNITURE_CATALOG.wallAC.color, 0.34);
  const hw = w / 2;
  const key = `${w}|${d}|${h}`;
  const [lipY, lipZ] = [h * 0.215, d / 2 - 0.0006 - d * 0.05];

  return (
    <>
      <Part
        id={`wallac|${key}`}
        make={() => {
          // 오른쪽 절반의 자리들: [끝에서 안으로, 송풍구가 트였는지]
          const ends = [0, 0.0015, 0.005, ROUND, ...seamTicks(PANEL), CHEEK - 0.001, CHEEK].map((k) => [hw - k, k >= CHEEK ? 1 : 0] as const);
          const line = [...ends.map(([x, open]) => [-x, open] as const), ...[...ends].reverse()];
          return extrudeX(
            line.map(([x, open]) => {
              const from = hw - Math.abs(x);
              // 양 끝은 둥글게 줄어들되 등은 벽에 붙은 채로
              const k = 1 - Math.sqrt(1 - clamp01(1 - from / ROUND) ** 2);
              const seam = seamShade(from - PANEL);
              return {
                x,
                line: wallSection(d, h, open, open).map(([y, z, s = 0]): Cut => {
                  const ahead = z > -d / 2 + 0.01;
                  return [lerp(y, h / 2 + (y - h / 2) * (1 - (ROUND * 2) / h), k), ahead ? z - ROUND * k * clamp01((z + d / 2) / (d * 0.6)) : z, Math.max(s, z > 0 ? seam : 0)];
                }),
              };
            }),
          );
        }}
        material={shell}
      />
      {/* 송풍구 안의 세로 날개들 */}
      <Part
        id={`wallac-vanes|${key}`}
        make={() => {
          const n = Math.max(6, Math.round((w - CHEEK * 2) / 0.055));
          const skin = new Skin();
          for (let i = 0; i < n; i++) {
            const x = -hw + CHEEK + ((i + 0.5) * (w - CHEEK * 2)) / n;
            const quad: Pt[] = [[lipY + 0.002, lipZ - 0.018], [lipY + 0.002, lipZ - d * 0.2], [0.014, lipZ - d * 0.34], [0.014, lipZ - d * 0.27]];
            for (const s of [0, 1]) skin.grid(1, 1, (a, b) => {
              const [y, z] = quad[b ? 3 - a : a];
              return [x + (s ? 0.0008 : -0.0008), y, z, z, y, 0.5];
            }, s > 0);
          }
          return skin.build();
        }}
        material={plasticMat('#4a5158', 0.6)}
      />
      {/* 바람 방향 날개: 살짝 열린 휜 판 */}
      <Part
        id={`wallac-flap|${key}`}
        make={() => {
          const [from, to]: [Pt, Pt] = [[0.0135, lipZ - d * 0.215], [lipY * 0.86, lipZ + 0.001]];
          const across = [0, 0.25, 0.5, 0.75, 1].map((t): Pt => [lerp(from[0], to[0], t) - Math.sin(t * Math.PI) * 0.005, lerp(from[1], to[1], t) + Math.sin(t * Math.PI) * 0.006]);
          const thick = across.map(([y, z], i): Pt => [y + (i % 4 ? 0.0034 : 0.0012), z - (i % 4 ? 0.0034 : 0.0012)]).reverse();
          const slice = (x: number) => [...across, ...thick].map(([y, z]): V3 => [x, y, z]);
          return loft([slice(-hw + CHEEK + 0.003), slice(hw - CHEEK - 0.003)], { crease: 0.6, round: false, shade: ([, y]) => 0.24 * (1 - ease(0.012, lipY * 0.6, y)) });
        }}
        material={shell}
      />
      <Lamp at={[hw - 0.095, h * 0.4, d / 2 - 0.0003]} />
    </>
  );
}

/* ---------- 스탠드 ---------- */

/** 네모에 가까운 타원 기둥의 앞면 (x 자리의 z). 앞판이 좌우로 부드럽게 휘어 있음 */
const SOFT = 3.4;
const bow = (x: number, a: number, b: number) => b * Math.max(0, 1 - (Math.abs(x) / a) ** SOFT) ** (1 / SOFT);

/** 위에서 본 외곽: 앞면의 눈금(xs)을 정확히 지나고, 나머지는 고르게 나눔. 오른쪽 앞에서 시계 방향으로 한 바퀴 */
function column(a: number, b: number, xs: readonly number[]): Pt[] {
  const side = Array.from({ length: 17 }, (_, i): Pt => {
    const t = (i / 16) * Math.PI;
    const [c, s] = [Math.sin(t), Math.cos(t)];
    const k = (Math.abs(c) ** SOFT + Math.abs(s) ** SOFT) ** (-1 / SOFT);
    return [a * c * k, b * s * k];
  });
  const edge = xs[xs.length - 1];
  // 오른쪽 옆 → 뒤 → 왼쪽 옆. 앞면 눈금이 이미 지나간 자리는 뺌
  const right = side.filter(([x, z]) => z < 0 || x > edge + 0.012);
  const left = [...right].reverse().slice(1).map(([x, z]): Pt => [-x, z]);
  return [...xs.map((x): Pt => [x, bow(x, a, b)]), ...right, ...left];
}

/** 스탠드 에어컨: 앞이 부드럽게 휜 기둥 + 위쪽의 큰 송풍구와 아래쪽 흡입구(둘 다 안으로 들어간 어두운 홈에 가로 날개) */
export function StandAC({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.standAC;
  const shell = paintMat(tint ?? color, 0.34);
  const [a, b] = [w / 2, d / 2 - 0.001];
  const base = 0.03;
  const half = a * 0.66;
  const line = a * 0.78;
  const key = `${w}|${d}|${h}`;
  // 홈 두 개: [아래, 위, 날개 수]
  const vents = [
    [h * 0.055 + base, h * 0.055 + base + 0.085, 3],
    [h * 0.7, h * 0.88, Math.round((h * 0.18) / 0.038)],
  ] as const;
  const depth = Math.min(0.045, d * 0.16);

  return (
    <>
      <Part id={`standac-base|${key}`} make={() => loft([0, base * 0.5, base + 0.004].map((y, i) => column(a * (i ? 0.9 : 0.885), b * (i ? 0.9 : 0.885), [-half, half]).map(([x, z]): V3 => [x, y, z])), { shade: ([, y]) => 0.7 * ease(0, base, y), crease: 0.6 })} material={plasticMat('#2c3036', 0.6)} />
      <Part
        id={`standac|${key}`}
        make={() => {
          const xs = [...seamTicks(-line), -half - 0.0015, -half, -half * 0.6, -half * 0.2, half * 0.2, half * 0.6, half, half + 0.0015, ...seamTicks(line)];
          const plan = column(a, b, xs);
          const n = plan.length;
          const round = (at: number, r: number, up: boolean) => [0, 0.35, 0.7, 1].map((k) => ({ y: at + (up ? -1 : 1) * r * (1 - Math.sin((k * Math.PI) / 2)), k: 1 - (r * (1 - Math.cos((k * Math.PI) / 2))) / a }));
          const rows = [
            ...round(base, 0.008, false).reverse(),
            ...vents.flatMap(([y0, y1]) => [y0 - 0.0015, y0, y0 + 0.012, y1 - 0.02, y1, y1 + 0.0015].map((y) => ({ y, k: 1 }))),
            ...round(h, 0.022, true),
          ];
          const skin = new Skin();
          const walk = [0];
          for (let i = 1; i <= n; i++) walk.push(walk[i - 1] + Math.hypot(plan[i % n][0] - plan[i - 1][0], plan[i % n][1] - plan[i - 1][1]));
          skin.grid(
            n,
            rows.length - 1,
            (i, j) => {
              const [x, z] = plan[i % n];
              const { y, k } = rows[j];
              const hole = vents.find(([y0, y1]) => y > y0 - 0.0005 && y < y1 + 0.0005);
              const inside = hole && z > 0 && Math.abs(x) < half + 0.0005;
              const seam = z > 0 ? seamShade(Math.abs(x) - line) : 0;
              // 홈은 위쪽일수록 짙게 (윗변이 드리운 그늘)
              if (hole && inside) return [x, y, z - depth, walk[i], y, lerp(0.985, 1, ease(hole[0], hole[1], y))];
              return [x * k, y, z * k, walk[i], y, seam];
            },
            true,
          );
          for (const [at, up] of [[rows[0], false], [rows[rows.length - 1], true]] as const) {
            skin.grid(n, 1, (i, j) => [j ? 0 : plan[i % n][0] * at.k, at.y, j ? 0 : plan[i % n][1] * at.k, i, j], up);
          }
          // 가로 날개: 앞면을 따라 휘고 앞으로 숙임
          const blades = vents.flatMap(([y0, y1, count]) =>
            Array.from({ length: count }, (_, i) => {
              const y = lerp(y0, y1, (i + 0.5) / count);
              const slice = (x: number): V3[] => {
                const z = bow(x, a, b) - 0.004;
                return ([[0.0035, 0], [0.0052, -0.0016], [0.0142, -0.022], [0.0122, -0.0238], [0, -0.0026], [0.0004, -0.0006]] as const).map(([up, out]) => [x, y + up - 0.006, z + out]);
              };
              return loft([-0.998, -0.6, -0.2, 0.2, 0.6, 0.998].map((k) => slice(k * half)), { crease: 0.7, round: false, shade: ([x, , z]) => 0.62 * ease(bow(x, a, b) - 0.008, bow(x, a, b) - 0.026, z) });
            }),
          );
          return join([skin.build(0.6, false), ...blades]);
        }}
        material={shell}
      />
      {/* 송풍구 아래를 지나는 가는 금속 선과 상태 표시 */}
      <Part
        id={`standac-line|${key}`}
        make={() => {
          const y = vents[1][0] - 0.03;
          const slice = (x: number) => ([[-0.0022, -0.001], [-0.0016, 0.0009], [0.0016, 0.0009], [0.0022, -0.001]] as const).map(([up, out]): V3 => [x, y + up, bow(x, a, b) + out]);
          return loft([-1, -0.6, -0.2, 0.2, 0.6, 1].map((k) => slice(k * half)), { metal: true, crease: 0.6, round: false });
        }}
        material={pullMat(accent)}
      />
      <Lamp at={[0, vents[1][0] - 0.06, b + 0.0004]} />
    </>
  );
}
