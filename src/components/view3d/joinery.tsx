import type { ReactNode } from 'react';
import type { Material } from 'three';
import { gapMat, metalMat, plasticMat, woodMat } from './materials';
import { RBox, type V3 } from './parts';
import { Cyl, Flat, Rod, Turned } from './pieces';

/**
 * 수납장·테이블이 함께 쓰는 짜맞춤 부재: 틈을 둔 앞판, 안으로 들어간 걸레받이, 손잡이, 끝이 가는 다리, 상판 아래 보강틀.
 * 모두 실제 치수(m)라 가구가 커져도 틈·손잡이·다리 굵기는 그대로다.
 */

/** 앞판 사이의 틈 · 앞판 모서리를 깎은 폭 (m). 전체뷰에서도 가는 그늘선과 하이라이트로 보이는 만큼 */
export const REVEAL = 0.005;
const EDGE = 0.0045;

export const CORNERS: readonly [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

export interface Cell {
  col: number;
  row: number;
  /** 앞판 한 장의 크기 */
  w: number;
  h: number;
}

interface FrontsProps {
  /** 앞판들이 차지하는 전체 폭·높이와 그 가운데 */
  w: number;
  h: number;
  x?: number;
  y: number;
  /** 앞판의 앞면 */
  z: number;
  cols?: number;
  rows?: number;
  t?: number;
  /** 앞판이 옆판까지 덮는 장. 어두운 면이 옆으로 비어져 나와 테두리처럼 보이지 않게 앞판 폭 안에 둠 */
  overlay?: boolean;
  material: Material;
  /** 앞판마다 다는 손잡이. 원점 = 앞판 앞면의 가운데 */
  children?: (cell: Cell) => ReactNode;
}

/**
 * 수납장의 앞면: 문짝·서랍 앞판이 틈을 두고 나란히 붙고, 틈 사이로 안쪽의 어두운 면이 보인다.
 * 앞판은 모두 한 평면에 둔다. (앞뒤 깊이가 다르면 창살을 스친 햇빛이 앞판마다 어긋난 띠로 맺힘)
 */
export function Fronts({ w, h, x = 0, y, z, cols = 1, rows = 1, t = 0.018, overlay = false, material, children }: FrontsProps) {
  const cw = (w - REVEAL * (cols - 1)) / cols;
  const ch = (h - REVEAL * (rows - 1)) / rows;
  return (
    <group position={[x, y, z]}>
      {/* 앞면에서 7mm 뒤의 어두운 면: 비스듬히 봐도 틈이 끊기지 않음 */}
      <Flat w={w + (overlay ? -0.006 : REVEAL * 2)} h={h + REVEAL * 2} position={[0, 0, -0.007]} material={gapMat()} />
      {Array.from({ length: cols * rows }, (_, i) => {
        const [col, row] = [i % cols, Math.floor(i / cols)];
        return (
          <group key={i} position={[-w / 2 + cw / 2 + col * (cw + REVEAL), -h / 2 + ch / 2 + row * (ch + REVEAL), 0]}>
            <RBox args={[cw, ch, t]} radius={EDGE} position={[0, 0, -t / 2]} material={material} />
            {children?.({ col, row, w: cw, h: ch })}
          </group>
        );
      })}
    </group>
  );
}

/** 두 짝씩 마주 보는 문에서 손잡이가 붙는 쪽 (1 = 오른쪽). 홀수의 마지막 짝은 안쪽, 한 짝이면 오른쪽 */
export const gripSide = (i: number, n: number) => (n > 1 && (i % 2 === 1 || i === n - 1) ? -1 : 1);

/** 슬림 바 손잡이: 네모난 봉 + 앞판에서 띄우는 고정 다리 둘. 원점 = 앞판 앞면 */
export function BarPull({ len, upright = false, position: [x, y] = [0, 0], reach = 0.022, material }: { len: number; upright?: boolean; position?: readonly [number, number]; reach?: number; material: Material }) {
  const size = (along: number, across: number, z: number): V3 => (upright ? [across, along, z] : [along, across, z]);
  return (
    <group position={[x, y, 0]}>
      <RBox args={size(len, 0.01, 0.008)} radius={0.003} position={[0, 0, reach - 0.004]} material={material} />
      {[-1, 1].map((s) => (
        <RBox key={s} args={size(0.01, 0.008, reach - 0.004)} radius={0.002} position={upright ? [0, s * (len / 2 - 0.018), reach / 2 - 0.002] : [s * (len / 2 - 0.018), 0, reach / 2 - 0.002]} material={material} />
      ))}
    </group>
  );
}

/** 버섯 모양 원형 노브. 원점 = 앞판 앞면 */
export function Knob({ x = 0, y = 0, r = 0.0125, material }: { x?: number; y?: number; r?: number; material: Material }) {
  const k = r / 0.0125;
  return (
    <Turned
      seg={18}
      profile={[[0, 0], [0.007 * k, 0], [0.0055 * k, 0.003], [0.005 * k, 0.009 * k], [0.0105 * k, 0.0125 * k], [r, 0.016 * k], [0.011 * k, 0.0195 * k], [0.006 * k, 0.0212 * k], [0, 0.0215 * k]]}
      position={[x, y, 0]}
      rotation={[Math.PI / 2, 0, 0]}
      material={material}
    />
  );
}

/** 안으로 들어간 걸레받이: 앞에서 보면 장 아래에 발끝이 들어가는 그늘이 생김 */
export function Plinth({ w, d, h, inset = 0.045, material }: { w: number; d: number; h: number; inset?: number; material: Material }) {
  return <RBox args={[w - 0.014, h + 0.004, d - inset]} radius={0.003} position={[0, h / 2 + 0.002, -inset / 2]} material={material} />;
}

/** 바닥에 닿는 다리 끝의 얇은 보호 캡 */
export function Glide({ x, z, r }: { x: number; z: number; r: number }) {
  return <Cyl r={r} r2={r * 0.92} h={0.005} seg={14} position={[x, 0.0025, z]} material={plasticMat('#22262b', 0.8)} />;
}

/** 네 귀의 끝이 가는 원목 다리 + 바닥 캡. splay = 바깥으로 벌어진 폭 */
export function TaperLegs({ x, z, h, r = 0.018, color, splay = 0 }: { x: number; z: number; h: number; r?: number; color: string; splay?: number }) {
  return (
    <>
      {CORNERS.map(([sx, sz]) => (
        <group key={`${sx}${sz}`}>
          <Rod from={[sx * (x + splay), 0.004, sz * (z + splay)]} to={[sx * x, h, sz * z]} r={r * 0.6} r2={r} seg={16} material={woodMat(color, true)} />
          <Glide x={sx * (x + splay)} z={sz * (z + splay)} r={r * 0.56} />
        </group>
      ))}
    </>
  );
}

/** 상판 아래를 두르는 얇은 보강틀(에이프런). x·z = 다리 중심까지의 거리, y = 윗변 높이 */
export function Apron({ x, z, y, h = 0.05, t = 0.018, material }: { x: number; z: number; y: number; h?: number; t?: number; material: Material }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <RBox args={[x * 2, h, t]} radius={0.003} position={[0, y - h / 2, s * z]} material={material} />
          <RBox args={[t, h, z * 2]} radius={0.003} position={[s * x, y - h / 2, 0]} material={material} />
        </group>
      ))}
    </>
  );
}

/** 손잡이·노브의 황동 */
export const brass = () => metalMat('#b08d57');
