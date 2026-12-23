import { useMemo } from 'react';
import { BufferGeometry, Euler, Float32BufferAttribute, Quaternion, QuadraticBezierCurve3, TubeGeometry, Vector3 } from 'three';
import { toneColor } from '../../lib/colors';
import { rng } from '../../lib/textures';
import type { PlantStyle } from '../../types/layout';
import { ceramicMat, leafMat, paintMat, woodMat } from './materials';
import type { V3 } from './parts';
import { Rod, Turned, useGeometry } from './pieces';

/**
 * 크기를 조절하는 화분. 전체를 늘이지 않고 포트·받침·줄기 길이·잎 크기와 개수를 지름과 높이에서 다시 계산한다.
 * 포트 색만 바뀌고 잎은 늘 초록 톤을 유지한다.
 */

const GREENS: Record<PlantStyle, string[]> = {
  mini: ['#6d9c5c', '#5b8a4f', '#83ae6c'],
  medium: ['#3f7340', '#4a8148', '#356538'],
  large: ['#4f8449', '#5d9253', '#437540'],
};
const STEM = '#6b8a4a';

interface LeafShape {
  /** 잎 폭의 분포: 0 = 잎자루, 1 = 끝 */
  outline: (t: number) => number;
  /** 가운데 잎맥을 따라 접힌 정도 */
  fold: number;
  /** 끝으로 갈수록 아래로 처지는 각도 (rad) */
  droop: number;
  /** 가장자리가 갈라진 깊이 (몬스테라) */
  split?: number;
  rows: number;
}

const LEAF: Record<PlantStyle, LeafShape> = {
  mini: { outline: (t) => Math.sin(Math.PI * t ** 0.85) ** 0.55, fold: 0.14, droop: 0.45, rows: 8 },
  medium: { outline: (t) => Math.sin(Math.PI * t ** 0.62) ** 0.75, fold: 0.14, droop: 0.7, split: 0.5, rows: 30 },
  large: { outline: (t) => Math.sin(Math.PI * t ** 0.82) ** 0.62, fold: 0.3, droop: 1, rows: 14 },
};

/** 잎 한 장: 원점에서 +z 로 뻗으며 끝이 아래로 휨 */
function leafGeometry(len: number, width: number, { outline, fold, droop, split = 0, rows }: LeafShape): BufferGeometry {
  const cols = 6;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  let y = 0;
  let z = 0;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const pitch = -droop * t ** 1.4;
    if (j) {
      y += (Math.sin(pitch) * len) / rows;
      z += (Math.cos(pitch) * len) / rows;
    }
    // 잎 가장자리에서 잎맥 쪽으로 파고드는 갈래 (밑동과 끝은 그대로)
    const cut = split * Math.max(0, Math.cos(t * Math.PI * 2 * 6)) ** 3 * Math.min(1, Math.max(0, (t - 0.18) * 6)) * Math.min(1, Math.max(0, (0.93 - t) * 8));
    const half = (width / 2) * outline(t);
    for (let i = 0; i <= cols; i++) {
      const s = (i / cols) * 2 - 1;
      const x = s * half * (1 - cut * Math.abs(s));
      const up = Math.abs(x) * fold;
      position.push(x, y + up * Math.cos(pitch), z - up * Math.sin(pitch));
      uv.push(x, t * len);
      if (!j || !i) continue;
      const q = j * (cols + 1) + i;
      const p = q - cols - 1;
      index.push(p - 1, q - 1, p, p, q - 1, q);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

interface Leaf {
  pos: V3;
  /** 줄기 밑동 (없으면 줄기 없이 잎만) */
  root?: V3;
  /** 방향: 방위각, 위로 든 각도, 잎맥을 축으로 비튼 각도 */
  yaw: number;
  raise: number;
  roll: number;
  size: number;
  tone: number;
}

interface Growth {
  leaves: Leaf[];
  len: number;
  width: number;
}

const GOLDEN = 2.39996;

/** 잎이 지름 밖으로 나가도 되는 길이 (m). 벽 두께보다 짧아 벽에 붙여 놓아도 벽 너머로 삐져나오지 않음 */
const SPILL = 0.09;

/** 식물 종류별 잎 배치. r = 전체 반지름, y0 = 흙 높이, y1 = 전체 높이 */
function grow(style: PlantStyle, r: number, y0: number, y1: number, potR: number): Growth {
  const rand = rng(style.length * 97 + 11);
  const tall = Math.max(0.06, y1 - y0);
  const leaves: Leaf[] = [];

  if (style === 'mini') {
    // 둥근 덤불: 타원체 겉면을 따라 동그란 잎이 바깥을 보며 겹겹이 늘어짐. 커지면 잎을 늘이는 대신 개수가 늘어남
    const ry = tall / 2;
    const rx = Math.min(r * 0.98, ry * 1.5);
    const len = Math.min(0.13, Math.min(rx, ry) * 0.72);
    const n = Math.min(170, Math.max(34, Math.round((11 * rx * (ry + rx * 0.4)) / (len * len))));
    for (let i = 0; i < n; i++) {
      const v = 1 - (1.78 * (i + 0.5)) / n;
      const a = i * GOLDEN + rand() * 0.4;
      const ring = Math.sqrt(1 - v * v);
      const reach = 0.78 + rand() * 0.12;
      leaves.push({
        pos: [Math.sin(a) * ring * rx * reach * 0.9, y0 + ry * 0.94 + v * ry * reach + len * 0.2, Math.cos(a) * ring * rx * reach * 0.9],
        yaw: a + (rand() - 0.5) * 0.9,
        raise: Math.asin(v) - 1.05 + rand() * 0.45,
        roll: (rand() - 0.5) * 0.7,
        size: 0.82 + rand() * 0.34,
        tone: i % 3,
      });
    }
    return { leaves, len, width: len * 0.92 };
  }

  if (style === 'medium') {
    // 풍성한 넓은 잎: 가운데로 모여 오른 줄기가 위에서 바깥으로 휘고, 잎은 앞면을 바깥으로 보이며 늘어짐. 꼭대기 잎만 위를 향함
    const len = Math.min(0.4, Math.max(0.09, r * 1.12), tall * 0.5);
    const n = Math.min(30, Math.max(12, Math.round(6 + (tall / len) * 2.6)));
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const a = i * GOLDEN + rand() * 0.35;
      const out = Math.max(0.01, r * (0.56 - 0.44 * k ** 1.5)) * (0.85 + rand() * 0.3);
      const y = y0 + len * 0.3 + (tall - len * 0.8) * (0.1 + 0.9 * k ** 0.9);
      leaves.push({
        pos: [Math.sin(a) * out, y, Math.cos(a) * out],
        root: [Math.sin(a) * potR * 0.3, y0 - 0.01, Math.cos(a) * potR * 0.3],
        yaw: a,
        raise: -0.5 + 1.25 * k ** 2 + rand() * 0.25,
        roll: (rand() - 0.5) * 0.5,
        size: 0.86 + rand() * 0.24 - 0.12 * k,
        tone: i % 3,
      });
    }
    return { leaves, len, width: len * 0.94 };
  }

  // 긴 줄기 + 노 모양 큰 잎: 부채꼴로 서서 끝만 바깥으로 처짐
  const len = Math.min(0.56, tall * 0.4, (r * 0.62 + SPILL) / 0.72);
  const n = Math.min(17, Math.max(9, Math.round(6 + r * 18)));
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    const a = i * GOLDEN + rand() * 0.3;
    const out = Math.max(0.01, r * (0.42 - 0.3 * k)) * (0.85 + rand() * 0.25);
    const y = y0 + (tall - len * 0.8) * (0.3 + 0.7 * k);
    leaves.push({
      pos: [Math.sin(a) * out, y, Math.cos(a) * out],
      root: [Math.sin(a) * potR * 0.3, y0 - 0.01, Math.cos(a) * potR * 0.3],
      yaw: a,
      raise: 0.88 + 0.36 * k,
      roll: (rand() - 0.5) * 0.7,
      size: 0.84 + rand() * 0.2,
      tone: i % 3,
    });
  }
  return { leaves, len, width: len * 0.4 };
}

/** 흙에서 잎자루까지 바깥으로 휘는 줄기 */
function Stem({ from, to, r }: { from: V3; to: V3; r: number }) {
  const geo = useGeometry(() => {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    // 처음에는 곧게 오르다가 끝에서 바깥으로 기움
    const mid = new Vector3(a.x + (b.x - a.x) * 0.3, a.y + (b.y - a.y) * 0.62, a.z + (b.z - a.z) * 0.3);
    return new TubeGeometry(new QuadraticBezierCurve3(a, mid, b), 7, r, 6);
  }, [...from, ...to, r]);
  return <mesh geometry={geo} material={leafMat(STEM)} castShadow />;
}

/** 화분 크기: 지름에서 포트 반지름을, 높이와 반지름에서 포트 높이를 정해 어느 크기에서도 비율이 찌그러지지 않음 */
function potSize(style: PlantStyle, r: number, h: number) {
  const radius = r * (style === 'mini' ? 0.62 : style === 'medium' ? 0.56 : 0.5);
  const [share, slim] = style === 'mini' ? [0.42, 1.7] : style === 'medium' ? [0.32, 2] : [0.25, 1.9];
  const height = Math.min(h * share, radius * slim);
  // 대형은 우드 스탠드 위에 올림
  const stand = style === 'large' ? Math.min(0.16, h * 0.09) : 0;
  return { radius, height, stand, base: stand || 0.007 };
}

export function PottedPlant({ w, h, pot, plantStyle }: { w: number; h: number; pot: string; plantStyle: PlantStyle }) {
  const r = w / 2;
  const { radius: R, height: H, stand, base } = potSize(plantStyle, r, h);
  const soil = base + H - Math.min(0.02, H * 0.12);
  const growth = useMemo(() => grow(plantStyle, r, soil, h, R), [plantStyle, r, soil, h, R]);
  const blade = useGeometry(() => leafGeometry(growth.len, growth.width, LEAF[plantStyle]), [growth, plantStyle]);
  const clay = ceramicMat(pot);
  const lip = Math.max(0.004, R * 0.07);
  const greens = GREENS[plantStyle];
  const wood = woodMat('#a9794c');

  return (
    <>
      {stand > 0 ? (
        <>
          {/* 우드 스탠드: 네 다리 + 포트를 받치는 십자 가로대 */}
          {[0, 1, 2, 3].map((i) => {
            const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
            const x = Math.cos(a) * (R + 0.012);
            const z = Math.sin(a) * (R + 0.012);
            return <Rod key={i} from={[x * 1.06, 0, z * 1.06]} to={[x, stand + H * 0.42, z]} r={0.01} r2={0.0125} seg={14} material={wood} />;
          })}
          {[Math.PI / 4, -Math.PI / 4].map((a) => (
            <Rod key={a} from={[Math.cos(a) * (R + 0.012), stand - 0.012, Math.sin(a) * (R + 0.012)]} to={[-Math.cos(a) * (R + 0.012), stand - 0.012, -Math.sin(a) * (R + 0.012)]} r={0.011} material={wood} />
          ))}
        </>
      ) : (
        // 물받침
        <Turned profile={[[0, 0], [R * 0.84, 0], [R * 0.99, 0.013], [R * 0.96, 0.016], [R * 0.82, 0.007], [0, 0.007]]} material={ceramicMat(toneColor(pot, -0.14))} />
      )}
      {/* 포트: 아래가 좁고 입구가 도톰하게 말린 도자기 */}
      <group position={[0, base, 0]}>
        <Turned
          seg={44}
          profile={[
            [0, 0],
            [R * 0.7, 0],
            [R * 0.735, 0.004],
            [R * 0.76, H * 0.06],
            [R * 0.95, H * 0.86],
            [R * 0.955, H * 0.88],
            [R, H * 0.9],
            [R, H - 0.004],
            [R - 0.004, H],
            [R - lip, H],
            [R - lip - 0.002, H - 0.004],
            [R - lip - 0.004, soil - base - 0.004],
          ]}
          material={clay}
        />
      </group>
      <mesh position={[0, soil, 0]} rotation={[-Math.PI / 2, 0, 0]} material={paintMat('#3a2a1f', 1)} receiveShadow>
        <circleGeometry args={[R - lip * 0.6, 32]} />
      </mesh>
      {plantStyle === 'mini' && (
        // 잎 사이로 반대편이 비쳐 보이지 않게 안쪽을 채우는 짙은 덤불
        <mesh position={[0, soil + (h - soil) * 0.47, 0]} scale={[Math.min(r, ((h - soil) / 2) * 1.5) * 0.6, (h - soil) * 0.34, Math.min(r, ((h - soil) / 2) * 1.5) * 0.6]} material={leafMat('#41693a')} castShadow>
          <sphereGeometry args={[1, 18, 12]} />
        </mesh>
      )}
      {growth.leaves.map((l, i) => {
        // 잎 형상은 +z 로 뻗으므로 비틀기(z) → 들기(x) → 방위(y) 순으로 돌림
        const quat = new Quaternion().setFromEuler(new Euler(-l.raise, l.yaw, l.roll, 'YXZ'));
        return (
          <group key={i}>
            {l.root && <Stem from={l.root} to={l.pos} r={plantStyle === 'large' ? 0.0065 : 0.0042} />}
            <mesh geometry={blade} position={l.pos} quaternion={quat} scale={l.size} material={leafMat(greens[l.tone])} castShadow receiveShadow />
          </group>
        );
      })}
    </>
  );
}
