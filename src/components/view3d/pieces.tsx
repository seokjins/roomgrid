import { useEffect, useMemo } from 'react';
import { BufferGeometry, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Path, PlaneGeometry, Quaternion, Shape, SphereGeometry, SplineCurve, TorusGeometry, Vector2, Vector3, type Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { mixColor, toneColor } from '../../lib/colors';
import { useSharedGeometry } from './geometryPool';
import { alloyMat, beddingMat, boucleMat, ceramicMat, paintMat, plasticMat, screenMat } from './materials';
import { RBox, type V3 } from './parts';
import { SoftBox } from './soft';

/** 여러 가구 모델이 함께 쓰는 부재. 치수는 모두 m, UV 도 미터 단위라 크기를 바꿔도 무늬가 늘어나지 않는다. */

const UP = new Vector3(0, 1, 0);

/** 형상을 만들고 언마운트·치수 변경 때 GPU 메모리에서 해제. deps = 형상을 정하는 값 */
export function useGeometry(make: () => BufferGeometry, deps: unknown[]) {
  const geo = useMemo(make, deps);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

interface PartProps {
  material: Material;
  position?: V3;
  rotation?: V3;
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
}

/** 원기둥. UV 는 옆면 = (둘레, 길이), 위아래 면 = 위에서 본 좌표 (m) */
function cylinder(r2: number, r: number, h: number, seg: number): BufferGeometry {
  const g = new CylinderGeometry(r2, r, h, seg);
  const { uv } = g.attributes;
  const side = (seg + 1) * 2;
  const [around, wide] = [Math.PI * 2 * Math.max(r, r2), Math.max(r, r2) * 2];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (i < side ? around : wide), uv.getY(i) * (i < side ? h : wide));
  return g;
}

/** 세운 원기둥 (다리·받침·노브). r = 아래 반지름, r2 = 위 반지름 */
export function Cyl({ r, r2 = r, h, seg = 16, ...part }: { r: number; r2?: number; h: number; seg?: number } & PartProps) {
  const geo = useSharedGeometry(`cyl|${r2}|${r}|${h}|${seg}`, () => cylinder(r2, r, h, seg));
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

/** 두 점을 잇는 둥근 봉 (파이프·다리). r2 를 주면 끝이 가늘어짐 */
export function Rod({ from, to, r, r2 = r, seg = 12, material }: { from: V3; to: V3; r: number; r2?: number; seg?: number; material: Material }) {
  const a = new Vector3(...from);
  const dir = new Vector3(...to).sub(a);
  const len = Number(dir.length().toFixed(5));
  const mid = a.addScaledVector(dir, 0.5);
  const quat = new Quaternion().setFromUnitVectors(UP, dir.normalize());
  const geo = useSharedGeometry(`cyl|${r2}|${r}|${len}|${seg}`, () => cylinder(r2, r, len, seg));
  return <mesh geometry={geo} position={mid} quaternion={quat} material={material} castShadow receiveShadow />;
}

/** 원을 나눈 수: 다리·받침 같은 보통 원은 24칸까지. 지름 40cm 안팎의 큰 원(테이블 상판·세탁기 문·갓)만 둘레가 각져 보이지 않게 조금 더 */
export const WIDE = 32;

/** 축을 중심으로 돌려 깎은 형상 (원형 상판·화분·받침). profile = [반지름, 높이], 바닥 중심에서 바깥을 돌아 윗면 중심까지 */
export function Turned({ profile, seg = 24, ...part }: { profile: [number, number][]; seg?: number } & PartProps) {
  const geo = useSharedGeometry(`turned|${profile.flat().join()}|${seg}`, () => {
    const g = new LatheGeometry(
      profile.map(([r, y]) => new Vector2(r, y)),
      seg,
    );
    // LatheGeometry 는 끝점(윗면 중심)의 법선 길이를 1로 맞추지 않음
    g.normalizeNormals();
    const { position: p, normal: n, uv } = g.attributes;
    const max = Math.max(...profile.map(([r]) => r));
    // 윗면·바닥은 위에서 본 좌표, 옆면은 둘레 길이로 무늬를 입힘
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(n.getY(i)) > 0.7) uv.setXY(i, p.getX(i), p.getZ(i));
      else uv.setXY(i, uv.getX(i) * Math.PI * 2 * max, p.getY(i));
    }
    return g;
  });
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

/** 어깨가 둥글게 흐르는 화병. body = 바닥에서 입구까지 바깥 면의 [반지름, 높이], 사이는 곡선으로 이음 */
export function Vase({ body, ...part }: { body: [number, number][] } & PartProps) {
  const curve = new SplineCurve(body.map(([r, y]) => new Vector2(r, y)));
  const outer = curve.getPoints((body.length - 1) * 2).map((p): [number, number] => [Number(p.x.toFixed(5)), Number(p.y.toFixed(5))]);
  const [lip, top] = body[body.length - 1];
  return <Turned seg={20} profile={[[0, 0], [body[0][0] - 0.002, 0], ...outer.slice(1, -1), [lip, top], [lip - 0.003, top], [lip - 0.007, top - 0.02], [0, top - 0.03]]} {...part} />;
}

/** 모서리를 살짝 굴린 원판 단면 (Turned 용) */
export const discProfile = (r: number, y0: number, y1: number, edge = 0.004): [number, number][] => [
  [0, y0],
  [r - edge - 0.001, y0],
  [r - edge, y0],
  [r, y0 + edge],
  [r, y1 - edge],
  [r - edge, y1],
  [r - edge - 0.001, y1],
  [0, y1],
];

interface SlabProps extends PartProps {
  /** 가로 · 세로 · 두께 */
  size: V3;
  /** 모서리 반지름. top 을 주면 위쪽(세운 판) 모서리만 따로 */
  corner: number;
  top?: number;
  /** 세운 판: 가로 = x, 세로 = y, 두께 = z. 기본은 눕힌 판(두께 = y) */
  upright?: boolean;
}

/** 네 귀가 둥근 네모 (가운데 원점). 반시계 방향, 귀마다 seg 칸 */
export function roundedRect(w: number, d: number, r: number, seg = 5): [number, number][] {
  const k = Math.max(0.0005, Math.min(r, w / 2 - 0.0005, d / 2 - 0.0005));
  const out: [number, number][] = [];
  for (const [i, [sx, sy]] of ([[1, -1], [1, 1], [-1, 1], [-1, -1]] as const).entries()) {
    for (let j = 0; j <= seg; j++) {
      const a = ((i - 1 + j / seg) * Math.PI) / 2;
      out.push([sx * (w / 2 - k) + Math.cos(a) * k, sy * (d / 2 - k) + Math.sin(a) * k]);
    }
  }
  return out;
}

/** 점들을 따라가는 가는 줄 (파이핑·고리·잎줄기). closed = 처음과 끝을 이음 */
export function cordGeometry(path: V3[], r: number, closed = false, round = 5): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const n = path.length;
  const p = path.map((v) => new Vector3(...v));
  const side = new Vector3();
  const up = new Vector3();
  let along = 0;
  for (let i = 0; i <= (closed ? n : n - 1); i++) {
    const c = p[i % n];
    const prev = p[closed ? (i + n - 1) % n : Math.max(0, i - 1)];
    const next = p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dir = next.clone().sub(prev).normalize();
    // 줄이 세로로 서는 자리에서도 단면이 뒤집히지 않게 앞 단면의 방향을 이어받음
    side.crossVectors(i ? up : Math.abs(dir.y) > 0.95 ? new Vector3(1, 0, 0) : UP, dir).normalize();
    up.crossVectors(dir, side);
    if (i) along += c.distanceTo(p[i - 1]);
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2;
      const o = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      position.push(c.x + o.x * r, c.y + o.y * r, c.z + o.z * r);
      normal.push(o.x, o.y, o.z);
      uv.push(along, (j / round) * r * 6);
      if (!i || !j) continue;
      const q = i * (round + 1) + j;
      const b = q - round - 1;
      index.push(b - 1, b, q, b - 1, q, q - 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** 방석 둘레를 따라 두른 가는 파이핑 (박음질 선). r = 방석 귀의 둥글기, 로컬 y = 0 이 줄의 중심 */
export function Welt({ w, d, r, tube = 0.0035, ...part }: { w: number; d: number; r: number; tube?: number } & PartProps) {
  const geo = useSharedGeometry(`welt|${w}|${d}|${r}|${tube}`, () => cordGeometry(roundedRect(w, d, r, 4).map(([x, z]) => [x, 0, z]), tube, true));
  return <mesh geometry={geo} receiveShadow {...part} />;
}

/** 원을 따라 휜 가는 봉 (갓 테두리·고리·손잡이). 세운 원이고, arc 를 주면 그만큼만 (3시 방향에서 반시계) */
export function Hoop({ r, tube, arc = Math.PI * 2, seg = 24, round = 6, ...part }: { r: number; tube: number; arc?: number; seg?: number; round?: number } & PartProps) {
  const geo = useSharedGeometry(`hoop|${r}|${tube}|${arc}|${seg}|${round}`, () => new TorusGeometry(r, tube, round, seg, arc));
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

/** 앞(+z)을 보는 얇은 네모 면 (틈 그늘·화면·표시창) */
export function Flat({ w, h, ...part }: { w: number; h: number } & PartProps) {
  const geo = useSharedGeometry(`flat|${w}|${h}`, () => new PlaneGeometry(w, h));
  return <mesh geometry={geo} {...part} />;
}

/** 앞(+z)을 보는 얇은 원 */
export function Dot({ r, seg = 20, ...part }: { r: number; seg?: number } & PartProps) {
  const geo = useSharedGeometry(`dot|${r}|${seg}`, () => new CircleGeometry(r, seg));
  return <mesh geometry={geo} {...part} />;
}

/** 공 */
export function Ball({ r, seg = 18, ...part }: { r: number; seg?: number } & PartProps) {
  const geo = useSharedGeometry(`ball|${r}|${seg}`, () => new SphereGeometry(r, seg, Math.round(seg * 0.66)));
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

/** 위에서 본 외곽(points)대로 자른 상판. hole = 뚫린 자리. 두께 = y, 위아래 모서리는 살짝 굴림 */
export function CutTop({ id, points, hole, t, ...part }: { id: string; points: () => [number, number][]; hole?: () => [number, number][]; t: number } & PartProps) {
  const geo = useSharedGeometry(`cut|${id}|${t}`, () => {
    const b = Math.min(0.004, t * 0.3);
    // 평면의 앞(+z)이 도형의 아래(-y)가 되도록 뒤집음
    const s = new Shape(points().map(([x, z]) => new Vector2(x, -z)));
    if (hole) s.holes.push(new Path(hole().map(([x, z]) => new Vector2(x, -z))));
    const g = new ExtrudeGeometry(s, { depth: t - b * 2, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 1 });
    g.translate(0, 0, b - t / 2);
    g.rotateX(-Math.PI / 2);
    return g;
  });
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

/** 상판에 끼운 볼 (싱크볼): 상판 위 얇은 테두리 → 둥근 귀의 벽 → 안으로 오므라드는 바닥. 로컬 y = 0 이 상판 윗면 */
export function BowlInset({ w, d, deep, r, ...part }: { w: number; d: number; deep: number; r: number } & PartProps) {
  const geo = useSharedGeometry(`bowl|${w}|${d}|${deep}|${r}`, () => {
    // [바깥으로 넓힌 폭, 높이]
    const rings: [number, number][] = [[0.013, 0], [0.011, 0.0028], [0.002, 0.0028], [0, 0], [-0.004, -0.012], [-0.01, 0.03 - deep], [-0.018, 0.01 - deep], [-0.04, -deep]];
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const per = roundedRect(w, d, r, 4).length + 1;
    rings.forEach(([out, y], j) => {
      const loop = roundedRect(w + out * 2, d + out * 2, Math.max(0.004, r + out), 4);
      for (let i = 0; i < per; i++) {
        const [x, z] = loop[i % loop.length];
        position.push(x, y, z);
        uv.push(x, j < 4 || j === rings.length - 1 ? z : y);
        if (!i || !j) continue;
        const q = j * per + i;
        index.push(q - per - 1, q, q - per, q - per - 1, q - 1, q);
      }
    });
    const centre = position.length / 3;
    position.push(0, -deep - 0.004, 0);
    uv.push(0, 0);
    for (let i = 1; i < per; i++) index.push(centre - per + i - 1, centre, centre - per + i);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  });
  return <mesh geometry={geo} receiveShadow {...part} />;
}

/** 위에서 본 모서리가 둥근 판 (좌식 테이블 상판·거울) */
export function Slab({ size: [w, d, t], corner, top = corner, upright = false, ...part }: SlabProps) {
  const geo = useSharedGeometry(`slab|${w}|${d}|${t}|${corner}|${top}|${upright}`, () => {
    const b = Math.min(0.004, t * 0.3);
    const [hw, hd] = [w / 2 - b, d / 2 - b];
    const lo = Math.max(0.001, Math.min(corner, hw - 0.001, hd - 0.001));
    const hi = Math.max(0.001, Math.min(top, hw - 0.001, hd * 2 - lo - 0.001));
    const s = new Shape();
    s.moveTo(-hw + lo, -hd);
    s.lineTo(hw - lo, -hd);
    s.absarc(hw - lo, -hd + lo, lo, -Math.PI / 2, 0, false);
    s.lineTo(hw, hd - hi);
    s.absarc(hw - hi, hd - hi, hi, 0, Math.PI / 2, false);
    s.lineTo(-hw + hi, hd);
    s.absarc(-hw + hi, hd - hi, hi, Math.PI / 2, Math.PI, false);
    s.lineTo(-hw, -hd + lo);
    s.absarc(-hw + lo, -hd + lo, lo, Math.PI, Math.PI * 1.5, false);
    const g = new ExtrudeGeometry(s, { depth: t - b * 2, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 6 });
    g.translate(0, 0, b - t / 2);
    if (!upright) g.rotateX(-Math.PI / 2);
    return g;
  });
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

export interface Ring {
  /** 단면 중심 */
  c: V3;
  /** 가로·세로 반지름 */
  a: number;
  b: number;
  /** 옷자락 주름 깊이 (반지름에 대한 비율) */
  fold?: number;
}

/** 높이마다 다른 타원 단면을 위에서 아래로 이어 만든 부드러운 통 (옷 몸판·소매). 단면은 수평으로 눕힘 */
export function loftGeometry(rings: Ring[], seg = 24, folds = 6): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  rings.forEach(({ c, a, b, fold = 0 }, j) => {
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const k = 1 + fold * Math.cos(folds * t + 0.7);
      position.push(c[0] + a * Math.cos(t) * (1 + fold * 0.15 * Math.sin(t * 3)), c[1], c[2] + b * Math.sin(t) * k);
      uv.push((i / seg) * 2 * (a + b), c[1]);
      if (!j || i === seg) continue;
      const q = j * (seg + 1) + i;
      const p = q - seg - 1;
      index.push(p, p + 1, q, p + 1, q + 1, q);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // 통이 닫히는 자리의 음영이 이어지도록 첫 줄과 끝 줄의 법선을 평균
  const n = g.attributes.normal;
  for (let j = 0; j < rings.length; j++) {
    const p = j * (seg + 1);
    const q = p + seg;
    const v = new Vector3(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize();
    n.setXYZ(p, v.x, v.y, v.z);
    n.setXYZ(q, v.x, v.y, v.z);
  }
  return g;
}

/* ---------- 침구 ---------- */

/** 세로로 골을 낸 쿠션 판 (헤드보드): 골마다 둥글게 부풀고 가장자리는 판에 붙음. 앞 = +z, 뒤는 판에 가려 만들지 않음 */
function channelGeometry(w: number, h: number, t: number, n: number): BufferGeometry {
  const [across, up] = [6, 10];
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const round = (gap: number, r: number) => Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - gap / r) ** 2));
  for (let c = 0; c < n; c++) {
    const base = position.length / 3;
    for (let j = 0; j <= up; j++) {
      // 위아래 가장자리에 줄을 모아 매끈하게 굴림
      const y = (-Math.cos((j / up) * Math.PI) * h) / 2;
      for (let i = 0; i <= across; i++) {
        const k = i / across;
        const x = -w / 2 + ((c + k) * w) / n;
        const rib = Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2));
        const z = t * (0.38 + 0.62 * rib) * round(h / 2 - Math.abs(y), t) * round(w / 2 - Math.abs(x) + 0.004, t * 0.6);
        position.push(x, y, z);
        uv.push(x, y);
        if (!i || !j) continue;
        const q = base + j * (across + 1) + i;
        const p = q - across - 1;
        index.push(p - 1, p, q, p - 1, q, q - 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 헤드보드의 세로 골 쿠션. 골 하나의 폭은 침대 크기와 상관없이 16cm 안팎 */
export function ChannelPad({ w, h, t = 0.05, ...part }: { w: number; h: number; t?: number } & PartProps) {
  const n = Math.max(3, Math.round(w / 0.16));
  const geo = useSharedGeometry(`channel|${w}|${h}|${t}|${n}`, () => channelGeometry(w, h, t, n));
  return <mesh geometry={geo} castShadow receiveShadow {...part} />;
}

const DUVET = FURNITURE_CATALOG.bed.tint as string;
const LINEN = '#f4f1ea';

/** 매트리스 + 베개 둘 + 포인트 쿠션 + 이불 (침대·저상형 매트리스 공통). 머리맡 = -z, top = 매트리스 윗면 높이, board = 기댈 헤드보드의 앞면까지 */
export function Bedding({ w, d, top, thick, duvet, runner = false, board = 0 }: { w: number; d: number; top: number; thick: number; duvet?: string; runner?: boolean; board?: number }) {
  const bottom = top - thick;
  const mW = w - 0.05;
  const mD = d - 0.07;
  // 이불은 베개 아래에서 시작해 발치까지 (침대 길이에 맞춰 늘어남, 접힌 폭·늘어지는 길이는 실제 치수 유지)
  const start = -d / 2 + 0.58;
  const end = d / 2 + 0.012;
  // 침대 프레임 바깥으로 4cm 더 늘어져, 이불과 프레임 사이로 틈이 보이지 않게
  const drape = Math.min(0.24, thick + 0.02);
  const width = w + 0.03;
  const loft = 0.05;
  const runnerDrape = Math.min(0.15, drape - 0.02);
  const cover = beddingMat(duvet ?? DUVET);
  const lining = beddingMat(duvet ? mixColor(duvet, LINEN, 0.78) : LINEN);
  const accent = duvet ? toneColor(duvet, -0.24) : '#bd8256';
  // 위에 겹친 안감·블랭킷은 이불의 주름을 그대로 타고 덮임
  const quilt = { puff: 0.038, wrinkle: 0.009, billow: 0.031, seed: 2.4 };
  const middle = (start + end) / 2;
  const onQuilt = (z: number, lift: number) => ({ ...quilt, w: width, h: drape + loft, d: end - start, dz: z - middle, lift });

  // 베개는 늘 두 개. 퀸(125cm 이상)은 나란히, 싱글·슈퍼싱글은 겹침. 베개 자체는 실제 크기(최대 66cm)를 넘지 않음
  // 헤드보드가 있으면 세워 기대고, 없으면(저상형 매트리스) 기댈 곳이 없으므로 눕혀 놓음
  const wide = w >= 1.25;
  const pw = Math.min(0.66, wide ? (w - 0.14) / 2 - 0.03 : w - 0.26);
  const back = -d / 2 + board;
  const pillows = wide
    ? [-1, 1].map((s) => ({ x: s * (pw / 2 + 0.02), y: board ? 0.2 : 0.085, z: back + (board ? 0.225 : 0.3), tilt: board ? 0.86 : 0.18, turn: s * -0.05 }))
    : [
        { x: -0.02, y: board ? 0.205 : 0.075, z: back + (board ? 0.215 : 0.28), tilt: board ? 0.92 : 0.06, turn: 0.03 },
        { x: 0.03, y: board ? 0.155 : 0.175, z: back + (board ? 0.37 : 0.3), tilt: board ? 0.62 : 0.14, turn: -0.06 },
      ];
  const cushion = wide
    ? { size: 0.42, x: 0.03, y: board ? 0.2 : 0.15, z: back + (board ? 0.43 : 0.6), tilt: board ? 0.98 : 0.36, turn: 0.08 }
    : { size: 0.36, x: -w * 0.2, y: board ? 0.195 : 0.16, z: back + (board ? 0.56 : 0.61), tilt: board ? 0.94 : 0.5, turn: 0.22 };

  return (
    <>
      {/* 둥근 매트리스 + 둘레 파이핑 */}
      <SoftBox args={[mW, thick, mD]} radius={0.055} puff={0.006} position={[0, bottom + thick / 2, 0.02]} material={beddingMat(LINEN)} />
      {[0.028, thick - 0.028].map((y) => (
        <RBox key={y} args={[mW + 0.006, 0.008, mD + 0.006]} radius={0.0035} position={[0, bottom + y, 0.02]} material={beddingMat('#e3ddd2')} castShadow={false} />
      ))}
      {/* 베개: 가운데가 볼록하고 네 귀가 얇은 솜 베개 */}
      {pillows.map((p, i) => (
        <SoftBox
          key={i}
          args={[pw, 0.2, 0.44]}
          radius={0.075}
          pillow
          wrinkle={0.01}
          cell={0.03}
          seed={i * 2.7 + 1}
          position={[p.x, top + p.y, p.z]}
          rotation={[p.tilt, p.turn, 0]}
          material={i || wide ? beddingMat('#fbfaf6') : lining}
        />
      ))}
      <SoftBox args={[cushion.size, 0.15, cushion.size]} radius={0.055} pillow wrinkle={0.006} cell={0.035} seed={6.3} position={[cushion.x, top + cushion.y, cushion.z]} rotation={[cushion.tilt, cushion.turn, 0]} material={boucleMat(accent)} />
      {/* 이불: 매트리스를 감싸며 양옆·발치로 늘어지고, 끝단은 잔잔하게 물결침 */}
      <SoftBox args={[width, drape + loft, end - start]} radius={0.068} {...quilt} drape={0.016} cell={0.034} open position={[0, top + loft - (drape + loft) / 2, middle]} material={cover} />
      {/* 머리맡에서 도톰하게 한 번 접어 넘긴 이불 안감 (두 겹) */}
      <SoftBox args={[width + 0.014, drape * 0.8 + loft, 0.32]} radius={0.036} puff={0.004} wrinkle={0.003} drape={0.016} seed={5.1} cell={0.034} open over={onQuilt(start + 0.14, 0.018)} position={[0, top + loft + 0.018 - (drape * 0.8 + loft) / 2, start + 0.14]} material={lining} />
      <SoftBox args={[width - 0.03, 0.044, 0.18]} radius={0.021} puff={0.007} wrinkle={0.004} seed={7.7} cell={0.034} open over={onQuilt(start + 0.075, 0.046)} position={[0, top + loft + 0.024, start + 0.075]} material={lining} />
      {/* 발치 블랭킷(러너) */}
      {runner && (
        <SoftBox
          args={[width + 0.018, runnerDrape + loft + 0.022, 0.44]}
          radius={0.032}
          puff={0.004}
          wrinkle={0.003}
          drape={0.016}
          seed={3.6}
          cell={0.034}
          open
          over={onQuilt(d / 2 - 0.38, 0.022)}
          position={[0, top + loft + 0.022 - (runnerDrape + loft + 0.022) / 2, d / 2 - 0.38]}
          material={boucleMat(accent)}
        />
      )}
    </>
  );
}

/* ---------- 책상 소품 ---------- */

/** 모니터: 받침 + 목 + 얇은 베젤 화면 */
export function Monitor({ w, position }: { w: number; position: V3 }) {
  return (
    <group position={position}>
      <RBox args={[0.24, 0.012, 0.17]} radius={0.005} position={[0, 0.006, 0]} material={alloyMat('#2b2f36')} />
      <RBox args={[0.045, 0.2, 0.025]} radius={0.008} position={[0, 0.11, -0.04]} material={alloyMat('#2b2f36')} />
      <group position={[0, 0.2 + w * 0.29, -0.025]} rotation={[-0.06, 0, 0]}>
        <RBox args={[w, w * 0.58, 0.022]} radius={0.006} material={plasticMat('#1f2328', 0.45)} />
        <Flat w={w - 0.02} h={w * 0.58 - 0.03} position={[0, 0.006, 0.0115]} material={screenMat()} />
      </group>
    </group>
  );
}

export function Keyboard({ position: [x, y, z] }: { position: V3 }) {
  return (
    <>
      <RBox args={[0.44, 0.02, 0.14]} radius={0.006} position={[x, y + 0.01, z]} material={plasticMat('#2b2f36', 0.6)} />
      {/* 줄마다 나눈 자판 */}
      {[0, 1, 2, 3].map((row) => (
        <RBox key={row} args={[0.41, 0.004, 0.024]} radius={0.0012} position={[x, y + 0.021, z - 0.042 + row * 0.028]} material={plasticMat('#4b5563', 0.7)} castShadow={false} />
      ))}
    </>
  );
}

/** 커피가 담긴 머그 */
export function Mug({ position, color = '#ece6dc' }: { position: V3; color?: string }) {
  return (
    <group position={position}>
      <Turned profile={[[0, 0], [0.034, 0], [0.0365, 0.003], [0.04, 0.092], [0.0395, 0.095], [0.0375, 0.0945], [0.036, 0.086], [0.0355, 0.082]]} material={ceramicMat(color)} />
      <Dot r={0.0362} position={[0, 0.0835, 0]} rotation={[-Math.PI / 2, 0, 0]} material={paintMat('#3b2416', 0.25)} />
      <Hoop r={0.022} tube={0.0052} arc={Math.PI * 1.2} seg={14} position={[0.041, 0.05, 0]} rotation={[0, 0, -Math.PI * 0.6]} material={ceramicMat(color)} />
    </group>
  );
}
