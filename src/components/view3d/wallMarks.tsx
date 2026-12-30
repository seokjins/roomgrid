import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { DoubleSide, type Mesh } from 'three';
import { PICK_SLOP_PX, rememberTap, repeatTapTarget } from '../../lib/touchTap';
import { useLayoutSource } from '../../store/layoutStore';
import type { Opening } from '../../types/layout';
import { M } from './coords';
import { PICK_LAYER, type V3 } from './parts';

/** 벽에 붙은 것(문·창·액자)의 선택 판정과 위치 표시 */

/** 벽 두께 (m): 원룸 외벽처럼 두툼해 창이 벽 속으로 8cm 들어앉고, 전체뷰에서는 잘린 단면이 건축 모형처럼 보임 */
export const WALL_T = 0.17;

/** 벽 로컬 좌표의 사각형 (cm) */
export interface Hole {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** 문·창·액자 클릭 판정 상자 (화면에는 안 그려짐). 앞쪽 벽이 잘려 있어도 그 자리를 눌러 선택 가능 */
export function WallPick({ id, hole, depth = 0, onSelect }: { id: string; hole: Hole; /** 방 안으로 나온 두께 (m) */ depth?: number; onSelect: (id: string) => void }) {
  const ref = useRef<Mesh>(null);
  const layout = useLayoutSource();
  useLayoutEffect(() => {
    ref.current?.layers.set(PICK_LAYER);
  });
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  const pad = 0.05;
  const a0 = M(hole.u0) - pad;
  const a1 = M(hole.u1) + pad;
  const b0 = Math.max(0, M(hole.v0) - pad);
  const b1 = M(hole.v1) + pad;
  const z0 = -WALL_T - 0.01;
  const z1 = Math.max(0.06, depth + 0.02);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    // 화면을 돌리려고 끈 것은 선택이 아님
    if (e.delta > PICK_SLOP_PX) {
      e.stopPropagation();
      return;
    }
    // 잘린 벽 가이드 너머로 보이는 가구를 누른 경우에는 가구 선택이 우선. 방 안으로 튀어나와 실제로 보이는 가전은 그것이 먼저
    const solid = depth > 0 && !!ref.current?.parent && ref.current.parent.worldToLocal(e.camera.position.clone()).z > 0;
    if (!solid && e.intersections.some((i) => i.distance > e.distance + 0.01 && !i.object.userData.backdrop)) return;
    e.stopPropagation();
    // 방금 탭한 가구를 빠르게 다시 탭했는데 화면이 밀려 문·창에 떨어진 경우 → 그 가구 회전 (2D 평면과 같게)
    const repeat = repeatTapTarget(e.nativeEvent);
    if (repeat) {
      layout.getState().rotateFurniture(repeat);
      rememberTap(repeat, e.nativeEvent);
      return;
    }
    onSelect(id);
  };
  return (
    <mesh
      ref={ref}
      position={[(a0 + a1) / 2, (b0 + b1) / 2, (z0 + z1) / 2]}
      userData={{ backdrop: true, item: id }}
      onClick={onClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      <boxGeometry args={[a1 - a0, b1 - b0, z1 - z0]} />
      <meshBasicMaterial />
    </mesh>
  );
}

/** 잘린(숨겨진) 앞쪽 벽의 문·창·액자 위치 가이드: 반투명 면 + 테두리, 문은 바닥 문턱 */
export function WallGuide({ kind, hole }: { kind: Opening['kind'] | 'frame'; hole: Hole }) {
  const color = kind === 'door' ? '#f59e0b' : kind === 'frame' ? '#10b981' : '#0ea5e9';
  const a0 = M(hole.u0);
  const a1 = M(hole.u1);
  const b0 = M(hole.v0);
  const b1 = M(hole.v1);
  const w = a1 - a0;
  const h = b1 - b0;
  const cx = (a0 + a1) / 2;
  const cy = (b0 + b1) / 2;
  // 뒤에 있는 가구를 가리지 않게 가는 선으로만. 고른 문·창은 SelectedOutline 이 또렷하게 표시함
  const bar = 0.009;
  const depth = 0.012;
  // 문·창은 벽 두께 가운데, 액자는 방 안쪽 벽면 위
  const z = kind === 'frame' ? 0.015 : -WALL_T / 2;
  const bars: { pos: V3; size: V3 }[] = [
    { pos: [cx, b1 - bar / 2, z], size: [w, bar, depth] },
    { pos: [a0 + bar / 2, cy, z], size: [bar, h, depth] },
    { pos: [a1 - bar / 2, cy, z], size: [bar, h, depth] },
  ];
  if (b0 > 0.001) bars.push({ pos: [cx, b0 + bar / 2, z], size: [w, bar, depth] });
  return (
    <>
      <mesh position={[cx, cy, z]} renderOrder={2}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial color={color} transparent opacity={0.03} depthWrite={false} side={DoubleSide} toneMapped={false} />
      </mesh>
      {bars.map((b, i) => (
        <mesh key={i} position={b.pos} renderOrder={2}>
          <boxGeometry args={b.size} />
          <meshBasicMaterial color={color} transparent opacity={0.4} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      {kind === 'door' && (
        <mesh position={[cx, 0.012, z]} renderOrder={2}>
          <boxGeometry args={[w + 0.1, 0.024, WALL_T + 0.04]} />
          <meshBasicMaterial color={color} transparent opacity={0.45} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}

/** 선택한 문·창·액자 강조 테두리 (벽이 보이든 잘렸든 표시). margin = 몰딩 바깥으로 띄우는 폭, front = 방 안으로 나온 두께 (m) */
export function SelectedOutline({ hole, door = false, margin: m = 0.08, front = 0, danger = false }: { hole: Hole; door?: boolean; margin?: number; front?: number; danger?: boolean }) {
  const a0 = M(hole.u0) - m;
  const a1 = M(hole.u1) + m;
  const b0 = door ? 0.004 : Math.max(0.004, M(hole.v0) - m);
  const b1 = M(hole.v1) + m;
  const t = 0.025;
  const z = Math.max(0.055, front + 0.01);
  const bars: { pos: V3; size: V3 }[] = [
    { pos: [(a0 + a1) / 2, b1, z], size: [a1 - a0 + t, t, 0.01] },
    { pos: [a0, (b0 + b1) / 2, z], size: [t, b1 - b0, 0.01] },
    { pos: [a1, (b0 + b1) / 2, z], size: [t, b1 - b0, 0.01] },
  ];
  if (!door) bars.push({ pos: [(a0 + a1) / 2, b0, z], size: [a1 - a0 + t, t, 0.01] });
  return (
    <>
      {bars.map((b, i) => (
        <mesh key={i} position={b.pos}>
          <boxGeometry args={b.size} />
          <meshBasicMaterial color={danger ? '#ef4444' : '#6366f1'} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}
