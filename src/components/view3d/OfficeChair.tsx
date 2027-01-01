import { CatmullRomCurve3, Vector3, type BufferGeometry } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { pad, type PadShape } from './cushions';
import { BentTube, Part, boardGeometry } from './legs';
import { fabricMat, frameMat, plasticMat } from './materials';
import { RBox, type V3 } from './parts';
import { Cyl, Rod, Turned, cordGeometry, roundedRect } from './pieces';
import { Skin, between, clamp01, ease, lerp, ticks, type Vert } from './skin';
import { join, loft, oval, shaded } from './sweep';
import { partner } from './tones';

/**
 * 책상 의자 (좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점, 앉은 사람은 -z 를 보고 등받이는 +z). 단위 m.
 * 의자가 커져도 좌판과 등받이는 사람 몸에 맞는 크기를 넘지 않고, 다섯 발만 넓어진다. 모든 부재는 w × d × h 안에 들어온다.
 */

interface Props {
  w: number;
  d: number;
  h: number;
  tint?: string;
}

/** 등받이 틀의 굵기(반지름) · 팔걸이 파이프의 굵기 */
const TUBE = 0.0115;
const ARM = 0.0095;
/** 등받이가 뒤로 기운 정도 (약 10도) · 허리가 앞으로 나온 깊이와 그 높이(등받이의 몇 할) · 양옆이 몸을 감싸는 깊이 */
const LEAN = 0.18;
const LUMBAR = { deep: 0.02, at: 0.32 };
const WRAP = 0.042;

/** 치수에 맞춘 부재의 자리 */
function plan(w: number, d: number, h: number) {
  const seatW = Math.min(w - 0.077, 0.5);
  const seatD = Math.min(d * 0.9, 0.5);
  // 좌판 높이는 전체 높이에 비례하되 40~50cm 사이
  const seat = between(h * 0.52, 0.4, 0.5);
  // 키 큰 의자는 등받이 위에 목 받침을 따로 둠
  const head = h >= 1.08 ? 0.14 : 0;
  const [y0, y1] = [seat + 0.085, h - TUBE - (head ? head + 0.032 : 0)];
  const back = Math.min(d / 2 - TUBE - 0.001, seatD / 2 + 0.05);
  return { seatW, seatD, seat, head, y0, y1, back, seatZ: Math.max(seatD / 2 - d / 2 + 0.003, -0.02), armX: Math.min(w / 2 - 0.0255, seatW / 2 + 0.0145), armY: seat + 0.185 };
}
type Plan = ReturnType<typeof plan>;

/** 등받이 곡면의 한 점. u = 왼쪽 -1 ~ 오른쪽 1, v = 밑 0 ~ 위 1. 허리에서 앞으로 나왔다가 어깨로 갈수록 뒤로 눕고, 양옆은 앞으로 감쌈 */
function onBack({ seatW, y0, y1, back }: Plan, u: number, v: number): V3 {
  const tall = y1 - y0;
  const taper = 1 - 0.13 * ease(0.4, 1.05, v) - 0.11 * ease(0.34, -0.05, v);
  const z = back - tall * LEAN * (1 - v) - LUMBAR.deep * Math.exp(-(((v - LUMBAR.at) / 0.22) ** 2)) - WRAP * u * u * (1 - 0.25 * v);
  return [(seatW / 2 - 0.004) * u * taper, y0 + tall * v, z];
}

/** 네 귀가 둥근 등판의 바둑판 눈금 (-1 ~ 1). 테두리의 점이 틀의 중심선과 꼭 맞음 */
const MARKS = Array.from({ length: 13 }, (_, i) => Math.sin(((i / 12 - 0.5) * Math.PI) / 1.06) / Math.sin(Math.PI / 2.12));
const squircle = (s: number, t: number): [number, number] => {
  const m = Math.max(Math.abs(s), Math.abs(t));
  if (!m) return [0, 0];
  const k = (Math.abs(s / m) ** 4.6 + Math.abs(t / m) ** 4.6) ** (-1 / 4.6);
  return [s * k, t * k];
};

/** 등판: 틀 사이에 팽팽하게 씌운 천. 앞은 솜이 얇게 든 쿠션, 뒤는 납작하고, 틀에 물린 둘레는 그늘짐 */
function backPanel(p: Plan): BufferGeometry {
  const last = MARKS.length - 1;
  const face = (front: boolean) =>
    (i: number, j: number): Vert => {
      const [s, t] = [MARKS[i], -MARKS[j]];
      const [u, v] = squircle(s, t);
      const [x, y, z] = onBack(p, u, (v + 1) / 2);
      const puff = front ? 0.003 + 0.015 * Math.sqrt((1 - s ** 4) * (1 - t ** 4)) : 0.003;
      const edge = Math.max(Math.abs(s), Math.abs(t));
      return [x, y, edge > 0.999 ? z : z + (front ? -puff : puff), x, y, (front ? 0.62 : 0.5) * ease(0.8, 1, edge)];
    };
  return new Skin().grid(last, last, face(true), true).grid(last, last, face(false)).build(0.4);
}

/** 등받이 틀의 중심선: 등판의 둘레를 따라 한 바퀴 */
function backLoop(p: Plan): V3[] {
  const n = MARKS.length - 1;
  const at = (s: number, t: number): V3 => {
    const [u, v] = squircle(s, t);
    return onBack(p, u, (v + 1) / 2);
  };
  return [0, 1, 2, 3].flatMap((side) =>
    MARKS.slice(0, n).map((m): V3 => (side === 0 ? at(m, -1) : side === 1 ? at(1, m) : side === 2 ? at(-m, 1) : at(-1, -m))),
  );
}

/** 등판 뒤의 요추 받침: 틀의 양옆에 걸친 얇은 판. 가운데가 넓고 끝으로 갈수록 가늘어짐 */
function lumbarRest(p: Plan): BufferGeometry {
  return loft(
    ticks(-0.985, 0.985, 0.165).map((u) => {
      const wide = 1 - Math.abs(u) ** 1.7;
      const v = LUMBAR.at + 0.05;
      return oval(lerp(0.0055, 0.027, wide), 0.0042, 10, 2.5).map(([a, b]): V3 => {
        const [x, y, z] = onBack(p, u, v + a / (p.y1 - p.y0));
        return [x, y, z + lerp(0.002, 0.0085, ease(0, 0.3, wide)) + b];
      });
    }),
  );
}

/** 좌판 밑에서 뒤로 나갔다가 휘어 올라가 요추 받침을 잡는 납작한 기둥 */
function spine(p: Plan): BufferGeometry {
  const low = onBack(p, 0, 0)[2];
  const rise = (v: number, off: number): V3 => {
    const [, y, z] = onBack(p, 0, v);
    return [0, y, z + off];
  };
  const turn: V3[] = [[0, p.seat - 0.068, low - 0.13], [0, p.seat - 0.069, low - 0.04], [0, p.seat - 0.05, low + 0.012], [0, p.seat + 0.012, low + 0.03]];
  const path = new CatmullRomCurve3(
    [...turn, rise(0.12, 0.022), rise(0.3, 0.019), rise(LUMBAR.at + 0.11, 0.016)].map((v) => new Vector3(...v)),
    false,
    'centripetal',
  );
  const steps = 13;
  return loft(
    Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const c = path.getPointAt(t);
      const dir = path.getTangentAt(t);
      const half = lerp(0.03, 0.019, ease(0.15, 0.75, t)) * (i === steps ? 0.7 : 1);
      const thick = lerp(0.016, 0.0095, ease(0.5, 1, t));
      return roundedRect(half * 2, thick, 0.0045, 1).map(([a, b]): V3 => [a, c.y + dir.z * b, c.z - dir.y * b]);
    }),
    { round: false, crease: 0.6 },
  );
}

/** 다섯 발과 허브: 허브에서 바퀴 쪽으로 완만하게 휘어 내려가며 가늘어짐. tip = 바퀴 축까지의 거리 */
function starBase(tip: number): BufferGeometry {
  // [허브에서 끝까지의 비율, 반폭, 반높이, 높이]
  const cuts = [...[0.1, 0.24, 0.4, 0.56, 0.72, 0.87, 1].map((k) => [k, 0.0114 + 0.0112 * (1 - k) ** 1.5, 0.0084 + 0.009 * (1 - k) ** 1.5, 0.084 - 0.023 * clamp01((k - 0.2) / 0.8) ** 1.7]), [1.045, 0.0078, 0.005, 0.0585]];
  return join(
    Array.from({ length: 5 }, (_, i) => {
      const a = ((i + 0.5) / 5) * Math.PI * 2;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const rings = cuts.map(([k, half, tall, y]) => oval(half, tall, 10, 2.6).map(([px, py]): V3 => [sin * k * tip + cos * px, y + py, cos * k * tip - sin * px]));
      return loft(rings, { open: 'start', metal: true, shade: ([x, y, z]) => 0.45 * (1 - ease(0.03, 0.055, Math.hypot(x, z))) + (y < 0.06 ? 0.12 : 0) });
    }),
  );
}

/** 캐스터 덮개: 두 바퀴의 위쪽을 감싸는 둥근 띠. 바퀴 축 = x, 원점 = 바퀴의 중심 */
function casterHood(): BufferGeometry {
  const steps = 9;
  return loft(
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = lerp(0.12, Math.PI - 0.3, i / steps);
      const at = (r: number, x: number): V3 => [x, Math.sin(a) * r, Math.cos(a) * r];
      return [at(0.0262, -0.0085), at(0.0262, 0.0085), at(0.0236, 0.0085), at(0.0236, -0.0085)];
    }),
    { round: false },
  );
}

/** 두 바퀴 캐스터: 고무 바퀴 둘 + 축 캡 + 덮개 + 발에 꽂히는 쇠 축. 바퀴는 축보다 조금 뒤로 물러남 */
export function Caster({ x, z, turn }: { x: number; z: number; turn: number }) {
  const rubber = plasticMat('#15181d', 0.5);
  const grey = plasticMat('#3a4048', 0.5);
  const trail = -0.007;
  return (
    <group position={[x, 0, z]} rotation={[0, turn, 0]}>
      <group position={[0, 0.0226, trail]}>
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.0088, 0, 0]} rotation={[0, 0, (-s * Math.PI) / 2]}>
            <Turned seg={16} profile={[[0.0198, -0.0052], [0.0226, -0.0026], [0.0226, 0.0026], [0.0198, 0.0052], [0.0095, 0.0052]]} material={rubber} />
            <Turned seg={12} profile={[[0.0105, 0.004], [0.0088, 0.006], [0, 0.0066]]} material={grey} />
          </group>
        ))}
        <Part id="caster-hood" make={casterHood} material={grey} />
        <Cyl r={0.0195} h={0.0052} seg={12} rotation={[0, 0, Math.PI / 2]} material={grey} />
      </group>
      <Cyl r={0.0052} h={0.022} seg={10} position={[0, 0.049, 0]} material={frameMat('#d0d3d8')} />
    </group>
  );
}

/** 팔걸이 위의 말랑한 패드: 앞끝이 살짝 처지고 양 끝이 좁아짐. 원점 = 파이프의 중심선 */
function armPad(front: number, rear: number): BufferGeometry {
  // [앞에서 뒤까지의 비율, 반폭, 반두께, 높이]
  const cuts: [number, number, number, number][] = [
    [0, 0.007, 0.0028, 0.0112],
    [0.018, 0.0142, 0.0068, 0.0128],
    [0.07, 0.0202, 0.0098, 0.0152],
    [0.24, 0.0238, 0.0114, 0.0174],
    [0.52, 0.0246, 0.0116, 0.0183],
    [0.8, 0.0218, 0.0107, 0.0178],
    [0.94, 0.0172, 0.0087, 0.0168],
    [0.985, 0.0118, 0.006, 0.016],
    [1, 0.006, 0.0028, 0.0155],
  ];
  return loft(
    cuts.map(([k, half, tall, y]) => oval(half, tall, 12, 2.9).map(([x, py]): V3 => [x, y + py, lerp(front, rear, k)])),
    { shade: ([, y]) => 0.4 * (1 - ease(0.006, 0.014, y)) },
  );
}

export function OfficeChair({ w, d, h, tint }: Props) {
  const { accent, color: base } = FURNITURE_CATALOG.chair;
  const color = tint ?? base;
  const p = plan(w, d, h);
  const { seatW, seatD, seat, seatZ, head, armX, armY } = p;
  const size = `${w}|${d}|${h}`;

  const cloth = fabricMat(color);
  const piping = fabricMat(partner(color, 0.2));
  const frame = plasticMat(accent, 0.46);
  const dark = plasticMat('#23282f', 0.6);
  const steel = frameMat('#aeb3ba');
  const chrome = frameMat('#d0d3d8');

  const tip = Math.min(w, d) / 2 - 0.0285;
  const cushion: PadShape = { args: [seatW, 0.07, seatD], corner: [0.1, 0.075], edge: 0.03, crown: 0.01, dent: 0.008, plump: 0.0015, near: [0, 0, 0, 0.3, 0.7], cell: 0.08, seed: 2 };
  /** 좌판: 앞 허벅지 자리는 둥글게 말려 내려가고, 양옆과 뒤는 살짝 올라와 몸을 감쌈 */
  const mould = (x: number, y: number, z: number): V3 => {
    const fall = clamp01((-z / (seatD / 2) - 0.22) / 0.78) ** 2.1;
    const top = clamp01(y / 0.07 + 0.5);
    const hug = 0.009 * (x / (seatW / 2)) ** 2 * (1 - fall) + 0.007 * clamp01(z / (seatD / 2)) ** 2;
    return [x, y - fall * lerp(0.014, 0.036, top) + hug * top, z];
  };
  const seatY = seat + 0.002;
  /** 팔걸이가 등받이 틀에 닿는 자리에서 틀을 따라 off 만큼 올라간 점 */
  const end = (s: number, off = 0): V3 => onBack(p, s, clamp01((armY + off - p.y0) / (p.y1 - p.y0)));
  const [padFront, padRear] = [-Math.min(0.13, seatD * 0.31), Math.min(0.1, p.back - 0.085)];

  return (
    <>
      {/* 다섯 발 + 바퀴 */}
      <Part id={`starbase|${tip}`} make={() => starBase(tip)} material={steel} />
      <Turned seg={18} profile={[[0, 0.06], [0.026, 0.06], [0.032, 0.066], [0.0335, 0.084], [0.03, 0.099], [0.0255, 0.103], [0, 0.103]]} material={steel} />
      {[0, 1, 2, 3, 4].map((i) => {
        const a = ((i + 0.5) / 5) * Math.PI * 2;
        return <Caster key={i} x={Math.sin(a) * tip} z={Math.cos(a) * tip} turn={a + [1.9, 1.2, 2.3, 1.5, 2][i]} />;
      })}

      {/* 가스 실린더: 겉 덮개 두 단 + 드러난 쇠기둥 + 좌판 밑의 원뿔 */}
      <Turned seg={18} profile={[[0.0245, 0.1], [0.0245, 0.175], [0.0228, 0.178], [0.0215, 0.18], [0.0215, 0.236], [0.02, 0.24], [0, 0.24]]} material={dark} />
      <Cyl r={0.0135} h={seat - 0.3} seg={14} position={[0, 0.23 + (seat - 0.3) / 2, 0]} material={chrome} />
      <Turned seg={16} profile={[[0, seat - 0.108], [0.0185, seat - 0.108], [0.029, seat - 0.084], [0, seat - 0.084]]} material={dark} />

      {/* 기울기 장치 + 높이 조절 손잡이 + 좌판 밑판 */}
      <RBox args={[0.15, 0.034, 0.2]} radius={0.009} position={[0, seat - 0.069, 0.005]} material={dark} />
      <Rod from={[0.06, seat - 0.07, -0.05]} to={[seatW / 2 - 0.045, seat - 0.074, -0.062]} r={0.004} seg={8} material={dark} />
      <RBox args={[0.052, 0.008, 0.022]} radius={0.0035} position={[seatW / 2 - 0.04, seat - 0.074, -0.0625]} material={dark} />
      <Part
        id={`chair-pan|${size}`}
        make={() => shaded(boardGeometry(roundedRect(seatW - 0.046, seatD * 0.78, 0.06, 4), 0.022), (_, y) => (y > 0 ? 0.8 : 0))}
        position={[0, seat - 0.041, seatZ + seatD * 0.05]}
        material={frame}
      />

      {/* 좌판 */}
      <group position={[0, seatY, seatZ]}>
        <Part id={`chair-seat|${size}`} make={() => pad(cushion).body.bend(mould).build(0.3)} material={cloth} />
        <Part id={`chair-seat-welt|${size}`} make={() => cordGeometry(pad(cushion).seam(1).map((v) => mould(...v)), 0.0028, true, 4)} material={piping} />
      </group>

      {/* 등받이: 둥근 틀 + 팽팽한 천 + 뒤쪽의 요추 받침과 기둥 */}
      <Part id={`chair-back|${size}`} make={() => backPanel(p)} material={cloth} />
      <Part id={`chair-frame|${size}`} make={() => cordGeometry(backLoop(p), TUBE, true, 8)} material={frame} />
      <Part id={`chair-spine|${size}`} make={() => spine(p)} material={frame} />
      <Part id={`chair-lumbar|${size}`} make={() => lumbarRest(p)} material={frame} />

      {/* 팔걸이: 좌판 밑에서 나와 앞으로 기울며 올라가고, 등받이 틀까지 한 줄로 이어지는 파이프 + 틀에 물린 이음쇠 + 말랑한 패드 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <BentTube
            path={[[s * 0.045, seat - 0.066, -0.008], [s * armX, seat - 0.066, -0.03], [s * armX, armY, padFront + 0.032], [s * armX, armY, lerp(padRear, end(s)[2], -0.35)], end(s)]}
            bend={0.046}
            r={ARM}
            round={9}
            material={steel}
          />
          <Rod from={end(s, -0.017)} to={end(s, 0.017)} r={0.0146} seg={12} material={dark} />
          <Part id={`armpad|${padFront}|${padRear}`} make={() => armPad(padFront, padRear)} position={[s * armX, armY, 0]} material={dark} />
        </group>
      ))}

      {head > 0 && <HeadRest p={p} h={h} size={size} cloth={cloth} frame={frame} />}
    </>
  );
}

/** 목 받침: 머리를 감싸게 휜 작은 쿠션 + 등받이 틀에서 올라온 두 기둥 */
function HeadRest({ p, h, size, cloth, frame }: { p: Plan; h: number; size: string; cloth: ReturnType<typeof fabricMat>; frame: ReturnType<typeof plasticMat> }) {
  const wide = Math.min(0.28, p.seatW * 0.64);
  const shape: PadShape = { args: [wide, 0.042, p.head], corner: 0.045, edge: 0.018, crown: 0.006, plump: 0.003, near: [0, 0, 0, 0, 0.3], cell: 0.06, seed: 5 };
  const y = h - p.head / 2;
  const z = p.back - 0.012;
  return (
    <>
      <Part id={`chair-head|${size}`} make={() => pad(shape).body.bend((x, py, pz) => [x, py + 0.03 * (x / (wide / 2)) ** 2 + 0.006 * (pz / p.head), pz]).build(0.3)} position={[0, y, z]} rotation={[-Math.PI / 2, 0, 0]} material={cloth} />
      {[-1, 1].map((s) => {
        const [bx, by, bz] = onBack(p, s * 0.17, 0.985);
        return <Rod key={s} from={[bx, by, bz + 0.002]} to={[s * 0.034, y - p.head * 0.12, z + 0.012]} r={0.0055} seg={10} material={frame} />;
      })}
    </>
  );
}
