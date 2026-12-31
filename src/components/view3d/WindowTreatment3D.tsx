import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  RGBADepthPacking,
  type Mesh,
  type MeshBasicMaterial,
} from 'three';
import { sunEntering } from '../../lib/roomLight';
import { createTexture, edgeFadeTexture, paneGlowTexture } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import { toneColor } from '../../lib/colors';
import { BLIND_DROP, ROLLER_DROP, TUCK_RISE, drapesOf, frontOf, isCurtain, railOf, tuckAt, type Cloth, type Drape } from '../../lib/treatments';
import { treatmentOf } from '../../lib/openings';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import { DEFAULT_CURTAIN } from '../../data/interiorCatalog';
import type { Room, WindowOpening } from '../../types/layout';
import { M } from './coords';
import { useDaylight } from './daylight';
import { metalMat, paintMat, shadowOnlyMat, woodMat } from './materials';
import { Merged } from './Merged';
import { RBox, type V3 } from './parts';
import { useGeometry } from './pieces';
import type { Hole } from './wallMarks';

/**
 * 창문 스타일: 쉬폰·암막·이중 커튼 · 우드 블라인드 · 롤스크린.
 * 모두 창의 위치·폭·높이·창대에서 매번 다시 계산하므로(늘려 쓰지 않음) 창을 옮기거나 키우면 그대로 따라간다.
 * 좌표는 벽 로컬 (m): +x 벽을 따라, +y 위, +z 방 안쪽.
 */

/** 블라인드 살: 폭 · 두께 · 간격 · 기울기 */
const SLAT = { depth: 0.036, thick: 0.0028, pitch: 0.031, tilt: 0.62 };
/** 블라인드·롤스크린이 창 몰딩 앞에 달리는 깊이 */
const BLIND_Z = 0.047;
const BLIND_WOOD = '#c39a6b';

/** 천장 조명이 벽·커튼을 타고 내려오는 빛. opacity = 다 켰을 때의 진하기, reach = 내려오는 길이 (m) */
export interface Glow {
  color: string;
  opacity: number;
  reach: number;
}

interface Props {
  win: WindowOpening;
  hole: Hole;
  room: Room;
  /** 벽 길이 (cm) */
  length: number;
  flip: boolean;
}

/** 이 창에 드리운 천들. 앞에 놓인 가구에 맞추고, 모양이 실제로 달라질 때만 새 값을 돌려줌 */
function useDrapes({ win, hole, room, length, flip }: Props): Drape[] {
  const key = useLayoutStore((s) => JSON.stringify(drapesOf(win, hole, length, flip, room, s.furniture)));
  return useMemo(() => JSON.parse(key) as Drape[], [key]);
}

interface ClothBuffers {
  p: number[];
  n: number[];
  uv: number[];
  uv1: number[];
  /** 두께에 따른 투과율 (rgb) 과 불투명도 (a) */
  c: number[];
  i: number[];
}

/** 얇은 쉬폰 한 겹의 불투명도와, 천이 겹칠수록 햇빛이 줄어드는 정도 */
const SHEER = { veil: 0.7, absorb: 0.42 };

/** 바닥에서 띄운 아랫단 (m) */
const HEM = 0.015;

/** 천을 가로로 자르는 높이들 (위 → 아래). 가구 뒤로 눕는 자리만 촘촘하게 */
function rowsOf(top: number, behind: Drape['behind']): number[] {
  const ys = Array.from({ length: 13 }, (_, i) => top + ((HEM - top) * i) / 12);
  for (const n of behind) for (const up of [0, 0.25, 0.5, 0.75, 1]) ys.push(M(n.h + 0.5 + (TUCK_RISE - 0.5) * up));
  return ys
    .filter((y) => y <= top && y >= HEM)
    .sort((a, b) => b - a)
    .filter((y, i, all) => i === 0 || all[i - 1] - y > 0.004);
}

/** 주름진 커튼 한 폭의 꼭짓점을 채움. 위는 레일에 촘촘히 모이고 아래로 갈수록 자연스럽게 퍼짐 */
function pleated(drape: Drape, front: number, top: number, hole: Hole, seed: number, out: ClothBuffers) {
  const { pleats, behind, cloth } = drape;
  const [a, b] = [M(drape.from), M(drape.to)];
  const width = b - a;
  const cols = pleats * 10;
  const rows = rowsOf(top, behind);
  const base = out.p.length / 3;
  // 주름마다 자리와 깊이가 조금씩 다르게 (아래쪽일수록 더)
  const wave = (k: number, t: number) =>
    Math.sin(k + 0.7 * t * Math.sin(k * 0.31 + seed)) * (1 + 0.3 * t * Math.sin(k * 0.17 + seed * 2.3)) + 0.26 * t * Math.sin(k * 0.5 + seed);
  const turn = pleats * Math.PI * 2;
  for (const y of rows) {
    const t = (top - y) / (top - HEM); // 0 = 위, 1 = 아래
    const depth = M(drape.fold) * (0.72 + 0.3 * t);
    // 모아 둔 천은 허리에서 살짝 모였다가 밑단에서 다시 퍼짐
    const waist = drape.spread ? 1 : 1 - 0.035 * Math.sin(Math.min(1, t * 1.15) * Math.PI);
    for (let c = 0; c <= cols; c++) {
      const s = c / cols;
      const k = s * turn;
      const x = a + width * (0.5 + (s - 0.5) * waist);
      // 가구 뒤로 내려가는 자리에서는 겹 순서를 지키며 벽 쪽으로 눕음
      const keep = behind.length ? tuckAt(x * 100, y * 100, behind, front) : 1;
      const bend = behind.length ? (tuckAt(x * 100, y * 100 + 0.5, behind, front) - keep) / 0.005 : 0;
      const w = wave(k, t);
      const flat = M(drape.z) + w * depth;
      const e = 0.05;
      const slope = ((wave(k + e, t) - wave(k - e, t)) * depth * keep * turn) / (2 * e * width);
      const rise = flat * bend;
      const len = Math.hypot(slope, 1);
      const size = Math.hypot(slope, rise, 1);
      out.p.push(x, y, flat * keep);
      out.n.push(-slope / size, -rise / size, 1 / size);
      if (cloth === 'sheer') {
        // 비스듬히 선 주름 옆면은 빛이 지나는 천이 두꺼워져 어둡고 덜 비침 → 창빛을 등지면 세로 결이 또렷해짐
        const light = Math.exp(-SHEER.absorb * (len - 1));
        out.c.push(light, light, light, 1 - (1 - SHEER.veil) ** len);
      } else {
        // 두꺼운 천: 벽 쪽으로 접혀 들어간 골에 은은한 그늘
        const shade = 0.72 + 0.28 * Math.min(1, Math.max(0, 0.5 + 0.55 * w)) ** 0.8;
        out.c.push(shade, shade, shade, 1);
      }
      // 발광맵: 창 구멍이 그림 가운데 60% 에 오도록
      out.uv.push(0.2 + (0.6 * (x - M(hole.u0))) / M(hole.u1 - hole.u0), 0.2 + (0.6 * (y - M(hole.v0))) / M(hole.v1 - hole.v0));
      // 간접등 번짐: 바닥부터의 높이 (m) 그대로
      out.uv1.push(x, y);
    }
  }
  const w = cols + 1;
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const q = base + r * w + c;
      out.i.push(q, q + w, q + w + 1, q, q + w + 1, q + 1);
    }
  }
}

function curtainGeometry(drapes: Drape[], front: number, top: number, hole: Hole) {
  const out: ClothBuffers = { p: [], n: [], uv: [], uv1: [], c: [], i: [] };
  drapes.forEach((d, k) => pleated(d, front, top, hole, k + 1, out));
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(out.p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(out.n, 3));
  g.setAttribute('uv', new Float32BufferAttribute(out.uv, 2));
  g.setAttribute('uv1', new Float32BufferAttribute(out.uv1, 2));
  g.setAttribute('color', new Float32BufferAttribute(out.c, 4));
  g.setIndex(out.i);
  return g;
}

/** 두께 정보(정점 색 4칸)가 없는 형상도 커튼과 같은 셰이더를 쓰도록 채움 */
export function plainCloth(g: BufferGeometry) {
  g.setAttribute('color', new Float32BufferAttribute(new Array(g.attributes.position.count * 4).fill(1), 4));
  return g;
}

/** 창을 등진 진한 천이 검게 뭉개지지 않도록, 어두운 색일수록 조금 밝힘 */
const DYE_LIFT = 0.8;

/** 암막 천의 색을 바꿈. 재질의 값만 고치므로 형상·셰이더·텍스처는 그대로 */
function dye(material: MeshPhysicalMaterial, color: string) {
  const c = material.color.set(color);
  c.setRGB(c.r ** DYE_LIFT, c.g ** DYE_LIFT, c.b ** DYE_LIFT);
  material.sheenColor.set(toneColor(color, 0.35));
}

/**
 * 커튼·롤스크린의 천 재질. 햇빛이 비친 밝기(emissive)도 천 두께(정점 색)를 따라 밝고 어두워짐.
 * 암막 천은 빛나지 않고 비치지도 않지만, 셰이더를 하나 더 만들지 않도록 같은 구성에 값만 다르게 씀
 */
export function sheerMaterial(kind: 'chiffon' | 'roller' | 'blackout') {
  const map = createTexture(paneGlowTexture());
  map.wrapS = map.wrapT = ClampToEdgeWrapping;
  const material = new MeshPhysicalMaterial({
    color: kind === 'roller' ? '#f4f1ea' : '#fdfaf4',
    roughness: 0.92,
    specularIntensity: kind === 'blackout' ? 0.25 : 0.4,
    // 비스듬히 볼 때 천 가장자리에 도는 보풀 빛
    sheen: kind === 'blackout' ? 0.3 : 0.45,
    sheenRoughness: kind === 'blackout' ? 0.8 : 0.5,
    sheenColor: new Color('#fffaf2'),
    side: DoubleSide,
    emissiveMap: map,
    vertexColors: true,
    transparent: true,
    opacity: kind === 'roller' ? 0.93 : 1,
    userData: { trace: (kind === 'blackout' ? 'drape' : 'cloth') satisfies TraceTag },
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
  };
  material.customProgramCacheKey = () => 'sheer';
  // 앞뒤를 나눠 두 번 그리지 않고, 깊이를 남겨 접촉 음영(AO)과 햇살 빔이 천을 알아보게
  material.forceSinglePass = true;
  material.depthWrite = true;
  return material;
}

/**
 * 햇빛이 비쳐 은은하게 빛나는 얇은 천. 창에 겹치는 자리가 가장 밝고 바깥으로 갈수록 옅어진다.
 * 햇살이 직접 닿는 창이면 햇빛 색으로 더 밝게, 밤에 간접등을 켜면 위쪽부터 따뜻하게 물든다.
 */
function useSheer(win: WindowOpening, kind: 'chiffon' | 'roller') {
  const material = useMemo(() => sheerMaterial(kind), [kind]);
  useEffect(
    () => () => {
      material.emissiveMap?.dispose();
      material.dispose();
    },
    [material],
  );
  useDaylight(
    ({ sun }) => {
      const direct = sunEntering(sun, win.wall);
      const day = Math.min(1, sun.windowIntensity / 5);
      material.emissive.set(sun.sky).lerp(new Color(sun.sunColor), 0.55 * direct);
      material.emissiveIntensity = kind === 'chiffon' ? 0.66 * day + 0.5 * direct : 0.42 * day + 0.3 * direct;
    },
    [material, kind, win.wall],
  );
  return material;
}

/** 천장 조명이 켜진 만큼만 보이게 하고, 꺼지면 그리지 않음 */
export function showGlow(mesh: Mesh<BufferGeometry, MeshBasicMaterial> | null, opacity: number) {
  if (!mesh) return;
  mesh.visible = opacity > 0;
  mesh.material.opacity = opacity;
}

/** 간접등이 커튼 앞면을 타고 내려오는 빛. 커튼과 같은 모양을 한 번 더 겹쳐 주름 가장자리까지 딱 맞음. height = 빛이 시작되는 높이 (m) */
function CurtainWash({ geometry, glow, height }: { geometry: BufferGeometry; glow: Glow; height: number }) {
  const { reach } = glow;
  const map = useMemo(() => {
    const t = createTexture(edgeFadeTexture(), 1, 1 / reach);
    t.wrapT = ClampToEdgeWrapping;
    t.channel = 1;
    t.offset.y = 1 - height / reach;
    return t;
  }, [reach, height]);
  useEffect(() => () => map.dispose(), [map]);
  const mesh = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null);
  useDaylight(({ level }) => showGlow(mesh.current, glow.opacity * level), [glow.opacity]);
  return (
    <mesh ref={mesh} geometry={geometry} renderOrder={4}>
      <meshBasicMaterial
        color={glow.color}
        alphaMap={map}
        transparent
        blending={AdditiveBlending}
        depthWrite={false}
        side={DoubleSide}
        forceSinglePass
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-1}
      />
    </mesh>
  );
}

/** 암막 천. 색을 끌어서 고르는 동안에는 저장 없이 이 재질의 색만 바로 바꿈 */
function useBlackout(win: WindowOpening) {
  const material = useMemo(() => sheerMaterial('blackout'), []);
  useEffect(
    () => () => {
      material.emissiveMap?.dispose();
      material.dispose();
    },
    [material],
  );
  const color = win.curtainColor ?? DEFAULT_CURTAIN;
  useLayoutEffect(() => {
    const paint = () => {
      const { curtainDraft } = useUiStore.getState();
      dye(material, curtainDraft?.ids.includes(win.id) ? curtainDraft.color : color);
    };
    paint();
    return useUiStore.subscribe((s, before) => s.curtainDraft !== before.curtainDraft && paint());
  }, [material, color, win.id]);
  return material;
}

interface CurtainProps extends Props {
  /** 레일 높이 (m) */
  top: number;
  /** 커튼을 물들이는 간접등 */
  glow: Glow | null;
}

/** 한 겹(왼쪽·오른쪽 두 폭) */
function ClothLayer({ drapes, material, order, top, glow, win, hole, room }: CurtainProps & { drapes: Drape[]; material: MeshPhysicalMaterial; order: number }) {
  const front = frontOf(win);
  const geometry = useGeometry(() => curtainGeometry(drapes, front, top, hole), [drapes, front, top, hole.u0, hole.u1, hole.v0, hole.v1]);
  return (
    <>
      <mesh geometry={geometry} material={material} renderOrder={order} />
      {glow && <CurtainWash geometry={geometry} glow={glow} height={M(room.wallHeight)} />}
    </>
  );
}

function SheerLayer(props: CurtainProps & { drapes: Drape[] }) {
  return <ClothLayer {...props} material={useSheer(props.win, 'chiffon')} order={3} />;
}
/** 비치는 천과 겹쳐 보일 때 뒤가 비치도록 먼저 그림 */
function BlackoutLayer(props: CurtainProps & { drapes: Drape[] }) {
  return <ClothLayer {...props} material={useBlackout(props.win)} order={2} />;
}

/** 커튼: 천장 레일 + 사인파 주름의 천 두 폭 (이중 커튼은 두 겹) */
export function Curtain(props: CurtainProps) {
  const { hole, length, top } = props;
  const drapes = useDrapes(props);
  const layers = useMemo(() => (['sheer', 'blackout'] as Cloth[]).map((cloth) => drapes.filter((d) => d.cloth === cloth)), [drapes]);
  const [from, to] = railOf(hole, length);
  const x0 = Math.max(0.02, M(from) - 0.03);
  const x1 = Math.min(M(length) - 0.02, M(to) + 0.03);
  const white = paintMat('#f4f2ee', 0.4);
  return (
    <>
      {layers[0].length > 0 && <SheerLayer {...props} drapes={layers[0]} />}
      {layers[1].length > 0 && <BlackoutLayer {...props} drapes={layers[1]} />}
      <Merged>
        {layers.map(([d]) =>
          d ? (
            <group key={d.cloth}>
              <RBox args={[x1 - x0, 0.018, 0.026]} radius={0.003} position={[(x0 + x1) / 2, top + 0.009, M(d.z)]} material={white} castShadow={false} />
              {[x0, x1].map((x) => (
                <RBox key={x} args={[0.012, 0.024, 0.032]} radius={0.003} position={[x, top + 0.008, M(d.z)]} material={white} castShadow={false} />
              ))}
            </group>
          ) : null,
        )}
      </Merged>
    </>
  );
}

/** 블라인드 치수: 창 몰딩을 덮는 폭, 위에서 45% 내려온 살 + 아래에 겹쳐 쌓인 나머지 살 */
function blindParts(hole: Hole, room: Room) {
  const x = M(hole.u0 + hole.u1) / 2;
  const width = M(hole.u1 - hole.u0) + 0.07;
  const top = Math.min(M(hole.v1) + 0.055, M(room.wallHeight) - 0.004);
  const drop = M(hole.v1 - hole.v0) * BLIND_DROP + 0.03;
  const count = Math.max(4, Math.floor((drop - 0.09) / SLAT.pitch));
  const first = top - 0.075;
  const last = first - (count - 1) * SLAT.pitch;
  const slats = Array.from({ length: count }, (_, i) => first - i * SLAT.pitch);
  // 다 펼쳤을 때 창 아래까지 닿을 나머지 살이 하단바 위에 쌓임
  const rest = Math.min(26, Math.max(3, Math.round((last - M(hole.v0)) / SLAT.pitch)));
  const stack = Array.from({ length: rest }, (_, i) => last - SLAT.pitch - i * 0.0042);
  const bar = stack[stack.length - 1] - 0.012;
  const cords = [-1, 1].map((s) => x + s * Math.max(0, width / 2 - 0.14)).filter((v, i, all) => all.indexOf(v) === i);
  return { x, width, top, slats, stack, bar, cords };
}

/** 우드 블라인드: 헤드레일 + 기울어진 수평 살 + 사다리 줄 + 하단바 */
export function WoodBlind({ hole, room }: { hole: Hole; room: Room }) {
  const { x, width, top, slats, stack, bar, cords } = blindParts(hole, room);
  const wood = woodMat(BLIND_WOOD);
  const cord = paintMat('#e9dfcf', 0.8);
  return (
    <>
      <RBox args={[width + 0.01, 0.055, 0.058]} radius={0.004} position={[x, top - 0.0275, BLIND_Z]} material={wood} castShadow={false} />
      {slats.map((y) => (
        <RBox key={y} args={[width, SLAT.thick, SLAT.depth]} radius={0.001} position={[x, y, BLIND_Z]} rotation={[SLAT.tilt, 0, 0]} material={wood} castShadow={false} />
      ))}
      {stack.map((y) => (
        <RBox key={y} args={[width, SLAT.thick, SLAT.depth]} radius={0.001} position={[x, y, BLIND_Z]} material={wood} castShadow={false} />
      ))}
      <RBox args={[width, 0.017, SLAT.depth + 0.004]} radius={0.003} position={[x, bar, BLIND_Z]} material={wood} castShadow={false} />
      {cords.flatMap((cx) =>
        [-1, 1].map((s) => (
          <mesh key={`${cx}-${s}`} position={[cx, (top - 0.055 + bar) / 2, BLIND_Z + s * (SLAT.depth / 2 - 0.003)]} material={cord}>
            <boxGeometry args={[0.0035, top - 0.055 - bar, 0.0012]} />
          </mesh>
        )),
      )}
      {/* 줄 손잡이 */}
      <mesh position={[x + width / 2 - 0.05, top - 0.055 - 0.21, BLIND_Z + 0.03]} material={cord}>
        <cylinderGeometry args={[0.0014, 0.0014, 0.42, 6]} />
      </mesh>
      <RBox args={[0.012, 0.03, 0.012]} radius={0.004} position={[x + width / 2 - 0.05, top - 0.055 - 0.43, BLIND_Z + 0.03]} material={wood} castShadow={false} />
    </>
  );
}

/** 롤스크린 치수: 창 몰딩을 덮는 폭, 위에서 58% 내려옴 */
function rollerParts(hole: Hole, room: Room) {
  const top = Math.min(M(hole.v1) + 0.05, M(room.wallHeight) - 0.044);
  return {
    x: M(hole.u0 + hole.u1) / 2,
    width: M(hole.u1 - hole.u0) + 0.06,
    top,
    bottom: M(hole.v1) - M(hole.v1 - hole.v0) * ROLLER_DROP,
  };
}

/** 롤스크린의 반투명 원단 */
export function RollerScreen({ win, hole, room }: { win: WindowOpening; hole: Hole; room: Room }) {
  const { x, width, top, bottom } = rollerParts(hole, room);
  const material = useSheer(win, 'roller');
  const geometry = useGeometry(() => {
    const [a, b] = [x - width / 2, x + width / 2];
    const g = new BufferGeometry();
    const uv = (px: number, py: number) => [0.2 + (0.6 * (px - M(hole.u0))) / M(hole.u1 - hole.u0), 0.2 + (0.6 * (py - M(hole.v0))) / M(hole.v1 - hole.v0)];
    g.setAttribute('position', new Float32BufferAttribute([a, bottom, BLIND_Z, b, bottom, BLIND_Z, b, top, BLIND_Z, a, top, BLIND_Z], 3));
    g.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setAttribute('uv', new Float32BufferAttribute([uv(a, bottom), uv(b, bottom), uv(b, top), uv(a, top)].flat(), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return plainCloth(g);
  }, [x, width, top, bottom, hole.u0, hole.u1, hole.v0, hole.v1]);
  return <mesh geometry={geometry} material={material} renderOrder={3} />;
}

/** 롤스크린의 카세트(상단 박스)와 하단 알루미늄 바, 볼체인 */
export function RollerParts({ hole, room }: { hole: Hole; room: Room }) {
  const { x, width, top, bottom } = rollerParts(hole, room);
  const white = paintMat('#f4f3f0', 0.4);
  const chain = x + width / 2 + 0.008;
  return (
    <>
      <RBox args={[width + 0.03, 0.075, 0.07]} radius={0.012} position={[x, top + 0.005, BLIND_Z - 0.004]} material={white} castShadow={false} />
      <RBox args={[width, 0.024, 0.012]} radius={0.004} position={[x, bottom, BLIND_Z]} material={metalMat('#c9ccd1')} castShadow={false} />
      <mesh position={[chain, top - 0.33, BLIND_Z + 0.02]} material={paintMat('#d9dadc', 0.5)}>
        <cylinderGeometry args={[0.0016, 0.0016, 0.6, 6]} />
      </mesh>
    </>
  );
}

/**
 * 천의 그림자 재질. 그림자 맵의 칸을 걸러 햇빛이 일부만 새게 한다. 가로 uv 는 주름 번호.
 * 그림자를 읽는 셰이더(sunShadowGlsl)가 늘 2×2 칸을 함께 읽으므로, 무늬가 보이지 않고 고르게 옅은 그늘이 된다.
 */
function clothShadow(name: string, discard: string) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying float vPleat;\nvoid main() {\n  vPleat = uv.x;');
    shader.fragmentShader = shader.fragmentShader.replace(
      'void main() {',
      `varying float vPleat;
void main() {
  ivec2 cell = ivec2( gl_FragCoord.xy ) & 1;
  float off = abs( fract( vPleat ) - 0.5 );
  ${discard}`,
    );
  };
  m.customProgramCacheKey = () => name;
  return m;
}
const SHADOW: Record<Cloth, MeshDepthMaterial> = {
  // 얇은 천: 햇빛의 3/4 이 지나고, 주름이 접힌 자리는 절반
  sheer: clothShadow('sheer-shadow', 'if ( cell.x + cell.y == 1 || ( off > 0.06 && cell.x + cell.y == 2 ) ) discard;'),
  // 암막: 여덟 칸 가운데 한 칸만 새어 1/8 쯤
  blackout: clothShadow('blackout-shadow', 'ivec2 pair = ( ivec2( gl_FragCoord.xy ) >> 1 ) & 1; if ( pair.x == pair.y && cell.x + cell.y == 2 ) discard;'),
};

/** 커튼 한 폭의 그림자 */
function DrapeShadow({ drape, top }: { drape: Drape; top: number }) {
  const { from, to, pleats, z, cloth } = drape;
  const [a, b] = [M(from), M(to)];
  const geometry = useGeometry(() => {
    const g = new PlaneGeometry(b - a, top - HEM);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * pleats);
    return g;
  }, [a, b, top, pleats]);
  return <mesh geometry={geometry} position={[(a + b) / 2, (top + HEM) / 2, M(z)]} material={shadowOnlyMat()} customDepthMaterial={SHADOW[cloth]} castShadow />;
}

/** 햇빛 그림자 전용: 벽이 잘려 커튼이 안 보여도 바닥에 커튼·살 그림자가 생김 */
export function TreatmentShadow(props: Props) {
  const { win, hole, room } = props;
  const drapes = useDrapes(props);
  const mat = shadowOnlyMat();
  const box = (key: string, position: V3, size: V3, tilt = 0) => (
    <mesh key={key} position={position} rotation={[tilt, 0, 0]} material={mat} castShadow>
      <boxGeometry args={size} />
    </mesh>
  );
  // 천의 바깥 옆면: 해가 벽과 나란할 때 천과 벽 사이로 샌 빛이 옆 벽에 가는 줄로 맺히지 않게 막음
  const side = (x: number, y0: number, y1: number, z: number) => box(`side-${x}`, [x, (y0 + y1) / 2, z / 2], [0.006, y1 - y0, z]);
  if (isCurtain(treatmentOf(win))) {
    const top = M(room.wallHeight) - 0.02;
    // 두 겹이면 앞쪽 천의 옆을 막음
    const [left, right] = drapes.slice(-2);
    return (
      <>
        <Merged>
          {side(M(left.from), HEM, top, M(left.z))}
          {side(M(right.to), HEM, top, M(right.z))}
        </Merged>
        {drapes.map((d, k) => (
          <DrapeShadow key={k} drape={d} top={top} />
        ))}
      </>
    );
  }
  if (win.treatment === 'blind') {
    const { x, width, top, slats, stack, bar } = blindParts(hole, room);
    return (
      <Merged>
        {box('head', [x, top - 0.0275, BLIND_Z], [width, 0.055, 0.05])}
        {slats.map((y, i) => box(`s${i}`, [x, y, BLIND_Z], [width, SLAT.thick, SLAT.depth], SLAT.tilt))}
        {box('stack', [x, (stack[0] + bar) / 2, BLIND_Z], [width, stack[0] - bar + 0.02, SLAT.depth])}
        {side(x - width / 2, bar, top, BLIND_Z)}
        {side(x + width / 2, bar, top, BLIND_Z)}
      </Merged>
    );
  }
  if (win.treatment === 'roller') {
    const { x, width, top, bottom } = rollerParts(hole, room);
    return (
      <Merged>
        {box('screen', [x, (top + bottom) / 2, BLIND_Z], [width, top - bottom, 0.004])}
        {side(x - width / 2, bottom, top, BLIND_Z)}
        {side(x + width / 2, bottom, top, BLIND_Z)}
      </Merged>
    );
  }
  return null;
}
