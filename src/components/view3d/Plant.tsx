import { memo, useMemo } from 'react';
import { Quaternion, Vector3 } from 'three';
import { rng } from '../../lib/textures';
import { ceramicMat, leafMat, paintMat } from './materials';

const UP = new Vector3(0, 1, 0);
const LEAF_COLORS = ['#4a7a43', '#3d6b3a', '#5f8f50', '#44733f'];

type Q = [number, number, number, number];
const q = (v: Quaternion): Q => [v.x, v.y, v.z, v.w];

interface Leaf {
  stemPos: [number, number, number];
  stemQuat: Q;
  stemLen: number;
  leafPos: [number, number, number];
  leafQuat: Q;
  size: number;
  color: string;
}

/** 화분 + 줄기 + 둥근 잎사귀 (시드 고정으로 매번 같은 모양) */
export const Plant = memo(function Plant({ seed, scale = 1, potColor = '#e4ddd2' }: { seed: number; scale?: number; potColor?: string }) {
  const leaves = useMemo<Leaf[]>(() => {
    const rand = rng(seed);
    const base = new Vector3(0, 0.23, 0);
    const out: Leaf[] = [];
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + rand() * 0.5;
      const tilt = 0.18 + rand() * 0.55;
      const len = 0.3 + rand() * 0.42;
      const dir = new Vector3(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)).normalize();
      const tip = base.clone().addScaledVector(dir, len);
      const stemQuat = new Quaternion().setFromUnitVectors(UP, dir);

      const outward = new Vector3(Math.cos(a), 0, Math.sin(a));
      const yaw = new Quaternion().setFromAxisAngle(UP, -a);
      const axis = new Vector3(-Math.sin(a), 0, Math.cos(a));
      const droop = new Quaternion().setFromAxisAngle(axis, -(0.15 + rand() * 0.45));
      const leafQuat = droop.multiply(yaw);
      const size = 0.8 + rand() * 0.45;
      out.push({
        stemPos: base.clone().addScaledVector(dir, len / 2).toArray() as [number, number, number],
        stemQuat: q(stemQuat),
        stemLen: len,
        leafPos: tip.addScaledVector(outward, 0.045 * size).toArray() as [number, number, number],
        leafQuat: q(leafQuat),
        size,
        color: LEAF_COLORS[i % LEAF_COLORS.length],
      });
    }
    return out;
  }, [seed]);

  return (
    <group scale={scale}>
      <mesh position={[0, 0.12, 0]} material={ceramicMat(potColor)} castShadow receiveShadow>
        <cylinderGeometry args={[0.12, 0.09, 0.24, 32]} />
      </mesh>
      <mesh position={[0, 0.238, 0]} material={ceramicMat(potColor)} castShadow>
        <cylinderGeometry args={[0.127, 0.122, 0.018, 32]} />
      </mesh>
      <mesh position={[0, 0.244, 0]} rotation={[-Math.PI / 2, 0, 0]} material={paintMat('#3a2a1f', 1)}>
        <circleGeometry args={[0.112, 24]} />
      </mesh>
      {leaves.map((l, i) => (
        <group key={i}>
          <mesh position={l.stemPos} quaternion={l.stemQuat} material={leafMat('#5b7d3c')} castShadow>
            <cylinderGeometry args={[0.004, 0.006, l.stemLen, 6]} />
          </mesh>
          <mesh position={l.leafPos} quaternion={l.leafQuat} scale={[0.1 * l.size, 0.012, 0.072 * l.size]} material={leafMat(l.color)} castShadow receiveShadow>
            <sphereGeometry args={[1, 18, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  );
});
