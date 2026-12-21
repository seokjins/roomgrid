import { useMemo } from 'react';
import { FrontSide } from 'three';
import { doorSwing } from '../../lib/geometry';
import type { DoorOpening, Opening, Room, Wall } from '../../types/layout';
import { M, toWorld, wallSpan, wallTransform } from './coords';

const WALL_COLOR = '#f5f3ef';
const WALLS: Wall[] = ['N', 'E', 'S', 'W'];

interface Hole {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** 단면 평면 하나 (로컬 좌표 cm) */
function Panel({ u0, u1, v0, v1, color = WALL_COLOR, z = 0 }: Hole & { color?: string; z?: number }) {
  if (u1 - u0 <= 0.01 || v1 - v0 <= 0.01) return null;
  return (
    <mesh position={[M((u0 + u1) / 2), M((v0 + v1) / 2), z]} receiveShadow>
      <planeGeometry args={[M(u1 - u0), M(v1 - v0)]} />
      <meshStandardMaterial color={color} side={FrontSide} roughness={0.95} />
    </mesh>
  );
}

/**
 * 안쪽을 향한 단면 벽: 카메라 쪽 벽은 뒷면이 컬링되어 자동으로 보이지 않음(돌하우스 컷어웨이).
 * 창문은 구멍으로 뚫어 이후 햇빛 시뮬레이션에서 빛이 들어오도록 함.
 */
function WallMesh({ wall, room, openings }: { wall: Wall; room: Room; openings: Opening[] }) {
  const t = wallTransform(wall, room);
  const H = room.wallHeight;

  const holes: Hole[] = openings
    .filter((o) => o.wall === wall && o.kind === 'window')
    .map((o) => {
      const [u0, u1] = wallSpan(o.offset, o.width, t.length, t.flip);
      const win = o as Extract<Opening, { kind: 'window' }>;
      return { u0, u1, v0: win.sillHeight, v1: win.sillHeight + win.height };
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

  return (
    <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
      {panels.map((p, i) => (
        <Panel key={i} {...p} />
      ))}
      {/* 걸레받이 */}
      <Panel u0={0} u1={t.length} v0={0} v1={8} color="#d6d3d1" z={0.002} />
      {holes.map((h, i) => (
        <group key={`win-${i}`}>
          <mesh position={[M((h.u0 + h.u1) / 2), M((h.v0 + h.v1) / 2), 0]}>
            <planeGeometry args={[M(h.u1 - h.u0), M(h.v1 - h.v0)]} />
            <meshStandardMaterial color="#bae6fd" transparent opacity={0.25} side={FrontSide} />
          </mesh>
          {/* 창틀: 단면 패널이라 벽과 함께 컬링됨 */}
          <Panel u0={h.u0 - 3} u1={h.u1 + 3} v0={h.v0 - 4} v1={h.v0} color="#ffffff" z={0.006} />
          <Panel u0={h.u0 - 3} u1={h.u1 + 3} v0={h.v1} v1={h.v1 + 4} color="#ffffff" z={0.006} />
          <Panel u0={h.u0 - 3} u1={h.u0} v0={h.v0} v1={h.v1} color="#ffffff" z={0.006} />
          <Panel u0={h.u1} u1={h.u1 + 3} v0={h.v0} v1={h.v1} color="#ffffff" z={0.006} />
          <Panel u0={(h.u0 + h.u1) / 2 - 1.5} u1={(h.u0 + h.u1) / 2 + 1.5} v0={h.v0} v1={h.v1} color="#ffffff" z={0.006} />
        </group>
      ))}
      {doors.map((d) => {
        const [u0, u1] = wallSpan(d.offset, d.width, t.length, t.flip);
        const hingeAtLow = (d.hinge === 'start') !== t.flip;
        const knobU = hingeAtLow ? u1 - 8 : u0 + 8;
        return (
          <group key={d.id}>
            <Panel u0={u0} u1={u1} v0={0} v1={d.height} color="#b08968" z={0.004} />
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

export function RoomShell({ room, openings, doorBlocked }: { room: Room; openings: Opening[]; doorBlocked: boolean }) {
  const W = M(room.width);
  const D = M(room.depth);

  return (
    <group>
      {/* 바닥 슬래브 + 마루 */}
      <mesh position={[0, -0.06, 0]} receiveShadow>
        <boxGeometry args={[W + 0.2, 0.1, D + 0.2]} />
        <meshStandardMaterial color="#cbd5e1" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#e6d3b3" roughness={0.85} />
      </mesh>
      {WALLS.map((w) => (
        <WallMesh key={w} wall={w} room={room} openings={openings} />
      ))}
      {openings
        .filter((o): o is DoorOpening => o.kind === 'door')
        .map((d) => (
          <DoorSwingFloor key={d.id} door={d} room={room} blocked={doorBlocked} />
        ))}
    </group>
  );
}
