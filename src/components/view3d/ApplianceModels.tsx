import { FURNITURE_CATALOG, WASHER_TOWER_H } from '../../data/furnitureCatalog';
import { clamp } from '../../lib/geometry';
import type { PieceProps } from './CatalogModels';
import { casing, faceWithHole, plate, roundEdge, seamShade, seamTicks, spun, wrapDoor, type Cut, type Groove } from './casing';
import { useSharedGeometry } from './geometryPool';
import { Part } from './legs';
import { gapMat, glossMat, ledMat, metalMat, plasticMat, portholeMat, pullMat, satinMat } from './materials';
import { RBox, type V3 } from './parts';
import { Cyl, Dot, Flat, Hoop, Slab, WIDE } from './pieces';
import { Skin, ease, lerp } from './skin';
import { join, loft, type Pt } from './sweep';

/**
 * 냉장고와 드럼 세탁기 (좌표 기준은 CatalogModels 와 같음: 중심 바닥 원점, 앞 = +z).
 * 문짝은 모서리가 감기는 새틴 강판으로, 문과 문 사이와 조작부의 이음선은 실제로 들어간 틈과 구워 둔 그늘로 그린다.
 */

/* ---------- 냉장고 ---------- */

/** 문 두께 · 문과 몸통 사이 고무 패킹의 폭 · 위아래 문 사이의 틈 */
const DOOR = 0.058;
const PACKING = 0.009;
const SLOT = 0.014;
/** 손끼움 자리에서 아래 문의 윗변이 더 내려간 깊이 */
const DIP = 0.015;

/** 문이 만나는 자리의 매립형 손끼움: 앞에서는 14mm 틈, 안쪽은 위아래로 넓어져 손끝이 걸림 */
const grip = (at: number, up: boolean, t = DOOR): Cut[] => {
  const s = up ? -1 : 1;
  const list: Cut[] = [
    [at + s * 0.05, 0],
    [at + s * 0.016, 0],
    [at + s * 0.0062, 0.0003, 0.1],
    [at + s * 0.0018, 0.0021, 0.26],
    [at, 0.0062, 0.56],
    [at + s * 0.005, 0.015, 0.84],
    [at + s * 0.016, Math.min(0.03, t - 0.002), 0.97],
    [at + s * 0.016, t, 1],
  ];
  return up ? list : list.reverse();
};

/** 일곱 획 숫자. 높이 k, 가운데 원점, 앞(+z)을 봄 */
const STROKES: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '8': 'abcdefg', '-': 'g' };
function digits(text: string, k: number) {
  const [wide, t, step] = [k * 0.52, k * 0.13, k * 0.78];
  const skin = new Skin();
  const bar = (x: number, y: number, w: number, h: number) => skin.grid(1, 1, (i, j) => [x + (i - 0.5) * w, y + (j - 0.5) * h, 0, i, j], true);
  [...text].forEach((c, n) => {
    const x = (n - (text.length - 1) / 2) * step;
    if (c === ':') for (const s of [-1, 1]) bar(x, s * k * 0.17, t, t);
    for (const on of STROKES[c] ?? '') {
      const level = { a: 1, g: 0, d: -1 }[on];
      if (level !== undefined) bar(x, (level * (k - t)) / 2, wide - t * 1.3, t);
      else bar(x + ('bc'.includes(on) ? 1 : -1) * ((wide - t) / 2), ('bf'.includes(on) ? 1 : -1) * k * 0.25, t, k * 0.5 - t * 1.1);
    }
  });
  return skin.build();
}

/** 표시창의 은은한 흰빛. 모두 한 재질이라 한 번에 그려짐 */
const glowMat = () => ledMat('#cfe6ee');

/** 꺼진 듯 켜진 작은 숫자 */
function Digits({ text, k, at }: { text: string; k: number; at: V3 }) {
  return <mesh geometry={useSharedGeometry(`digits|${text}|${k}`, () => digits(text, k))} position={at} material={glowMat()} />;
}

/**
 * 냉장고: 네 모서리가 부드럽게 감기는 문 + 문 사이의 또렷한 리세스(안쪽이 손잡이) + 그 아래를 따라가는 가는 금속 띠.
 * 100cm 미만은 상판 밑으로 손을 넣는 문 하나, 그보다 크면 위가 냉동실인 문 둘, 폭 80cm 부터는 좌우로 나뉜 문 넷
 */
export function Fridge({ w, d, h, tint }: PieceProps) {
  const shell = satinMat(tint ?? FURNITURE_CATALOG.fridge.color);
  const dark = plasticMat('#2c3036', 0.6);
  const face = d / 2 - 0.0012;
  const front = face - DOOR - PACKING;
  const [base, low] = [0.05, 0.054];
  const mini = h < 1;
  const pair = w >= 0.8;
  const lid = 0.026;
  const top = mini ? h - lid - 0.011 : h - 0.012;
  const split = pair ? lerp(low, top, 0.43) : top - clamp((top - low) * 0.3, 0.26, 0.55);
  // 문짝의 [아랫변, 윗변]. 아래에서부터
  const levels: Pt[] = mini ? [[low, top]] : [[low, split - SLOT / 2], [split + SLOT / 2, top]];
  const cols: Pt[] = pair ? [[-w / 2, -0.002], [0.002, w / 2]] : [[-w / 2, w / 2]];
  const roof = mini ? h - lid : h;
  const key = `${w}|${d}|${h}`;
  // 손끼움 자리: 경첩 반대쪽(문이 넷이면 가운데)에서 틈이 더 넓게 벌어짐
  const [hold, half] = pair ? [0, 0.13] : [-w * 0.24, Math.min(0.075, w * 0.14)];
  const dip = (x: number) => ease(hold - half - 0.035, hold - half, x) * (1 - ease(hold + half, hold + half + 0.035, x));
  const across = [-1, 1].flatMap((s) => [0, 0.25, 0.5, 0.75, 1].map((k) => hold + s * (half + 0.035 * k))).sort((a, b) => a - b);
  const panel: V3 = [pair ? -w / 4 : 0, top - (mini ? 0.07 : 0.075), face];

  return (
    <>
      {/* 몸통: 문과 만나는 앞끝으로 갈수록 그늘 */}
      <Part id={`fridge|${key}`} make={() => casing({ w, z: [-d / 2, front], y: [base, roof], r: 0.004, crown: 0.006, cut: 0.016, shade: (_, y, z) => (z > front - 0.006 ? 0.55 : y < base + 0.001 ? 0.5 : 0) })} material={shell} />
      <Part
        id={`fridge-doors|${key}`}
        make={() =>
          join(
            levels.flatMap(([a, b], row) =>
              cols.map((x, col) =>
                wrapDoor({
                  x,
                  face,
                  t: DOOR,
                  r: [col ? 0.005 : 0.02, col < cols.length - 1 ? 0.005 : 0.02],
                  side: [col ? 0.9 : 0.16, col < cols.length - 1 ? 0.9 : 0.16],
                  cuts: [...(row ? grip(a, false) : roundEdge(a, false, 0.014, DOOR)), ...(row === levels.length - 1 && !mini ? roundEdge(b, true, 0.014, DOOR, 0.3) : grip(b, true))],
                  xs: across,
                  warp: (px, y) => dip(px) * (row ? 0.006 * (1 - ease(a + 0.016, a + 0.05, y)) : mini || row < levels.length - 1 ? -DIP * ease(b - 0.05, b - 0.016, y) : 0),
                }),
              ),
            ),
          )
        }
        material={shell}
      />
      {/* 미니 냉장고의 상판: 문 위까지 앞으로 나옴 */}
      {mini && <Part id={`fridge-lid|${key}`} make={() => casing({ w, z: [-d / 2, face], y: [roof + 0.0006, h], r: 0.02, crown: 0.005, sole: 0.0025, shade: (_, y) => (y < roof + 0.001 ? 0.6 : 0) })} material={shell} />}
      {/* 틈 안쪽: 고무 패킹과 문 사이의 바닥 */}
      <Part
        id={`fridge-gap|${key}`}
        make={() => {
          const skin = new Skin();
          const wall = (x: Pt, y: Pt, z: number) => skin.grid(1, 1, (i, j) => [x[i], y[j], z, x[i], y[j]], true);
          const edge: Pt = [-w / 2 + 0.012, w / 2 - 0.012];
          for (const [, b] of levels.slice(0, mini ? 1 : -1)) wall(edge, [b - 0.02 - DIP, b + (mini ? 0.012 : SLOT + 0.024)], face - 0.034);
          if (pair) wall([-0.008, 0.008], [low + 0.004, top - 0.004], face - 0.012);
          for (const s of [-1, 1]) skin.grid(1, 1, (i, j) => [s * (w / 2 - 0.007), j ? top - 0.006 : low + 0.006, i ? face - DOOR + 0.002 : front - 0.002, i, j], s < 0);
          skin.grid(1, 1, (i, j) => [(i - 0.5) * (w - 0.014), top - 0.006, j ? face - DOOR + 0.002 : front - 0.002, i, j]);
          return skin.build();
        }}
        material={gapMat()}
      />
      {/* 아래 문의 윗변을 감싼 가는 금속 띠: 손끼움 홈의 입구 */}
      <Part
        id={`fridge-lip|${key}`}
        make={() =>
          join(
            cols.map(([a, b]) => {
              const y = levels[0][1];
              const line: [number, number][] = [[y - 0.0052, face - 0.001], [y - 0.0052, face + 0.0008], [y - 0.0018, face - 0.0006], [y + 0.0006, face - 0.0046], [y + 0.0006, face - 0.0068], [y - 0.002, face - 0.0062]];
              const inset = (x: number, s: number) => x + s * (Math.abs(x) > 0.01 ? 0.021 : 0.006);
              const [from, to] = [inset(a, 1), inset(b, -1)];
              return loft([from, ...across.filter((x) => x > from && x < to), to].map((x) => line.map(([py, pz]): V3 => [x, py - DIP * dip(x), pz])), { metal: true, crease: 0.8, round: false });
            }),
          )
        }
        material={pullMat('#c6cace')}
      />
      {/* 받침: 안으로 들어간 통풍구 + 조절 발 */}
      <Part
        id={`fridge-base|${key}`}
        make={() => {
          const [x, z] = [w / 2 - 0.016, face - 0.052];
          const slots = [0.019, 0.027, 0.035];
          const grille = plate([-x, -x + 0.04, x - 0.04, x], [0.01, ...slots.flatMap((v) => [v, v + 0.0036]), base + 0.002], z, (px, y) => (Math.abs(px) < x - 0.04 && slots.some((v) => y > v && y < v + 0.0036) ? 0.95 : lerp(0.1, 0.5, ease(0.01, base, y))));
          return join([grille, casing({ w: x * 2, z: [-d / 2 + 0.02, z - 0.0002], y: [0.01, base + 0.002], r: 0.002, crown: 0.001, sole: 0.001, open: [0.011, base + 0.001] })]);
        }}
        material={dark}
      />
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <Cyl key={`${sx}${sz}`} r={0.017} h={0.011} seg={14} position={[sx * (w / 2 - 0.05), 0.0055, sz > 0 ? face - 0.085 : -d / 2 + 0.06]} material={dark} />))}
      {/* 경첩 덮개 */}
      {!mini && (pair ? [-1, 1] : [1]).map((s) => <RBox key={s} args={[0.07, 0.0114, DOOR + PACKING + 0.016]} radius={0.004} position={[s * (w / 2 - 0.056), h - 0.0059, front + (DOOR + PACKING) / 2 - 0.016]} material={shell} />)}
      {/* 숨은 표시창: 작은 검은 유리에 냉장 · 냉동 온도만 */}
      <group position={panel}>
        <Slab upright size={[0.07, 0.019, 0.0024]} corner={0.0095} material={glossMat()} />
        <Digits text="3" k={0.0076} at={[-0.016, 0, 0.0014]} />
        {!mini && <Digits text="-20" k={0.0076} at={[0.012, 0, 0.0014]} />}
      </group>
    </>
  );
}

/* ---------- 드럼 세탁기 · 워시타워 ---------- */

/** 문이 본체보다 앞으로 나온 깊이 · 문의 바깥 반지름에 대한 창의 반지름 · 드럼이 들어간 깊이 */
const BULGE = 0.04;
const PORT = 0.66;
const DEEP = 0.17;
/** 이음선에서 이만큼 떨어지면 그늘이 끝남 */
const CALM = 0.0065;

/** 창 유리의 단면: 가운데가 안쪽으로 오목해 빛이 둥글게 맺힘 */
const PANE: Groove[] = [[1, 0.012], [0.9, 0.0075], [0.62, 0.0015], [0.3, -0.0018], [0, -0.0026]];

/** 둥근 문: 가는 금속 테 → 볼록한 글로시 다크 링 → 고무 패킹 → 안으로 들어간 원통 드럼. 원점 = 본체 앞면의 문 가운데 */
function RoundDoor({ y, z, r }: { y: number; z: number; r: number }) {
  const port = r * PORT;
  const drum = port * 1.03;
  const glass = useSharedGeometry(`porthole-glass|${r}`, () => spun(PANE.map(([k, at]): Groove => [k * port * 1.004, at]), 24));
  const turn: V3 = [Math.PI / 2, 0, 0];
  return (
    <group position={[0, y, z]}>
      <Part id={`porthole-trim|${r}`} make={() => spun([[r, 0, 0.5], [r, 0.004], [r * 0.997, 0.0056], [r * 0.984, 0.0056], [r * 0.982, 0.002, 0.8]], WIDE)} rotation={turn} material={pullMat('#c6cace')} />
      <Part
        id={`porthole-ring|${r}`}
        make={() => spun([[r * 0.982, 0.001, 0.8], [r * 0.982, 0.011, 0.2], [r * 0.968, 0.0205], [r * 0.93, 0.0285], [r * 0.87, 0.0332], [r * 0.8, 0.0345], [r * 0.735, 0.0325], [r * 0.69, 0.0265, 0.1], [r * 0.668, 0.017, 0.4], [port, 0.004, 0.7], [port, -0.012, 0.9]], WIDE)}
        rotation={turn}
        material={glossMat()}
      />
      {/* 고무 패킹: 문 안쪽에서 드럼 입구까지 두 번 접힌 주름 */}
      <Part id={`porthole-seal|${r}`} make={() => spun([[port * 1.01, -0.008, 0.5], [port * 0.965, -0.012, 0.25], [port * 0.955, -0.018, 0.3], [port * 0.985, -0.022, 0.75], [port * 0.96, -0.028, 0.45], [port * 0.965, -0.036, 0.7]], 24)} rotation={turn} material={plasticMat('#5a6067', 0.62)} />
      {/* 드럼: 안으로 갈수록 어두운 스테인리스 통 + 뒤판 + 날개 셋 */}
      <Part
        id={`drum|${r}`}
        make={() => {
          const wall = spun([[port * 0.96, -0.034, 0.62], [drum, -0.05, 0.5], [drum, -0.1, 0.6], [drum, 0.016 - DEEP, 0.78], [drum * 0.94, -DEEP, 0.9], [drum * 0.9, -DEEP, 0.72], [drum * 0.62, 0.005 - DEEP, 0.6], [drum * 0.58, 0.001 - DEEP, 0.78], [drum * 0.24, 0.004 - DEEP, 0.56], [drum * 0.21, 0.014 - DEEP, 0.42], [0, 0.016 - DEEP, 0.42]], 24);
          const fin = (k: number) => {
            const a = (k / 3) * Math.PI * 2 + 0.52;
            const at = (out: number, side: number, deep: number): V3 => [Math.cos(a) * out - Math.sin(a) * side, deep, Math.sin(a) * out + Math.cos(a) * side];
            const slice = (deep: number, tall: number) => [[0, -0.034], [0.5, -0.021], [0.92, -0.01], [1, 0], [0.92, 0.01], [0.5, 0.021], [0, 0.034]].map(([up, side]) => at(drum - tall * up, side, deep));
            return loft([slice(-0.05, 0.002), slice(-0.064, drum * 0.13), slice(-0.085, drum * 0.19), slice(0.004 - DEEP, drum * 0.19)], { metal: true, open: 'end', shade: ([x, deep, z]) => lerp(0.46, 0.66, ease(-0.05, -DEEP, deep)) + 0.24 * ease(drum * 0.9, drum, Math.hypot(x, z)) });
          };
          return join([wall, fin(0), fin(1), fin(2)]);
        }}
        rotation={turn}
        material={metalMat('#aab0b7')}
      />
      {/* 물구멍 */}
      <Part
        id={`drum-holes|${r}`}
        make={() => {
          const skin = new Skin();
          for (const [row, deep] of [-0.068, -0.088, -0.108, -0.128].entries()) {
            for (let i = 0; i < 24; i++) {
              const a = ((i + (row % 2) / 2) / 24) * Math.PI * 2;
              const [c, s, k] = [Math.cos(a), Math.sin(a), drum - 0.0006];
              skin.grid(1, 1, (u, v) => [c * k - s * (u - 0.5) * 0.005, deep + (v - 0.5) * 0.005, s * k + c * (u - 0.5) * 0.005, u, v, 0.6], true);
            }
          }
          return skin.build();
        }}
        rotation={turn}
        material={gapMat()}
      />
      <mesh geometry={glass} rotation={turn} material={portholeMat()} renderOrder={2} />
      {/* 여는 손잡이: 링을 따라 휜 도톰한 턱 + 그 위의 가는 금속 선 */}
      <Hoop r={r * 0.9} tube={0.0075} arc={0.66} seg={12} round={8} position={[0, 0, 0.0292]} rotation={[0, 0, Math.PI - 0.33]} material={glossMat()} />
      <Hoop r={r * 0.9} tube={0.0019} arc={0.56} seg={12} round={6} position={[0, 0, 0.0366]} rotation={[0, 0, Math.PI - 0.28]} material={pullMat('#c6cace')} />
    </group>
  );
}

/** 다이얼: 바닥의 가는 홈 + 곧은 옆면 + 오목한 윗면 + 위쪽을 가리키는 빛 눈금 */
function Dial({ at, r = 0.027 }: { at: V3; r?: number }) {
  return (
    <group position={at}>
      <Part id={`dial|${r}`} make={() => spun([[r * 1.24, 0.0002, 0.5], [r * 1.2, 0.0012, 0.2], [r * 1.07, 0.0012, 0.9], [r * 1.02, 0.0012, 0.95], [r, 0.003, 0.5], [r, 0.0145], [r * 0.965, 0.0172], [r * 0.89, 0.0182], [r * 0.82, 0.0168, 0.12], [0, 0.016, 0.06]], 20)} rotation={[Math.PI / 2, 0, 0]} material={pullMat('#d5d8dc')} />
      <Flat w={0.0022} h={r * 0.3} position={[0, r * 0.6, 0.0169]} material={glowMat()} />
    </group>
  );
}

type Rect = readonly [x: Pt, y: Pt];
/** 네모의 둘레에서 떨어진 거리. 안쪽이면 음수 */
const away = ([[x0, x1], [y0, y1]]: Rect, x: number, y: number) => Math.max(x0 - x, x - x1, y0 - y, y - y1);
/** 네모 둘레를 따라 이음선을 그을 눈금 */
const around = ([a, b]: Pt) => [...seamTicks(a), ...seamTicks(b)];

/**
 * 드럼 세탁기. 높으면 건조기를 위에 올린 일체형 타워: 한 몸의 외함에 둥근 문 둘 + 가운데를 가로지르는 검은 유리 조작부.
 * 앞면은 문 자리가 실제로 뚫려 있어 안쪽 드럼이 들여다보인다
 */
export function Washer({ w, d, h, tint }: PieceProps) {
  const shell = satinMat(tint ?? FURNITURE_CATALOG.washer.color);
  const dark = plasticMat('#22262b', 0.7);
  const tower = h * 100 >= WASHER_TOWER_H;
  const face = d / 2 - BULGE;
  const [foot, crown, corner] = [0.016, 0.014, 0.022];
  const [floor, roof, edge] = [foot + 0.003, h - crown, w / 2 - corner];
  const kick = foot + 0.072;
  // 조작부: 세탁기는 맨 위, 타워는 두 몸의 경계
  const band = tower ? 0.124 : 0;
  const seam = tower ? foot + (h - foot - band) / 2 : h - 0.12;
  const sill = tower ? seam - 0.084 : seam;
  const r = Math.min(w * 0.395, 0.262, (sill - kick) / 2 - 0.01);
  const [lower, upper] = [(kick + sill) / 2, (seam + band + roof) / 2];
  const seams = tower ? [kick, seam, seam + band] : [kick, seam];
  const drawer: Rect = [[0.006 - edge, 0.006 - edge + w * 0.29], tower ? [seam - 0.072, seam - 0.011] : [seam + 0.011, roof - 0.004]];
  const hatch: Rect = [[edge - 0.122, edge - 0.014], [kick - 0.055, kick - 0.013]];
  const key = `${w}|${d}|${h}`;
  const near = (v: number) => Math.max(...seams.map((at) => seamShade(v - at)));
  const gap = 0.0026;

  return (
    <>
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <Cyl key={`${sx}${sz}`} r={0.021} h={foot + 0.002} seg={14} position={[sx * (w / 2 - 0.06), foot / 2 + 0.001, sz > 0 ? face - 0.06 : -d / 2 + 0.06]} material={dark} />))}
      <Part
        id={`washer|${key}`}
        make={() =>
          join([
            casing({
              w,
              z: [-d / 2, face],
              y: [foot, h],
              r: corner,
              rear: 0.008,
              crown,
              open: [floor, roof],
              rows: seams.flatMap(seamTicks),
              cut: corner + 0.004,
              // 이음선은 앞 모서리까지만 감아 돌고, 타워의 두 몸이 만나는 선은 옆면까지 이어짐
              shade: (_, y, z) => (y < foot + 0.001 ? 0.6 : Math.max(...seams.map((at, i) => (z > face - corner - 0.001 || (tower && i > 0) ? seamShade(y - at) : 0)))),
            }),
            // 아래 띠: 배수 필터 뚜껑의 이음선
            plate([-edge, edge, ...around(hatch[0])], [floor, ...seamTicks(kick), ...around(hatch[1])], face, (x, y) => Math.max(near(y), seamShade(away(hatch, x, y)))),
            faceWithHole({ x: [-edge, edge], y: [kick + CALM, sill - (tower ? 0 : CALM)], z: face, at: [0, lower], r: r * 0.99 }),
            // 세제 투입구가 있는 띠: 서랍 자리는 비워 둠
            plate([-edge, edge, ...drawer[0].flatMap((v, i) => [v, v + (i ? gap : -gap)])], [tower ? sill : seam - CALM, ...seamTicks(seam).filter((v) => !tower || v < seam + 0.0016), ...(tower ? [] : [roof]), ...drawer[1].flatMap((v, i) => [v, v + (i ? gap : -gap)])], face, (x, y) => (away(drawer, x, y) < gap ? -1 : near(y))),
            ...(tower ? [plate([-edge, edge], seamTicks(seam + band).filter((v) => v > seam + band - 0.0016), face, (_, y) => near(y)), faceWithHole({ x: [-edge, edge], y: [seam + band + CALM, roof], z: face, at: [0, upper], r: r * 0.99 })] : []),
            // 세제 투입구: 아랫변 밑으로 손끝을 넣어 당기는 서랍
            wrapDoor({ x: drawer[0], face: face + 0.0008, t: 0.028, r: [0.003, 0.003], side: [0.92, 0.92], cuts: [...grip(drawer[1][0], false, 0.028), ...roundEdge(drawer[1][1], true, 0.003, 0.028, 0.92)] }),
          ])
        }
        material={shell}
      />
      {/* 서랍과 조작부 둘레의 틈으로 속이 비쳐 보이지 않게 뒤를 막는 검은 면 */}
      <Flat w={edge * 2} h={(tower ? seam + band + 0.03 : roof) - drawer[1][0] + 0.03} position={[0, ((tower ? seam + band + 0.03 : roof) + drawer[1][0] - 0.03) / 2, face - 0.0115]} material={gapMat()} castShadow receiveShadow />
      <RoundDoor y={lower} z={face} r={r} />
      {tower ? (
        <>
          <RoundDoor y={upper} z={face} r={r} />
          {/* 가운데 조작부: 앞면을 가로지르는 검은 유리 */}
          <Part id={`washer-band|${key}`} make={() => wrapDoor({ x: [-edge, edge], face: face + 0.0006, t: 0.012, r: [0.003, 0.003], side: [0.9, 0.9], cuts: [...roundEdge(seam + 0.0013, false, 0.003, 0.012, 0.9), ...roundEdge(seam + band - 0.0013, true, 0.003, 0.012, 0.9)] })} material={glossMat()} />
          <Dial at={[0, seam + band / 2, face + 0.0006]} r={0.029} />
          <Digits text="1:20" k={0.02} at={[-w * 0.25, seam + band / 2 + 0.008, face + 0.0012]} />
          <Digits text="0:45" k={0.02} at={[w * 0.25, seam + band / 2 + 0.008, face + 0.0012]} />
          {[-1, 1].map((s) => (
            <Lights key={s} n={5} at={[s * w * 0.25, seam + band / 2 - 0.02, face + 0.0012]} />
          ))}
        </>
      ) : (
        <>
          <Dial at={[w * 0.06, (seam + roof) / 2, face]} />
          <Slab upright size={[w * 0.28, 0.036, 0.0024]} corner={0.018} position={[w * 0.28, (seam + roof) / 2, face + 0.0004]} material={glossMat()} />
          <Digits text="1:20" k={0.0155} at={[w * 0.235, (seam + roof) / 2, face + 0.0018]} />
          <Lights n={4} at={[w * 0.35, (seam + roof) / 2, face + 0.0018]} />
        </>
      )}
    </>
  );
}

/** 조작부의 상태 표시: 작은 빛 점 한 줄. 고른 것만 조금 크게 */
const Lights = ({ n, at }: { n: number; at: V3 }) => (
  <group position={at}>
    {Array.from({ length: n }, (_, i) => (
      <Dot key={i} r={i ? 0.0011 : 0.0021} seg={10} position={[(i - (n - 1) / 2) * 0.0125, 0, 0]} material={glowMat()} />
    ))}
  </group>
);
