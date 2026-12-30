import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { MeshStandardMaterial, PlaneGeometry } from 'three';
import type { TraceTag } from '../../lib/trace/tags';

import { PICK_SLOP_PX } from '../../lib/touchTap';
import { VERANDA_GAP, VERANDA_ID, beyond, verandaZone } from '../../lib/veranda';
import { verandaFloor, type VerandaFloorDef } from '../../lib/verandaFloors';
import { useLayoutStore } from '../../store/layoutStore';
import type { Opening, Room, Veranda, Wall, WindowOpening } from '../../types/layout';
import { M, wallTransform } from './coords';
import { useDaylight } from './daylight';
import { useLook, useLookStore } from './look';
import { paintMat, shadowOnlyMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, WallSide, type V3 } from './parts';
import { useGeometry } from './pieces';
import { SHELL_COLOR, WallShadow, WindowShadowProxy, WindowUnit, holeOf, useFinish, wallPanels } from './RoomShell';
import { SelectedOutline, WALL_T, WallGuide, WallPick } from './wallMarks';

/**
 * 외벽 바깥에 붙은 베란다: 고른 바닥재 + 바깥벽(원래 창문이 옮겨 온 자리) + 양 옆벽 + 천장.
 * 방과 베란다 사이의 벽과 유리 중문은 RoomShell 이 그린다.
 * 벽 숨김 판정(WallSide)이 장면 좌표를 쓰므로 묶음을 옮기지 않고 자리를 직접 더한다.
 */

const WALL_COLOR = '#f1f1ee';
const MARK = '#6366f1';

const SIDES: Record<Wall, [Wall, Wall]> = { N: ['W', 'E'], S: ['W', 'E'], E: ['N', 'S'], W: ['N', 'S'] };

interface PartProps {
  zone: Room;
  /** 방 중심에서 베란다 중심까지 (m) */
  at: readonly [number, number];
  onSelect: (id: string) => void;
  showGuides: boolean;
  face: MeshStandardMaterial;
}

/**
 * 큰 바깥창으로 사방에서 하늘빛이 드는 밝은 공간. 방의 조명은 베란다까지 닿지 않으므로,
 * 실내뷰에서는 낮의 하늘빛만큼 재질이 스스로 조금 밝아지게 해 유리 너머가 어두운 상자로 보이지 않게 함
 */
const SKY_GLOW = 0.34;
function useSkyLit(material: MeshStandardMaterial, color = WALL_COLOR) {
  const inside = useLook() === 'inside';
  useDaylight(
    ({ sun }) => {
      if (material.emissiveMap !== material.map || !material.userData.trace) {
        material.emissiveMap = material.map;
        // 실사 렌더는 진짜 빛으로 계산하므로 이 발광을 버림
        material.userData.trace = 'fill' satisfies TraceTag;
        material.needsUpdate = true;
      }
      material.emissive.copy(material.color);
      material.emissiveIntensity = inside ? SKY_GLOW * Math.min(1, sun.windowIntensity / 5) : 0;
    },
    [material, inside, color],
  );
  return material;
}

/** 베란다 벽·천장의 흰 도장 */
function useWallPaint() {
  const material = useMemo(() => new MeshStandardMaterial({ color: WALL_COLOR, roughness: 0.92 }), []);
  useEffect(() => () => material.dispose(), [material]);
  return useSkyLit(material);
}

/** 베란다 벽 하나 */
function Side({ wall, zone, at, windows, joint, selectedId, onSelect, showGuides, face }: PartProps & { wall: Wall; windows: WindowOpening[]; /** 방 벽과 만나는 끝 (벽 로컬: 시작·끝). 없으면 양 끝이 바깥 모서리 */ joint: 'start' | 'end' | null; selectedId: string | null }) {
  const t = wallTransform(wall, zone);
  const position: V3 = [t.position[0] + at[0], 0, t.position[2] + at[1]];
  const H = zone.wallHeight;
  const items = windows.map((op) => ({ op, hole: holeOf(op, t.length, t.flip) })).sort((a, b) => a.hole.u0 - b.hole.u0);
  const panels = wallPanels(t.length, H, items.map((i) => i.hole));
  const ext = WALL_T * 100;
  const solid = panels.map((p) => ({
    ...p,
    u0: p.u0 <= 0.01 && joint !== 'start' ? p.u0 - ext : p.u0,
    u1: p.u1 >= t.length - 0.01 && joint !== 'end' ? p.u1 + ext : p.u1,
  }));
  const body = paintMat(SHELL_COLOR, 0.95);
  const marks = useLookStore((s) => s.marks);
  const selected = items.find((i) => i.op.id === selectedId);
  return (
    <>
      <group position={position} rotation={[0, t.rotationY, 0]}>
        {panels.map((p, i) => (
          <mesh key={i} position={[M(p.u0 + p.u1) / 2, M(p.v0 + p.v1) / 2, 0]} material={face} receiveShadow>
            <planeGeometry args={[M(p.u1 - p.u0), M(p.v1 - p.v0)]} />
          </mesh>
        ))}
        <DecorLayer>
          <Merged>
            <WallShadow panels={solid} />
            {items.map(({ op, hole }) => (
              <WindowShadowProxy key={op.id} hole={hole} />
            ))}
          </Merged>
          {selected && showGuides && marks && <SelectedOutline hole={selected.hole} door={false} />}
        </DecorLayer>
        {items.map(({ op, hole }) => (
          <WallPick key={op.id} id={op.id} hole={hole} onSelect={onSelect} />
        ))}
      </group>
      <WallSide position={position} rotationY={t.rotationY}>
        <DecorLayer>
          <Merged>
            {solid.map((p, i) => (
              <RBox
                key={i}
                args={[M(p.u1 - p.u0), M(p.v1 - p.v0), WALL_T - 0.002]}
                radius={0.002}
                position={[M((p.u0 + p.u1) / 2), M((p.v0 + p.v1) / 2), -WALL_T / 2 - 0.001]}
                material={body}
                castShadow={false}
              />
            ))}
            {items.map(({ op, hole }) => (
              <WindowUnit key={op.id} hole={hole} wall={face} trim={false} />
            ))}
          </Merged>
        </DecorLayer>
      </WallSide>
      {showGuides && items.length > 0 && (
        <WallSide position={position} rotationY={t.rotationY} invert>
          <DecorLayer>
            {items.map(({ op, hole }) => (
              <WallGuide key={op.id} kind="window" hole={hole} />
            ))}
          </DecorLayer>
        </WallSide>
      )}
    </>
  );
}

/**
 * 베란다 바닥. 누르면 베란다를 고름.
 * 무늬 좌표를 실제 길이(m)로 매기고 텍스처를 반복(RepeatWrapping)하므로 폭·깊이가 바뀌어도 타일과 데크 살의 크기는 그대로다.
 * 바닥재를 바꾸면 useFinish 가 이전 재질과 텍스처를 GPU 에서 내리고, 그림은 바닥재마다 한 번만 그려 다시 씀
 */
function VerandaGround({ zone, at, onSelect, floor }: PartProps & { floor: VerandaFloorDef }) {
  const material = useSkyLit(useFinish(floor.finish, floor.color).material, floor.color);
  const [w, d] = [M(zone.width), M(zone.depth)];
  const geometry = useGeometry(() => {
    const g = new PlaneGeometry(w, d);
    const { uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / floor.scale, (uv.getY(i) * d) / floor.scale);
    return g;
  }, [w, d, floor.scale]);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > PICK_SLOP_PX) return;
    e.stopPropagation();
    onSelect(VERANDA_ID);
  };
  return <mesh geometry={geometry} material={material} position={[at[0], 0, at[1]]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={onClick} />;
}

/** 고른 베란다·현관의 바닥 둘레 (m) */
export function FloorOutline({ width: w, depth: d, at }: { width: number; depth: number; at: V3 }) {
  const bar = 0.03;
  const bars: [V3, V3][] = [
    [[0, 0.006, -d / 2 + bar / 2], [w, 0.008, bar]],
    [[0, 0.006, d / 2 - bar / 2], [w, 0.008, bar]],
    [[-w / 2 + bar / 2, 0.006, 0], [bar, 0.008, d]],
    [[w / 2 - bar / 2, 0.006, 0], [bar, 0.008, d]],
  ];
  return (
    <group position={at}>
      {bars.map(([position, args], i) => (
        <mesh key={i} position={position} renderOrder={2} raycast={() => null}>
          <boxGeometry args={args} />
          <meshBasicMaterial color={MARK} transparent opacity={0.85} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function Shell({ room, door, selected, selectedId, onSelect, showGuides }: { room: Room; door: NonNullable<ReturnType<typeof beyond>>; selected: boolean; selectedId: string | null; onSelect: (id: string) => void; showGuides: boolean }) {
  const inside = useLook() === 'inside';
  const marks = useLookStore((s) => s.marks);
  const { x, y, room: zone } = verandaZone(room, { wall: door.wall, depth: door.veranda.depth as Veranda['depth'] });
  const at = [M(x + zone.width / 2 - room.width / 2), M(y + zone.depth / 2 - room.depth / 2)] as const;
  const [w, d, h] = [M(zone.width), M(zone.depth), M(zone.wallHeight)];
  const face = useWallPaint();
  const floor = verandaFloor(useLayoutStore((s) => s.veranda?.floorMaterial));
  const part = { zone, at, onSelect, showGuides, face };
  /** 옆벽에서 방과 만나는 끝 (벽 로컬 좌표는 S·W 벽에서 도면과 반대) */
  const jointOf = (side: Wall) => {
    const low = door.wall === 'S' || door.wall === 'E'; // 방이 도면 좌표가 작은 쪽에 있음
    return low !== wallTransform(side, zone).flip ? 'start' : 'end';
  };
  // 천장 가림막과 받침은 방 것과 이어지게 사이 벽까지 덮음
  const gap = M(VERANDA_GAP);
  const cover = 0.4;
  return (
    <group>
      <RBox args={[w + WALL_T * 2 + 0.08, 0.138, d + WALL_T * 2 + 0.08]} radius={0.025} position={[at[0], -0.0735, at[1]]} material={paintMat('#e8e3db', 0.9)} castShadow={false} />
      <VerandaGround {...part} floor={floor} />
      <Side {...part} wall={door.wall} windows={door.veranda.outer} joint={null} selectedId={selectedId} />
      {SIDES[door.wall].map((s) => (
        <Side key={s} {...part} wall={s} windows={[]} joint={jointOf(s)} selectedId={null} />
      ))}
      <DecorLayer>
        <mesh position={[at[0], h, at[1]]} rotation={[Math.PI / 2, 0, 0]} material={shadowOnlyMat()} castShadow>
          <planeGeometry args={[w + cover, d + cover + gap]} />
        </mesh>
        {/* 실내뷰에서만 보이는 천장 */}
        <mesh visible={inside} position={[at[0], h, at[1]]} rotation={[Math.PI / 2, 0, 0]} material={face}>
          <planeGeometry args={[w, d]} />
        </mesh>
        {selected && showGuides && marks && <FloorOutline width={w} depth={d} at={[at[0], 0, at[1]]} />}
      </DecorLayer>
    </group>
  );
}

export function Veranda3D({ openings, selectedId, ...rest }: { room: Room; openings: Opening[]; selected: boolean; selectedId: string | null; onSelect: (id: string) => void; showGuides: boolean }) {
  const door = beyond(openings);
  return door && <Shell {...rest} door={door} selectedId={selectedId} />;
}

