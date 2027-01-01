import type { BufferGeometry, Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import type { PieceProps } from './CatalogModels';
import { boards, share, type Board } from './cabinetry';
import { BentTube, Foot, Part } from './legs';
import { boucleMat, fabricMat, paintMat, pullMat, woodMat } from './materials';
import { RBox, type V3 } from './parts';
import { Hoop, Rod } from './pieces';
import { Skin, between, clamp01, ease, lerp, type Vert } from './skin';
import { loft, oval, type Pt } from './sweep';

/**
 * 스탠드 행거: 쇠 파이프를 구부린 양옆 틀과 행거 봉, 옷걸이에 걸린 기장이 다른 옷(폭에 따라 3~5벌), 살대를 얹은 하단 선반.
 * 옷은 몸판·소매·깃을 한 형상으로 짜고 접힌 골에 그늘을 적어 두어, 옷 한 벌을 한 번에 그린다. 모두 w × d × h 안에 들어온다.
 */

/* ---------- 옷 ---------- */

interface Garment {
  name: 'coat' | 'knit' | 'jacket' | 'shirt';
  color: string;
  /** 봉에서 밑단까지 · 소매 길이 */
  len: number;
  sleeve: number;
  /** 몸판의 반두께 · 밑단의 폭(가슴에 견준 비율) · 주름의 깊이 */
  thick: number;
  hem: number;
  fold: number;
  /** 단추 자리 (봉에서 내려온 거리) */
  buttons: readonly number[];
}

/** 왼쪽부터 거는 순서. 아이보리 · 베이지 · 차콜(바지) · 올리브를 기장이 들쭉날쭉하게 섞음 */
const COAT: Garment = { name: 'coat', color: '#b9a283', len: 1.06, sleeve: 0.6, thick: 0.041, hem: 1.12, fold: 0.24, buttons: [0.38, 0.5, 0.62] };
const KNIT: Garment = { name: 'knit', color: '#ddd2c0', len: 0.64, sleeve: 0.55, thick: 0.041, hem: 1, fold: 0.1, buttons: [] };
const JACKET: Garment = { name: 'jacket', color: '#696955', len: 0.73, sleeve: 0.58, thick: 0.039, hem: 1.02, fold: 0.16, buttons: [0.2, 0.31, 0.42, 0.53, 0.64] };
const SHIRT: Garment = { name: 'shirt', color: '#ebe4d6', len: 0.73, sleeve: 0.56, thick: 0.032, hem: 1.06, fold: 0.46, buttons: [0.17, 0.26, 0.35, 0.44, 0.53, 0.62] };

/** 봉에서 옷의 목까지 · 어깨 끝까지 */
const NECK = 0.052;
const DROP = 0.104;
/** 몸판 둘레를 나눈 수. 앞뒤 판을 고르게 나눠 주름이 또렷하게 잡힘 */
const ROUND = 20;
const ACROSS = [1, 0.9, 0.7, 0.47, 0.235, 0, -0.235, -0.47, -0.7, -0.9, -1];

/** 몸판의 단면 한 줄: 봉에서 내려온 거리 · 반폭 · 반두께 · 주름 */
type Row = readonly [y: number, half: number, thick: number, fold: number];

function bodyRows({ name, len, thick, hem, fold }: Garment, shoulder: number): Row[] {
  const chest = shoulder * 0.87;
  const low = chest * hem;
  const at = (k: number) => lerp(DROP + 0.14, len, k);
  const top: Row[] = [
    [NECK, 0.05, 0.024, 0],
    [NECK + 0.014, 0.086, 0.03, 0],
    [NECK + 0.033, shoulder * 0.7, 0.032, 0],
    [DROP, shoulder * 0.93, thick * 0.9, 0],
    [DROP + 0.05, shoulder * 0.93, thick, fold * 0.2],
    [DROP + 0.14, chest, thick * 1.08, fold * 0.45],
  ];
  // 니트는 밑단의 고무뜨기에서 한 번 조임
  if (name === 'knit') return [...top, [at(0.5), chest * 1.01, thick * 1.1, fold * 0.8], [len - 0.082, chest * 1.01, thick * 1.14, fold], [len - 0.058, chest * 0.94, thick * 0.9, fold * 0.4], [len, chest * 0.93, thick * 0.88, fold * 0.4]];
  return [...top, [at(0.36), lerp(chest, low, 0.3), thick * 1.06, fold * 0.7], [at(0.7), lerp(chest, low, 0.7), thick * 1.1, fold], [len - 0.012, low, thick * 1.16, fold * 1.15], [len, low * 0.998, thick * 1.13, fold * 1.15]];
}

/** y 높이의 단면 (위아래 줄 사이를 이음) */
function rowAt(rows: readonly Row[], y: number): Row {
  const k = rows.findIndex(([deep]) => deep > y);
  const [p, q] = k < 0 ? [rows[rows.length - 1], rows[rows.length - 1]] : [rows[Math.max(0, k - 1)], rows[k]];
  const mix = clamp01((y - p[0]) / Math.max(0.0001, q[0] - p[0]));
  return [y, lerp(p[1], q[1], mix), lerp(p[2], q[2], mix), lerp(p[3], q[3], mix)];
}

/** 몸판 겉면의 한 점. s = 가로 자리(-1 ~ 1), side = 앞(1) · 뒤(-1) */
function bodyAt([y, half, thick, fold]: Row, s: number, side: number, seed: number): { z: number; dark: number } {
  const x = s * half;
  // 세로 주름: 밑으로 갈수록 깊어짐. 앞여밈이 지나는 한가운데는 반듯함
  const wave = (Math.sin(x * 46 + seed + side * 1.3 + y * 1.4) * 0.64 + Math.sin(x * 83 + seed * 2.3 - y * 0.9) * 0.36) * (side > 0 ? ease(0.012, 0.05, Math.abs(x)) : 1);
  return { z: side * thick * (1 - Math.abs(s) ** 3) ** 0.55 * (1 + fold * wave), dark: clamp01(-wave) * fold * 1.7 };
}

/** 옷 한 벌을 한 형상으로. 원점 = 봉의 가운데, x = 어깨 폭, 앞 = +z. span = 소매까지의 반폭 */
function garmentGeometry(g: Garment, span: number): BufferGeometry {
  const { name, len, sleeve } = g;
  const skin = new Skin();
  const seed = g.color.charCodeAt(2) + name.length;
  const rib = name === 'knit';
  // 니트는 부클레 결을 촘촘하게
  const weave = rib ? 1.7 : 1;
  const shoulder = span - 0.026;
  const rows = bodyRows(g, shoulder);
  // 셔츠 자락은 옆이 올라간 곡선
  const tail = (s: number, y: number) => (name === 'shirt' ? 0.05 * Math.abs(s) ** 2.4 * ease(len * 0.6, len, y) : 0);
  const point = (row: Row, i: number, tuck = 1): [x: number, y: number, z: number, dark: number] => {
    const front = i <= ROUND / 2;
    const s = front ? ACROSS[i] : -ACROSS[i - ROUND / 2];
    const { z, dark } = bodyAt(row, s, front ? 1 : -1, seed);
    return [s * row[1] * lerp(1, tuck, 0.15), -row[0] + tail(s, row[0]), z * tuck, dark];
  };
  const hem = rows[rows.length - 1];
  skin.grid(
    ROUND,
    rows.length - 1,
    (i, j): Vert => {
      const [x, y, z, dark] = point(rows[j], i);
      // 소매가 덮는 겨드랑이
      const pit = 0.55 * ease(0.66, 0.96, Math.abs(x) / shoulder) * ease(DROP + 0.02, DROP + 0.1, -y) * ease(sleeve + 0.16, sleeve, -y);
      return [x, y, z, i * 0.04 * weave, -y * weave, Math.max(dark, pit, rib && j === rows.length - 2 ? 0.42 : 0)];
    },
    true,
  );
  // 밑단의 두께와 어두운 속
  skin.grid(ROUND, 2, (i, j): Vert => {
    const [x, y, z] = point(hem, i, [1, 0.84, 0][j]);
    return [x, y + [0, 0.001, 0.006][j], z, i * 0.04, j * 0.02, [0.1, 0.8, 0.96][j]];
  }, true);
  skin.grid(ROUND, 1, (i, j): Vert => (j ? [0, -NECK - 0.018, 0, 0, 0, 0.95] : [...(point(rows[0], i).slice(0, 3) as V3), 0.05, 0, 0.6]));

  // 소매: 어깨선을 따라 나와 둥글게 꺾여 곧게 떨어지고, 팔꿈치부터 살짝 앞으로 나옴. [x, 내려온 거리, 앞으로, 반폭, 반두께, 기울기, 그늘]
  const cuff = DROP + sleeve;
  const arm: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [shoulder * 0.72, NECK + 0.06, 0, 0.018, 0.02, 1.15, 0],
    [shoulder * 0.9, DROP + 0.026, 0, 0.034, 0.03, 0.95, 0],
    [span - 0.046, DROP + 0.07, 0.002, 0.041, 0.034, 0.42, 0],
    [span - 0.041, DROP + 0.14, 0.005, 0.039, 0.033, 0.06, 0],
    [span - 0.039, lerp(DROP, cuff, 0.5), 0.01, 0.036, 0.031, 0, 0.12],
    [span - 0.039, lerp(DROP, cuff, 0.76), 0.019, 0.034, 0.03, 0, 0],
    [span - 0.04, cuff - 0.058, 0.025, rib ? 0.034 : 0.029, rib ? 0.03 : 0.026, 0, rib ? 0.05 : 0.34],
    [span - 0.04, cuff - 0.05, 0.026, rib ? 0.026 : 0.0315, rib ? 0.023 : 0.028, 0, rib ? 0.4 : 0.06],
    [span - 0.04, cuff, 0.029, rib ? 0.025 : 0.031, rib ? 0.022 : 0.0275, 0, 0.06],
    [span - 0.04, cuff - 0.001, 0.029, 0.021, 0.018, 0, 0.8],
    [span - 0.04, cuff - 0.006, 0.029, 0, 0, 0, 0.97],
  ];
  for (const s of [-1, 1]) {
    skin.grid(
      12,
      arm.length - 1,
      (i, j): Vert => {
        const [x, y, z, a, b, tilt, dim] = arm[j];
        const t = (i / 12) * Math.PI * 2;
        const fold = j > 2 && j < 6 ? Math.sin(t * 3 + seed + j * 1.7) : 0;
        const [u, v] = [Math.cos(t) * a * (1 + 0.09 * fold), Math.sin(t) * b * (1 + 0.12 * fold)];
        return [s * (x + u * Math.cos(tilt)), -y + u * Math.sin(tilt), z + v, (i / 12) * 0.22 * weave, y * weave, Math.max(dim, 0.5 * clamp01(-Math.cos(t)), -0.34 * fold)];
      },
      s > 0,
    );
  }

  /** 앞판 위에 덧댄 얇은 천 (앞단 · 주머니 · 라펠). 줄마다 [내려온 거리, 왼쪽, 오른쪽], 가장자리에 박음질 그늘이 짐 */
  const patch = (lines: readonly (readonly [y: number, left: number, right: number])[], lift: number, edge: 'sides' | 'all' = 'sides', stitch = 0.5) =>
    skin.grid(3, lines.length - 1, (i, j): Vert => {
      const [y, l, r] = lines[j];
      const x = i === 0 ? l : i === 3 ? r : i === 1 ? Math.min(l + 0.005, (l + r) / 2) : Math.max(r - 0.005, (l + r) / 2);
      const row = rowAt(rows, y);
      const s = between(x / row[1], -0.96, 0.96);
      const ends = edge === 'all' && (j === 0 || j === lines.length - 1);
      return [x, -y, bodyAt(row, s, 1, seed).z + (i % 3 && !ends ? lift : lift * 0.35), x, y, i % 3 && !ends ? 0.03 : stitch];
    });
  const pocket = (x: number, y: number, w: number, h: number) => patch([[y, x, x + w], [y + 0.004, x, x + w], [y + 0.016, x, x + w], [y + h - 0.004, x, x + w], [y + h, x + 0.004, x + w - 0.004]], 0.004, 'all');
  const ends = len - 0.004;
  const placket = (from: number, half: number, shift = 0) => patch([0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => [lerp(from, ends, k), shift - half, shift + half] as const), 0.0042);

  if (rib) {
    const band: readonly Row[] = [[NECK + 0.016, 0.07, 0.034, 0], [NECK - 0.003, 0.057, 0.031, 0], [NECK - 0.006, 0.05, 0.025, 0], [NECK + 0.012, 0.046, 0.02, 0]];
    skin.grid(ROUND, 3, (i, j): Vert => {
      const t = (i / ROUND) * Math.PI * 2;
      const [y, a, b] = band[j];
      // 앞목이 뒷목보다 살짝 낮음
      return [Math.cos(t) * a, -y - 0.01 * Math.max(0, Math.sin(t)), Math.sin(t) * b, i * 0.016, j * 0.02, [0.3, 0, 0.1, 0.85][j]];
    });
    return skin.build(0.3);
  }
  // 깃: 목을 따라 선 띠가 밖으로 접혀 내려옴. 앞은 벌어지고 그 양옆의 깃 끝이 뾰족함
  const wide = name === 'shirt' ? 1 : 1.18;
  const band: readonly Row[] = [[NECK + 0.012, 0.045, 0.02, 0], [NECK - 0.02, 0.046, 0.023, 0], [NECK - 0.023, 0.05, 0.028, 0], [NECK + 0.02 * wide, 0.064 * wide, 0.043, 0]];
  skin.grid(
    ROUND,
    3,
    (i, j): Vert => {
      const t = (i / ROUND) * Math.PI * 2;
      const [y, a, b] = band[j];
      const tip = [3, 4, 6, 7].includes(i) ? [0.008, 0.03][+(i === 4 || i === 6)] : 0;
      const open = i === 5 ? -0.03 : 0;
      return [Math.cos(t) * a, -y - (j === 3 ? (tip + open) * wide : j && i === 5 ? 0.014 : 0), Math.sin(t) * b * (j === 3 && i === 5 ? 0.72 : 1), i * 0.016, j * 0.03, [0.85, 0.35, 0, 0][j]];
    },
    true,
  );
  if (name === 'shirt') {
    placket(NECK + 0.05, 0.0165);
    pocket(0.045, 0.24, 0.078, 0.092);
  } else if (name === 'jacket') {
    placket(NECK + 0.05, 0.02);
    for (const x of [-0.13, 0.045]) pocket(x, 0.25, 0.085, 0.1);
    for (const x of [-0.14, 0.04]) pocket(x, 0.5, 0.1, 0.13);
  } else {
    // 겹여밈 코트의 라펠과 앞단, 비스듬한 주머니 입술
    for (const s of [-1, 1]) {
      const line = [[NECK + 0.034, 0.03, 0.062], [DROP + 0.04, 0.02, 0.092], [DROP + 0.056, 0.019, 0.072], [DROP + 0.14, 0.01, 0.05], [DROP + 0.235, 0, 0.012]] as const;
      patch(line.map(([y, a, b]): readonly [number, number, number] => (s > 0 ? [y, a, b] : [y, -b, -a])), 0.0075);
      patch([0, 0.03, 0.97, 1].map((k): readonly [number, number, number] => [lerp(0.55, 0.69, k), s * lerp(0.102, 0.122, k) - 0.012, s * lerp(0.102, 0.122, k) + 0.012]), 0.005, 'all', 0.36);
    }
    patch([0, 0.25, 0.5, 0.75, 1].map((k) => [lerp(DROP + 0.23, ends, k), -0.006, 0.046] as const), 0.0044);
  }
  return skin.build(0.3);
}

/** 단추와 상자의 가죽 이름표에 함께 쓰는 색 */
const HORN = '#7d6246';

/** 옷에 달린 단추들 */
function Buttons({ g, span }: { g: Garment; span: number }) {
  const rows = bodyRows(g, span - 0.026);
  const double = g.name === 'coat';
const horn = paintMat(HORN, 0.45);
  return (
    <>
      {g.buttons.filter((y) => y < g.len - 0.05).flatMap((y) =>
        (double ? [0.034, -0.05] : [0]).map((x) => {
          const z = rowAt(rows, y)[2] + (double ? 0.0052 : 0.0042);
          const r = double ? 0.0095 : 0.0056;
          return <Rod key={`${x}|${y}`} from={[x, -y, z - 0.004]} to={[x, -y, z + 0.0022]} r={r} seg={10} material={horn} />;
        }),
      )}
    </>
  );
}

/** 반으로 접어 옷걸이 봉에 걸친 슬랙스. 원점 = 봉의 가운데 */
function Slacks({ half, drop, material }: { half: number; drop: number; material: Material }) {
  const wide = Math.min(0.118, half * 0.78);
  return (
    <Part
      id={`slacks|${wide}|${drop}`}
      make={() => {
        const top = -0.0955;
        // 옆에서 본 길: 앞자락 밑단 → 옷걸이 봉을 넘어 → 뒷자락(허리)
        const path: readonly (readonly [y: number, z: number, lean: number, wide: number])[] = [
          [top - drop, 0.017, 0, 0.86], [top - drop + 0.004, 0.017, 0, 0.88], [top - drop * 0.5, 0.0185, 0, 0.93], [top - 0.05, 0.0165, 0, 0.98], [top - 0.008, 0.011, 0.5, 1],
          [top + 0.0065, 0, Math.PI / 2, 1], [top - 0.008, -0.011, Math.PI - 0.5, 1], [top - 0.05, -0.0165, Math.PI, 1], [top - drop * 0.45, -0.0185, Math.PI, 1.03], [top - drop * 0.86, -0.018, Math.PI, 1.08], [top - drop * 0.86 - 0.004, -0.018, Math.PI, 1.06],
        ];
        const rings = path.map(([y, z, lean, k]) => oval(wide * k, 0.0078, 12, 3.4).map(([a, b]): V3 => [a, y + Math.sin(lean) * b, z + Math.cos(lean) * b]));
        return loft(rings, { crease: 0.3, shade: ([x, y, z]) => Math.max(0.5 * ease(0.011, 0.004, Math.abs(z)) * ease(top - 0.01, top - 0.05, y), Math.abs(x) < 0.01 ? 0.05 : 0) });
      }}
      material={material}
    />
  );
}

/** 옷걸이의 쇠고리와 목. 나무 어깨는 옷 속에 가려지므로 빈 옷걸이(bare)에만 */
function CoatHanger({ half, bare = false }: { half: number; bare?: boolean }) {
  const wire = pullMat('#b9bcc1');
  const wood = woodMat('#c9a878');
  return (
    <>
      <Hoop r={0.0145} tube={0.0019} arc={Math.PI * 1.36} seg={12} round={5} position={[0, 0, 0]} rotation={[0, 0, -0.55]} material={wire} />
      <Rod from={[0, -0.05, 0]} to={[0, -0.0135, 0]} r={0.0019} seg={5} material={wire} />
      {bare && (
        <Part
          id={`hanger|${half}`}
          make={() => {
            // 어깨를 따라 처진 나무 팔: 가운데가 도톰하고 끝이 얇음
            const at = [-1, -0.86, -0.45, 0, 0.45, 0.86, 1];
            return loft(at.map((u) => oval(lerp(0.0125, 0.0075, Math.abs(u)), lerp(0.0085, 0.0065, Math.abs(u)), 8, 2.4).map(([a, b]): V3 => [u * half, -0.055 - 0.052 * Math.abs(u) ** 1.35 + a, b])), { crease: 0.3 });
          }}
          material={wood}
        />
      )}
      {bare && <Rod from={[-half * 0.84, -0.1, 0]} to={[half * 0.84, -0.1, 0]} r={0.0035} seg={6} material={wood} />}
    </>
  );
}

/* ---------- 선반 위의 신발 ---------- */

/** 위에서 본 밑창의 외곽과 발이 들어가는 입의 외곽. k = 둘레(0~1), 앞코 = +z */
const SOLE = (k: number, len: number): Pt => {
  const [c, s] = [Math.cos(k * Math.PI * 2), Math.sin(k * Math.PI * 2)];
  return [Math.sign(c) * Math.abs(c) ** 0.8 * (0.036 + 0.006 * s) + 0.004 * Math.max(0, s), (s * len) / 2];
};
const MOUTH = (k: number, len: number): Pt => [Math.cos(k * Math.PI * 2) * 0.0235, Math.sin(k * Math.PI * 2) * len * 0.225 - len * 0.2];

/** 낮은 단화 한 짝. 원점 = 바닥 가운데 */
function Shoe({ len, at, flip }: { len: number; at: V3; flip: boolean }) {
  const n = 16;
  return (
    <group position={at} scale={[flip ? -1 : 1, 1, 1]}>
      <Part
        id={`shoe|${len}`}
        make={() => {
          // 밑창에서 입까지: [입 쪽으로 다가간 정도, 높이의 비율, 그늘]. 끝의 두 줄은 입 안쪽
          const rows = [[0, 0, 0.4], [0.02, 0.34, 0], [0.45, 0.76, 0], [0.97, 1, 0], [1.05, 0.97, 0.7], [1.3, 0.5, 0.96]] as const;
          return new Skin().grid(n, rows.length, (i, j): Vert => {
            const k = (i % n) / n;
            const [[x0, z0], [x1, z1]] = [SOLE(k, len), MOUTH(k, len)];
            const rim = 0.059 - 0.0065 * Math.sin(k * Math.PI * 2);
            const [near, up, dim] = rows[Math.min(j, rows.length - 1)];
            if (j === rows.length) return [0, 0.03, -len * 0.2, 0, 0, 0.97];
            const [x, z] = near > 1 ? [x1 * (2 - near), (z1 + len * 0.2) * (2 - near) - len * 0.2] : [lerp(x0, x1, near), lerp(z0, z1, near)];
            return [x, lerp(0.014, rim, up), z, i * 0.03, j * 0.03, dim];
          }).build(0.3);
        }}
        material={fabricMat('#8a7a66')}
      />
      <Part id={`sole|${len}`} make={() => loft([0, 0.004, 0.016].map((y, j) => Array.from({ length: n }, (_, i): V3 => [SOLE(i / n, len)[0] * (j ? 1.07 : 1.03), y, SOLE(i / n, len)[1] * (j ? 1.02 : 1)])), { crease: 0.5 })} material={paintMat('#f1ede4', 0.7)} />
    </group>
  );
}

/* ---------- 행거 ---------- */

/** 프레임 파이프의 반지름 */
const PIPE = 0.0105;

export function ClothesRack({ w, d, h, tint }: PieceProps) {
  const pipe = pullMat(tint ?? FURNITURE_CATALOG.hanger.color);
  const [px, pz] = [w / 2 - PIPE, d / 2 - PIPE];
  // 옷걸이 고리의 꼭대기가 h 를 넘지 않는 높이
  const rod = h - 0.0164;
  const shelf = 0.17;
  const span = d / 2 - 0.004;
  // 가장 긴 옷도 선반 위의 상자에 닿지 않는 길이
  const room = rod - shelf - 0.2;
  // 폭이 좁으면 벌 수를 줄임. null = 바지를 걸친 나무 옷걸이
  const clothes: readonly (Garment | null)[] = w < 0.74 ? [COAT, KNIT, SHIRT] : w < 0.94 ? [COAT, KNIT, JACKET, SHIRT] : [COAT, null, KNIT, JACKET, SHIRT];
  const spare = w < 0.78 ? 1 : w < 1.15 ? 2 : 3;
  const [from, to] = [-px + 0.075, px - 0.06];
  const step = Math.min(0.14 + Math.max(0, w - 1) * 0.06, (to - from - (spare - 1) * 0.05 - 0.04) / clothes.length);
  const slats = share([-pz + 0.014, pz - 0.014], Array(Math.max(4, Math.round(d / 0.075))).fill(1), 0.014);
  const box = Math.min(0.34, w * 0.36);
  const shoe = Math.min(0.265, d * 0.7);

  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * px, 0, 0]}>
          <BentTube path={[[0, 0.01, pz], [0, rod, pz], [0, rod, -pz], [0, 0.01, -pz]]} bend={0.055} r={PIPE} material={pipe} />
          <Rod from={[0, shelf - 0.022, -pz]} to={[0, shelf - 0.022, pz]} r={0.0075} seg={10} material={pipe} />
          {[-pz, pz].map((z) => (
            <Foot key={z} r={PIPE * 0.88} h={0.012} z={z} />
          ))}
        </group>
      ))}
      <Rod from={[-px, rod, 0]} to={[px, rod, 0]} r={PIPE} seg={14} material={pipe} />
      {/* 하단 선반: 양옆 가로대에 얹은 원목 살대 */}
      <Part
        id={`slats|${w}|${d}`}
        make={() => boards(slats.map((z): Board => ({ x: [-px, px], y: [shelf - 0.014, shelf], z, grain: 'x', bevel: 0.002, shade: (p, [, , nz]) => (nz ? 0.5 * ease(shelf, shelf - 0.012, p[1]) : 0) })))}
        material={woodMat(FURNITURE_CATALOG.hanger.accent, true)}
      />
      {/* 뚜껑 있는 수납 상자와 구두 한 켤레 */}
      <group position={[-w * 0.5 + 0.05 + box / 2, shelf, 0]}>
        <RBox args={[box, 0.15, d * 0.7]} radius={0.006} position={[0, 0.076, 0]} material={fabricMat('#cfc3ae')} />
        <RBox args={[box + 0.008, 0.036, d * 0.7 + 0.008]} radius={0.006} position={[0, 0.152, 0]} material={fabricMat('#cfc3ae')} />
        <RBox args={[0.07, 0.022, 0.003]} radius={0.001} position={[0, 0.09, d * 0.35 + 0.001]} material={paintMat(HORN, 0.45)} />
      </group>
      {[-1, 1].map((s) => (
        <Shoe key={s} len={shoe} flip={s < 0} at={[w * 0.5 - 0.15 + s * 0.049, shelf, s * 0.008]} />
      ))}
      {clothes.map((c, i) => {
        const turn = Math.PI / 2 + [-0.07, 0.05, -0.03, 0.08, -0.05][i];
        const reach = span * Math.cos(0.08) - 0.004;
        const g = c && { ...c, len: Math.min(c.len, room), sleeve: Math.min(c.sleeve, room * 0.8) };
        return (
          <group key={i} position={[from + step * (i + 0.5), rod, 0]} rotation={[0, turn, 0]}>
            <CoatHanger half={Math.min(0.205, reach)} bare={!g} />
            {g ? (
              <>
                <Part id={`garment|${g.name}|${g.len}|${g.sleeve}|${reach}`} make={() => garmentGeometry(g, reach)} material={(g.name === 'knit' ? boucleMat : fabricMat)(g.color)} />
                <Buttons g={g} span={reach} />
              </>
            ) : (
              <Slacks half={Math.min(0.205, reach)} drop={Math.min(0.56, room - 0.12)} material={fabricMat('#46494e')} />
            )}
          </group>
        );
      })}
      {Array.from({ length: spare }, (_, i) => (
        <group key={i} position={[to - i * 0.05, rod, 0]} rotation={[0, Math.PI / 2 + [0.1, -0.06, 0.04][i], 0]}>
          <CoatHanger bare half={Math.min(0.205, span - 0.01)} />
        </group>
      ))}
    </>
  );
}
