import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, ClampToEdgeWrapping, Color, DoubleSide, MeshStandardMaterial, Vector2, type Material, type Mesh } from 'three';
import { getFloor, getWall } from '../../data/interiorCatalog';
import { doorSwing, hingeAtStart } from '../../lib/geometry';
import { FLOOR_WINDOW_SILL } from '../../lib/openings';
import { rememberTap, repeatTapTarget } from '../../lib/touchTap';
import { useLayoutStore } from '../../store/layoutStore';
import { computeSun } from '../../lib/sun';
import {
  accentWallTexture,
  createTexture,
  edgeFadeTexture,
  floorTexture,
  skyTexture,
  usePbrMaps,
  wallTexture,
  type PbrMaps,
} from '../../lib/textures';
import type { DoorOpening, InteriorSettings, Opening, Room, Wall } from '../../types/layout';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { chromeMat, glassMat, metalMat, paintMat, plasticMat, shadowOnlyMat, woodMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, PICK_LAYER, RBox, WallSide, type V3 } from './parts';
import { COVE_COLOR } from './SceneLighting';
import { useMeterPlane } from './soft';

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

/**
 * 안쪽을 향한 단면 벽 판 (로컬 좌표 cm).
 * 그림자 계산은 뒷면으로 하므로 바깥에서 비치는 햇빛을 막아 창으로만 빛이 들어온다.
 * UV 가 벽 시작점 기준 미터 단위라 문·창 구멍으로 나뉜 조각끼리도 벽지 무늬가 이어진다.
 */
function Panel({ u0, u1, v0, v1, material }: Hole & { material: Material }) {
  const geometry = useMeterPlane(M(u1 - u0), M(v1 - v0), M(u0), M(v0));
  return <mesh geometry={geometry} material={material} position={[M((u0 + u1) / 2), M((v0 + v1) / 2), 0]} receiveShadow castShadow />;
}

/**
 * 벽·바닥 마감 재질: 3종 텍스처는 벽끼리 공유하고 색만 다름 (바뀌거나 언마운트되면 해제).
 * JSX 로 넣은 텍스처는 R3F 가 모두 색(sRGB)으로 바꿔 노멀·거칠기 값이 틀어지므로 재질을 직접 만든다.
 */
function useFinishMaterial(color: string, maps: PbrMaps, relief: number): MeshStandardMaterial {
  const mat = useMemo(
    () => new MeshStandardMaterial({ color, ...maps, normalScale: new Vector2(relief, relief), roughness: 1 }),
    [color, maps, relief],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return mat;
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

/** 간접등 빛이 벽을 타고 내려오는 길이 (m) */
const WASH = 0.75;

/** 야간 천장 간접등이 벽 윗부분을 은은하게 물들이는 빛 (창·문 구멍은 건너뜀) */
function WallWash({ panel, height }: { panel: Hole; height: number }) {
  const w = M(panel.u1 - panel.u0);
  const h = Math.min(WASH, M(panel.v1 - panel.v0));
  const alphaMap = useFadeMap(WASH);
  const geometry = useMeterPlane(w, h, 0, WASH - h);
  return (
    <mesh geometry={geometry} position={[M((panel.u0 + panel.u1) / 2), M(height) - h / 2, 0.0025]} renderOrder={1}>
      <meshBasicMaterial color={COVE_COLOR} alphaMap={alphaMap} transparent opacity={0.4} blending={AdditiveBlending} depthWrite={false} />
    </mesh>
  );
}

/** 벽 상단 2단 몰딩 + 야간에만 켜지는 간접등 띠 */
function CrownMolding({ length, height, night }: { length: number; height: number; night: boolean }) {
  const mat = paintMat(TRIM, 0.45);
  return (
    <>
      <RBox args={[length, 0.05, 0.014]} radius={0.003} position={[length / 2, height - 0.025, 0.007]} material={mat} castShadow={false} />
      <RBox args={[length, 0.018, 0.03]} radius={0.005} position={[length / 2, height - 0.009, 0.015]} material={mat} castShadow={false} />
      {night && (
        <mesh position={[length / 2, height - 0.052, 0.009]}>
          <boxGeometry args={[length - 0.04, 0.006, 0.01]} />
          <meshBasicMaterial color={COVE_COLOR} toneMapped={false} />
        </mesh>
      )}
    </>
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
  // 양 끝 창짝(안쪽 겹)의 바깥 세로대에 붙는 손잡이
  const pulls: V3[] = [first - sw / 2 + p / 2, last + sw / 2 - p / 2].map((x, i) => [
    x,
    Math.min(cy, b0 + 1.1),
    -0.04 + ((i === 0 ? 0 : n - 1) % 2 === 0 ? -0.012 : 0.012) + 0.014,
  ]);
  return { frame, sashes, glass, locks, pulls, a0, a1, b0, b1, ww, wh, cx, cy };
}

/** 창밖 풍경 한 장이 덮는 크기 (m) */
const SKY_TILE = 3;

/** 창밖 풍경: 낮 하늘 ↔ 딥 네이비 야경 (실내에서 볼 때만 보임, 햇빛은 가리지 않음) */
function SkyPane({ hole }: { hole: Hole }) {
  const hour = useLayoutStore((s) => s.hour);
  const facing = useLayoutStore((s) => s.facing);
  const sun = useMemo(() => computeSun(hour, facing), [hour, facing]);
  const maps = useMemo(
    () => [false, true].map((night) => createTexture(skyTexture(night), 1 / SKY_TILE, 1 / SKY_TILE)),
    [],
  );
  useEffect(() => () => maps.forEach((m) => m.dispose()), [maps]);
  const geometry = useMeterPlane(M(hole.u1 - hole.u0), M(hole.v1 - hole.v0), M(hole.u0), M(hole.v0));
  const pos: V3 = [M((hole.u0 + hole.u1) / 2), M((hole.v0 + hole.v1) / 2), -T - 0.004];
  // 하늘색은 시간대 배경색에서 가져와 노을이 창밖에도 보이게
  const tint = useMemo(() => new Color(sun.backgroundTop).lerp(new Color('#ffffff'), 0.45), [sun.backgroundTop]);
  return (
    <>
      {sun.nightAmount > 0 && (
        <mesh geometry={geometry} position={pos}>
          <meshBasicMaterial map={maps[1]} toneMapped={false} />
        </mesh>
      )}
      {sun.nightAmount < 1 && (
        <mesh geometry={geometry} position={[pos[0], pos[1], pos[2] + 0.002]}>
          <meshBasicMaterial map={maps[0]} color={tint} toneMapped={false} transparent opacity={1 - sun.nightAmount} depthWrite={false} />
        </mesh>
      )}
    </>
  );
}

/** 창: 외부 프레임·이중 미닫이 창짝·고무 패킹·이중 유리·창틀 홈·잠금장치·손잡이·창대·몰딩 */
function WindowUnit({ hole }: { hole: Hole }) {
  const m = useMemo(() => windowMembers(hole), [hole]);
  const night = useLayoutStore((st) => computeSun(st.hour, st.facing).isNight);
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
        <mesh key={`g${i}`} position={g.pos} material={glassMat(night)} renderOrder={1}>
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
      {/* 안쪽 창짝의 세로 손잡이 홈 */}
      {m.pulls.map((p, i) => (
        <RBox key={`p${i}`} args={[0.012, Math.min(0.16, m.wh * 0.2), 0.008]} radius={0.003} position={p} material={metalMat('#aeb2b8')} castShadow={false} />
      ))}
      {/* 창대(sill): 앞코가 둥근 선반 + 아래 앞판 (창대가 충분히 높을 때만) */}
      {hasSill && (
        <>
          <RBox args={[ww + 0.17, 0.032, 0.15]} radius={0.014} position={[cx, b0 - 0.016, 0.04]} material={woodMat('#d8b98f')} />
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
  finish: Material;
  baseColor: string;
  night: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  showGuides: boolean;
}

function WallMesh({ wall, room, openings, finish, baseColor, night, selectedId, onSelect, showGuides }: WallMeshProps) {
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
        <Merged>
          {panels.map((p, i) => (
            <Panel key={i} {...p} material={finish} />
          ))}
        </Merged>
        <DecorLayer>
          {/* 창틀·문짝 그림자 전용 복제 (항상 보임, 화면에는 안 그려짐) */}
          <Merged>
            {windows.map(({ op, hole }) => (
              <WindowShadowProxy key={op.id} hole={hole} />
            ))}
            {doors.map(({ op }) => (
              <DoorShadowProxy key={op.id} door={op} flip={t.flip} length={t.length} />
            ))}
          </Merged>
          <EdgeShade length={M(t.length)} height={M(H)} />
          {night && panels.filter((p) => p.v1 >= H - 0.01).map((p, i) => <WallWash key={`w${i}`} panel={p} height={H} />)}
          {selected && showGuides && <SelectedOutline hole={selected.hole} door={selected.op.kind === 'door'} />}
        </DecorLayer>
        {items.map(({ op, hole }) => (
          <OpeningPick key={op.id} id={op.id} hole={hole} onSelect={onSelect} />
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
            <CrownMolding length={M(t.length)} height={M(H)} night={night} />
            {windows.map(({ op, hole }) => (
              <WindowUnit key={op.id} hole={hole} />
            ))}
            {doors.map(({ op }) => (
              <DoorUnit key={op.id} door={op} flip={t.flip} length={t.length} />
            ))}
          </Merged>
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

/** 벽·바닥·벽 모서리의 그늘 (앰비언트 오클루전 근사): 걸레받이가 바닥에 붙어 보이게 */
function EdgeShade({ length, height }: { length: number; height: number }) {
  const alphaMap = useFadeMap();
  const depth = 0.34;
  const side = 0.4;
  return (
    <>
      <mesh position={[length / 2, 0.002, 0.012 + depth / 2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[length, depth]} />
        <meshBasicMaterial color="#17130f" alphaMap={alphaMap} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      {[
        { x: side / 2, turn: Math.PI / 2 },
        { x: length - side / 2, turn: -Math.PI / 2 },
      ].map(({ x, turn }) => (
        <mesh key={turn} position={[x, height / 2, 0.0015]} rotation={[0, 0, turn]} renderOrder={1}>
          <planeGeometry args={[height, side]} />
          <meshBasicMaterial color="#17130f" alphaMap={alphaMap} transparent opacity={0.16} depthWrite={false} />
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
function Floor({ room, floorId }: { room: Room; floorId: string }) {
  const maps = usePbrMaps(floorTexture(getFloor(floorId)));
  const material = useFinishMaterial('#ffffff', maps, 1);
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
  const night = useLayoutStore((s) => computeSun(s.hour, s.facing).isNight);
  const wall = getWall(interior.wallId);
  const tambour = accentWallTexture(wall);
  const baseSpec = wallTexture(wall.finish);
  const baseMaps = usePbrMaps(baseSpec);
  const accentMaps = usePbrMaps(tambour ?? baseSpec);
  const baseFinish = useFinishMaterial(wall.base, baseMaps, 0.6);
  // 템바보드는 색 맵에 나무색이 이미 들어 있어 흰색을 곱함
  const accentFinish = useFinishMaterial(tambour ? '#ffffff' : (wall.accent?.color ?? wall.base), accentMaps, tambour ? 1 : 0.6);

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
            finish={isAccent ? accentFinish : baseFinish}
            baseColor={wall.base}
            night={night}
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
