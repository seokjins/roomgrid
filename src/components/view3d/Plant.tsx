import { memo, useMemo } from 'react';
import { Euler, Quaternion } from 'three';
import { rng } from '../../lib/textures';
import { useSharedGeometry } from './geometryPool';
import { leafGeometry, midribGeometry, soilGeometry, type LeafShape } from './leaf';
import { ceramicMat, leafMat, paintMat } from './materials';
import type { V3 } from './parts';
import { Turned, cordGeometry } from './pieces';

const GREENS = ['#4c7d45', '#3f6e3c', '#649555'];
const STEM = '#6f8d4c';
/** 필레아를 닮은 동글동글한 잎 */
const LEAF: LeafShape = { outline: (t) => Math.sin(Math.PI * t ** 0.8) ** 0.55, fold: 0.16, droop: 0.55, rows: 7 };
const LEN = 0.2;
const POT = { r: 0.125, h: 0.215 };
/** 크기 1 일 때 잎 끝까지의 높이 (m). 선반 사이에 넣을 때 이 값으로 크기를 정함 */
export const PLANT_HEIGHT = 0.82;
/** 크기 1 일 때 가운데에서 잎 끝까지의 거리 (m) */
export const PLANT_REACH = 0.45;
/** 이보다 작게 놓는 화분은 잎의 폭을 성기게 나누고, 1mm 남짓한 잎맥은 그리지 않음 */
const TINY = 0.4;

interface Leaf {
  root: V3;
  tip: V3;
  quat: Quaternion;
  size: number;
  tone: number;
}

/** 선반·트롤리에 올리는 작은 화분: 낮은 바깥 잎부터 높은 안쪽 잎까지 겹겹이 뻗음 (시드 고정으로 매번 같은 모양) */
export const Plant = memo(function Plant({ seed, scale = 1, potColor = '#e4ddd2' }: { seed: number; scale?: number; potColor?: string }) {
  const leaves = useMemo<Leaf[]>(() => {
    const rand = rng(seed);
    const n = 15;
    return Array.from({ length: n }, (_, i) => {
      const k = i / (n - 1);
      const a = i * 2.39996 + rand() * 0.4;
      // 바깥 잎은 넓게 눕고, 안쪽 잎은 곧게 위로
      const out = 0.23 - 0.17 * k + rand() * 0.03;
      const y = 0.33 + 0.4 * k ** 0.85 + rand() * 0.03;
      return {
        root: [Math.sin(a) * 0.03, POT.h - 0.01, Math.cos(a) * 0.03],
        tip: [Math.sin(a) * out, y, Math.cos(a) * out],
        quat: new Quaternion().setFromEuler(new Euler(-(0.1 + 0.55 * k), a, (rand() - 0.5) * 0.5, 'YXZ')),
        size: 0.8 + rand() * 0.3 - 0.12 * k,
        tone: i % 3,
      };
    });
  }, [seed]);
  const tiny = scale < TINY;
  const blade = useSharedGeometry(`plant-leaf|${tiny}`, () => leafGeometry(LEN, LEN * 0.88, tiny ? { ...LEAF, cols: 4 } : LEAF));
  const rib = useSharedGeometry('plant-rib', () => midribGeometry(LEN, LEAF, 0.0034));
  const soil = useSharedGeometry('plant-soil', () => soilGeometry(POT.r - 0.012));
  const { r, h } = POT;

  return (
    <group scale={scale}>
      <Turned
        seg={tiny ? 18 : 24}
        profile={[[0, 0], [r * 0.7, 0], [r * 0.74, 0.006], [r * 0.93, h * 0.82], [r * 0.99, h * 0.84], [r, h * 0.87], [r, h - 0.008], [r * 0.985, h], [r * 0.93, h], [r * 0.915, h - 0.008], [r * 0.9, h - 0.03]]}
        material={ceramicMat(potColor)}
      />
      <mesh geometry={soil} position={[0, h - 0.018, 0]} material={paintMat('#3b2b20', 1)} receiveShadow />
      {leaves.map((l, i) => (
        <group key={i}>
          <Stalk seed={`${seed}-${i}`} from={l.root} to={l.tip} tiny={tiny} />
          <group position={l.tip} quaternion={l.quat} scale={l.size}>
            <mesh geometry={blade} material={leafMat(GREENS[l.tone])} castShadow receiveShadow />
            {!tiny && <mesh geometry={rib} material={leafMat(STEM)} />}
          </group>
        </group>
      ))}
    </group>
  );
});

/** 흙에서 잎자루까지 바깥으로 휘는 가는 줄기 */
function Stalk({ seed, from, to, tiny }: { seed: string; from: V3; to: V3; tiny: boolean }) {
  const geometry = useSharedGeometry(`stalk|${seed}|${tiny}`, () => {
    const at = (t: number): V3 => [from[0] + (to[0] - from[0]) * t ** 1.7, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t ** 1.7];
    return cordGeometry((tiny ? [0, 0.4, 0.72, 1] : [0, 0.25, 0.5, 0.75, 1]).map(at), 0.0052, false, tiny ? 3 : 4);
  });
  return <mesh geometry={geometry} material={leafMat(STEM)} castShadow />;
}
