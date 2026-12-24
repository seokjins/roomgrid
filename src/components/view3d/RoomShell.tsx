import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  MeshStandardMaterial,
  Vector2,
  type Mesh,
  type MeshBasicMaterial,
} from 'three';
import { accentShownColor, floorShownColor, getFloor, getWall, wallShownColor, type FinishPreset } from '../../data/interiorCatalog';
import { COVE_RISE, coveWalls } from '../../lib/ceiling';
import { mixColor } from '../../lib/colors';
import { finishSpec, type FinishSpec } from '../../lib/finishes';
import { doorSwing, hingeAtStart } from '../../lib/geometry';
import { FLOOR_WINDOW_SILL, treatmentOf } from '../../lib/openings';
import { useUiStore } from '../../store/uiStore';
import { createPbrMaps, createTexture, disposePbrMaps, edgeFadeTexture, skyTexture } from '../../lib/textures';
import type { DoorOpening, InteriorSettings, Opening, Room, Wall, WindowOpening } from '../../types/layout';
import { Ceiling } from './Ceiling';
import { useCeilingLight } from './ceilingLight';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { useDaylight } from './daylight';
import { InteriorSky } from './InteriorSky';
import { useEntered, useLook, useLookStore } from './look';
import { chromeMat, metalMat, paintMat, plasticMat, shadowOnlyMat, windowGlassMat, woodMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, WallSide, type V3 } from './parts';
import { useMeterPlane } from './soft';
import { SelectedOutline, WALL_T, WallGuide, WallPick, type Hole } from './wallMarks';
import { ChiffonCurtain, RollerParts, RollerScreen, TreatmentShadow, WoodBlind, showGlow, type Glow } from './WindowTreatment3D';

const WALLS: Wall[] = ['N', 'E', 'S', 'W'];
const T = WALL_T;
const TRIM = '#f6f4ef';

/** 벽·바닥 한 면의 마감: 텍스처 정보 + 재질 + 화면에 보이는 색 */
interface FinishUse {
  spec: FinishSpec;
  material: MeshStandardMaterial;
  color: string;
}

/**
 * 안쪽을 향한 단면 벽 판 (로컬 좌표 cm). 햇빛을 막는 일은 두께가 있는 WallShadow 가 맡음.
 * UV 가 벽 시작점 기준 미터 단위라 문·창 구멍으로 나뉜 조각끼리도 벽지 무늬가 이어진다.
 */
function Panel({ u0, u1, v0, v1, finish }: Hole & { finish: FinishUse }) {
  const w = M(u1 - u0);
  const { once, tileW } = finish.spec;
  // 웨인스코팅은 문·창 사이 벽마다 프레임이 딱 떨어지게 칸 폭을 조절. 좁은 벽에는 프레임 사이의 민무늬 부분만
  const frames = !once ? 0 : w < 0.24 ? 0.08 : Math.max(1, Math.round(w / tileW));
  const geometry = useMeterPlane(w, M(v1 - v0), once ? (frames < 1 ? -0.04 * tileW : 0) : M(u0), M(v0), once ? (frames * tileW) / w : 1);
  return <mesh geometry={geometry} material={finish.material} position={[M((u0 + u1) / 2), M((v0 + v1) / 2), 0]} receiveShadow />;
}

/**
 * 벽·바닥 마감 재질 (마감재가 바뀌거나 언마운트되면 텍스처와 함께 해제).
 * 색만 바뀌면 텍스처·재질은 그대로 두고 곱하는 색만 바꿔, 색을 끌어 고르는 동안에도 끊기지 않는다.
 * JSX 로 넣은 텍스처는 R3F 가 모두 색(sRGB)으로 바꿔 노멀·거칠기 값이 틀어지므로 재질을 직접 만든다.
 */
function useFinish(preset: FinishPreset, color: string): FinishUse {
  const high = useUiStore((s) => s.quality === 'high');
  const entered = useEntered();
  const spec = finishSpec(preset, high && entered);
  const { material, maps } = useMemo(() => {
    const maps = createPbrMaps(spec, 1 / spec.tileW, 1 / spec.tileH, spec.turn);
    if (spec.once) for (const t of Object.values(maps)) t.wrapT = ClampToEdgeWrapping;
    return { maps, material: new MeshStandardMaterial({ ...maps, normalScale: new Vector2(spec.bump, spec.bump), roughness: 1 }) };
  }, [spec]);
  useEffect(
    () => () => {
      material.dispose();
      disposePbrMaps(maps);
    },
    [material, maps],
  );
  // 무늬가 있는 색 맵의 평균 밝기로 나눠, 벽·바닥 전체의 평균색이 고른 색과 같게
  useLayoutEffect(() => {
    const [r, g, b] = spec.mean;
    material.color.set(color);
    material.color.setRGB(material.color.r / r, material.color.g / g, material.color.b / b);
  }, [spec, material, color]);
  return { spec, material, color };
}

/** 그라데이션 알파맵 (한쪽 끝이 가장 진함). 그늘·간접등 번짐에 공용 */
function useFadeMap(length = 1) {
  const map = useMemo(() => {
    const t = createTexture(edgeFadeTexture(), 1, 1 / length);
    t.wrapT = ClampToEdgeWrapping;
    return t;
  }, [length]);
  useEffect(() => () => map.dispose(), [map]);
  return map;
}

/** 간접등 빛이 벽을 타고 내려오는 길이 (m): 보통 벽 · 커튼박스가 있는 벽 */
const WASH = 0.75;
const COVE_WASH = 1.35;

/** 천장 조명이 벽 윗부분을 은은하게 물들이는 빛 (창·문 구멍은 건너뜀) */
function WallWash({ panel, height, glow }: { panel: Hole; height: number; glow: Glow }) {
  const { color, opacity, reach } = glow;
  const w = M(panel.u1 - panel.u0);
  const h = Math.min(reach, M(panel.v1 - panel.v0));
  const alphaMap = useFadeMap(reach);
  const geometry = useMeterPlane(w, h, 0, reach - h);
  const mesh = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null);
  useDaylight(({ level }) => showGlow(mesh.current, opacity * level), [opacity]);
  return (
    <mesh ref={mesh} geometry={geometry} position={[M((panel.u0 + panel.u1) / 2), M(height) - h / 2, 0.0025]} renderOrder={1}>
      <meshBasicMaterial color={color} alphaMap={alphaMap} transparent blending={AdditiveBlending} depthWrite={false} />
    </mesh>
  );
}

/** 벽 상단 2단 몰딩. 전체뷰 전용 (실내뷰는 몰딩 없는 천장) */
function CrownMolding({ length, height }: { length: number; height: number }) {
  const mat = paintMat(TRIM, 0.45);
  return (
    <>
      <RBox args={[length, 0.05, 0.014]} radius={0.003} position={[length / 2, height - 0.025, 0.007]} material={mat} castShadow={false} />
      <RBox args={[length, 0.018, 0.03]} radius={0.005} position={[length / 2, height - 0.009, 0.015]} material={mat} castShadow={false} />
    </>
  );
}

/** 불을 켜면 몰딩 아래에서 빛나는 간접등 띠. 전체뷰 전용 */
function CrownStrip({ length, height, color }: { length: number; height: number; color: string }) {
  const mesh = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null);
  useDaylight(
    ({ level }) => {
      if (!mesh.current) return;
      mesh.current.visible = level > 0;
      mesh.current.material.color.set(color).multiplyScalar(level);
    },
    [color],
  );
  return (
    <mesh ref={mesh} position={[length / 2, height - 0.052, 0.009]}>
      <boxGeometry args={[length - 0.04, 0.006, 0.01]} />
      <meshBasicMaterial toneMapped={false} />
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

/** 창틀이 벽 속으로 들어앉은 깊이 (m): 그 앞이 창턱 선반이 되고, 옆면에 하늘빛과 그늘이 걸림 */
const REVEAL = 0.08;
/** 창틀 바깥면 여유 · 안쪽 창짝과 바깥쪽 창짝의 깊이 자리 */
const SASH_IN = -T + 0.067;
const SASH_OUT = -T + 0.0235;
/** 이웃한 창짝끼리 앞뒤로 어긋난 거리 */
const STEP = 0.011;

/**
 * 이중 창틀(외부 프레임 + 안·밖 두 겹의 미닫이 창짝) 부재 목록 (m, 벽 로컬).
 * 벽 바깥쪽에 붙어 있어 방에서 보면 REVEAL 만큼 매입된 개구부가 된다.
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
  const fd = T - REVEAL - 0.003;
  const fz = -REVEAL - fd / 2;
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
  for (const zs of [SASH_IN, SASH_OUT]) {
    xs.forEach((sx, i) => {
      // 이웃한 창짝은 서로 다른 레일(앞·뒤)에
      const sz = zs + (i % 2 === 0 ? -STEP : STEP);
      sashes.push(
        { pos: [sx, b1 - 0.05 - p / 2, sz], size: [sw, p, 0.02] },
        { pos: [sx, b0 + 0.05 + p / 2, sz], size: [sw, p, 0.02] },
        { pos: [sx - sw / 2 + p / 2, cy, sz], size: [p, ih - p * 2, 0.02] },
        { pos: [sx + sw / 2 - p / 2, cy, sz], size: [p, ih - p * 2, 0.02] },
      );
      if (railY !== null) sashes.push({ pos: [sx, railY, sz], size: [sw - p * 2, 0.035, 0.018] });
      glass.push({ pos: [sx, cy, sz], size: [sw - p * 2, ih - p * 2, 0.004] });
    });
  }
  // 크리센트 잠금장치: 안쪽 창의 창짝이 만나는 자리
  const locks: V3[] = xs.slice(1).map((x, i) => [(xs[i] + x) / 2, Math.min(cy, b0 + 1.2), SASH_IN + STEP + 0.016]);
  // 양 끝 창짝(안쪽 겹)의 바깥 세로대에 붙는 손잡이
  const pulls: V3[] = [first - sw / 2 + p / 2, last + sw / 2 - p / 2].map((x, i) => [
    x,
    Math.min(cy, b0 + 1.1),
    SASH_IN + ((i === 0 ? 0 : n - 1) % 2 === 0 ? -STEP : STEP) + 0.013,
  ]);
  return { frame, sashes, glass, locks, pulls, a0, a1, b0, b1, ww, wh, cx, cy };
}

/** 창밖 풍경 한 장이 덮는 크기 (m) */
const SKY_TILE = 3;

/** 전체뷰의 창밖 풍경: 낮 하늘 ↔ 딥 네이비 야경 (실내에서 볼 때만 보임, 햇빛은 가리지 않음). 실내뷰에서는 InteriorSky 가 대신함 */
function SkyPane({ hole }: { hole: Hole }) {
  const overview = useLook() === 'overview';
  const night = useRef<Mesh>(null);
  const day = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null);
  const maps = useMemo(
    () => [false, true].map((night) => createTexture(skyTexture(night), 1 / SKY_TILE, 1 / SKY_TILE)),
    [],
  );
  useEffect(() => () => maps.forEach((m) => m.dispose()), [maps]);
  const geometry = useMeterPlane(M(hole.u1 - hole.u0), M(hole.v1 - hole.v0), M(hole.u0), M(hole.v0));
  const pos: V3 = [M((hole.u0 + hole.u1) / 2), M((hole.v0 + hole.v1) / 2), -T - 0.004];
  useDaylight(({ sun }) => {
    if (night.current) night.current.visible = sun.nightAmount > 0;
    if (!day.current) return;
    day.current.visible = sun.nightAmount < 1;
    day.current.material.opacity = 1 - sun.nightAmount;
    // 하늘색은 시간대 배경색에서 가져와 노을이 창밖에도 보이게
    day.current.material.color.set(sun.backgroundTop).lerp(new Color('#ffffff'), 0.45);
  }, []);
  return (
    <group visible={overview}>
      <mesh ref={night} geometry={geometry} position={pos}>
        <meshBasicMaterial map={maps[1]} toneMapped={false} />
      </mesh>
      <mesh ref={day} geometry={geometry} position={[pos[0], pos[1], pos[2] + 0.002]}>
        <meshBasicMaterial map={maps[0]} toneMapped={false} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

/** 창: 외부 프레임·이중 미닫이 창짝·고무 패킹·이중 유리·창틀 홈·잠금장치·손잡이·창대·몰딩 */
function WindowUnit({ hole }: { hole: Hole }) {
  const m = useMemo(() => windowMembers(hole), [hole]);
  const inside = useLook() === 'inside';
  const fx = useLookStore((s) => s.fx);
  const soft = inside && !fx;
  const glass = windowGlassMat(soft);
  // 밤에는 실내 조명 반사를 줄여 창밖 네이비 야경이 주황빛으로 물들지 않게 함
  useDaylight(({ sun }) => void (glass.specularIntensity = soft ? 0.07 : 1 - 0.83 * sun.nightAmount), [glass, soft]);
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
      <SkyPane hole={hole} />
      <InteriorSky hole={hole} />
      {/* 유리 둘레 고무 패킹: 창짝과 유리 사이의 가는 그늘선 */}
      {m.glass.map((g, i) => (
        <group key={`k${i}`} position={g.pos}>
          {[-1, 1].map((s) => (
            <mesh key={`h${s}`} position={[0, s * (g.size[1] / 2 - 0.003), 0]} material={plasticMat('#5b6068', 0.8)}>
              <boxGeometry args={[g.size[0], 0.006, 0.014]} />
            </mesh>
          ))}
          {[-1, 1].map((s) => (
            <mesh key={`v${s}`} position={[s * (g.size[0] / 2 - 0.003), 0, 0]} material={plasticMat('#5b6068', 0.8)}>
              <boxGeometry args={[0.006, g.size[1], 0.014]} />
            </mesh>
          ))}
        </group>
      ))}
      {m.glass.map((g, i) => (
        <mesh key={`g${i}`} position={g.pos} material={glass} renderOrder={1}>
          <planeGeometry args={[g.size[0], g.size[1]]} />
        </mesh>
      ))}
      {/* 창틀 홈 (레일) */}
      {[SASH_IN - STEP, SASH_IN + STEP].map((z) => (
        <mesh key={z} position={[cx, b0 + 0.0505, z]} material={plasticMat('#4b5563', 0.6)}>
          <boxGeometry args={[ww - 0.1, 0.002, 0.005]} />
        </mesh>
      ))}
      {m.locks.map((p, i) => (
        <RBox key={`l${i}`} args={[0.026, 0.05, 0.012]} radius={0.003} position={p} material={chromeMat()} castShadow={false} />
      ))}
      {/* 안쪽 창짝의 세로 손잡이 홈 */}
      {m.pulls.map((p, i) => (
        <RBox key={`p${i}`} args={[0.012, Math.min(0.16, m.wh * 0.2), 0.008]} radius={0.003} position={p} material={metalMat('#aeb2b8')} castShadow={false} />
      ))}
      {/* 창턱: 매입된 개구부 바닥을 덮고 방 쪽으로 5cm 나온 납작한 선반 + 아래 앞판 (창대가 충분히 높을 때만) */}
      {hasSill && (
        <>
          <RBox args={[ww + 0.15, 0.028, REVEAL + 0.052]} radius={0.004} position={[cx, b0 - 0.01, (0.05 - REVEAL) / 2 + 0.001]} material={paintMat('#f3efe8', 0.38)} />
          <RBox args={[ww + 0.09, 0.05, 0.016]} radius={0.003} position={[cx, b0 - 0.049, 0.008]} material={paintMat(TRIM, 0.4)} />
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
  const steel = metalMat('#c6c9ce');
  // 레버는 손잡이 축에서 경첩 쪽으로 뻗음
  const lever = hingeLow ? -1 : 1;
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
      {/* 문짝 + 홈을 두른 입체 패널 2개 */}
      <RBox args={[leafW, leafH, LEAF_T]} radius={0.004} position={[cx, leafY, leafZ]} material={woodMat('#c49a6c', true)} />
      {[
        [0.68, 0.42],
        [0.24, 0.3],
      ].map(([k, ph]) => (
        <group key={k} position={[cx, leafB + leafH * k, face]}>
          {/* 패널 둘레의 어두운 홈 → 안쪽으로 살짝 솟은 판 */}
          <mesh position={[0, 0, 0.0006]} material={woodMat('#93693f', true)} receiveShadow>
            <planeGeometry args={[panelW + 0.02, leafH * ph + 0.02]} />
          </mesh>
          <RBox args={[panelW, leafH * ph, 0.014]} radius={0.006} position={[0, 0, 0.001]} material={woodMat('#cda372', true)} />
        </group>
      ))}
      {/* 브러시드 메탈 레버 손잡이 (경첩 반대쪽) */}
      <mesh position={[knobX, knobY, face + 0.004]} rotation={[Math.PI / 2, 0, 0]} material={steel} castShadow>
        <cylinderGeometry args={[0.027, 0.027, 0.008, 32]} />
      </mesh>
      <mesh position={[knobX, knobY, face + 0.026]} rotation={[Math.PI / 2, 0, 0]} material={steel} castShadow>
        <cylinderGeometry args={[0.009, 0.009, 0.044, 20]} />
      </mesh>
      <RBox args={[0.125, 0.018, 0.014]} radius={0.006} position={[knobX + lever * 0.052, knobY, face + 0.05]} material={steel} />
      <mesh position={[knobX, knobY - 0.075, face + 0.003]} rotation={[Math.PI / 2, 0, 0]} material={steel}>
        <cylinderGeometry args={[0.017, 0.017, 0.006, 28]} />
      </mesh>
      <mesh position={[knobX, knobY - 0.075, face + 0.0065]} material={plasticMat('#27272a', 0.5)}>
        <boxGeometry args={[0.004, 0.013, 0.001]} />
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

/**
 * 벽 조각들을 한 덩어리로 이은 두께 T 의 겉면 (벽 로컬 m).
 * 조각끼리 맞닿은 안쪽 면은 만들지 않아, 벽이 잘려 보일 때 받침에 세모난 그림자가 생기지 않음
 */
function wallBlock(panels: Hole[]): BufferGeometry {
  const cuts = (pick: (p: Hole) => number[]) => [...new Set(panels.flatMap(pick))].sort((a, b) => a - b);
  const us = cuts((p) => [p.u0, p.u1]);
  const vs = cuts((p) => [p.v0, p.v1]);
  const filled = (i: number, j: number) =>
    panels.some((p) => us[i] >= p.u0 && us[i + 1] <= p.u1 && vs[j] >= p.v0 && vs[j + 1] <= p.v1);
  const position: number[] = [];
  const normal: number[] = [];
  /** 바깥에서 볼 때 반시계 방향인 네 꼭짓점 */
  const face = (n: V3, ...[a, b, c, d]: V3[]) => {
    for (const q of [a, b, c, a, c, d]) {
      position.push(...q);
      normal.push(...n);
    }
  };
  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < vs.length - 1; j++) {
      if (!filled(i, j)) continue;
      const [l, r, b, t] = [M(us[i]), M(us[i + 1]), M(vs[j]), M(vs[j + 1])];
      face([0, 0, 1], [l, b, 0], [r, b, 0], [r, t, 0], [l, t, 0]);
      face([0, 0, -1], [r, b, -T], [l, b, -T], [l, t, -T], [r, t, -T]);
      if (!filled(i - 1, j)) face([-1, 0, 0], [l, b, -T], [l, b, 0], [l, t, 0], [l, t, -T]);
      if (!filled(i + 1, j)) face([1, 0, 0], [r, b, 0], [r, b, -T], [r, t, -T], [r, t, 0]);
      if (!filled(i, j - 1)) face([0, -1, 0], [l, b, -T], [r, b, -T], [r, b, 0], [l, b, 0]);
      if (!filled(i, j + 1)) face([0, 1, 0], [l, t, 0], [r, t, 0], [r, t, -T], [l, t, -T]);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  return g;
}

/** 벽 두께 그대로의 햇빛 가림막: 벽이 잘려 숨겨져도, 창 옆면·모서리 틈으로 비스듬히 드는 빛까지 막아 창 구멍으로만 햇살이 듦 */
function WallShadow({ panels }: { panels: Hole[] }) {
  const key = panels.map((p) => `${p.u0},${p.u1},${p.v0},${p.v1}`).join(';');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 조각 값이 같으면 다시 만들지 않음
  const geometry = useMemo(() => wallBlock(panels), [key]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={shadowOnlyMat()} castShadow />;
}

/** 문 그림자 전용 판: 문이 있는 벽이 잘려 숨겨져도, 문짝과 문틀 사이 틈으로도 햇빛이 새지 않게 문 구멍 전체를 막음 */
function DoorShadowProxy({ door, flip, length }: { door: DoorOpening; flip: boolean; length: number }) {
  const { cx, ww, dh, leafZ } = doorParts(door, flip, length);
  // 문짝이 벽 안쪽 면보다 들어가 있는 만큼, 비스듬한 햇빛이 옆·위로 돌아 들어오지 않게 벽 속으로 연장
  const lap = -leafZ * 5;
  return (
    <mesh position={[cx, (dh + lap) / 2, leafZ]} material={shadowOnlyMat()} castShadow>
      <boxGeometry args={[ww + lap * 2, dh + lap, LEAF_T]} />
    </mesh>
  );
}

/** 문·통창 구간에서 끊기는 걸레받이 (높이 8cm): 몸판 + 윗단 턱 */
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
          <group key={s} position={[M((s + e) / 2), 0, 0]}>
            <RBox args={[M(e - s), 0.066, 0.016]} radius={0.003} position={[0, 0.033, 0.008]} material={mat} castShadow={false} />
            <RBox args={[M(e - s), 0.016, 0.01]} radius={0.004} position={[0, 0.072, 0.005]} material={mat} castShadow={false} />
          </group>
        ))}
    </>
  );
}

interface WallMeshProps {
  wall: Wall;
  room: Room;
  openings: Opening[];
  /** 실내 쪽 마감 */
  finish: FinishUse;
  selectedId: string | null;
  onSelect: (id: string) => void;
  showGuides: boolean;
}

/** 벽 두께(잘린 단면·바깥면) 재질: 벽마다 하나를 두고 색만 바꿈. 마감 색을 옅게 풀어 실내보다 튀지 않게 */
function useWallBody(finishColor: string) {
  const color = mixColor(finishColor, TRIM, 0.6);
  const mat = useMemo(() => new MeshStandardMaterial({ roughness: 0.95 }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useLayoutEffect(() => void mat.color.set(color), [mat, color]);
  return mat;
}

function WallMesh({ wall, room, openings, finish, selectedId, onSelect, showGuides }: WallMeshProps) {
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
  const windows = items.filter((i): i is { op: WindowOpening; hole: Hole } => i.op.kind === 'window');
  const doors = items.filter((i): i is { op: DoorOpening; hole: Hole } => i.op.kind === 'door');
  // 걸레받이는 문(케이싱 폭 6cm 포함)과 통창(몰딩 6.5cm 포함) 구간에서 끊김
  const gaps: [number, number][] = [
    ...doors.map(({ hole }): [number, number] => [hole.u0 - 6, hole.u1 + 6]),
    ...windows.filter(({ hole }) => hole.v0 <= FLOOR_WINDOW_SILL).map(({ hole }): [number, number] => [hole.u0 - 6.5, hole.u1 + 6.5]),
  ];
  // 벽 두께 덩어리: 끝 조각은 모서리를 덮도록 두께만큼 연장
  const ext = T * 100;
  const solid = panels.map((p) => ({ ...p, u0: p.u0 <= 0.01 ? p.u0 - ext : p.u0, u1: p.u1 >= t.length - 0.01 ? p.u1 + ext : p.u1 }));
  const wallBody = useWallBody(finish.color);
  const selected = items.find((i) => i.op.id === selectedId);

  // 천장 조명이 벽을 타고 내려오는 빛: 커튼박스 간접등이 있는 벽은 길고 진하게
  const inside = useLook() === 'inside';
  const marks = useLookStore((s) => s.marks);
  const { type, color, cove } = useCeilingLight();
  const grooved = type === 'cove' && coveWalls(room, openings).includes(wall);
  const glow: Glow = grooved
    ? { color: cove, opacity: inside ? 0.62 : 0.5, reach: COVE_WASH }
    : { color: mixColor(color, cove, 0.5), opacity: inside ? 0.1 : 0.4, reach: WASH };
  // 커튼박스가 있는 실내뷰에서는 커튼이 천장 홈 속까지 올라감
  const railTop = M(H) + (inside && grooved ? COVE_RISE - 0.035 : -0.022);

  return (
    <>
      <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
        <Merged>
          {panels.map((p, i) => (
            <Panel key={i} {...p} finish={finish} />
          ))}
        </Merged>
        <DecorLayer>
          {/* 벽·창틀·문짝 그림자 전용 복제 (항상 보임, 화면에는 안 그려짐) */}
          <Merged>
            <WallShadow panels={solid} />
            {windows.map(({ op, hole }) => (
              <WindowShadowProxy key={op.id} hole={hole} />
            ))}
            {doors.map(({ op }) => (
              <DoorShadowProxy key={op.id} door={op} flip={t.flip} length={t.length} />
            ))}
          </Merged>
          {windows.map(({ op, hole }) => (
            <TreatmentShadow key={`t-${op.id}`} win={op} hole={hole} room={room} length={t.length} flip={t.flip} />
          ))}
          <EdgeShade length={M(t.length)} height={M(H)} />
          {panels.filter((p) => p.v1 >= H - 0.01).map((p, i) => (
            <WallWash key={`w${i}`} panel={p} height={H} glow={glow} />
          ))}
          {selected && showGuides && marks && <SelectedOutline hole={selected.hole} door={selected.op.kind === 'door'} />}
        </DecorLayer>
        {items.map(({ op, hole }) => (
          <WallPick key={op.id} id={op.id} hole={hole} onSelect={onSelect} />
        ))}
      </group>

      <WallSide position={t.position} rotationY={t.rotationY}>
        <DecorLayer>
          <Merged>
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
            {windows.map(({ op, hole }) => {
              const style = treatmentOf(op);
              if (style === 'blind') return <WoodBlind key={`t-${op.id}`} hole={hole} room={room} />;
              return style === 'roller' && <RollerParts key={`t-${op.id}`} hole={hole} room={room} />;
            })}
            {doors.map(({ op }) => (
              <DoorUnit key={op.id} door={op} flip={t.flip} length={t.length} />
            ))}
          </Merged>
          <group visible={!inside}>
            <Merged>
              <CrownMolding length={M(t.length)} height={M(H)} />
            </Merged>
            <CrownStrip length={M(t.length)} height={M(H)} color={glow.color} />
          </group>
          {windows.map(({ op, hole }) => {
            const style = treatmentOf(op);
            if (style === 'roller') return <RollerScreen key={op.id} win={op} hole={hole} room={room} />;
            if (style !== 'chiffon') return null;
            // 커튼박스 간접등은 벽보다 앞에 있는 커튼도 물들임
            const wash = grooved ? { ...glow, opacity: glow.opacity * 0.8 } : null;
            return <ChiffonCurtain key={op.id} win={op} hole={hole} room={room} length={t.length} flip={t.flip} top={railTop} glow={wash} />;
          })}
        </DecorLayer>
      </WallSide>

      {/* 벽이 잘려 안 보일 때: 문·창 자리를 반투명 가이드로 (4컷 캡처 중에는 숨김) */}
      {showGuides && items.length > 0 && (
        <WallSide position={t.position} rotationY={t.rotationY} invert>
          <DecorLayer>
            {items.map(({ op, hole }) => (
              <WallGuide key={op.id} kind={op.kind} hole={hole} />
            ))}
          </DecorLayer>
        </WallSide>
      )}
    </>
  );
}

/** 벽·바닥·벽 모서리의 그늘 (앰비언트 오클루전 근사): 걸레받이가 바닥에 붙어 보이게. 후처리 AO 가 켜지면 겹쳐 짙어지지 않게 옅게 */
function EdgeShade({ length, height }: { length: number; height: number }) {
  const fx = useLookStore((s) => s.fx);
  const alphaMap = useFadeMap();
  const depth = 0.34;
  const side = 0.4;
  return (
    <>
      <mesh position={[length / 2, 0.002, 0.012 + depth / 2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[length, depth]} />
        <meshBasicMaterial color="#17130f" alphaMap={alphaMap} transparent opacity={fx ? 0.3 : 0.5} depthWrite={false} />
      </mesh>
      {[
        { x: side / 2, turn: Math.PI / 2 },
        { x: length - side / 2, turn: -Math.PI / 2 },
      ].map(({ x, turn }) => (
        <mesh key={turn} position={[x, height / 2, 0.0015]} rotation={[0, 0, turn]} renderOrder={1}>
          <planeGeometry args={[height, side]} />
          <meshBasicMaterial color="#17130f" alphaMap={alphaMap} transparent opacity={fx ? 0.07 : 0.16} depthWrite={false} />
        </mesh>
      ))}
    </>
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

/** 바닥 마감: 원목·타일·카펫. 광택은 판재(타일)마다 다른 거칠기 맵이 결정 */
function Floor({ room, interior }: { room: Room; interior: InteriorSettings }) {
  const { material } = useFinish(getFloor(interior.floorId), floorShownColor(interior));
  const geometry = useMeterPlane(M(room.width), M(room.depth));
  return <mesh geometry={geometry} material={material} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />;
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
  const inside = useLook() === 'inside';
  const { accentWall } = interior;
  const baseFinish = useFinish(getWall(interior.wallId), wallShownColor(interior));
  const accentFinish = useFinish(
    getWall(accentWall ? accentWall.wallId : interior.wallId),
    accentWall ? accentShownColor(accentWall) : wallShownColor(interior),
  );

  return (
    <group>
      {/* 모형 받침 슬래브 */}
      <RBox args={[W + T * 2 + 0.08, 0.14, D + T * 2 + 0.08]} radius={0.025} position={[0, -0.072, 0]} material={paintMat('#e8e3db', 0.9)} castShadow={false} />
      <Floor room={room} interior={interior} />

      {WALLS.map((w) => (
        <WallMesh
          key={w}
          wall={w}
          room={room}
          openings={openings}
          finish={w === accentWall?.wall ? accentFinish : baseFinish}
          selectedId={selectedId}
          onSelect={onSelect}
          showGuides={showGuides}
        />
      ))}

      {/* 실내뷰에서만 보이는 천장과 조명 기구 */}
      <Ceiling room={room} openings={openings} />

      {/* 천장 그림자: 화면에는 그리지 않고(colorWrite=false) 그림자만 드리워 햇빛이 창으로만 들어오게 함 */}
      <DecorLayer>
        <mesh position={[0, H, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <planeGeometry args={[W + 0.4, D + 0.4]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} side={DoubleSide} />
        </mesh>
      </DecorLayer>

      {/* 문이 열리는 범위 표시는 도면처럼 보는 전체뷰에서만 */}
      <group visible={!inside}>
        {openings
          .filter((o): o is DoorOpening => o.kind === 'door')
          .map((d) => (
            <DoorSwingFloor key={d.id} door={d} room={room} blocked={doorBlocked} />
          ))}
      </group>
    </group>
  );
}
