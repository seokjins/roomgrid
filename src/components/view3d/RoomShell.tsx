import { useMemo } from 'react';
import { DoubleSide, FrontSide } from 'three';
import { getFloor, getWall } from '../../data/interiorCatalog';
import { doorSwing } from '../../lib/geometry';
import { accentWallTexture, floorTexture, useTiledTexture, type TextureSpec } from '../../lib/textures';
import type { DoorOpening, InteriorSettings, Opening, Room, Wall } from '../../types/layout';
import { M, toWorld, wallSpan, wallTransform } from './coords';

const WALLS: Wall[] = ['N', 'E', 'S', 'W'];
/** 포인트월이 적용되는 벽 (기본 투시 시점에서 정면으로 보이는 북쪽 벽) */
const ACCENT_WALL: Wall = 'N';

interface Hole {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

interface PanelProps extends Hole {
  color: string;
  z?: number;
  texture?: TextureSpec | null;
  roughness?: number;
  castShadow?: boolean;
}

/**
 * 안쪽을 향한 단면 판 (로컬 좌표 cm).
 * 그림자 계산은 뒷면으로 하므로 바깥에서 비치는 햇빛을 막아 창으로만 빛이 들어온다.
 */
function Panel({ u0, u1, v0, v1, color, z = 0, texture = null, roughness = 0.95, castShadow = true }: PanelProps) {
  const w = M(u1 - u0);
  const h = M(v1 - v0);
  const map = useTiledTexture(texture, w, h);
  if (u1 - u0 <= 0.01 || v1 - v0 <= 0.01) return null;
  return (
    <mesh position={[M((u0 + u1) / 2), M((v0 + v1) / 2), z]} receiveShadow castShadow={castShadow}>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial key={map ? 'map' : 'plain'} color={map ? '#ffffff' : color} map={map} side={FrontSide} roughness={roughness} />
    </mesh>
  );
}

function WallMesh({
  wall,
  room,
  openings,
  color,
  texture,
}: {
  wall: Wall;
  room: Room;
  openings: Opening[];
  color: string;
  texture: TextureSpec | null;
}) {
  const t = wallTransform(wall, room);
  const H = room.wallHeight;

  const holes: Hole[] = openings
    .filter((o): o is Extract<Opening, { kind: 'window' }> => o.wall === wall && o.kind === 'window')
    .map((o) => {
      const [u0, u1] = wallSpan(o.offset, o.width, t.length, t.flip);
      return { u0, u1, v0: o.sillHeight, v1: o.sillHeight + o.height };
    })
    .sort((a, b) => a.u0 - b.u0);

  const panels: Hole[] = [];
  let cursor = 0;
  for (const h of holes) {
    panels.push({ u0: cursor, u1: h.u0, v0: 0, v1: H });
    panels.push({ u0: h.u0, u1: h.u1, v0: 0, v1: h.v0 });
    panels.push({ u0: h.u0, u1: h.u1, v0: h.v1, v1: H });
    cursor = h.u1;
  }
  panels.push({ u0: cursor, u1: t.length, v0: 0, v1: H });

  const doors = openings.filter((o): o is DoorOpening => o.wall === wall && o.kind === 'door');
  const frame = { color: '#ffffff', z: 0.006, castShadow: false };

  return (
    <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
      {panels.map((p, i) => (
        <Panel key={i} {...p} color={color} texture={texture} roughness={texture ? 0.7 : 0.95} />
      ))}
      {/* 걸레받이 */}
      <Panel u0={0} u1={t.length} v0={0} v1={8} color="#d6d3d1" z={0.002} castShadow={false} />
      {holes.map((h, i) => (
        <group key={`win-${i}`}>
          <mesh position={[M((h.u0 + h.u1) / 2), M((h.v0 + h.v1) / 2), 0]}>
            <planeGeometry args={[M(h.u1 - h.u0), M(h.v1 - h.v0)]} />
            <meshStandardMaterial color="#bae6fd" transparent opacity={0.22} side={FrontSide} depthWrite={false} />
          </mesh>
          {/* 창틀: 단면 패널이라 벽과 함께 컬링됨 */}
          <Panel u0={h.u0 - 3} u1={h.u1 + 3} v0={h.v0 - 4} v1={h.v0} {...frame} />
          <Panel u0={h.u0 - 3} u1={h.u1 + 3} v0={h.v1} v1={h.v1 + 4} {...frame} />
          <Panel u0={h.u0 - 3} u1={h.u0} v0={h.v0} v1={h.v1} {...frame} />
          <Panel u0={h.u1} u1={h.u1 + 3} v0={h.v0} v1={h.v1} {...frame} />
          <Panel u0={(h.u0 + h.u1) / 2 - 1.5} u1={(h.u0 + h.u1) / 2 + 1.5} v0={h.v0} v1={h.v1} {...frame} />
        </group>
      ))}
      {doors.map((d) => {
        const [u0, u1] = wallSpan(d.offset, d.width, t.length, t.flip);
        const hingeAtLow = (d.hinge === 'start') !== t.flip;
        const knobU = hingeAtLow ? u1 - 8 : u0 + 8;
        return (
          <group key={d.id}>
            <Panel u0={u0} u1={u1} v0={0} v1={d.height} color="#b08968" z={0.008} castShadow={false} />
            <mesh position={[M(knobU), 1.0, 0.04]}>
              <sphereGeometry args={[0.03, 16, 16]} />
              <meshStandardMaterial color="#d4d4d8" metalness={0.6} roughness={0.3} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** 바닥 위 문 스윙 부채꼴 */
function DoorSwingFloor({ door, room, blocked }: { door: DoorOpening; room: Room; blocked: boolean }) {
  const swing = useMemo(() => doorSwing(door, room), [door, room]);
  // 바닥 원판은 rotation-x=-π/2 → 로컬 각도 θ: 월드 +x에서 -z 방향으로 증가 (2D에서는 -y 방향)
  const ang = (p: { x: number; y: number }) => Math.atan2(-(p.y - swing.hinge.y), p.x - swing.hinge.x);
  const a1 = ang(swing.openTip);
  const a2 = ang(swing.closedTip);
  let diff = a2 - a1;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const start = diff >= 0 ? a1 : a2;
  const [x, z] = toWorld(swing.hinge.x, swing.hinge.y, room);

  return (
    <mesh position={[x, 0.003, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[M(swing.radius), 32, start, Math.abs(diff)]} />
      <meshBasicMaterial color={blocked ? '#ef4444' : '#f59e0b'} transparent opacity={blocked ? 0.35 : 0.2} depthWrite={false} />
    </mesh>
  );
}

function Floor({ room, floorId }: { room: Room; floorId: string }) {
  const preset = getFloor(floorId);
  const W = M(room.width);
  const D = M(room.depth);
  const map = useTiledTexture(floorTexture(preset), W, D);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[W, D]} />
      <meshStandardMaterial key={preset.id} map={map} roughness={preset.roughness} />
    </mesh>
  );
}

interface Props {
  room: Room;
  openings: Opening[];
  doorBlocked: boolean;
  interior: InteriorSettings;
}

export function RoomShell({ room, openings, doorBlocked, interior }: Props) {
  const W = M(room.width);
  const D = M(room.depth);
  const H = M(room.wallHeight);
  const wall = getWall(interior.wallId);
  const accentTexture = accentWallTexture(wall);

  return (
    <group>
      {/* 바닥 슬래브 + 마감재 */}
      <mesh position={[0, -0.06, 0]} receiveShadow>
        <boxGeometry args={[W + 0.2, 0.1, D + 0.2]} />
        <meshStandardMaterial color="#cbd5e1" />
      </mesh>
      <Floor room={room} floorId={interior.floorId} />

      {WALLS.map((w) => {
        const isAccent = w === ACCENT_WALL && !!wall.accent;
        return (
          <WallMesh
            key={w}
            wall={w}
            room={room}
            openings={openings}
            color={isAccent ? wall.accent!.color : wall.base}
            texture={isAccent ? accentTexture : null}
          />
        );
      })}

      {/* 천장: 화면에는 그리지 않고(colorWrite=false) 그림자만 드리워 햇빛이 창으로만 들어오게 함 */}
      <mesh position={[0, H, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <planeGeometry args={[W + 0.4, D + 0.4]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} side={DoubleSide} />
      </mesh>

      {openings
        .filter((o): o is DoorOpening => o.kind === 'door')
        .map((d) => (
          <DoorSwingFloor key={d.id} door={d} room={room} blocked={doorBlocked} />
        ))}
    </group>
  );
}
