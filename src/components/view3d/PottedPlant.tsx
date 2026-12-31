import { useMemo } from 'react';
import { Euler, Quaternion } from 'three';
import { toneColor } from '../../lib/colors';
import { rng } from '../../lib/textures';
import type { PlantStyle } from '../../types/layout';
import { useSharedGeometry } from './geometryPool';
import { leafGeometry, midribGeometry, pebbles, soilGeometry, type LeafShape } from './leaf';
import { ceramicMat, leafMat, paintMat, woodMat } from './materials';
import type { V3 } from './parts';
import { Ball, Rod, Turned, cordGeometry } from './pieces';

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
const RIB: Record<PlantStyle, string> = { mini: '#93b67c', medium: '#6f9a63', large: '#86a86c' };

const LEAF: Record<PlantStyle, LeafShape> = {
  mini: { outline: (t) => Math.sin(Math.PI * t ** 0.85) ** 0.55, fold: 0.14, droop: 0.45, rows: 8 },
  medium: { outline: (t) => Math.sin(Math.PI * t ** 0.62) ** 0.75, fold: 0.14, droop: 0.7, split: 0.5, rows: 30 },
  large: { outline: (t) => Math.sin(Math.PI * t ** 0.82) ** 0.62, fold: 0.3, droop: 1, rows: 14 },
};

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

/** 흙에서 잎자루까지 바깥으로 휘는 줄기: 처음에는 곧게 오르다가 끝에서 바깥으로 기움 */
function Stem({ from, to, r }: { from: V3; to: V3; r: number }) {
  const geo = useSharedGeometry(`stem|${[...from, ...to].map((v) => v.toFixed(4)).join()}|${r}`, () => {
    const mid = [from[0] + (to[0] - from[0]) * 0.3, from[1] + (to[1] - from[1]) * 0.62, from[2] + (to[2] - from[2]) * 0.3];
    const at = (t: number, k: number) => from[k] * (1 - t) ** 2 + mid[k] * 2 * t * (1 - t) + to[k] * t * t;
    return cordGeometry(Array.from({ length: 8 }, (_, i): V3 => [at(i / 7, 0), at(i / 7, 1), at(i / 7, 2)]), r, false, 5);
  });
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
  const size = `${plantStyle}|${growth.len}|${growth.width}`;
  const blade = useSharedGeometry(`leaf|${size}`, () => leafGeometry(growth.len, growth.width, LEAF[plantStyle]));
  const rib = useSharedGeometry(`rib|${size}`, () => midribGeometry(growth.len, LEAF[plantStyle]));
  const earth = useSharedGeometry(`soil|${R}`, () => soilGeometry(R - Math.max(0.004, R * 0.07) * 0.6));
  const clay = ceramicMat(pot);
  const lip = Math.max(0.004, R * 0.07);
  const greens = GREENS[plantStyle];
  const wood = woodMat('#a9794c', true);

  return (
    <>
      {stand > 0 ? (
        <>
          {/* 우드 스탠드: 네 다리 + 포트를 받치는 십자 가로대 */}
          {[0, 1, 2, 3].map((i) => {
            const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
            const x = Math.cos(a) * (R + 0.012);
            const z = Math.sin(a) * (R + 0.012);
            return <Rod key={i} from={[x * 1.06, 0, z * 1.06]} to={[x, stand + H * 0.42, z]} r={0.0095} r2={0.0135} seg={16} material={wood} />;
          })}
          {[Math.PI / 4, -Math.PI / 4].map((a) => (
            <Rod key={a} from={[Math.cos(a) * (R + 0.012), stand - 0.012, Math.sin(a) * (R + 0.012)]} to={[-Math.cos(a) * (R + 0.012), stand - 0.012, -Math.sin(a) * (R + 0.012)]} r={0.011} material={wood} />
          ))}
        </>
      ) : (
        // 물받침
        <Turned profile={[[0, 0], [R * 0.84, 0], [R * 0.99, 0.013], [R * 0.96, 0.016], [R * 0.82, 0.007], [0, 0.007]]} material={ceramicMat(toneColor(pot, -0.12))} />
      )}
      {/* 포트: 아래가 좁고 입구가 도톰하게 말린 도자기 */}
      <group position={[0, base, 0]}>
        <Turned
          profile={[
            [0, 0],
            [R * 0.68, 0],
            [R * 0.725, 0.004],
            [R * 0.76, H * 0.07],
            [R * 0.86, H * 0.42],
            [R * 0.935, H * 0.8],
            [R * 0.94, H * 0.83],
            [R * 0.985, H * 0.845],
            [R, H * 0.87],
            [R, H - 0.004],
            [R - 0.004, H],
            [R - lip, H],
            [R - lip - 0.002, H - 0.004],
            [R - lip - 0.004, soil - base - 0.004],
          ]}
          material={clay}
        />
      </group>
      {/* 울퉁불퉁한 흙 + 드문드문 놓인 마사토 */}
      <mesh geometry={earth} position={[0, soil - 0.002, 0]} material={paintMat('#3b2b20', 1)} receiveShadow />
      {pebbles(R - lip, 9).map(([x, z, k], i) => (
        <Ball key={i} r={k} seg={6} position={[x, soil + k * 0.35, z]} material={paintMat(i % 2 ? '#c4b8a4' : '#8b7a66', 0.9)} castShadow={false} />
      ))}
      {plantStyle === 'mini' && (
        // 잎 사이로 반대편이 비쳐 보이지 않게 안쪽을 채우는 짙은 덤불
        <mesh position={[0, soil + (h - soil) * 0.47, 0]} scale={[Math.min(r, ((h - soil) / 2) * 1.5) * 0.6, (h - soil) * 0.34, Math.min(r, ((h - soil) / 2) * 1.5) * 0.6]} material={leafMat('#41693a')} castShadow>
          <sphereGeometry args={[1, 16, 10]} />
        </mesh>
      )}
      {growth.leaves.map((l, i) => {
        // 잎 형상은 +z 로 뻗으므로 비틀기(z) → 들기(x) → 방위(y) 순으로 돌림
        const quat = new Quaternion().setFromEuler(new Euler(-l.raise, l.yaw, l.roll, 'YXZ'));
        return (
          <group key={i}>
            {l.root && <Stem from={l.root} to={l.pos} r={plantStyle === 'large' ? 0.0065 : 0.0042} />}
            <group position={l.pos} quaternion={quat} scale={l.size}>
              <mesh geometry={blade} material={leafMat(greens[l.tone])} castShadow receiveShadow />
              {/* 옅은 잎맥 */}
              <mesh geometry={rib} material={leafMat(RIB[plantStyle])} />
            </group>
          </group>
        );
      })}
    </>
  );
}
