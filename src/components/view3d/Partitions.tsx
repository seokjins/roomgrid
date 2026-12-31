import { BufferGeometry, Float32BufferAttribute, type Material } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { flutedBase, flutedPanes, slatLayout } from '../../lib/furnitureSize';
import { boardMat, flutedGlassMat, gapMat, paintMat } from './materials';
import { RBox } from './parts';
import { useGeometry } from './pieces';

/** 원룸 공간을 나누는 얇은 가벽 2종 (중심 바닥 원점, 길이 = x, 두께 = z, 단위 m) */

interface Props {
  w: number;
  d: number;
  h: number;
  tint?: string;
}

/**
 * 세로로 선 각재. 눕혀 만든 상자를 세워 네 면 모두 결이 길이를 따라 흐르고,
 * 차례(turn)마다 뒤집어 옆 살대와 같은 무늬가 나란히 반복되지 않음
 */
function Post({ x, y, length, w, d, radius, material, turn = 0 }: { x: number; y: number; length: number; w: number; d: number; radius: number; material: Material; turn?: number }) {
  return <RBox args={[length, w, d]} radius={radius} position={[x, y, 0]} rotation={[turn % 4 < 2 ? 0 : Math.PI, 0, (turn % 2 ? 1 : -1) * (Math.PI / 2)]} material={material} />;
}

/** 간살 우드 파티션: 상하 슬림 프레임 사이에 세로 살대. 틈으로 햇빛이 지나가 바닥에 줄무늬 그림자가 생김 */
export function SlatPartition({ w, d, h, tint }: Props) {
  const wood = boardMat(tint ?? FURNITURE_CATALOG.slatPartition.color);
  const { post, slat, xs } = slatLayout(w * 100);
  const railH = 0.04;
  const foot = 0.012;
  const inner = h - foot - railH * 2;
  const mid = foot + railH + inner / 2;
  return (
    <>
      {/* 바닥에서 살짝 뜬 받침 → 하부·상부 프레임 */}
      <RBox args={[w - 0.05, foot, d * 0.6]} radius={0.002} position={[0, foot / 2, 0]} material={gapMat()} castShadow={false} />
      {[foot + railH / 2, h - railH / 2].map((y) => (
        <RBox key={y} args={[w, railH, d]} radius={0.004} position={[0, y, 0]} material={wood} />
      ))}
      {[-1, 1].map((s) => (
        <Post key={s} x={s * (w / 2 - post / 200)} y={mid} length={inner} w={post / 100} d={d} radius={0.004} material={wood} turn={s < 0 ? 1 : 2} />
      ))}
      {xs.map((x, i) => (
        <Post key={x} x={x / 100} y={mid} length={inner} w={slat / 100} d={Math.max(0.03, d - 0.02)} radius={0.003} material={wood} turn={i} />
      ))}
    </>
  );
}

/** 모루(플루티드) 유리의 세로 골 간격 · 솟은 높이 (m) */
const FLUTE = 0.017;
const RIDGE = 0.0042;

/** 앞뒤 면이 반원기둥처럼 볼록한 골로 이어진 유리판. 골마다 빛이 다르게 맺히도록 법선을 식으로 구함. UV 가로는 골 한 칸이 1 (materials 의 fluteMap) */
export function flutedPane(w: number, h: number): BufferGeometry {
  const flutes = Math.max(2, Math.round(w / FLUTE));
  const seg = 6;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const side of [1, -1]) {
    for (let f = 0; f < flutes; f++) {
      const base = position.length / 3;
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        // 골 하나를 가로지르며 바깥으로 볼록한 곡면
        const a = (t - 0.5) * 2;
        const x = -w / 2 + ((f + t) * w) / flutes;
        const z = side * (0.002 + RIDGE * (1 - a * a));
        const nx = a * 0.86;
        const nz = Math.sqrt(1 - nx * nx) * side;
        for (const y of [0, h]) {
          position.push(x, y, z);
          normal.push(nx, 0, nz);
          uv.push(f + t, y);
        }
      }
      for (let i = 0; i < seg; i++) {
        const q = base + i * 2;
        if (side > 0) index.push(q, q + 2, q + 3, q, q + 3, q + 1);
        else index.push(q, q + 3, q + 2, q, q + 1, q + 3);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** 유리를 앞뒤에서 눌러 잡는 가는 몰딩의 폭 · 두께 (m) */
const BEAD = 0.008;

/** 모루유리 가벽: 하부 솔리드 월 + 슬림 프레임 + 유리 둘레 몰딩 + 세로 물결 유리. 색을 고르면 프레임 색이 바뀜 */
export function FlutedPartition({ w, d, h, tint }: Props) {
  const color = tint ?? FURNITURE_CATALOG.flutedPartition.color;
  const frame = boardMat(color);
  const wall = paintMat(FURNITURE_CATALOG.flutedPartition.accent, 0.8);
  const base = flutedBase(h);
  const bar = 0.026;
  const depth = Math.min(0.055, d * 0.6);
  const kick = 0.06;
  const panes = flutedPanes(w * 100);
  const inner = w - bar * 2;
  const paneW = (inner - bar * (panes - 1)) / panes;
  const glassB = base + bar;
  const glassH = h - bar - glassB;
  const pane = useGeometry(() => flutedPane(paneW, glassH), [paneW, glassH]);
  const centers = Array.from({ length: panes }, (_, i) => -w / 2 + bar + paneW / 2 + i * (paneW + bar));
  return (
    <>
      {/* 하부 가벽 + 걸레받이 + 상판 선반턱 */}
      <RBox args={[w, base, d]} radius={0.003} position={[0, base / 2, 0]} material={wall} />
      <RBox args={[w + 0.006, kick, d + 0.012]} radius={0.003} position={[0, kick / 2, 0]} material={paintMat(toneColor(FURNITURE_CATALOG.flutedPartition.accent, -0.08), 0.6)} castShadow={false} />
      <RBox args={[w + 0.008, bar, d + 0.016]} radius={0.004} position={[0, base + bar / 2, 0]} material={frame} />
      <RBox args={[w, bar, depth]} radius={0.003} position={[0, h - bar / 2, 0]} material={frame} />
      {Array.from({ length: panes + 1 }, (_, i) => (
        <Post key={i} x={-w / 2 + bar / 2 + i * (paneW + bar)} y={glassB + glassH / 2} length={glassH} w={bar} d={depth} radius={0.003} material={frame} turn={i} />
      ))}
      {centers.map((x) =>
        [-1, 1].map((face) => (
          <group key={`${x}:${face}`} position={[x, glassB, face * (0.002 + RIDGE + BEAD / 2)]}>
            {[-1, 1].map((s) => (
              <Post key={`v${s}`} x={(s * (paneW - BEAD)) / 2} y={glassH / 2} length={glassH} w={BEAD} d={BEAD} radius={0.002} material={frame} />
            ))}
            {[BEAD / 2, glassH - BEAD / 2].map((y) => (
              <RBox key={`h${y}`} args={[paneW - BEAD * 2, BEAD, BEAD]} radius={0.002} position={[0, y, 0]} material={frame} />
            ))}
          </group>
        )),
      )}
      {centers.map((x) => (
        <mesh key={`g${x}`} geometry={pane} position={[x, glassB, 0]} material={flutedGlassMat()} renderOrder={2} receiveShadow />
      ))}
    </>
  );
}
