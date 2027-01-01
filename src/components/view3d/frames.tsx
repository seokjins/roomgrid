import { CatmullRomCurve3, ExtrudeGeometry, LatheGeometry, Path, Shape, TubeGeometry, Vector2, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useSharedGeometry } from './geometryPool';
import type { V3 } from './parts';
import { Skin, clamp01, smooth, ticks, type Vert } from './skin';

/**
 * 가늘고 가벼운 골조 부재: 두께 2cm 안팎의 판재를 오려 낸 틀(Extrude), 바깥으로 벌어진 테이퍼드 다리(Lathe), 휘어진 파이프(Tube).
 * 치수는 모두 m. 나뭇결은 부재의 길이를 따라 흐르게 무늬 좌표를 다시 매긴다.
 */

interface PartProps {
  material: Material;
  position?: V3;
  rotation?: V3;
}

/** 모서리를 굴리는 깊이 (m)와 나눈 수 */
const EASE = 0.004;
const STEPS = 3;

/** 도형을 t 두께로 밀어 낸 판재. 모서리를 3단으로 굴리고, 두께의 한가운데가 원점 */
export function plank(shape: Shape, t: number, curve: number, grain?: (x: number, y: number, z: number) => [number, number]): BufferGeometry {
  const b = Math.min(EASE, t * 0.3);
  const g = new ExtrudeGeometry(shape, { depth: t - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: STEPS, curveSegments: curve });
  g.translate(0, 0, b - t / 2);
  if (grain) {
    const { position: p, uv } = g.attributes;
    for (let i = 0; i < p.count; i++) uv.setXY(i, ...grain(p.getX(i), p.getY(i), p.getZ(i)));
  }
  g.clearGroups();
  const shared = mergeVertices(smooth(g, 0.55), 1e-5);
  g.dispose();
  return shared;
}

/** 어깨가 둥근 문 모양의 외곽선. 바닥(y = 0)에서 올라가 둥글게 돌아 내려옴 */
function arch(s: Path, hw: number, h: number, r: number, back = false) {
  if (!back) {
    s.lineTo(-hw, h - r);
    s.absarc(-hw + r, h - r, r, Math.PI, Math.PI / 2, true);
    s.lineTo(hw - r, h);
    s.absarc(hw - r, h - r, r, Math.PI / 2, 0, true);
    return;
  }
  s.lineTo(hw, h - r);
  s.absarc(hw - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(-hw + r, h);
  s.absarc(-hw + r, h - r, r, Math.PI / 2, Math.PI, false);
}

/** 바닥에서 올라가 둥글게 휘어 내려오는 한 줄의 나무 틀 (헤드보드·등받이). band = 보이는 폭, t = 앞뒤 두께, 세운 상태 */
export function ArchFrame({ w, h, r, band, t, ...part }: { w: number; h: number; r: number; band: number; t: number } & PartProps) {
  const geometry = useSharedGeometry(`arch|${w}|${h}|${r}|${band}|${t}`, () => {
    const s = new Shape();
    s.moveTo(-w / 2, 0);
    arch(s, w / 2, h, r);
    s.lineTo(w / 2, 0);
    s.lineTo(w / 2 - band, 0);
    arch(s, w / 2 - band, h - band, r - band, true);
    s.lineTo(-w / 2 + band, 0);
    const [cx, cy] = [w / 2 - r, h - r];
    const bend = (r - band / 2) * (Math.PI / 2);
    // 나뭇결은 틀을 따라 휘어 흐름
    return plank(s, t, 12, (x, y, z) => {
      const [dx, dy] = [Math.abs(x) - cx, y - cy];
      const along = dy <= 0 ? y : dx <= 0 ? cy + bend + cx - Math.abs(x) : cy + Math.atan2(dy, dx) * (r - band / 2);
      const wide = dy <= 0 ? dx : dx <= 0 ? dy : Math.hypot(dx, dy);
      return [along * Math.sign(x || 1), wide + z];
    });
  });
  return <mesh geometry={geometry} castShadow receiveShadow {...part} />;
}

/** 어깨가 둥근 세운 판 (헤드보드 뒤판). 밑변 = y 0 */
export function ArchPanel({ w, h, r, t, ...part }: { w: number; h: number; r: number; t: number } & PartProps) {
  const geometry = useSharedGeometry(`archpanel|${w}|${h}|${r}|${t}`, () => {
    const s = new Shape();
    s.moveTo(-w / 2, 0);
    arch(s, w / 2, h, r);
    s.lineTo(w / 2, 0);
    return plank(s, t, 8);
  });
  return <mesh geometry={geometry} castShadow receiveShadow {...part} />;
}

/** 위에서 본 네모 테두리 (침대·소파 하부의 옆판). band = 판재 두께, h = 판재 높이, front = 앞 두 귀의 둥글기. 원점 = 윗면 한가운데 */
export function RailFrame({ w, d, h, band, front, ...part }: { w: number; d: number; h: number; band: number; front: number } & PartProps) {
  const geometry = useSharedGeometry(`rails|${w}|${d}|${h}|${band}|${front}`, () => {
    const ring = <T extends Path>(s: T, hw: number, hd: number, f: number): T => {
      // 도형의 위(+y)가 뒤(-z). 뒤쪽 두 귀는 각지게 맞댐
      s.moveTo(-hw, hd);
      s.lineTo(-hw, -hd + f);
      s.absarc(-hw + f, -hd + f, f, Math.PI, Math.PI * 1.5, false);
      s.lineTo(hw - f, -hd);
      s.absarc(hw - f, -hd + f, f, -Math.PI / 2, 0, false);
      s.lineTo(hw, hd);
      s.closePath();
      return s;
    };
    const s = ring(new Shape(), w / 2, d / 2, front);
    s.holes.push(ring(new Path(), w / 2 - band, d / 2 - band, Math.max(0.002, front - band)));
    // 나뭇결은 옆판에서 앞 귀를 돌아 앞판까지 한 줄로 이어짐
    const bend = (front - band / 2) * (Math.PI / 2);
    const g = plank(s, h, 7, (x, y, z) => {
      const [dx, dy] = [Math.abs(x) - (w / 2 - front), -y - (d / 2 - front)];
      const side = Math.sign(x || 1);
      if (dy <= 0 && Math.abs(x) > w / 2 - band - 0.002) return [side * -y, z + Math.abs(x)];
      if (dy <= 0) return [x, z + Math.abs(y)];
      if (dx <= 0) return [side * (d / 2 - front + bend - dx), z + dy];
      return [side * (d / 2 - front + Math.atan2(dy, dx) * (front - band / 2)), z + Math.hypot(dx, dy)];
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -h / 2, 0);
    return g;
  });
  return <mesh geometry={geometry} castShadow receiveShadow {...part} />;
}

/**
 * 끝이 가늘고 바깥으로 벌어진 둥근 다리. 밑면은 바닥과 나란하게 잘려 바닥에 꼭 붙음.
 * 원점 = 다리 위쪽의 가운데에서 바닥으로 내린 자리, out = 바닥에서 바깥으로 나간 거리 [x, z]. from·to = 높이의 어느 구간만 만들지 (발끝의 금속 캡)
 */
function splayed(h: number, r: number, foot: number, out: readonly [number, number], from: number, to: number, seg: number): BufferGeometry {
  const at = (y: number) => foot + (r - foot) * (y / h) ** 0.85;
  const ys = ticks(from, to, 0.07, from ? 2 : 3);
  const g = new LatheGeometry([new Vector2(0, ys[0]), new Vector2(at(ys[0]) - 0.0015, ys[0]), new Vector2(at(ys[0]), ys[0] + 0.0015), ...ys.slice(1).map((y) => new Vector2(at(y), y))], seg);
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const [y, k] = [p.getY(i), 1 - p.getY(i) / h];
    uv.setXY(i, uv.getX(i) * Math.PI * 2 * r, y);
    p.setX(i, p.getX(i) + out[0] * k);
    p.setZ(i, p.getZ(i) + out[1] * k);
  }
  return smooth(g, 0.6);
}

export function SplayLeg({ h, r, foot = r * 0.58, out, x, z, material, cap, capH = 0.032 }: { h: number; r: number; foot?: number; out: readonly [number, number]; x: number; z: number; material: Material; cap?: Material; capH?: number }) {
  const key = `${h}|${r}|${foot}|${out.join()}`;
  const from = cap ? capH : 0;
  const leg = useSharedGeometry(`splay|${key}|${from}`, () => splayed(h, r, foot, out, from, h, 14));
  return (
    <group position={[x, 0, z]}>
      <mesh geometry={leg} material={material} castShadow receiveShadow />
      {cap && <LegCap id={key} make={() => splayed(h, r + 0.0006, foot + 0.0006, out, 0, capH, 14)} material={cap} />}
    </group>
  );
}

function LegCap({ id, make, material }: { id: string; make: () => BufferGeometry; material: Material }) {
  const geometry = useSharedGeometry(`splaycap|${id}`, make);
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

/** 점들을 부드럽게 지나는 파이프 (팔걸이·손잡이·철제 다리). flat = 단면을 납작하게 누른 비율 (띠 손잡이) */
export function Pipe({ path, r, seg = 20, round = 8, closed = false, tension = 0.5, ...part }: { path: readonly V3[]; r: number; seg?: number; round?: number; closed?: boolean; tension?: number } & PartProps) {
  const geometry = useSharedGeometry(`pipe|${path.flat().join()}|${r}|${seg}|${round}|${closed}|${tension}`, () => {
    const curve = new CatmullRomCurve3(path.map((p) => new Vector3(...p)), closed, 'catmullrom', tension);
    const g = new TubeGeometry(curve, seg, r, round, closed);
    const { uv } = g.attributes;
    const len = curve.getLength();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len, uv.getY(i) * Math.PI * 2 * r);
    return g;
  });
  return <mesh geometry={geometry} castShadow receiveShadow {...part} />;
}

/** 세로로 골을 낸 쿠션 판 (헤드보드): 골마다 둥글게 부풀고, 윗변은 둥근 어깨를 따라감. 앞 = +z, 원점 = 밑변 가운데의 뒷면 */
export function ChannelPad({ w, h, r, t, rib = 0.125, hide = 0, ...part }: { w: number; h: number; r: number; t: number; rib?: number; hide?: number } & PartProps) {
  const n = Math.max(3, Math.round(w / rib));
  const geometry = useSharedGeometry(`channels|${w}|${h}|${r}|${t}|${n}|${hide}`, () => {
    const body = new Skin();
    const cols = 6;
    const ys = [0, 0.03, 0.12, 0.3, 0.55, 0.75, 0.88, 0.95, 0.985, 1];
    const round = (gap: number, k: number) => Math.sqrt(1 - (1 - clamp01(gap / k)) ** 2);
    for (let c = 0; c < n; c++) {
      body.grid(cols, ys.length - 1, (i, j): Vert => {
        const k = (1 - Math.cos((i / cols) * Math.PI)) / 2;
        const x = -w / 2 + ((c + k) * w) / n;
        const into = Math.max(0, Math.abs(x) - (w / 2 - r));
        const top = h - r + Math.sqrt(Math.max(0, r * r - into * into));
        const y = top * (1 - ys[j]);
        const across = Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2));
        const edge = Math.min(round(top - y + 0.001, t * 1.1), round(w / 2 - Math.abs(x) + 0.006, t * 0.8), round(y + 0.02, t));
        const z = t * (0.3 + 0.7 * across ** 0.9) * edge;
        return [x, y, z, x, y, 0.5 * (1 - across) ** 1.5 + 0.28 * (1 - edge) + 0.4 * clamp01(1 - (y - hide) / 0.09)];
      });
    }
    return body.build(0.97);
  });
  return <mesh geometry={geometry} castShadow receiveShadow {...part} />;
}
