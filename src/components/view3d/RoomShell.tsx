import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  MathUtils,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Vector2,
  type Material,
  type Mesh,
  type MeshPhysicalMaterialParameters,
  MeshBasicMaterial,
} from 'three';
import { accentShownColor, floorShownColor, getFloor, getWall, wallShownColor, type FinishPreset, type FloorPattern, type WallPattern } from '../../data/interiorCatalog';
import { COVE_RISE, coveWalls } from '../../lib/ceiling';
import { mixColor, skirtingColor } from '../../lib/colors';
import { FLOOR_GLOSS, finishSpec, readyFine, type FinishSpec } from '../../lib/finishes';
import { loadFine } from '../../lib/finishLoader';
import { isCurtain } from '../../lib/treatments';
import { BASEBOARD, CASING, wallLift } from '../../lib/wallRelief';
import { doorSwing, hingeAtStart, type DoorSwing } from '../../lib/geometry';
import { FLOOR_WINDOW_SILL, treatmentOf } from '../../lib/openings';
import { ENTRYWAY_ID, entrywayPlace, type EntrywayPlace } from '../../lib/entryway';
import { VERANDA_ID } from '../../lib/veranda';
import { useUiStore } from '../../store/uiStore';
import { createPbrMaps, createTexture, disposePbrMaps, edgeFadeTexture, skyTexture } from '../../lib/textures';
import type { DoorOpening, Entryway, InteriorSettings, Opening, Room, Wall, WindowOpening } from '../../types/layout';
import { Ceiling } from './Ceiling';
import { useCeilingLight } from './ceilingLight';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { useDaylight } from './daylight';
import { Entryway3D, useFloorAround } from './Entryway3D';
import { InteriorSky } from './InteriorSky';
import { useEntered, useLook, useLookStore } from './look';
import { requestDraw } from './pace';
import { chromeMat, gapMat, metalMat, paintMat, plasticMat, shadowOnlyMat, shellMat, windowGlassMat, woodMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, WallSide, type V3 } from './parts';
import { ring, strip } from './moulding';
import { useGeometry } from './pieces';
import { quadGeometry } from './quads';
import { useMeterPlane } from './soft';
import { Veranda3D } from './Veranda3D';
import { Louvers, Wainscot, asLouver, useLouverCleanup } from './WallRelief';
import { SelectedOutline, WALL_T, WallGuide, WallPick, type Hole } from './wallMarks';
import { Curtain, RollerParts, RollerScreen, TreatmentShadow, WoodBlind, showGlow, type Glow } from './WindowTreatment3D';

const WALLS: Wall[] = ['N', 'E', 'S', 'W'];
const T = WALL_T;
const TRIM = '#f6f4ef';

/** 벽·바닥 한 면의 마감: 텍스처 정보 + 재질 + 화면에 보이는 색 */
export interface FinishUse {
  pattern: FinishPreset['pattern'];
  spec: FinishSpec;
  material: MeshStandardMaterial;
  color: string;
  /** 템바보드의 루버 재질 (다른 마감은 null) */
  louver: MeshStandardMaterial | null;
}

/**
 * 안쪽을 향한 단면 벽 판 (로컬 좌표 cm). 햇빛을 막는 일은 두께가 있는 WallShadow 가 맡음.
 * UV 가 벽 시작점 기준 미터 단위라 문·창 구멍으로 나뉜 조각끼리도 벽지 무늬가 이어진다.
 */
export function Panel({ u0, u1, v0, v1, finish }: Hole & { finish: FinishUse }) {
  const geometry = useMeterPlane(M(u1 - u0), M(v1 - v0), M(u0), M(v0));
  // 루버 사이로 보이는 안쪽 판은 그늘진 어두운 나무색
  const material = finish.louver ? paintMat(mixColor(finish.color, '#1d120a', 0.6), 0.95) : finish.material;
  return <mesh geometry={geometry} material={material} position={[M((u0 + u1) / 2), M((v0 + v1) / 2), 0]} receiveShadow />;
}

/**
 * 바닥 재질. 장면 전체의 환경맵을 쓰는 재질에는 three 가 envMapIntensity 를 적용하지 않으므로,
 * 재질마다 다른 반사 세기는 표면 반사율(specularIntensity)로 맞춤. 햇빛·창빛 하이라이트에도 똑같이 걸림
 */
export function floorMaterial(pattern: FloorPattern, look: MeshPhysicalMaterialParameters) {
  const { shine, coat, coatRoughness } = FLOOR_GLOSS[pattern];
  return new MeshPhysicalMaterial({ ...look, specularIntensity: shine, clearcoat: coat, clearcoatRoughness: coatRoughness });
}

/**
 * 벽·바닥 마감 재질 (마감재가 바뀌거나 언마운트되면 텍스처와 함께 해제).
 * 색만 바뀌면 텍스처·재질은 그대로 두고 곱하는 색만 바꿔, 색을 끌어 고르는 동안에도 끊기지 않는다.
 * JSX 로 넣은 텍스처는 R3F 가 모두 색(sRGB)으로 바꿔 노멀·거칠기 값이 틀어지므로 재질을 직접 만든다.
 */
export function useFinish(preset: FinishPreset, color: string): FinishUse {
  const high = useUiStore((s) => s.quality === 'high');
  const entered = useEntered();
  const wanted = high && entered;
  const [, drawn] = useReducer((n: number) => n + 1, 0);
  // 고화질 그림은 백그라운드에서 그리는 동안 보통 그림으로 보여 주다가, 다 되면 바꿔 끼움
  const spec = (wanted && readyFine(preset)) || finishSpec(preset);
  useEffect(() => {
    if (!wanted || readyFine(preset)) return;
    let alive = true;
    void loadFine(preset).then(() => alive && drawn());
    return () => {
      alive = false;
    };
  }, [wanted, preset]);
  const { material, louver, maps } = useMemo(() => {
    const maps = createPbrMaps(spec, 1 / spec.tileW, 1 / spec.tileH, spec.turn);
    const look = { ...maps, normalScale: new Vector2(spec.bump, spec.bump), roughness: 1 };
    const make = () => new MeshStandardMaterial(look);
    const material = preset.category === 'floor' ? floorMaterial(preset.pattern, look) : make();
    return { maps, material, louver: preset.pattern === 'tambour' ? asLouver(make()) : null };
  }, [spec, preset]);
  useEffect(
    () => () => {
      material.dispose();
      louver?.dispose();
      disposePbrMaps(maps);
    },
    [material, louver, maps],
  );
  // 무늬가 있는 색 맵의 평균 밝기로 나눠, 벽·바닥 전체의 평균색이 고른 색과 같게
  useLayoutEffect(() => {
    const [r, g, b] = spec.mean;
    material.color.set(color);
    material.color.setRGB(material.color.r / r, material.color.g / g, material.color.b / b);
    louver?.color.copy(material.color);
    // 멈춰 있던 화면도 바뀐 재질로 다시 그리게
    requestDraw();
  }, [spec, material, louver, color]);
  return { pattern: preset.pattern, spec, material, color, louver };
}

const BaseFinish = createContext<FinishUse | null>(null);

/** 방 벽지 재질을 바깥벽과 내부 벽이 함께 쓰게 나눠 줌 (텍스처를 벽마다 새로 만들지 않음) */
export function BaseFinishProvider({ interior, children }: { interior: InteriorSettings; children: ReactNode }) {
  const finish = useFinish(getWall(interior.wallId), wallShownColor(interior));
  return <BaseFinish.Provider value={finish}>{children}</BaseFinish.Provider>;
}

export function useBaseFinish(): FinishUse {
  const finish = useContext(BaseFinish);
  if (!finish) throw new Error('BaseFinishProvider 안에서만 쓸 수 있습니다');
  return finish;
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

/** 간접등이 없는 보통 벽에 번지는 천장 조명의 빛 */
const plainGlow = (color: string, cove: string, inside: boolean): Glow => ({ color: mixColor(color, cove, 0.5), opacity: inside ? 0.1 : 0.4, reach: WASH });

/** 천장 조명이 벽 윗부분을 은은하게 물들이는 빛 (창·문 구멍은 건너뜀) */
function WallWash({ panel, height, glow, lift }: { panel: Hole; height: number; glow: Glow; lift: number }) {
  const { color, opacity, reach } = glow;
  const w = M(panel.u1 - panel.u0);
  const h = Math.min(reach, M(panel.v1 - panel.v0));
  const alphaMap = useFadeMap(reach);
  const geometry = useMeterPlane(w, h, 0, reach - h);
  const mesh = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null);
  useDaylight(({ level }) => showGlow(mesh.current, opacity * level), [opacity]);
  return (
    <mesh ref={mesh} geometry={geometry} position={[M((panel.u0 + panel.u1) / 2), M(height) - h / 2, lift + 0.0025]} renderOrder={1}>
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

/** 간접조명을 켜 두면 몰딩 아래에서 빛나는 간접등 띠. 전체뷰 전용 */
function CrownStrip({ length, height, color, on, ends = [false, false] }: { length: number; height: number; color: string; on: boolean; /** 모서리를 도는 끝은 띠를 끝까지 */ ends?: [boolean, boolean] }) {
  const mesh = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null);
  useDaylight(
    ({ level }) => {
      if (!mesh.current) return;
      mesh.current.visible = on && level > 0;
      mesh.current.material.color.set(color).multiplyScalar(level);
    },
    [color, on],
  );
  return (
    <mesh ref={mesh} position={[length / 2 + ((ends[0] ? 0 : 0.02) - (ends[1] ? 0 : 0.02)) / 2, height - 0.053, 0.0135]}>
      <boxGeometry args={[length - (ends[0] ? 0 : 0.02) - (ends[1] ? 0 : 0.02), 0.006, 0.01]} />
      <meshBasicMaterial toneMapped={false} />
    </mesh>
  );
}

/** 개구부(창·문) → 벽 로컬 구멍 (cm). 문은 바닥(0)부터 뚫림 */
export function holeOf(o: Opening, length: number, flip: boolean): Hole {
  const [u0, u1] = wallSpan(o.offset, o.width, length, flip);
  return o.kind === 'window' ? { u0, u1, v0: o.sillHeight, v1: o.sillHeight + o.height } : { u0, u1, v0: 0, v1: o.height };
}

/** 문·창 개구부를 뺀 벽 조각들 (cm). 구멍은 서로 겹치지 않고 u0 순으로 정렬되어 있어야 함 */
export function wallPanels(length: number, height: number, holes: Hole[]): Hole[] {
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
/** 벽면과 꺾인 옆면이 만나는 모서리를 구멍 안쪽으로 당긴 폭 (cm): 벽 속 덩어리와 같은 면에 놓여 깜박이지 않게 */
const EDGE = 0.15;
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
 * slide = 베란다로 나가는 유리 중문: 한 겹의 큰 유리 창짝에 가로 살 없이. panes = 창짝 수를 정한 중문
 */
function windowMembers(h: Hole, slide = false, panes?: number) {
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
  const n = panes ?? (ww < 1.5 ? 2 : ww < 2.4 ? 3 : 4);
  const sw = iw / n + 0.02;
  const first = a0 + 0.05 + sw / 2;
  const last = a1 - 0.05 - sw / 2;
  const xs = Array.from({ length: n }, (_, i) => first + ((last - first) * i) / (n - 1));
  // 통창처럼 키가 큰 창은 바닥에서 약 1m 높이에 가로 살 (난간 높이)
  const railY = wh > 1.5 && !slide ? b0 + Math.min(0.95, wh * 0.45) : null;
  const sashes: Member[] = [];
  const glass: Member[] = [];
  for (const zs of slide ? [SASH_IN] : [SASH_IN, SASH_OUT]) {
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

/** 유리의 네 변을 따라 두르는 가는 띠 */
function GlassRim({ w, h, band, depth, material }: { w: number; h: number; band: number; depth: number; material: Material }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[0, (s * (h - band)) / 2, 0]} material={material}>
            <boxGeometry args={[w, band, depth]} />
          </mesh>
          <mesh position={[(s * (w - band)) / 2, 0, 0]} material={material}>
            <boxGeometry args={[band, h, depth]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** 창: 외부 프레임·이중 미닫이 창짝·고무 패킹·간봉을 넣은 이중 유리·창틀 홈·잠금장치·손잡이·얇은 창턱·벽지가 꺾여 들어간 옆면 */
export function WindowUnit({ hole, wall, trim, slide = false, panes }: { hole: Hole; /** 벽 마감 재질: 개구부 옆면까지 꺾여 들어감 */ wall: MeshStandardMaterial; /** 루버·몰딩이 잘린 자리를 덮는 슬림 테두리 */ trim: boolean; /** 베란다로 나가는 유리 중문 */ slide?: boolean; panes?: number }) {
  const m = useMemo(() => windowMembers(hole, slide, panes), [hole, slide, panes]);
  const inside = useLook() === 'inside';
  const fx = useLookStore((s) => s.fx);
  const soft = inside && !fx;
  const glass = windowGlassMat(soft);
  // 밤에는 실내 조명 반사를 줄여 창밖 네이비 야경이 주황빛으로 물들지 않게 함.
  // 전체뷰의 낮에는 환경맵을 올린 만큼 덜어, 창밖 하늘이 하얗게 뜨지 않게 함
  useDaylight(({ sun }) => void (glass.specularIntensity = soft ? 0.07 : MathUtils.lerp(inside ? 1 : 0.8, 0.17, sun.nightAmount)), [glass, soft, inside]);
  const pvc = paintMat('#f7f7f5', 0.35);
  const { a0, a1, b0, b1, ww, cx } = m;
  // 낮은 창(창대 30cm 미만)은 벽면과 나란한 얇은 창턱만
  const hasSill = hole.v0 >= 30;
  const sill = paintMat('#f3efe8', 0.38);
  return (
    <>
      {[...m.frame, ...m.sashes].map((s, i) => (
        <RBox key={i} args={s.size} radius={0.004} position={s.pos} material={pvc} castShadow={false} />
      ))}
      {!slide && <SkyPane hole={hole} />}
      {!slide && <InteriorSky hole={hole} />}
      {/* 유리 둘레: 창짝과 맞물린 고무 패킹의 가는 그늘선, 그 안쪽으로 두 장의 유리 사이를 띄우는 알루미늄 간봉 */}
      {m.glass.map((g, i) => (
        <group key={`k${i}`} position={g.pos}>
          <GlassRim w={g.size[0]} h={g.size[1]} band={0.006} depth={0.014} material={plasticMat('#5b6068', 0.8)} />
          <GlassRim w={g.size[0] - 0.012} h={g.size[1] - 0.012} band={0.008} depth={0.004} material={metalMat()} />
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
      {/* 창턱: 매입된 개구부 바닥을 덮는 얇은 마감재 */}
      {hasSill && (
        <>
          {/* 개구부 안쪽 판과, 벽 앞으로 3cm 나온 코를 나눠 옆 벽 속을 지나지 않게 */}
          <RBox args={[ww - 0.002, 0.018, REVEAL + 0.006]} radius={0.002} position={[cx, b0 - 0.003, -REVEAL / 2]} material={sill} />
          <RBox args={[ww + 0.04, 0.018, 0.034]} radius={0.004} position={[cx, b0 - 0.003, 0.015]} material={sill} />
        </>
      )}
      {!hasSill && b0 > 0.005 && <RBox args={[ww - 0.002, 0.014, REVEAL + 0.004]} radius={0.002} position={[cx, b0 - 0.002, 0.001 - REVEAL / 2]} material={sill} />}
      <WindowReturn hole={hole} material={wall} />
      {trim && <Casing a0={a0} a1={a1} b0={hasSill || b0 < 0.005 ? b0 : null} floor={b0} b1={b1} />}
    </>
  );
}

/** 벽 마감이 개구부 안쪽으로 꺾여 들어간 옆면(잼)과 윗면(상인방). 벽 속 덩어리와 겹치지 않게 EDGE 만큼 안쪽에 붙임 */
function WindowReturn({ hole, material }: { hole: Hole; material: MeshStandardMaterial }) {
  const geometry = useGeometry(() => {
    const e = M(EDGE);
    const [l, r, b, t] = [M(hole.u0) + e, M(hole.u1) - e, M(hole.v0), M(hole.v1) - e];
    const d = -REVEAL - 0.002;
    const g = quadGeometry([
      [[l, b, 0], [l, b, d], [l, t, d], [l, t, 0]],
      [[r, b, d], [r, b, 0], [r, t, 0], [r, t, d]],
      [[l, t, d], [r, t, d], [r, t, 0], [l, t, 0]],
    ]);
    // 벽지 무늬가 모서리를 돌아 이어지게
    const { position: p, uv, normal } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) + (normal.getX(i) ? p.getZ(i) : 0), p.getY(i) + (normal.getY(i) ? p.getZ(i) : 0));
    return g;
  }, [hole.u0, hole.u1, hole.v0, hole.v1]);
  return <mesh geometry={geometry} material={material} receiveShadow />;
}

/** 개구부 둘레의 슬림 문선: 틀 위로 lap 만큼 겹치고 바깥으로 9mm. b0 가 null 이면 아래쪽도 두름 */
function Casing({ a0, a1, b0, b1, floor = 0, lap = 0.002 }: { a0: number; a1: number; b0: number | null; b1: number; floor?: number; lap?: number }) {
  const w = M(CASING.width);
  const d = M(CASING.depth) + 0.01;
  const z = M(CASING.depth) - d / 2;
  const mat = paintMat(TRIM, 0.4);
  const from = b0 ?? floor - w;
  const bars: [V3, V3][] = [
    [[(a0 + a1) / 2, b1 + (w - lap) / 2, z], [a1 - a0 + w * 2, w + lap, d]],
    ...[a0 - (w - lap) / 2, a1 + (w - lap) / 2].map((x): [V3, V3] => [[x, (from + b1 - lap) / 2, z], [w + lap, b1 - lap - from, d]]),
  ];
  if (b0 === null) bars.push([[(a0 + a1) / 2, floor - (w - lap) / 2, z], [a1 - a0 - lap * 2, w + lap, d]]);
  return (
    <>
      {bars.map(([position, args], i) => (
        <RBox key={i} args={args} radius={0.0018} position={position} material={mat} />
      ))}
    </>
  );
}

/** 창틀의 햇빛 그림자 전용 복제본: 창이 있는 벽이 잘려 숨겨져도 바닥에 창살 그림자가 생긴다 */
export function WindowShadowProxy({ hole, slide = false, panes }: { hole: Hole; slide?: boolean; panes?: number }) {
  const m = useMemo(() => windowMembers(hole, slide, panes), [hole, slide, panes]);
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

/** 베란다 쪽 벽이 잘려 보일 때 남기는 밑동 높이 (m) */
const STUB_H = 0.45;

/** 문틀 라이닝 두께 · 문짝 두께 · 문턱 높이 (m) */
const JAMB = 0.02;
export const LEAF_T = 0.036;
const THRESHOLD_H = 0.012;

/** 문 부재 치수 (m, 벽 로컬). 폭·높이·경첩·열림 방향에서 매번 다시 계산 (늘려서 쓰지 않음) */
function doorParts(door: DoorOpening, flip: boolean, length: number, drop = 0) {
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
  const leafB = THRESHOLD_H + 0.003 - drop;
  const leafH = dh - JAMB - 0.003 - leafB;
  const leafY = leafB + leafH / 2;
  // 문짝은 문틀 안, 열리는 쪽 면에 붙음: 안여닫이 = 실내 쪽 / 밖여닫이 = 바깥 쪽(실내에서 보면 깊이 들어가 보임)
  const leafZ = inward ? -0.006 - LEAF_T / 2 : -T + 0.006 + LEAF_T / 2;
  const face = leafZ + LEAF_T / 2;
  return { a0, a1, dh, ww, cx, inward, hingeLow, leafW, leafB, leafH, leafY, leafZ, face };
}

/** 문짝 판의 테두리 단면: 비스듬히 올라왔다가 안쪽으로 다시 내려가는 베벨 */
const LEAF_BEVEL = [[0, 0], [0.006, 0.006], [0.012, 0.006], [0.026, 0.0015], [0.03, 0]] as const;

export function LeafPanel({ w, h, z, y, x, material = woodMat('#c49a6c', true) }: { w: number; h: number; x: number; y: number; z: number; material?: MeshStandardMaterial }) {
  const geometry = useGeometry(() => ring(-w / 2, w / 2, -h / 2, h / 2, LEAF_BEVEL), [w, h]);
  return <mesh geometry={geometry} material={material} position={[x, y, z]} />;
}

/** drop: 문 앞 현관이 방바닥보다 낮은 만큼 문도 아래로 길어짐 (m) */
/** 문: 벽 두께를 덮는 문틀 + 문턱 + 9mm 슬림 문선 + 원목 문짝(베벨 패널) + 무광 블랙 레버 + 경첩 */
function DoorUnit({ door, flip, length, drop }: { door: DoorOpening; flip: boolean; length: number; drop: number }) {
  const { a0, a1, dh, ww, cx, inward, hingeLow, leafW, leafB, leafH, leafY, leafZ, face } = doorParts(door, flip, length, drop);
  const lining = paintMat('#efebe4', 0.45);
  const handle = paintMat('#2b2c2f', 0.5);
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
        <RBox key={x} args={[JAMB, dh + drop, T + 0.004]} radius={0.002} position={[x, (dh - drop) / 2, -T / 2]} material={lining} castShadow={false} />
      ))}
      <RBox args={[ww, JAMB, T + 0.004]} radius={0.002} position={[cx, dh - JAMB / 2, -T / 2]} material={lining} castShadow={false} />
      <RBox args={[ww, THRESHOLD_H, T + 0.004]} radius={0.002} position={[cx, THRESHOLD_H / 2 - drop, -T / 2]} material={woodMat('#b08a5f')} castShadow={false} />
      <Casing a0={a0} a1={a1} b0={-drop} b1={dh} lap={0.012} />
      {/* 문짝 + 베벨을 두른 패널 2개 */}
      <RBox args={[leafW, leafH, LEAF_T]} radius={0.004} position={[cx, leafY, leafZ]} material={woodMat('#c49a6c', true)} />
      {[
        [0.7, 0.42],
        [0.255, 0.33],
      ].map(([k, ph]) => (
        <LeafPanel key={k} w={panelW} h={leafH * ph} x={cx} y={leafB + leafH * k} z={face} />
      ))}
      {/* 문짝과 문틀 사이 3mm 틈 속의 그늘 */}
      <mesh position={[cx, (dh - drop) / 2, leafZ]} material={gapMat()}>
        <planeGeometry args={[ww - JAMB * 2, dh - JAMB + drop]} />
      </mesh>
      {/* 미니멀한 무광 블랙 레버 손잡이 (경첩 반대쪽) + 돌림 잠금쇠 */}
      <RBox args={[0.052, 0.052, 0.007]} radius={0.002} position={[knobX, knobY, face + 0.0035]} material={handle} />
      <mesh position={[knobX, knobY, face + 0.024]} rotation={[Math.PI / 2, 0, 0]} material={handle} castShadow>
        <cylinderGeometry args={[0.0085, 0.0085, 0.036, 20]} />
      </mesh>
      <RBox args={[0.128, 0.016, 0.011]} radius={0.003} position={[knobX + lever * 0.054, knobY, face + 0.045]} material={handle} />
      <mesh position={[knobX, knobY - 0.07, face + 0.003]} rotation={[Math.PI / 2, 0, 0]} material={handle}>
        <cylinderGeometry args={[0.015, 0.015, 0.006, 28]} />
      </mesh>
      <RBox args={[0.005, 0.018, 0.009]} radius={0.0015} position={[knobX, knobY - 0.07, face + 0.009]} material={handle} castShadow={false} />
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
export function WallShadow({ panels }: { panels: Hole[] }) {
  const key = panels.map((p) => `${p.u0},${p.u1},${p.v0},${p.v1}`).join(';');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 조각 값이 같으면 다시 만들지 않음
  const geometry = useMemo(() => wallBlock(panels), [key]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={shadowOnlyMat()} castShadow />;
}

/** 문 그림자 전용 판: 문이 있는 벽이 잘려 숨겨져도, 문짝과 문틀 사이 틈으로도 햇빛이 새지 않게 문 구멍 전체를 막음 */
function DoorShadowProxy({ door, flip, length, drop }: { door: DoorOpening; flip: boolean; length: number; drop: number }) {
  const { cx, ww, dh, leafZ } = doorParts(door, flip, length);
  // 문짝이 벽 안쪽 면보다 들어가 있는 만큼, 비스듬한 햇빛이 옆·위로 돌아 들어오지 않게 벽 속으로 연장
  const lap = -leafZ * 5;
  return (
    <mesh position={[cx, (dh + lap - drop) / 2, leafZ]} material={shadowOnlyMat()} castShadow>
      <boxGeometry args={[ww + lap * 2, dh + lap + drop, LEAF_T]} />
    </mesh>
  );
}

/** 걸레받이 단면: 윗모서리를 비스듬히 깎음 */
const BASE_PROFILE = ((): [number, number][] => {
  const [h, d, c] = [M(BASEBOARD.height), M(BASEBOARD.depth), M(BASEBOARD.bevel)];
  return [
    [0, h],
    [d - c, h],
    [d, h - c],
    [d, 0],
  ];
})();

export function Baseboard({ from, to, material }: { from: number; to: number; material: MeshStandardMaterial }) {
  const geometry = useGeometry(() => strip(M(from), M(to), BASE_PROFILE), [from, to]);
  return <mesh geometry={geometry} material={material} receiveShadow />;
}

/** 문·통창 구간에서 정확히 끊기는 걸레받이 */
function Baseboards({ length, gaps, material }: { length: number; gaps: [number, number][]; material: MeshStandardMaterial }) {
  const segs: [number, number][] = [];
  let cursor = 0;
  for (const [s, e] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (s > cursor) segs.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < length) segs.push([cursor, length]);
  return (
    <>
      {segs
        .filter(([s, e]) => e - s > 1)
        .map(([s, e]) => (
          <Baseboard key={s} from={s} to={e} material={material} />
        ))}
    </>
  );
}

/** 벽 맨 위(천장 쪽 12cm)와 맨 아래(걸레받이 위 10cm)가 아주 조금 어두워지는 그늘: 벽이 평평한 판자처럼 보이지 않게 */
const SHADE = { top: 0.12, bottom: 0.1 };
function WallShade({ panels, height, lift, lit }: { panels: Hole[]; height: number; lift: number; /** 간접등이 비추는 벽: 불이 켜지면 윗 그늘이 걷힘 */ lit: boolean }) {
  const ao = useLookStore((s) => s.ao);
  const alphaMap = useFadeMap();
  const kit = useMemo(
    () =>
      [0, 1].map(() => {
        const m = new MeshBasicMaterial({ color: '#17130f', alphaMap, transparent: true, depthWrite: false });
        // 같은 색을 겹치지 않는 자리에 칠하므로 그리는 순서가 상관없음
        m.userData.merge = true;
        return m;
      }),
    [alphaMap],
  );
  useEffect(() => () => kit.forEach((m) => m.dispose()), [kit]);
  useDaylight(
    ({ level }) => {
      kit[0].opacity = (ao ? 0.1 : 0.14) * (lit ? 1 - 0.85 * level : 1);
      kit[1].opacity = ao ? 0.09 : 0.13;
    },
    [kit, ao, lit],
  );
  const base = BASEBOARD.height;
  return (
    <Merged>
      {panels.flatMap((p) => {
        const x = M(p.u0 + p.u1) / 2;
        const w = M(p.u1 - p.u0);
        const out = [];
        if (p.v1 >= height - 0.01 && p.v1 - p.v0 > 13) {
          out.push(
            <mesh key={`t${p.u0}`} position={[x, M(height) - SHADE.top / 2, lift + 0.002]} material={kit[0]} renderOrder={1}>
              <planeGeometry args={[w, SHADE.top]} />
            </mesh>,
          );
        }
        if (p.v0 <= 0.01 && p.v1 > base + 11) {
          out.push(
            <mesh key={`b${p.u0}`} position={[x, M(base) + SHADE.bottom / 2, lift + 0.002]} rotation={[0, 0, Math.PI]} material={kit[1]} renderOrder={1}>
              <planeGeometry args={[w, SHADE.bottom]} />
            </mesh>,
          );
        }
        return out;
      })}
    </Merged>
  );
}

interface WallMeshProps {
  wall: Wall;
  room: Room;
  openings: Opening[];
  /** 문 앞 현관 구역 */
  place: EntrywayPlace | null;
  /** 실내 쪽 마감 */
  finish: FinishUse;
  selectedId: string | null;
  onSelect: (id: string) => void;
  showGuides: boolean;
}

/** 벽 색을 따라가는 단색 재질(걸레받이). 벽마다 하나를 두고 색만 바꿈 */
export function useTintMat(color: string, roughness: number) {
  const mat = useMemo(() => new MeshStandardMaterial({ roughness }), [roughness]);
  useEffect(() => () => mat.dispose(), [mat]);
  useLayoutEffect(() => void mat.color.set(color), [mat, color]);
  return mat;
}

function WallMesh({ wall, room, openings, finish, selectedId, onSelect, showGuides, place }: WallMeshProps) {
  const dropOf = (door: DoorOpening) => (place && place.door.id === door.id ? M(place.step) : 0);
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
  const pattern = finish.pattern as WallPattern;
  const relief = pattern === 'tambour' || pattern === 'wainscot';
  const lift = M(wallLift(pattern));
  const holes = items.map((i) => i.hole);
  // 눈에 보이는 벽지 면은 꺾인 옆면과 만나는 자리까지
  const faces = wallPanels(t.length, H, holes.map((h) => ({ u0: h.u0 + EDGE, u1: h.u1 - EDGE, v0: h.v0, v1: h.v1 - EDGE })));
  // 걸레받이는 문(문선 포함)과 통창 구간에서 정확히 끊김
  const side = relief ? CASING.width : 0;
  const gaps: [number, number][] = [
    ...doors.map(({ hole }): [number, number] => [hole.u0 - CASING.width, hole.u1 + CASING.width]),
    ...windows.filter(({ hole }) => hole.v0 <= FLOOR_WINDOW_SILL).map(({ hole }): [number, number] => [hole.u0 - side, hole.u1 + side]),
  ];
  // 벽 두께 덩어리: 끝 조각은 모서리를 덮도록 두께만큼 연장
  const ext = T * 100;
  const solid = panels.map((p) => ({ ...p, u0: p.u0 <= 0.01 ? p.u0 - ext : p.u0, u1: p.u1 >= t.length - 0.01 ? p.u1 + ext : p.u1 }));
  // 잘린 벽의 윗면·바깥면: 벽지 색과 상관없이 모형처럼 깨끗한 한 가지 색
  const wallBody = shellMat();
  const skirting = useTintMat(skirtingColor(finish.color), 0.5);
  const selected = items.find((i) => i.op.id === selectedId);
  // 베란다 쪽 벽: 유리 중문은 벽이 잘려도 그대로 보이고, 베란다로 나가 돌아봐도 벽이 사라지지 않음
  const slide = windows.find(({ op }) => op.veranda);

  // 천장 조명이 벽을 타고 내려오는 빛: 커튼박스 간접등이 있는 벽은 길고 진하게
  const inside = useLook() === 'inside';
  const marks = useLookStore((s) => s.marks);
  const { color, cove, coveOn } = useCeilingLight();
  // 커튼박스는 창이 있는 벽에 늘 있고, 그 속의 간접등만 켜고 끔
  const grooved = coveWalls(room, openings, coveOn).includes(wall);
  const glow: Glow = grooved && coveOn
    ? { color: cove, opacity: inside ? 0.62 : 0.5, reach: COVE_WASH }
    : plainGlow(color, cove, inside);
  // 커튼박스가 있는 실내뷰에서는 커튼이 천장 홈 속까지 올라감
  const railTop = M(H) + (inside && grooved ? COVE_RISE - 0.035 : -0.022);

  return (
    <>
      <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
        <Merged>
          {faces.map((p, i) => (
            <Panel key={i} {...p} finish={finish} />
          ))}
        </Merged>
        <DecorLayer>
          {/* 벽·창틀·문짝 그림자 전용 복제 (항상 보임, 화면에는 안 그려짐) */}
          <Merged>
            <WallShadow panels={solid} />
            {windows.map(({ op, hole }) => (
              <WindowShadowProxy key={op.id} hole={hole} slide={!!op.veranda} panes={op.veranda?.panes} />
            ))}
            {doors.map(({ op }) => (
              <DoorShadowProxy key={op.id} door={op} flip={t.flip} length={t.length} drop={dropOf(op)} />
            ))}
          </Merged>
          {windows.map(({ op, hole }) => (
            <TreatmentShadow key={`t-${op.id}`} win={op} hole={hole} room={room} length={t.length} flip={t.flip} />
          ))}
          <EdgeShade length={M(t.length)} height={M(H)} lift={lift} />
          <WallShade panels={panels} height={H} lift={lift} lit={grooved && coveOn && inside} />
          {panels.filter((p) => p.v1 >= H - 0.01).map((p, i) => (
            <WallWash key={`w${i}`} panel={p} height={H} glow={glow} lift={lift} />
          ))}
          {selected && showGuides && marks && <SelectedOutline hole={selected.hole} door={selected.op.kind === 'door'} />}
        </DecorLayer>
        {items.map(({ op, hole }) => (
          <WallPick key={op.id} id={op.id} hole={hole} onSelect={onSelect} />
        ))}
      </group>

      {slide && (
        <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
          <DecorLayer>
            <Merged>
              <WindowUnit hole={slide.hole} wall={finish.material} trim={false} slide panes={slide.op.veranda?.panes} />
            </Merged>
          </DecorLayer>
        </group>
      )}

      <WallSide position={t.position} rotationY={t.rotationY} always={!!slide && inside}>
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
            <Baseboards length={t.length} gaps={gaps} material={skirting} />
            {pattern === 'wainscot' && <Wainscot length={t.length} height={H} holes={holes} material={finish.material} />}
            {windows.map(({ op, hole }) => !op.veranda && <WindowUnit key={op.id} hole={hole} wall={finish.material} trim={relief} />)}
            {windows.map(({ op, hole }) => {
              const style = treatmentOf(op);
              if (style === 'blind') return <WoodBlind key={`t-${op.id}`} hole={hole} room={room} />;
              return style === 'roller' && <RollerParts key={`t-${op.id}`} hole={hole} room={room} />;
            })}
            {doors.map(({ op }) => (
              <DoorUnit key={op.id} door={op} flip={t.flip} length={t.length} drop={dropOf(op)} />
            ))}
          </Merged>
          {finish.louver && <Louvers length={t.length} height={H} holes={holes} material={finish.louver} />}
          <group visible={!inside}>
            <Merged>
              <CrownMolding length={M(t.length)} height={M(H)} />
            </Merged>
            <CrownStrip length={M(t.length)} height={M(H)} color={cove} on={coveOn} />
          </group>
          {windows.map(({ op, hole }) => {
            const style = treatmentOf(op);
            if (style === 'roller') return <RollerScreen key={op.id} win={op} hole={hole} room={room} />;
            if (!isCurtain(style)) return null;
            // 커튼박스 간접등은 벽보다 앞에 있는 커튼도 물들임
            const wash = grooved && coveOn ? { ...glow, opacity: glow.opacity * 0.8 } : null;
            return <Curtain key={op.id} win={op} hole={hole} room={room} length={t.length} flip={t.flip} top={railTop} glow={wash} />;
          })}
        </DecorLayer>
      </WallSide>

      {/* 폭을 정한 중문의 양옆 벽: 방 안이 보이게 벽이 잘린 동안에도 막힌 자리임을 알 수 있게 밑동만 남김 */}
      {slide?.op.veranda?.panes && (
        <group visible={!inside}>
          <WallSide position={t.position} rotationY={t.rotationY} invert>
            <DecorLayer>
              <Merged>
                {panels
                  .filter((p) => p.v0 < 0.01 && p.v1 >= H - 0.01)
                  .map((p, i) => (
                    <group key={i} position={[M((p.u0 + p.u1) / 2), 0, -T / 2]}>
                      <RBox args={[M(p.u1 - p.u0), STUB_H, T - 0.004]} radius={0.002} position={[0, STUB_H / 2, 0]} material={wallBody} castShadow={false} />
                    </group>
                  ))}
              </Merged>
            </DecorLayer>
          </WallSide>
        </group>
      )}

      {/* 벽이 잘려 안 보일 때: 문·창 자리를 반투명 가이드로 (4컷 캡처 중에는 숨김) */}
      {showGuides && items.length > 0 && (
        <WallSide position={t.position} rotationY={t.rotationY} invert>
          <DecorLayer>
            {items.map(({ op, hole }) => op !== slide?.op && <WallGuide key={op.id} kind={op.kind} hole={hole} />)}
          </DecorLayer>
        </WallSide>
      )}
    </>
  );
}

/**
 * 방 안에 선 벽이 바깥벽과 이어져 보이게 하는 빛과 그늘: 위아래의 옅은 그늘, 위쪽을 물들이는 천장 조명, 전체뷰의 간접등 띠.
 * ends = 벽 끝이 모서리를 도는지 (왼쪽 · 오른쪽)
 */
export function WallGlow({ length, height, holes, lift, ends }: { length: number; height: number; holes: Hole[]; lift: number; ends: [boolean, boolean] }) {
  const inside = useLook() === 'inside';
  const { color, cove, coveOn } = useCeilingLight();
  const panels = wallPanels(length, height, holes);
  const glow = plainGlow(color, cove, inside);
  // 띠는 벽에서 2cm 나와 있어, 모서리를 도는 끝은 그만큼 길게
  const [a, b] = ends.map((e) => (e ? 1.85 : 0));
  return (
    <>
      <WallShade panels={panels} height={height} lift={lift} lit={false} />
      {panels.filter((p) => p.v1 >= height - 0.01).map((p) => (
        <WallWash key={p.u0} panel={p} height={height} glow={glow} lift={lift} />
      ))}
      <group visible={!inside} position={[-M(a), 0, 0]}>
        <CrownStrip length={M(length + a + b)} height={M(height)} color={cove} on={coveOn} ends={ends} />
      </group>
    </>
  );
}

/** 벽·바닥·벽 모서리의 그늘 (앰비언트 오클루전 근사): 걸레받이가 바닥에 붙어 보이게. 후처리 AO 가 켜지면 겹쳐 짙어지지 않게 옅게 */
function EdgeShade({ length, height, lift }: { length: number; height: number; lift: number }) {
  const ao = useLookStore((s) => s.ao);
  const alphaMap = useFadeMap();
  const depth = 0.34;
  const side = 0.4;
  return (
    <>
      <mesh position={[length / 2, 0.002, 0.012 + depth / 2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[length, depth]} />
        <meshBasicMaterial color="#17130f" alphaMap={alphaMap} transparent opacity={ao ? 0.3 : 0.5} depthWrite={false} />
      </mesh>
      {[
        { x: side / 2, turn: Math.PI / 2 },
        { x: length - side / 2, turn: -Math.PI / 2 },
      ].map(({ x, turn }) => (
        <mesh key={turn} position={[x, height / 2, lift + 0.0015]} rotation={[0, 0, turn]} renderOrder={1}>
          <planeGeometry args={[height, side]} />
          <meshBasicMaterial color="#17130f" alphaMap={alphaMap} transparent opacity={ao ? 0.07 : 0.16} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

/** 바닥 위 문 스윙 부채꼴 */
export function DoorSwingFloor({ swing, room, blocked }: { swing: DoorSwing; room: Room; blocked: boolean }) {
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
        <meshBasicMaterial color={blocked ? '#ef4444' : '#f59e0b'} transparent opacity={blocked ? 0.32 : 0.24} depthWrite={false} toneMapped={false} />
      </mesh>
    </DecorLayer>
  );
}

/** 현관 자리를 비운 방바닥 */
function FloorAround({ room, interior, place }: { room: Room; interior: InteriorSettings; place: EntrywayPlace }) {
  const { material } = useFinish(getFloor(interior.floorId), floorShownColor(interior));
  return <mesh geometry={useFloorAround(place, room)} material={material} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />;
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
  entryway: Entryway | null;
  blockedDoors: Set<string>;
  interior: InteriorSettings;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** 잘린 벽 가이드·선택 테두리 표시 (4컷 캡처 중에는 false) */
  showGuides: boolean;
}

export function RoomShell({ room, openings, entryway, blockedDoors, interior, selectedId, onSelect, showGuides }: Props) {
  const place = useMemo(() => entrywayPlace(entryway, room, openings), [entryway, room, openings]);
  const W = M(room.width);
  const D = M(room.depth);
  const H = M(room.wallHeight);
  const inside = useLook() === 'inside';
  const { accentWall } = interior;
  useLouverCleanup();
  const baseFinish = useBaseFinish();
  const accentFinish = useFinish(
    getWall(accentWall ? accentWall.wallId : interior.wallId),
    accentWall ? accentShownColor(accentWall) : wallShownColor(interior),
  );

  return (
    <group>
      {place ? (
        <>
          <Entryway3D place={place} room={room} selected={selectedId === ENTRYWAY_ID} onSelect={onSelect} showGuides={showGuides} />
          <FloorAround room={room} interior={interior} place={place} />
        </>
      ) : (
        <>
          {/* 모형 받침 슬래브 */}
          <RBox args={[W + T * 2 + 0.08, 0.14, D + T * 2 + 0.08]} radius={0.025} position={[0, -0.072, 0]} material={paintMat('#e8e3db', 0.9)} castShadow={false} />
          <Floor room={room} interior={interior} />
        </>
      )}

      {WALLS.map((w) => (
        <WallMesh
          key={w}
          wall={w}
          room={room}
          openings={openings}
          place={place}
          finish={w === accentWall?.wall ? accentFinish : baseFinish}
          selectedId={selectedId}
          onSelect={onSelect}
          showGuides={showGuides}
        />
      ))}

      <Veranda3D room={room} openings={openings} selected={selectedId === VERANDA_ID} selectedId={selectedId} onSelect={onSelect} showGuides={showGuides} />

      {/* 실내뷰에서만 보이는 천장과 조명 기구 */}
      <Ceiling room={room} openings={openings} />

      {/* 천장 그림자: 화면에는 그리지 않고(colorWrite=false) 그림자만 드리워 햇빛이 창으로만 들어오게 함 */}
      <DecorLayer>
        <mesh position={[0, H, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <planeGeometry args={[W + 0.4, D + 0.4]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} side={DoubleSide} />
        </mesh>
      </DecorLayer>

      {/* 문이 열리는 범위 표시는 전체뷰에서, 고른 문이거나 가구가 막고 있을 때만 */}
      <group visible={!inside}>
        {openings
          .filter((o): o is DoorOpening => o.kind === 'door' && (o.id === selectedId || blockedDoors.has(o.id)))
          .map((d) => (
            <DoorSwingFloor key={d.id} swing={doorSwing(d, room)} room={room} blocked={blockedDoors.has(d.id)} />
          ))}
      </group>
    </group>
  );
}
