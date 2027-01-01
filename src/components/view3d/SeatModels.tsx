import type { BufferGeometry } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import type { PieceProps } from './CatalogModels';
import { pad, type PadShape } from './cushions';
import { CORNERS } from './joinery';
import { Leg, Part, SPLAY, Stretcher, boardGeometry } from './legs';
import { boardMat, boucleMat, fabricMat, woodMat } from './materials';
import type { V3 } from './parts';
import { Hoop, WIDE, cordGeometry, roundedRect } from './pieces';
import { Skin, between, clamp01, ease, lerp, ticks, type Vert } from './skin';
import { fillet, loft, oval, shaded, type Pt } from './sweep';
import { partner } from './tones';

/**
 * 스툴·등받이 의자 (좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점). 단위 m.
 * 등받이 의자는 책상 의자처럼 앉은 사람이 -z 를 봄(등받이 +z). 다리는 모두 5~7도 벌어지고, 발끝까지 w × d 안에 들어온다.
 */

/* ---------- 스툴 ---------- */

/** 다리의 위쪽과 발끝의 반지름 (굵기 3.0cm → 2.1cm) · 보강대의 반지름 (1.8cm) */
const LEG = 0.015;
const TIP = 0.0105;
const BAR = 0.009;

/** 원형 방석: 옆이 도톰하게 부풀고 가운데가 살짝 꺼진 둥근 쿠션. 원점 = 밑면의 가운데, 가장 높은 테의 높이 = t */
function roundPad(r: number, t: number): BufferGeometry {
  const seg = WIDE;
  const around = Math.PI * 2 * r;
  // 윗면: 가운데(살짝 꺼짐) → 가장 높은 테 → 어깨. 어깨에서 옆면으로 넘어가는 줄이 박음질 자리
  const top: [number, number][] = [[0, t - 0.007], [r * 0.3, t - 0.0052], [r * 0.56, t - 0.0012], [r * 0.7, t], [r * 0.84, t - 0.0022], [r - 0.0135, t - 0.0075], [r - 0.0062, t - 0.0135]];
  const side: [number, number][] = [[r - 0.0062, t - 0.0135], [r - 0.0012, t - 0.0225], [r, t * 0.5], [r - 0.002, t * 0.3], [r - 0.0095, t * 0.1], [r - 0.019, 0]];
  const at = ([k, y]: [number, number], i: number): V3 => [Math.sin((i / seg) * Math.PI * 2) * k, y, Math.cos((i / seg) * Math.PI * 2) * k];
  return new Skin()
    .grid(seg, top.length - 1, (i, j): Vert => {
      const [x, y, z] = at(top[j], i);
      return [x, y, z, x, z, j === top.length - 1 ? 0.28 : 0];
    })
    .grid(seg, side.length - 1, (i, j): Vert => {
      const p = at(side[j], i);
      return [...p, (i / seg) * around, p[1], j ? 0.6 * (1 - ease(0, t * 0.55, p[1])) : 0.28];
    })
    .grid(seg, 1, (i, j): Vert => [...at([side[side.length - 1][0] * (1 - j), 0], i), 0, 0, 0.7])
    .build(0.3);
}

/** 원형 스툴: 가운데가 살짝 꺼진 둥근 부클레 방석 + 얇은 나무 받침 + 바깥으로 벌어진 다리 넷과 십자 보강대 */
export function RoundStool({ w, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.roundStool;
  const fabric = tint ?? color;
  const wood = woodMat(accent, true);
  const r = w / 2;
  const t = Math.min(0.064, h * 0.16);
  const plate = 0.02;
  const under = h - t - plate;
  // 발끝은 좌판의 둥근 테두리 안쪽에 딱 맞게, 위쪽은 기울기만큼 안으로
  const reach = r - TIP - 0.002;
  const lean = Math.min(under * Math.tan(SPLAY), reach * 0.5);
  const top = (reach - lean) * Math.SQRT1_2;
  const out = lean * Math.SQRT1_2;
  const brace = under * 0.36;
  const at = top + out * (1 - brace / under);
  return (
    <>
      <Part id={`stool-pad|${r}|${t}`} make={() => roundPad(r, t)} position={[0, h - t, 0]} material={boucleMat(fabric)} />
      {/* 윗면과 옆면을 잇는 박음질 선 */}
      <Hoop r={r - 0.0058} tube={0.0032} seg={WIDE} round={5} position={[0, h - 0.0132, 0]} rotation={[Math.PI / 2, 0, 0]} material={fabricMat(partner(fabric, 0.18))} />
      {/* 방석보다 안으로 들어간 나무 받침: 방석과 만나는 윗변은 그늘짐 */}
      <Part
        id={`stool-plate|${r}|${plate}`}
        make={() => shaded(boardGeometry(oval(r - 0.024, r - 0.024, WIDE), plate, { bevel: 0.0035 }), (_, y) => 0.1 + 0.6 * ease(-plate / 2, plate / 2, y))}
        position={[0, under + plate / 2, 0]}
        material={woodMat(accent)}
      />
      {CORNERS.map(([x, z]) => (
        <Leg key={`${x}${z}`} h={under + 0.003} r={LEG} foot={TIP} out={[x * out, z * out]} x={x * top} z={z * top} material={wood} />
      ))}
      {[1, -1].map((s) => (
        <Stretcher key={s} from={[-at, brace, -at * s]} to={[at, brace, at * s]} r={BAR} material={wood} />
      ))}
    </>
  );
}

/** 사각 스툴: 네 귀가 둥근 도톰한 방석 + 안으로 들어간 나무 틀 + 벌어진 다리 넷과 H 형 보강대 */
export function SquareStool({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.squareStool;
  const fabric = tint ?? color;
  const wood = woodMat(accent, true);
  const t = Math.min(0.058, h * 0.15);
  const frame = 0.03;
  const under = h - t - frame;
  const [fx, fz] = [w / 2 - TIP - 0.002, d / 2 - TIP - 0.002];
  const out = Math.min(under * Math.tan(SPLAY), Math.min(fx, fz) * 0.6) * Math.SQRT1_2;
  const [x, z] = [fx - out, fz - out];
  const brace = under * 0.4;
  const k = 1 - brace / under;
  const size = `${w}|${d}|${t}`;
  // 윗면의 가장 높은 자리가 정확히 h 가 되도록 볼록한 만큼 낮춰 잡음
  const shape: PadShape = { args: [w, t, d], corner: 0.06, edge: 0.024, crown: 0.007, dent: 0.0075, plump: 0.0015, near: [0, 0, 0, 0, 0.7], cell: 0.07, seed: 4 };
  return (
    <>
      <group position={[0, h, 0]}>
        <Part id={`stool-square|${size}`} make={() => hang(pad(shape).body.build(0.3))} material={boucleMat(fabric)} />
        <Part id={`stool-square-welt|${size}`} make={() => weltOf(shape)} material={fabricMat(partner(fabric, 0.18))} />
      </group>
      <Part
        id={`stool-frame|${w}|${d}|${frame}`}
        make={() => shaded(boardGeometry(roundedRect(w - 0.04, d - 0.04, 0.026, 3), frame, { bevel: 0.0035 }), (_, y) => 0.08 + 0.66 * ease(-frame / 2, frame / 2, y))}
        position={[0, under + frame / 2, 0]}
        material={woodMat(accent)}
      />
      {CORNERS.map(([sx, sz]) => (
        <Leg key={`${sx}${sz}`} h={under + 0.003} r={LEG} foot={TIP} out={[sx * out, sz * out]} x={sx * x} z={sz * z} material={wood} />
      ))}
      {/* H 형: 앞뒤 다리를 잇는 둘 + 그 가운데를 잇는 하나 */}
      {[-1, 1].map((s) => (
        <Stretcher key={s} from={[s * (x + out * k), brace, -(z + out * k)]} to={[s * (x + out * k), brace, z + out * k]} r={BAR} material={wood} />
      ))}
      <Stretcher from={[-(x + out * k), brace, 0]} to={[x + out * k, brace, 0]} r={BAR} material={wood} />
    </>
  );
}

/** 가장 높은 자리가 원점이 되게 내림 */
function hang(g: BufferGeometry): BufferGeometry {
  g.computeBoundingBox();
  return g.translate(0, -(g.boundingBox?.max.y ?? 0), 0);
}

/** 방석 윗면 둘레의 파이핑. 방석(hang)과 같은 만큼 내림 */
function weltOf(shape: PadShape, tube = 0.003): BufferGeometry {
  const body = pad(shape).body.build();
  body.computeBoundingBox();
  const top = body.boundingBox?.max.y ?? 0;
  body.dispose();
  return cordGeometry(pad(shape).seam(1), tube, true, 4).translate(0, -top, 0);
}

/* ---------- 등받이 의자 ---------- */

/** 등받이가 뒤로 기운 각도 (7도) */
const LEAN = Math.tan((7 * Math.PI) / 180);

/** 휘어진 나무 등판: 가운데가 뒤로 휘어 등을 감싸고, 높이는 가운데가 넓고 양 끝으로 갈수록 좁아짐. 원점 = 등판의 가운데 */
function crest({ w, h, bend, end = 0.62, t = 0.018 }: { w: number; h: number; bend: number; end?: number; t?: number }): BufferGeometry {
  return loft(
    [-1, ...ticks(-0.985, 0.985, 0.16), 1].map((u) => {
      const x = (u * w) / 2;
      // 양 끝의 모서리는 한 단 오므려 굴림
      const tip = Math.abs(u) === 1 ? 0.0035 : 0;
      const tall = h * lerp(1, end, Math.abs(u) ** 2.3) - tip * 2;
      // 휜 자리마다 판의 두께 방향을 곡선에 수직으로
      const slope = (-4 * bend * x) / (w / 2) ** 2 / 2;
      const len = Math.hypot(1, slope);
      const z = bend * (1 - u * u);
      const lift = 0.1 * h * (1 - Math.abs(u) ** 2.3);
      return roundedRect(tall, t - tip * 2, 0.0062 - tip, 2).map(([a, b]): V3 => [x - (b * slope) / len, lift + a, z + b / len + a * LEAN]);
    }),
    { round: false, crease: 0.55 },
  );
}

/** 등받이 기둥: 뒷다리에서 이어져 뒤로 기울며 가늘어지는 둥근 봉. 꼭대기는 등판 속에 묻힘 */
function post(from: V3, to: V3, r0: number, r1: number): BufferGeometry {
  return loft(
    [0, 0.14, 0.55, 1].map((t) => {
      const c = from.map((v, i) => lerp(v, to[i], t)) as V3;
      const r = lerp(r0, r1, t);
      return Array.from({ length: 12 }, (_, i): V3 => {
        const a = (i / 12) * Math.PI * 2;
        return [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r];
      });
    }),
    { open: 'start', metal: true, shade: ([, y]) => 0.2 * (1 - ease(from[1], from[1] + 0.06, y)) },
  );
}

/** 등받이 의자: 벌어진 다리와 H 형 보강대 + 앞이 넓은 나무 좌판과 얇은 방석 + 뒤로 기운 휜 등판과 세로 살. 고른 색은 나무 골조에 */
export function DiningChair({ w, d, h, tint }: PieceProps) {
  const { color, accent } = FURNITURE_CATALOG.diningChair;
  const upright = boardMat(tint ?? color, true);
  const across = boardMat(tint ?? color);
  const seat = between(h * 0.56, 0.42, 0.47);
  const [board, soft] = [0.024, 0.03];
  const under = seat - soft - board;
  const tall = h - seat;
  const size = `${w}|${d}|${h}`;

  // 발끝은 가구 크기 안쪽에 딱 맞게. 앞다리는 앞과 옆으로, 뒷다리는 뒤와 옆으로 벌어짐
  const lean = under * Math.tan(SPLAY);
  const [ox, oz] = [lean * 0.66, lean * 0.75];
  const [fx, fz] = [w / 2 - TIP - 0.002, d / 2 - TIP - 0.002];
  const front = -fz + oz;
  // 등받이 기둥의 꼭대기는 휜 등판까지 가구 크기 안에
  const bend = Math.min(0.03, w * 0.065);
  const railH = between(tall * 0.27, 0.07, 0.105);
  const rear = Math.min(fz - oz * 0.35, d / 2 - 0.0095 - bend - (h - under) * LEAN);
  const postX = fx - ox;
  const zAt = (y: number) => rear + (y - under) * LEAN;
  const backOut: [number, number] = [ox, Math.min(lean * 0.94, fz - rear)];

  // 좌판: 앞이 넓고 뒤가 좁은 사다리꼴
  const [sf, sb] = [front - 0.032, rear + 0.011];
  const [wf, wb] = [Math.min(w / 2 - 0.006, postX + 0.03), postX + 0.002];
  const outline = (inset: number): Pt[] =>
    fillet([[-(wb - inset), sb - inset], [wb - inset, sb - inset], [wf - inset, sf + inset], [-(wf - inset), sf + inset]], [0.006 + inset, 0.006 + inset, 0.055 - inset * 0.4, 0.055 - inset * 0.4], 5);

  const railY = h - railH * 0.6;
  const lowY = seat + between(tall * 0.13, 0.03, 0.06);
  const railW = (postX - 0.004) * 2;
  const brace = under * 0.42;
  const k = 1 - brace / under;
  const slats = Math.max(3, Math.round((railW - 0.06) / 0.062));
  /** 등판이 휜 만큼: 세로 살도 같은 곡면 위에 섬 */
  const arc = (x: number) => bend * (1 - (x / (railW / 2)) ** 2);
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Leg h={under + 0.004} r={LEG} foot={TIP} out={[s * ox, -oz]} x={s * postX} z={front} material={upright} />
          {/* 뒷다리는 좌판 옆을 지나 등받이 기둥까지 한 줄로 이어짐 */}
          <Leg h={under + 0.012} r={LEG} foot={TIP} out={[s * backOut[0], backOut[1]]} x={s * postX} z={rear} dark={0.2} material={upright} />
          <Part id={`chair-post|${size}|${s}`} make={() => post([s * postX, under + 0.012, rear], [s * (postX - 0.005), h - railH * 0.36, zAt(h - railH * 0.36)], LEG, 0.0088)} material={upright} />
          <Stretcher from={[s * (postX + ox * k), brace, front - oz * k]} to={[s * (postX + backOut[0] * k), brace, rear + backOut[1] * k]} r={BAR} material={upright} />
        </group>
      ))}
      <Stretcher from={[-(postX + ox * k), brace, (front + rear) / 2]} to={[postX + ox * k, brace, (front + rear) / 2]} r={BAR} material={upright} />

      {/* 나무 좌판 + 가운데가 살짝 꺼진 방석. 둘이 만나는 자리는 그늘짐 */}
      <Part
        id={`chair-board|${size}`}
        make={() => shaded(boardGeometry(outline(0), board, { bevel: 0.005 }), (_, y) => (y > board * 0.3 ? 0.55 : y < -board * 0.45 ? 0.5 : 0.05))}
        position={[0, under + board / 2, 0]}
        material={across}
      />
      <Part id={`chair-cushion|${size}`} make={() => seatPad(outline(0.013), soft, (sf + sb) / 2)} position={[0, under + board - 0.001, 0]} material={fabricMat(accent)} />

      {/* 등받이: 휜 등판 + 세로 살 + 아래 가로대 */}
      <Part id={`chair-crest|${railW}|${railH}|${bend}`} make={() => crest({ w: railW + 0.02, h: railH, bend })} position={[0, railY, zAt(railY)]} material={across} />
      <Part id={`chair-low|${railW}|${bend}`} make={() => crest({ w: railW, h: 0.026, bend, end: 0.8, t: 0.016 })} position={[0, lowY, zAt(lowY)]} material={across} />
      {Array.from({ length: slats }, (_, i) => {
        const x = lerp(-1, 1, (i + 0.5) / slats) * (railW / 2 - 0.022);
        const spread = 1.05;
        return <Stretcher key={i} from={[x, lowY + 0.004, zAt(lowY) + arc(x)]} to={[x * spread, railY - railH * 0.2, zAt(railY - railH * 0.2) + arc(x * spread)]} r={0.0062} material={upright} />;
      })}
    </>
  );
}

/** 좌판 외곽을 따라 만든 얇은 방석: 가장자리는 둥글고 한가운데는 앉은 자리처럼 조금 꺼짐. 원점 높이 = 밑면 */
function seatPad(line: readonly Pt[], t: number, mid: number): BufferGeometry {
  const n = line.length;
  // [가운데로 모인 정도, 높이]. 가장자리는 네 줄로 둥글리고 안쪽은 넓게
  const rings: [number, number][] = [[0.012, 0], [0, t * 0.22], [0, t * 0.58], [0.018, t * 0.88], [0.06, t], [0.22, t + 0.0035], [0.5, t + 0.001], [0.78, t - 0.0025], [1, t - 0.0035]];
  const at = (i: number, [inward, y]: [number, number]): V3 => {
    const [x, z] = line[i % n];
    return [x * (1 - inward), y, mid + (z - mid) * (1 - inward)];
  };
  let run = 0;
  const along = Array.from({ length: n + 1 }, (_, i) => (run += i ? Math.hypot(line[i % n][0] - line[i - 1][0], line[i % n][1] - line[i - 1][1]) : 0));
  return new Skin()
    .grid(n, 3, (i, j): Vert => {
      const p = at(i, rings[j]);
      return [...p, along[i], p[1], 0.65 * (1 - clamp01(p[1] / (t * 0.7)))];
    }, true)
    .grid(n, rings.length - 4, (i, j): Vert => {
      const p = at(i, rings[j + 3]);
      return [...p, p[0], p[2], 0];
    }, true)
    .build(0.3);
}
