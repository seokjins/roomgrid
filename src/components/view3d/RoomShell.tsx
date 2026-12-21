import { useEffect, useMemo } from 'react';
import { DoubleSide, FrontSide } from 'three';
import { getFloor, getWall } from '../../data/interiorCatalog';
import { doorSwing } from '../../lib/geometry';
import { accentWallTexture, createTexture, edgeFadeTexture, floorTexture, useTiledTexture, type TextureSpec } from '../../lib/textures';
import type { DoorOpening, InteriorSettings, Opening, Room, Wall, WindowOpening } from '../../types/layout';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { chromeMat, glassMat, paintMat, plasticMat, shadowOnlyMat, woodMat } from './materials';
import { DecorLayer, RBox, WallSide, type V3 } from './parts';

const WALLS: Wall[] = ['N', 'E', 'S', 'W'];
/** 포인트월이 적용되는 벽 (기본 투시 시점에서 정면으로 보이는 북쪽 벽) */
const ACCENT_WALL: Wall = 'N';
/** 벽 두께 (m): 잘린 단면이 보여 건축 모형 같은 느낌 */
const T = 0.12;
const TRIM = '#f6f4ef';

interface Hole {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

interface PanelProps extends Hole {
  color: string;
  texture?: TextureSpec | null;
  roughness?: number;
}

/**
 * 안쪽을 향한 단면 벽 판 (로컬 좌표 cm).
 * 그림자 계산은 뒷면으로 하므로 바깥에서 비치는 햇빛을 막아 창으로만 빛이 들어온다.
 */
function Panel({ u0, u1, v0, v1, color, texture = null, roughness = 0.95 }: PanelProps) {
  const w = M(u1 - u0);
  const h = M(v1 - v0);
  const map = useTiledTexture(texture, w, h);
  if (u1 - u0 <= 0.01 || v1 - v0 <= 0.01) return null;
  return (
    <mesh position={[M((u0 + u1) / 2), M((v0 + v1) / 2), 0]} receiveShadow castShadow>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial
        key={map ? 'map' : 'plain'}
        color={map ? '#ffffff' : color}
        map={map}
        bumpMap={map}
        bumpScale={map ? 2 : 0}
        side={FrontSide}
        roughness={roughness}
      />
    </mesh>
  );
}

/** 창 개구부를 뺀 벽 조각들 (cm) */
function wallPanels(length: number, height: number, holes: Hole[]): Hole[] {
  const panels: Hole[] = [];
  let cursor = 0;
  for (const h of holes) {
    panels.push({ u0: cursor, u1: h.u0, v0: 0, v1: height });
    panels.push({ u0: h.u0, u1: h.u1, v0: 0, v1: h.v0 });
    panels.push({ u0: h.u0, u1: h.u1, v0: h.v1, v1: height });
    cursor = h.u1;
  }
  panels.push({ u0: cursor, u1: length, v0: 0, v1: height });
  return panels.filter((p) => p.u1 - p.u0 > 0.01 && p.v1 - p.v0 > 0.01);
}

interface Member {
  pos: V3;
  size: V3;
}

/** 이중 창틀(외부 프레임 + 안·밖 두 쌍의 미닫이 창짝) 부재 목록 (m, 벽 로컬) */
function windowMembers(h: Hole) {
  const a0 = M(h.u0);
  const a1 = M(h.u1);
  const b0 = M(h.v0);
  const b1 = M(h.v1);
  const ww = a1 - a0;
  const wh = b1 - b0;
  const cx = (a0 + a1) / 2;
  const cy = (b0 + b1) / 2;
  const fd = T - 0.03;
  const fz = -T / 2 - 0.01;
  const frame: Member[] = [
    { pos: [cx, b1 - 0.025, fz], size: [ww, 0.05, fd] },
    { pos: [cx, b0 + 0.025, fz], size: [ww, 0.05, fd] },
    { pos: [a0 + 0.025, cy, fz], size: [0.05, wh - 0.1, fd] },
    { pos: [a1 - 0.025, cy, fz], size: [0.05, wh - 0.1, fd] },
  ];
  const iw = ww - 0.1;
  const ih = wh - 0.1;
  const p = 0.045;
  const sw = iw / 2 + 0.02;
  const sashes: Member[] = [];
  const glass: Member[] = [];
  for (const zs of [-0.04, -0.092]) {
    for (const [side, dz] of [
      [-1, -0.012],
      [1, 0.012],
    ] as const) {
      const sx = side < 0 ? a0 + 0.05 + sw / 2 : a1 - 0.05 - sw / 2;
      const sz = zs + dz;
      sashes.push(
        { pos: [sx, b1 - 0.05 - p / 2, sz], size: [sw, p, 0.022] },
        { pos: [sx, b0 + 0.05 + p / 2, sz], size: [sw, p, 0.022] },
        { pos: [sx - sw / 2 + p / 2, cy, sz], size: [p, ih - p * 2, 0.022] },
        { pos: [sx + sw / 2 - p / 2, cy, sz], size: [p, ih - p * 2, 0.022] },
      );
      glass.push({ pos: [sx, cy, sz], size: [sw - p * 2, ih - p * 2, 0.004] });
    }
  }
  return { frame, sashes, glass, a0, a1, b0, b1, ww, wh, cx, cy };
}

/** 창: 외부 프레임·이중 미닫이 창짝·반투명 유리·창틀 홈·창틀 선반·몰딩 */
function WindowUnit({ hole }: { hole: Hole }) {
  const m = useMemo(() => windowMembers(hole), [hole]);
  const pvc = paintMat('#f7f7f5', 0.35);
  const { a0, a1, b0, b1, ww, wh, cx, cy } = m;
  return (
    <>
      {[...m.frame, ...m.sashes].map((s, i) => (
        <RBox key={i} args={s.size} radius={0.004} position={s.pos} material={pvc} castShadow={false} />
      ))}
      {m.glass.map((g, i) => (
        <mesh key={`g${i}`} position={g.pos} material={glassMat()} renderOrder={1}>
          <planeGeometry args={[g.size[0], g.size[1]]} />
        </mesh>
      ))}
      {/* 창틀 홈 (레일) */}
      {[-0.066, -0.014].map((z) => (
        <mesh key={z} position={[cx, b0 + 0.0505, z]} material={plasticMat('#4b5563', 0.6)}>
          <boxGeometry args={[ww - 0.1, 0.002, 0.006]} />
        </mesh>
      ))}
      {/* 창틀 선반 + 아래 앞판 */}
      <RBox args={[ww + 0.16, 0.03, 0.135]} radius={0.008} position={[cx, b0 - 0.015, 0.0325]} material={woodMat('#d8b98f')} />
      <RBox args={[ww + 0.08, 0.06, 0.018]} radius={0.004} position={[cx, b0 - 0.06, 0.009]} material={paintMat(TRIM, 0.4)} />
      {/* 실내 창 몰딩 */}
      <RBox args={[ww + 0.15, 0.065, 0.022]} radius={0.005} position={[cx, b1 + 0.0325, 0.011]} material={paintMat(TRIM, 0.4)} />
      {[a0 - 0.0325, a1 + 0.0325].map((x) => (
        <RBox key={x} args={[0.065, wh, 0.022]} radius={0.005} position={[x, cy, 0.011]} material={paintMat(TRIM, 0.4)} />
      ))}
    </>
  );
}

/** 창틀의 햇빛 그림자 전용 복제본: 창이 있는 벽이 잘려 숨겨져도 바닥에 창살 그림자가 생긴다 */
function WindowShadowProxy({ hole }: { hole: Hole }) {
  const m = useMemo(() => windowMembers(hole), [hole]);
  return (
    <>
      {[...m.frame, ...m.sashes].map((s, i) => (
        <mesh key={i} position={s.pos} material={shadowOnlyMat()} castShadow>
          <boxGeometry args={s.size} />
        </mesh>
      ))}
    </>
  );
}

/** 문: 문틀(아키트레이브) + 원목 문짝(입체 패널) + 실린더 손잡이 + 경첩 */
function DoorUnit({ door, flip, length }: { door: DoorOpening; flip: boolean; length: number }) {
  const [u0, u1] = wallSpan(door.offset, door.width, length, flip);
  const a0 = M(u0);
  const a1 = M(u1);
  const dh = M(door.height);
  const ww = a1 - a0;
  const cx = (a0 + a1) / 2;
  const hingeAtLow = (door.hinge === 'start') !== flip;
  const knobX = hingeAtLow ? a1 - 0.07 : a0 + 0.07;
  const hingeX = hingeAtLow ? a0 + 0.004 : a1 - 0.004;
  const casing = paintMat(TRIM, 0.4);
  const face = 0.038;

  return (
    <>
      {[a0 - 0.035, a1 + 0.035].map((x) => (
        <RBox key={x} args={[0.07, dh + 0.07, 0.045]} radius={0.006} position={[x, (dh + 0.07) / 2, 0.0225]} material={casing} />
      ))}
      <RBox args={[ww + 0.14, 0.07, 0.045]} radius={0.006} position={[cx, dh + 0.035, 0.0225]} material={casing} />
      <RBox args={[ww - 0.008, dh - 0.006, 0.035]} radius={0.004} position={[cx, (dh - 0.006) / 2 + 0.003, 0.0205]} material={woodMat('#c49a6c', true)} />
      {[
        [dh * 0.68, dh * 0.42],
        [dh * 0.24, dh * 0.32],
      ].map(([y, ph]) => (
        <RBox key={y} args={[ww - 0.18, ph, 0.006]} radius={0.003} position={[cx, y, face + 0.0015]} material={woodMat('#d1a978', true)} />
      ))}
      {/* 실린더 손잡이 (로즈 + 원통 노브) */}
      <mesh position={[knobX, 1.0, face + 0.005]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat()} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 0.01, 28]} />
      </mesh>
      <mesh position={[knobX, 1.0, face + 0.035]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat()} castShadow>
        <cylinderGeometry args={[0.024, 0.02, 0.05, 28]} />
      </mesh>
      <mesh position={[knobX, 0.93, face + 0.002]} rotation={[Math.PI / 2, 0, 0]} material={plasticMat('#27272a', 0.5)}>
        <cylinderGeometry args={[0.007, 0.007, 0.004, 12]} />
      </mesh>
      {[0.25, dh - 0.25].map((y) => (
        <mesh key={y} position={[hingeX, y, face]} material={chromeMat()}>
          <cylinderGeometry args={[0.008, 0.008, 0.09, 12]} />
        </mesh>
      ))}
    </>
  );
}

/** 문 구간을 피해서 놓는 걸레받이 (높이 8cm) */
function Baseboards({ length, doorSpans }: { length: number; doorSpans: [number, number][] }) {
  const segs: [number, number][] = [];
  let cursor = 0;
  for (const [s, e] of [...doorSpans].sort((p, q) => p[0] - q[0])) {
    if (s > cursor) segs.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < length) segs.push([cursor, length]);
  const mat = paintMat(TRIM, 0.45);
  return (
    <>
      {segs
        .filter(([s, e]) => e - s > 1)
        .map(([s, e]) => (
          <RBox key={s} args={[M(e - s), 0.08, 0.014]} radius={0.003} position={[M((s + e) / 2), 0.04, 0.007]} material={mat} castShadow={false} />
        ))}
    </>
  );
}

function WallMesh({ wall, room, openings, color, baseColor, texture }: { wall: Wall; room: Room; openings: Opening[]; color: string; baseColor: string; texture: TextureSpec | null }) {
  const t = wallTransform(wall, room);
  const H = room.wallHeight;

  const holes: Hole[] = openings
    .filter((o): o is WindowOpening => o.wall === wall && o.kind === 'window')
    .map((o) => {
      const [u0, u1] = wallSpan(o.offset, o.width, t.length, t.flip);
      return { u0, u1, v0: o.sillHeight, v1: o.sillHeight + o.height };
    })
    .sort((a, b) => a.u0 - b.u0);
  const panels = wallPanels(t.length, H, holes);
  const doors = openings.filter((o): o is DoorOpening => o.wall === wall && o.kind === 'door');
  const doorSpans = doors.map((d) => {
    const [u0, u1] = wallSpan(d.offset, d.width, t.length, t.flip);
    return [u0 - 7, u1 + 7] as [number, number];
  });
  // 벽 두께 덩어리: 끝 조각은 모서리를 덮도록 두께만큼 연장
  const ext = T * 100;
  const solid = panels.map((p) => ({ ...p, u0: p.u0 <= 0.01 ? p.u0 - ext : p.u0, u1: p.u1 >= t.length - 0.01 ? p.u1 + ext : p.u1 }));
  const wallBody = paintMat(baseColor, 0.95);

  return (
    <>
      <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
        {panels.map((p, i) => (
          <Panel key={i} {...p} color={color} texture={texture} roughness={texture ? 0.7 : 0.95} />
        ))}
        <DecorLayer>
          {/* 창 그림자 전용 복제 (항상 보임, 화면에는 안 그려짐) */}
          {holes.map((h, i) => (
            <WindowShadowProxy key={i} hole={h} />
          ))}
          <EdgeShade length={M(t.length)} />
        </DecorLayer>
      </group>

      <WallSide position={t.position} rotationY={t.rotationY}>
        <DecorLayer>
          {solid.map((p, i) => (
            <RBox
              key={i}
              args={[M(p.u1 - p.u0), M(p.v1 - p.v0), T - 0.002]}
              radius={0.002}
              position={[M((p.u0 + p.u1) / 2), M((p.v0 + p.v1) / 2), -T / 2 - 0.001]}
              material={wallBody}
              castShadow={false}
            />
          ))}
          <Baseboards length={t.length} doorSpans={doorSpans} />
          {holes.map((h, i) => (
            <WindowUnit key={i} hole={h} />
          ))}
          {doors.map((d) => (
            <DoorUnit key={d.id} door={d} flip={t.flip} length={t.length} />
          ))}
        </DecorLayer>
      </WallSide>
    </>
  );
}

/** 벽과 바닥이 만나는 모서리의 은은한 그늘 (앰비언트 오클루전 근사) */
function EdgeShade({ length }: { length: number }) {
  const alphaMap = useMemo(() => createTexture(edgeFadeTexture(), 1, 1, 0, false), []);
  useEffect(() => () => alphaMap.dispose(), [alphaMap]);
  return (
    <mesh position={[length / 2, 0.002, 0.11]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <planeGeometry args={[length, 0.22]} />
      <meshBasicMaterial color="#1c1b22" alphaMap={alphaMap} transparent opacity={0.32} depthWrite={false} />
    </mesh>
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
    <DecorLayer>
      <mesh position={[x, 0.004, z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <circleGeometry args={[M(swing.radius), 40, start, Math.abs(diff)]} />
        <meshBasicMaterial color={blocked ? '#ef4444' : '#f59e0b'} transparent opacity={blocked ? 0.32 : 0.16} depthWrite={false} toneMapped={false} />
      </mesh>
    </DecorLayer>
  );
}

/** 바닥 마감: 원목 무광(0.65) / 포세린 반광(0.35, metal 0.1) / 카펫(0.85) */
function Floor({ room, floorId }: { room: Room; floorId: string }) {
  const preset = getFloor(floorId);
  const W = M(room.width);
  const D = M(room.depth);
  const map = useTiledTexture(floorTexture(preset), W, D);
  const roughness = preset.pattern === 'planks' ? 0.65 : preset.pattern === 'tile' ? 0.35 : 0.85;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[W, D]} />
      <meshStandardMaterial
        key={preset.id}
        map={map}
        bumpMap={map}
        bumpScale={preset.pattern === 'carpet' ? 1.2 : 0.8}
        roughness={roughness}
        metalness={preset.pattern === 'tile' ? 0.1 : 0}
      />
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
      {/* 모형 받침 슬래브 */}
      <RBox args={[W + T * 2 + 0.08, 0.14, D + T * 2 + 0.08]} radius={0.025} position={[0, -0.072, 0]} material={paintMat('#e8e3db', 0.9)} castShadow={false} />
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
            baseColor={wall.base}
            texture={isAccent ? accentTexture : null}
          />
        );
      })}

      {/* 천장: 화면에는 그리지 않고(colorWrite=false) 그림자만 드리워 햇빛이 창으로만 들어오게 함 */}
      <DecorLayer>
        <mesh position={[0, H, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <planeGeometry args={[W + 0.4, D + 0.4]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} side={DoubleSide} />
        </mesh>
      </DecorLayer>

      {openings
        .filter((o): o is DoorOpening => o.kind === 'door')
        .map((d) => (
          <DoorSwingFloor key={d.id} door={d} room={room} blocked={doorBlocked} />
        ))}
    </group>
  );
}
