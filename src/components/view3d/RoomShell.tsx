import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { DoubleSide, FrontSide, type Mesh } from 'three';
import { getFloor, getWall } from '../../data/interiorCatalog';
import { doorSwing, hingeAtStart } from '../../lib/geometry';
import { FLOOR_WINDOW_SILL } from '../../lib/openings';
import { rememberTap, repeatTapTarget } from '../../lib/touchTap';
import { useLayoutStore } from '../../store/layoutStore';
import { accentWallTexture, createTexture, edgeFadeTexture, floorTexture, useTiledTexture, type TextureSpec } from '../../lib/textures';
import type { DoorOpening, InteriorSettings, Opening, Room, Wall } from '../../types/layout';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { chromeMat, glassMat, paintMat, plasticMat, shadowOnlyMat, woodMat } from './materials';
import { DecorLayer, PICK_LAYER, RBox, WallSide, type V3 } from './parts';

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
  // 문·창 구멍으로 나뉜 조각끼리 벽지 무늬가 이어지도록 벽 시작점 기준으로 텍스처를 밀어 줌
  const map = useTiledTexture(texture, w, h, M(u0), M(v0));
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

/** 개구부(창·문) → 벽 로컬 구멍 (cm). 문은 바닥(0)부터 뚫림 */
function holeOf(o: Opening, length: number, flip: boolean): Hole {
  const [u0, u1] = wallSpan(o.offset, o.width, length, flip);
  return o.kind === 'window' ? { u0, u1, v0: o.sillHeight, v1: o.sillHeight + o.height } : { u0, u1, v0: 0, v1: o.height };
}

/** 문·창 개구부를 뺀 벽 조각들 (cm). 구멍은 서로 겹치지 않고 u0 순으로 정렬되어 있어야 함 */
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

/**
 * 이중 창틀(외부 프레임 + 안·밖 두 겹의 미닫이 창짝) 부재 목록 (m, 벽 로컬).
 * 크기를 늘려도 늘어나 보이지 않게 실제 치수로 다시 계산:
 * 폭에 따라 창짝 수(2/3/4짝), 키가 큰 창(1.5m 초과)은 가로 살 추가.
 */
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
  const n = ww < 1.5 ? 2 : ww < 2.4 ? 3 : 4;
  const sw = iw / n + 0.02;
  const first = a0 + 0.05 + sw / 2;
  const last = a1 - 0.05 - sw / 2;
  const xs = Array.from({ length: n }, (_, i) => first + ((last - first) * i) / (n - 1));
  // 통창처럼 키가 큰 창은 바닥에서 약 1m 높이에 가로 살 (난간 높이)
  const railY = wh > 1.5 ? b0 + Math.min(0.95, wh * 0.45) : null;
  const sashes: Member[] = [];
  const glass: Member[] = [];
  for (const zs of [-0.04, -0.092]) {
    xs.forEach((sx, i) => {
      // 이웃한 창짝은 서로 다른 레일(앞·뒤)에
      const sz = zs + (i % 2 === 0 ? -0.012 : 0.012);
      sashes.push(
        { pos: [sx, b1 - 0.05 - p / 2, sz], size: [sw, p, 0.022] },
        { pos: [sx, b0 + 0.05 + p / 2, sz], size: [sw, p, 0.022] },
        { pos: [sx - sw / 2 + p / 2, cy, sz], size: [p, ih - p * 2, 0.022] },
        { pos: [sx + sw / 2 - p / 2, cy, sz], size: [p, ih - p * 2, 0.022] },
      );
      if (railY !== null) sashes.push({ pos: [sx, railY, sz], size: [sw - p * 2, 0.035, 0.018] });
      glass.push({ pos: [sx, cy, sz], size: [sw - p * 2, ih - p * 2, 0.004] });
    });
  }
  // 크리센트 잠금장치: 안쪽 창의 창짝이 만나는 자리
  const locks: V3[] = xs.slice(1).map((x, i) => [(xs[i] + x) / 2, Math.min(cy, b0 + 1.2), -0.04 + 0.012 + 0.017]);
  return { frame, sashes, glass, locks, a0, a1, b0, b1, ww, wh, cx, cy };
}

/** 창: 외부 프레임·이중 미닫이 창짝·반투명 유리·창틀 홈·잠금장치·창틀 선반·몰딩 */
function WindowUnit({ hole }: { hole: Hole }) {
  const m = useMemo(() => windowMembers(hole), [hole]);
  const pvc = paintMat('#f7f7f5', 0.35);
  const { a0, a1, b0, b1, ww, cx } = m;
  // 통창(창대 10cm 이하): 선반·앞판 없이 옆 몰딩이 바닥까지
  const floorLevel = hole.v0 <= FLOOR_WINDOW_SILL;
  const hasSill = hole.v0 >= 30;
  const sideB = floorLevel ? 0 : b0;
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
      {m.locks.map((p, i) => (
        <RBox key={`l${i}`} args={[0.026, 0.05, 0.012]} radius={0.003} position={p} material={chromeMat()} castShadow={false} />
      ))}
      {/* 창틀 선반 + 아래 앞판 (창대가 충분히 높을 때만) */}
      {hasSill && (
        <>
          <RBox args={[ww + 0.16, 0.03, 0.135]} radius={0.008} position={[cx, b0 - 0.015, 0.0325]} material={woodMat('#d8b98f')} />
          <RBox args={[ww + 0.08, 0.06, 0.018]} radius={0.004} position={[cx, b0 - 0.06, 0.009]} material={paintMat(TRIM, 0.4)} />
        </>
      )}
      {/* 실내 창 몰딩 */}
      <RBox args={[ww + 0.15, 0.065, 0.022]} radius={0.005} position={[cx, b1 + 0.0325, 0.011]} material={paintMat(TRIM, 0.4)} />
      {[a0 - 0.0325, a1 + 0.0325].map((x) => (
        <RBox key={x} args={[0.065, b1 - sideB, 0.022]} radius={0.005} position={[x, (b1 + sideB) / 2, 0.011]} material={paintMat(TRIM, 0.4)} />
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

/** 문틀 라이닝 두께 · 문짝 두께 · 문턱 높이 (m) */
const JAMB = 0.02;
const LEAF_T = 0.036;
const THRESHOLD_H = 0.012;

/** 문 부재 치수 (m, 벽 로컬). 폭·높이·경첩·열림 방향에서 매번 다시 계산 (늘려서 쓰지 않음) */
function doorParts(door: DoorOpening, flip: boolean, length: number) {
  const [u0, u1] = wallSpan(door.offset, door.width, length, flip);
  const a0 = M(u0);
  const a1 = M(u1);
  const dh = M(door.height);
  const ww = a1 - a0;
  const cx = (a0 + a1) / 2;
  const inward = door.swing !== 'outward';
  // 경첩이 벽 로컬 u 가 작은 쪽에 있는지 (S·W 벽은 로컬 축이 도면과 반대)
  const hingeLow = hingeAtStart(door) !== flip;
  const leafW = ww - JAMB * 2 - 0.006;
  const leafB = THRESHOLD_H + 0.003;
  const leafH = dh - JAMB - 0.003 - leafB;
  const leafY = leafB + leafH / 2;
  // 문짝은 문틀 안, 열리는 쪽 면에 붙음: 안여닫이 = 실내 쪽 / 밖여닫이 = 바깥 쪽(실내에서 보면 깊이 들어가 보임)
  const leafZ = inward ? -0.006 - LEAF_T / 2 : -T + 0.006 + LEAF_T / 2;
  const face = leafZ + LEAF_T / 2;
  return { a0, a1, dh, ww, cx, inward, hingeLow, leafW, leafB, leafH, leafY, leafZ, face };
}

/** 문: 벽 두께를 덮는 문틀 + 문턱 + 실내 케이싱 + 원목 문짝(입체 패널) + 손잡이 + 경첩 */
function DoorUnit({ door, flip, length }: { door: DoorOpening; flip: boolean; length: number }) {
  const { a0, a1, dh, ww, cx, inward, hingeLow, leafW, leafB, leafH, leafY, leafZ, face } = doorParts(door, flip, length);
  const casing = paintMat(TRIM, 0.4);
  const lining = paintMat('#efebe4', 0.45);
  const knobX = hingeLow ? cx + leafW / 2 - 0.065 : cx - leafW / 2 + 0.065;
  const knobY = Math.min(1.0, leafB + leafH * 0.48);
  const hingeX = hingeLow ? cx - leafW / 2 - 0.002 : cx + leafW / 2 + 0.002;
  const panelW = Math.max(0.1, leafW - 0.16);

  return (
    <>
      {/* 문틀 라이닝 (좌·우·상부) + 문턱 */}
      {[a0 + JAMB / 2, a1 - JAMB / 2].map((x) => (
        <RBox key={x} args={[JAMB, dh, T + 0.004]} radius={0.002} position={[x, dh / 2, -T / 2]} material={lining} castShadow={false} />
      ))}
      <RBox args={[ww, JAMB, T + 0.004]} radius={0.002} position={[cx, dh - JAMB / 2, -T / 2]} material={lining} castShadow={false} />
      <RBox args={[ww, THRESHOLD_H, T + 0.004]} radius={0.002} position={[cx, THRESHOLD_H / 2, -T / 2]} material={woodMat('#b08a5f')} castShadow={false} />
      {/* 실내 쪽 케이싱 (문틀 위로 1cm 겹침) */}
      {[a0 - 0.025, a1 + 0.025].map((x) => (
        <RBox key={x} args={[0.07, dh + 0.06, 0.045]} radius={0.006} position={[x, (dh + 0.06) / 2, 0.0225]} material={casing} />
      ))}
      <RBox args={[ww + 0.12, 0.07, 0.045]} radius={0.006} position={[cx, dh + 0.025, 0.0225]} material={casing} />
      {/* 문짝 + 입체 패널 2개 */}
      <RBox args={[leafW, leafH, LEAF_T]} radius={0.004} position={[cx, leafY, leafZ]} material={woodMat('#c49a6c', true)} />
      {[
        [0.68, 0.42],
        [0.24, 0.3],
      ].map(([k, ph]) => (
        <RBox
          key={k}
          args={[panelW, leafH * ph, 0.006]}
          radius={0.003}
          position={[cx, leafB + leafH * k, face + 0.0015]}
          material={woodMat('#d1a978', true)}
        />
      ))}
      {/* 실린더 손잡이 (경첩 반대쪽) */}
      <mesh position={[knobX, knobY, face + 0.005]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat()} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 0.01, 28]} />
      </mesh>
      <mesh position={[knobX, knobY, face + 0.035]} rotation={[Math.PI / 2, 0, 0]} material={chromeMat()} castShadow>
        <cylinderGeometry args={[0.024, 0.02, 0.05, 28]} />
      </mesh>
      <mesh position={[knobX, knobY - 0.07, face + 0.002]} rotation={[Math.PI / 2, 0, 0]} material={plasticMat('#27272a', 0.5)}>
        <cylinderGeometry args={[0.007, 0.007, 0.004, 12]} />
      </mesh>
      {/* 경첩: 안여닫이일 때만 실내 쪽에서 보임 */}
      {inward &&
        [leafB + 0.22, leafB + leafH - 0.22].map((y) => (
          <mesh key={y} position={[hingeX, y, face]} material={chromeMat()}>
            <cylinderGeometry args={[0.008, 0.008, 0.09, 12]} />
          </mesh>
        ))}
    </>
  );
}

/** 문짝 그림자 전용 복제본: 문이 있는 벽이 잘려 숨겨져도 문 구멍으로 햇빛이 새지 않게 */
function DoorShadowProxy({ door, flip, length }: { door: DoorOpening; flip: boolean; length: number }) {
  const { cx, leafW, leafH, leafY, leafZ } = doorParts(door, flip, length);
  return (
    <mesh position={[cx, leafY, leafZ]} material={shadowOnlyMat()} castShadow>
      <boxGeometry args={[leafW, leafH, LEAF_T]} />
    </mesh>
  );
}

/** 문·창 클릭 판정 상자 (화면에는 안 그려짐). 앞쪽 벽이 잘려 있어도 그 자리를 눌러 선택 가능 */
function OpeningPick({ id, hole, onSelect }: { id: string; hole: Hole; onSelect: (id: string) => void }) {
  const ref = useRef<Mesh>(null);
  useLayoutEffect(() => {
    ref.current?.layers.set(PICK_LAYER);
  });
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  const pad = 0.05;
  const a0 = M(hole.u0) - pad;
  const a1 = M(hole.u1) + pad;
  const b0 = Math.max(0, M(hole.v0) - pad);
  const b1 = M(hole.v1) + pad;
  const z0 = -T - 0.01;
  const z1 = 0.06;
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    // 잘린 벽 가이드 너머로 보이는 가구를 누른 경우에는 가구 선택이 우선
    if (e.intersections.some((i) => i.distance > e.distance + 0.01 && !i.object.userData.openingPick)) return;
    e.stopPropagation();
    // 방금 탭한 가구를 빠르게 다시 탭했는데 화면이 밀려 문·창에 떨어진 경우 → 그 가구 회전 (2D 평면과 같게)
    const repeat = repeatTapTarget(e.nativeEvent);
    if (repeat) {
      useLayoutStore.getState().rotateFurniture(repeat);
      rememberTap(repeat, e.nativeEvent);
      return;
    }
    onSelect(id);
  };
  return (
    <mesh
      ref={ref}
      position={[(a0 + a1) / 2, (b0 + b1) / 2, (z0 + z1) / 2]}
      userData={{ openingPick: true }}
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

/** 잘린(숨겨진) 앞쪽 벽의 문·창 위치 가이드: 반투명 면 + 테두리, 문은 바닥 문턱 */
function OpeningGuide({ kind, hole }: { kind: Opening['kind']; hole: Hole }) {
  const color = kind === 'door' ? '#f59e0b' : '#0ea5e9';
  const a0 = M(hole.u0);
  const a1 = M(hole.u1);
  const b0 = M(hole.v0);
  const b1 = M(hole.v1);
  const w = a1 - a0;
  const h = b1 - b0;
  const cx = (a0 + a1) / 2;
  const cy = (b0 + b1) / 2;
  const bar = 0.018;
  const depth = 0.03;
  const z = -T / 2;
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
        <meshBasicMaterial color={color} transparent opacity={0.14} depthWrite={false} side={DoubleSide} toneMapped={false} />
      </mesh>
      {bars.map((b, i) => (
        <mesh key={i} position={b.pos} renderOrder={2}>
          <boxGeometry args={b.size} />
          <meshBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      {kind === 'door' && (
        <mesh position={[cx, 0.012, z]} renderOrder={2}>
          <boxGeometry args={[w + 0.1, 0.024, T + 0.04]} />
          <meshBasicMaterial color={color} transparent opacity={0.75} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}

/** 선택한 문·창 강조 테두리 (벽이 보이든 잘렸든 표시) */
function SelectedOutline({ hole, door }: { hole: Hole; door: boolean }) {
  const m = 0.08;
  const a0 = M(hole.u0) - m;
  const a1 = M(hole.u1) + m;
  const b0 = door ? 0.004 : Math.max(0.004, M(hole.v0) - m);
  const b1 = M(hole.v1) + m;
  const t = 0.025;
  const z = 0.055;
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
          <meshBasicMaterial color="#6366f1" toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

/** 문·통창 구간을 피해서 놓는 걸레받이 (높이 8cm) */
function Baseboards({ length, gaps }: { length: number; gaps: [number, number][] }) {
  const segs: [number, number][] = [];
  let cursor = 0;
  for (const [s, e] of [...gaps].sort((p, q) => p[0] - q[0])) {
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

interface WallMeshProps {
  wall: Wall;
  room: Room;
  openings: Opening[];
  color: string;
  baseColor: string;
  texture: TextureSpec | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  showGuides: boolean;
}

function WallMesh({ wall, room, openings, color, baseColor, texture, selectedId, onSelect, showGuides }: WallMeshProps) {
  const t = wallTransform(wall, room);
  const H = room.wallHeight;

  // 이 벽의 문·창 → 실제 구멍 (문은 바닥부터). 다른 벽으로 옮기면 그 벽에서 다시 뚫림
  const items = openings
    .filter((o) => o.wall === wall)
    .map((op) => ({ op, hole: holeOf(op, t.length, t.flip) }))
    .sort((a, b) => a.hole.u0 - b.hole.u0);
  const panels = wallPanels(
    t.length,
    H,
    items.map((i) => i.hole),
  );
  const windows = items.filter((i) => i.op.kind === 'window');
  const doors = items.filter((i): i is { op: DoorOpening; hole: Hole } => i.op.kind === 'door');
  // 걸레받이는 문(케이싱 폭 6cm 포함)과 통창(몰딩 6.5cm 포함) 구간에서 끊김
  const gaps: [number, number][] = [
    ...doors.map(({ hole }): [number, number] => [hole.u0 - 6, hole.u1 + 6]),
    ...windows.filter(({ hole }) => hole.v0 <= FLOOR_WINDOW_SILL).map(({ hole }): [number, number] => [hole.u0 - 6.5, hole.u1 + 6.5]),
  ];
  // 벽 두께 덩어리: 끝 조각은 모서리를 덮도록 두께만큼 연장
  const ext = T * 100;
  const solid = panels.map((p) => ({ ...p, u0: p.u0 <= 0.01 ? p.u0 - ext : p.u0, u1: p.u1 >= t.length - 0.01 ? p.u1 + ext : p.u1 }));
  const wallBody = paintMat(baseColor, 0.95);
  const selected = items.find((i) => i.op.id === selectedId);

  return (
    <>
      <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
        {panels.map((p, i) => (
          <Panel key={i} {...p} color={color} texture={texture} roughness={texture ? 0.7 : 0.95} />
        ))}
        <DecorLayer>
          {/* 창틀·문짝 그림자 전용 복제 (항상 보임, 화면에는 안 그려짐) */}
          {windows.map(({ op, hole }) => (
            <WindowShadowProxy key={op.id} hole={hole} />
          ))}
          {doors.map(({ op }) => (
            <DoorShadowProxy key={op.id} door={op} flip={t.flip} length={t.length} />
          ))}
          <EdgeShade length={M(t.length)} />
          {selected && showGuides && <SelectedOutline hole={selected.hole} door={selected.op.kind === 'door'} />}
        </DecorLayer>
        {items.map(({ op, hole }) => (
          <OpeningPick key={op.id} id={op.id} hole={hole} onSelect={onSelect} />
        ))}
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
          <Baseboards length={t.length} gaps={gaps} />
          {windows.map(({ op, hole }) => (
            <WindowUnit key={op.id} hole={hole} />
          ))}
          {doors.map(({ op }) => (
            <DoorUnit key={op.id} door={op} flip={t.flip} length={t.length} />
          ))}
        </DecorLayer>
      </WallSide>

      {/* 벽이 잘려 안 보일 때: 문·창 자리를 반투명 가이드로 (4컷 캡처 중에는 숨김) */}
      {showGuides && items.length > 0 && (
        <WallSide position={t.position} rotationY={t.rotationY} invert>
          <DecorLayer>
            {items.map(({ op, hole }) => (
              <OpeningGuide key={op.id} kind={op.kind} hole={hole} />
            ))}
          </DecorLayer>
        </WallSide>
      )}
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
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** 잘린 벽 가이드·선택 테두리 표시 (4컷 캡처 중에는 false) */
  showGuides: boolean;
}

export function RoomShell({ room, openings, doorBlocked, interior, selectedId, onSelect, showGuides }: Props) {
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
            selectedId={selectedId}
            onSelect={onSelect}
            showGuides={showGuides}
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
