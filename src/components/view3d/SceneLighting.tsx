import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BackSide,
  BoxGeometry,
  Color,
  DoubleSide,
  FrontSide,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PMREMGenerator,
  Scene,
  Vector3,
  type DirectionalLight,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { floorShownColor } from '../../data/interiorCatalog';
import { ceilingPlan, lightSlots } from '../../lib/ceiling';
import { floorLampShade } from '../../lib/furnitureSize';
import { roomLight } from '../../lib/roomLight';
import { computeSun } from '../../lib/sun';
import { createTexture, lampShadeTexture } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import { curtainOver } from '../../lib/treatments';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import type { Furniture, Room, WindowOpening } from '../../types/layout';
import { useCeilingLight } from './ceilingLight';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { LAMP_COLOR } from './lampColor';
import { useLook } from './look';
import { lampConeMat, metalMat } from './materials';
import { RBox, type V3 } from './parts';
import { RoomProbe } from './RoomProbe';
import { DIFFUSE_ONLY } from './shaderTuning';
import { requestShadowUpdate } from './shadowUpdate';

RectAreaLightUniformsLib.init();

const SUN_DISTANCE = 10;
/** 태양 그림자 범위에 더하는 여유 (m): 벽 두께와 창틀이 잘리지 않게 */
const SUN_MARGIN = { side: 0.24, depth: 0.5 };
/**
 * 반그림자가 거리에 따라 번지는 정도 (가린 물체에서 1m 떨어질 때마다 번지는 반지름 m).
 * 실제 해는 0.005 지만, 창밖 하늘과 이중창을 거친 빛처럼 보이도록 넓게 잡음
 */
const PENUMBRA = 0.021;

/**
 * 태양 그림자 카메라를 방 상자(바닥~천장)에 꼭 맞춤.
 * 여덟 모서리를 해가 보는 화면에 비춰 본 크기만 담으므로, 같은 해상도로도 그림자 한 칸이 절반 가까이 작아진다.
 */
function sunFrustum(direction: readonly [number, number, number], W: number, D: number, H: number) {
  const back = new Vector3(...direction).normalize();
  const right = new Vector3(0, 1, 0).cross(back).normalize();
  const up = new Vector3().crossVectors(back, right);
  const [lo, hi] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
  const p = new Vector3();
  for (const x of [-W / 2, W / 2]) for (const y of [0, H]) for (const z of [-D / 2, D / 2]) {
    p.set(x, y, z);
    const q = new Vector3(p.dot(right), p.dot(up), p.dot(back));
    lo.min(q);
    hi.max(q);
  }
  // 가로·세로를 같게 해 반그림자가 한쪽으로 길쭉해지지 않게
  const half = Math.max(hi.x - lo.x, hi.y - lo.y) / 2 + SUN_MARGIN.side;
  const [cx, cy] = [(hi.x + lo.x) / 2, (hi.y + lo.y) / 2];
  return {
    left: cx - half,
    right: cx + half,
    top: cy + half,
    bottom: cy - half,
    near: Math.max(0.1, SUN_DISTANCE - hi.z - SUN_MARGIN.depth),
    far: SUN_DISTANCE - lo.z + SUN_MARGIN.depth,
    size: half * 2,
  };
}

/** 실사 렌더에 알려 주는 표시: 빛나는 갓 · 전구 · 아래만 비추는 등 */
const SHADE: { trace: TraceTag } = { trace: 'shade' };
const BULB: { trace: TraceTag } = { trace: 'bulb' };
const DOWN: { trace: TraceTag } = { trace: 'down' };

/** 가구 위 로컬 좌표에 붙는 그룹 */
function OnFurniture({ host, room, local, children }: { host: Furniture; room: Room; local: [number, number, number]; children: ReactNode }) {
  const [x, z] = toWorld(host.x, host.y, room);
  const rotY = (-host.rotation * Math.PI) / 180;
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <group position={local}>{children}</group>
    </group>
  );
}

/** 침대 옆 스탠드: 황동 받침 + 패브릭 드럼 갓(전구 높이가 가장 밝게 발광) */
function StandLamp({ on }: { on: boolean }) {
  const glow = useMemo(() => createTexture(lampShadeTexture()), []);
  useEffect(() => () => glow.dispose(), [glow]);
  const brass = metalMat('#b08d57');
  return (
    <>
      <mesh position={[0, 0.008, 0]} material={brass} castShadow receiveShadow>
        <cylinderGeometry args={[0.065, 0.072, 0.016, 32]} />
      </mesh>
      <mesh position={[0, 0.15, 0]} material={brass} castShadow>
        <cylinderGeometry args={[0.006, 0.006, 0.28, 10]} />
      </mesh>
      <mesh position={[0, 0.29, 0]}>
        <sphereGeometry args={[0.026, 16, 12]} />
        <meshStandardMaterial color="#fff6e8" emissive={LAMP_COLOR} emissiveIntensity={on ? 4 : 0} userData={BULB} />
      </mesh>
      <mesh position={[0, 0.32, 0]}>
        <cylinderGeometry args={[0.09, 0.115, 0.16, 40, 1, true]} />
        <meshStandardMaterial color="#f3e9d8" emissive={LAMP_COLOR} emissiveMap={glow} emissiveIntensity={on ? 1.5 : 0} roughness={0.95} side={DoubleSide} userData={SHADE} />
      </mesh>
      {/* 갓 위·아래 테두리 */}
      {[
        [0.4, 0.09],
        [0.24, 0.115],
      ].map(([y, r]) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={brass}>
          <torusGeometry args={[r, 0.0022, 6, 40]} />
        </mesh>
      ))}
      <pointLight position={[0, 0.3, 0]} color={LAMP_COLOR} intensity={on ? 2.6 : 0} distance={5} decay={2} />
    </>
  );
}

/** 데스크 조명: 꺾인 금속 암 + 아래를 비추는 갓 */
function DeskLamp({ on }: { on: boolean }) {
  const arm = metalMat('#2f343b');
  return (
    <>
      <mesh position={[0, 0.01, 0]} material={arm} castShadow receiveShadow>
        <cylinderGeometry args={[0.06, 0.065, 0.02, 28]} />
      </mesh>
      <RBox args={[0.016, 0.34, 0.016]} radius={0.006} position={[0.03, 0.18, 0.02]} rotation={[0.12, 0, -0.18]} material={arm} />
      <RBox args={[0.016, 0.24, 0.016]} radius={0.006} position={[0.12, 0.38, 0.06]} rotation={[0.35, 0, -1.05]} material={arm} />
      <group position={[0.2, 0.37, 0.1]} rotation={[0.25, 0, -0.35]}>
        <mesh position={[0, -0.02, 0]} material={lampConeMat('#2f343b')} castShadow>
          <cylinderGeometry args={[0.025, 0.065, 0.09, 28, 1, true]} />
        </mesh>
        <mesh position={[0, -0.055, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.058, 28]} />
          <meshStandardMaterial color="#fff6e8" emissive={LAMP_COLOR} emissiveIntensity={on ? 3.2 : 0} userData={BULB} />
        </mesh>
        <pointLight position={[0, -0.09, 0]} color={LAMP_COLOR} intensity={on ? 1.5 : 0} distance={3} decay={2} userData={DOWN} />
      </group>
    </>
  );
}

/** 장스탠드 불빛 (갓·전구의 발광은 가구 모델이 맡음) */
function FloorLampLight({ host, room, on }: { host: Furniture; room: Room; on: boolean }) {
  const [x, z] = toWorld(host.x, host.y, room);
  const shade = floorLampShade(M(host.w), M(host.h));
  return <pointLight position={[x, shade.y - shade.height * 0.15, z]} color={LAMP_COLOR} intensity={on ? 3.2 : 0} distance={6} decay={2} />;
}

/**
 * 창 크기 그대로의 면광원: 직사광이 없어도 창가가 밝고 안쪽으로 갈수록 어두워지는 확산광,
 * 마루에 비치는 창 반사를 만든다. 밤에는 꺼짐.
 */
function WindowSkyLight({ win, room, color, intensity }: { win: WindowOpening; room: Room; color: string; intensity: number }) {
  const t = wallTransform(win.wall, room);
  const [u0, u1] = wallSpan(win.offset, win.width, t.length, t.flip);
  return (
    <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
      <rectAreaLight
        // 매입된 개구부 안쪽: 창턱과 옆면에도 하늘빛이 걸리되, 가장자리에서 띄워 새하얗게 날아가지 않게 함
        position={[M((u0 + u1) / 2), M(win.sillHeight + win.height / 2), -0.05]}
        rotation={[0, Math.PI, 0]}
        width={Math.max(0.2, M(win.width) - 0.3)}
        height={Math.max(0.2, M(win.height) - 0.3)}
        color={color}
        intensity={intensity}
      />
    </group>
  );
}

/** 천장등 하나가 아래로 비추는 빛 (그림자 없음). 천장을 태우지 않도록 전구가 아니라 아래를 향한 넓은 스포트로 */
function CeilingSpot({ x, y, z, color, intensity, angle }: { x: number; y: number; z: number; color: string; intensity: number; angle: number }) {
  const target = useMemo(() => new Object3D(), []);
  return (
    <>
      <primitive object={target} position={[x, 0, z]} />
      <spotLight position={[x, y, z]} target={target} color={color} intensity={intensity} angle={angle} penumbra={1} decay={2} />
    </>
  );
}

/** 밤 실내를 본뜬 환경: 어두운 웜톤 방 + 천장 간접등 띠 + 스탠드 + 남색 창 */
function nightInterior() {
  const scene = new Scene();
  const box = new BoxGeometry();
  const materials: MeshBasicMaterial[] = [];
  const panel = (color: string, power: number, pos: [number, number, number], size: [number, number, number], inside = false) => {
    const m = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: inside ? BackSide : FrontSide });
    materials.push(m);
    const mesh = new Mesh(box, m);
    mesh.position.set(...pos);
    mesh.scale.set(...size);
    scene.add(mesh);
  };
  panel('#85715d', 0.5, [0, 0, 0], [10, 6, 10], true);
  panel('#d9cdbd', 0.85, [0, 2.96, 0], [9.8, 0.06, 9.8]);
  panel('#6b4a30', 0.4, [0, -2.9, 0], [9.8, 0.1, 9.8]);
  panel('#ffbe7a', 7, [0, 2.9, -4.6], [8.5, 0.12, 0.5]);
  panel('#ffbe7a', 7, [0, 2.9, 4.6], [8.5, 0.12, 0.5]);
  panel('#ffad5c', 9, [-3.6, -0.6, -4], [0.9, 1, 0.9]);
  panel('#1c2c5e', 0.9, [4.9, 0.4, 0], [0.1, 2.6, 3.4]);
  return {
    scene,
    dispose: () => {
      box.dispose();
      materials.forEach((m) => m.dispose());
    },
  };
}

/** 외부 HDRI 없이 코드로 만든 실내 환경맵 (낮 = Three.js RoomEnvironment, 밤 = 전구색 실내) */
function bakeEnvironment(gl: WebGLRenderer, night: boolean): Texture {
  const pmrem = new PMREMGenerator(gl);
  let tex: Texture;
  if (night) {
    const source = nightInterior();
    tex = pmrem.fromScene(source.scene, 0.035).texture;
    source.dispose();
  } else {
    const source = new RoomEnvironment();
    tex = pmrem.fromScene(source, 0.04).texture;
    source.dispose();
  }
  pmrem.dispose();
  return tex;
}

/**
 * 목재·금속·유리·벽면에 은은한 간접광과 반사를 주는 환경 조명(IBL). 낮·밤 두 장을 한 번씩만 굽고 바꿔 끼움.
 * 첫 화면에는 지금 시간대 것만 굽고, 나머지는 화면이 뜬 뒤 여유 있을 때 준비해 시간 슬라이더가 끊기지 않게 함
 */
function useInteriorEnvironment(night: boolean, intensity: number, enabled: boolean) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const maps = useRef(new Map<boolean, Texture>());

  useLayoutEffect(() => {
    if (!enabled) return;
    const baked = maps.current;
    if (!baked.has(night)) baked.set(night, bakeEnvironment(gl, night));
    scene.environment = baked.get(night) ?? null;
    scene.environmentIntensity = intensity;
  }, [gl, scene, night, intensity, enabled]);

  useEffect(() => {
    const baked = maps.current;
    const timer = window.setTimeout(() => {
      for (const n of [false, true]) if (!baked.has(n)) baked.set(n, bakeEnvironment(gl, n));
    }, 4000);
    return () => {
      window.clearTimeout(timer);
      scene.environment = null;
      baked.forEach((t) => t.dispose());
      baked.clear();
    };
  }, [gl, scene]);
}

/**
 * 태양광(DirectionalLight)·하늘 반사광(Hemisphere)·실내 조명·노출.
 * 그림자를 만드는 광원은 태양 하나뿐이고, 천장등과 바닥에 되튄 빛은 그림자 없는 보조광이다.
 * 방위·시간에 따라 태양 각도와 색이 바뀌고, 저녁에는 천장등(자동 점등)과 스탠드·데스크 조명이 켜진다.
 */
export function SceneLighting() {
  const gl = useThree((s) => s.gl);
  const hour = useLayoutStore((s) => s.hour);
  const facing = useLayoutStore((s) => s.facing);
  const interior = useLayoutStore((s) => s.interior);
  const room = useLayoutStore((s) => s.room);
  const furniture = useLayoutStore((s) => s.furniture);
  const openings = useLayoutStore((s) => s.openings);
  const high = useUiStore((s) => s.quality === 'high');
  const inside = useLook() === 'inside';
  const { level, type, color: light, cove } = useCeilingLight();

  const sun = useMemo(() => computeSun(hour, facing), [hour, facing]);
  const floor = floorShownColor(interior);
  const fill = useMemo(
    () => roomLight({ sun, room, openings, light, cove, floor, type, level, inside }),
    [sun, room, openings, light, cove, floor, type, level, inside],
  );
  const slots = useMemo(() => lightSlots(ceilingPlan(room, openings, type)), [room, openings, type]);
  const night = sun.isNight;
  const lampOn = interior.lampOn || night;
  const nightstand = furniture.find((f) => f.type === 'nightstand');
  const desk = furniture.find((f) => f.type === 'desk') ?? furniture.find((f) => f.type === 'cornerDesk');
  // 장스탠드 불빛 자리는 하나. 협탁·책상이 없어 비는 자리에는 두 번째·세 번째 장스탠드가 들어감
  const floorLamps = furniture.filter((f) => f.type === 'floorLamp');
  const lampSlot = () => {
    const host = floorLamps.shift();
    return host ? <FloorLampLight host={host} room={room} on={lampOn} /> : <pointLight intensity={0} />;
  };
  // 창 확산광은 가장 큰 창 하나만 계산 (면광원은 비싸서 개수를 늘리면 노트북·휴대폰 프레임이 크게 떨어짐)
  const mainWindow = openings
    .filter((o): o is WindowOpening => o.kind === 'window')
    .sort((a, b) => b.width * b.height - a.width * a.height)[0] as WindowOpening | undefined;
  // 가구 위 스탠드 자리: 창가 커튼이 지나가면 그 앞으로 비켜 놓음 (r = 스탠드 반지름)
  const lampSpot = (host: Furniture, x: number, z: number, r: number): V3 => {
    const [back, right, front, left] = curtainOver(host, room, openings).map((v) => (v ? M(v) + r : 0));
    const fit = (v: number, half: number, lo: number, hi: number) => Math.min(half - Math.max(0.07, hi), Math.max(v, Math.max(0.07, lo) - half));
    return [fit(x, M(host.w) / 2, left, right), M(host.h), fit(z, M(host.d) / 2, back, front)];
  };
  const H = M(room.wallHeight);
  const sunPos = sun.direction.map((v) => v * SUN_DISTANCE) as [number, number, number];
  const frustum = useMemo(() => sunFrustum(sun.direction, M(room.width), M(room.depth), H), [sun.direction, room.width, room.depth, H]);
  const mapSize = high ? 2048 : 1024;
  const sunRef = useRef<DirectionalLight>(null);
  useEffect(() => {
    // 그림자 카메라 범위는 prop 만 바꾸면 투영 행렬이 갱신되지 않으므로 직접 갱신
    sunRef.current?.shadow.camera.updateProjectionMatrix();
    requestShadowUpdate();
  }, [frustum, mapSize]);

  // 시간대에 따라 노출을 자연스럽게 조절 (Canvas gl 속성에 넣으면 다시 렌더될 때 덮어써지므로 여기서만 설정)
  useLayoutEffect(() => {
    gl.toneMappingExposure = sun.exposure;
  }, [gl, sun.exposure]);

  // 반사 환경: 전체뷰는 스튜디오처럼 고른 빛, 실내뷰는 지금 방을 본떠 구운 것 (처음 들어갈 때 만들고 계속 둠)
  const [probe] = useState(() => new Scene());
  const probed = useRef(false);
  probed.current ||= inside;
  useInteriorEnvironment(night, fill.environment, !inside);
  const scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    if (!inside) return;
    scene.environment = probe.environment;
    scene.environmentIntensity = fill.environment;
  }, [inside, scene, probe, fill.environment]);

  return (
    <>
      {probed.current && <RoomProbe holder={probe} />}
      <hemisphereLight color={fill.hemi.sky} groundColor={fill.hemi.ground} intensity={fill.hemi.intensity} />
      <ambientLight color={fill.ambient.color} intensity={fill.ambient.intensity} />

      {/* 창 방향에서 들어오는 주광 (화질을 바꾸면 그림자 맵을 새 크기로 다시 만들도록 key 지정) */}
      <directionalLight
        key={`sun-${mapSize}`}
        ref={sunRef}
        castShadow
        position={sunPos}
        color={sun.sunColor}
        intensity={sun.sunIntensity}
        shadow-mapSize={[mapSize, mapSize]}
        shadow-camera-left={frustum.left}
        shadow-camera-right={frustum.right}
        shadow-camera-top={frustum.top}
        shadow-camera-bottom={frustum.bottom}
        shadow-camera-near={frustum.near}
        shadow-camera-far={frustum.far}
        shadow-bias={-0.0004}
        shadow-normalBias={(frustum.size / mapSize) * 4}
        // 셰이더(shaderTuning)는 이 값을 "깊이 차이 1 이 번지는 폭"으로 씀
        shadow-radius={(PENUMBRA * (frustum.far - frustum.near)) / frustum.size}
      />

      {/* 광원 개수가 바뀌면 모든 셰이더를 다시 컴파일하므로, 창·스탠드·책상·장스탠드가 없으면 밝기 0인 광원으로 개수를 유지 */}
      {mainWindow ? <WindowSkyLight win={mainWindow} room={room} color={sun.sky} intensity={fill.window} /> : <rectAreaLight intensity={0} />}

      {/* 천장등: 기구 모양과 발광면은 Ceiling, 여기서는 방으로 퍼지는 빛만. 벽 위쪽을 물들이는 간접광은 RoomShell */}
      {slots.map(([x, z], i) => (
        <CeilingSpot key={i} x={x} y={H - 0.02} z={z} color={light} intensity={fill.spot} angle={type === 'linear' ? 1.4 : 1.2} />
      ))}
      <pointLight position={fill.bounce.position} color={fill.bounce.color} intensity={fill.bounce.intensity} decay={fill.bounce.decay} distance={inside ? DIFFUSE_ONLY : 0} />

      {lampSlot()}
      {nightstand ? (
        <OnFurniture host={nightstand} room={room} local={lampSpot(nightstand, -M(nightstand.w) * 0.18, -M(nightstand.d) * 0.12, 0.12)}>
          <StandLamp on={lampOn} />
        </OnFurniture>
      ) : (
        lampSlot()
      )}
      {desk ? (
        // ㄱ자 책상은 두 상판이 만나는 구석에 놓고 갓이 앉는 쪽을 향하게 함
        <OnFurniture host={desk} room={room} local={lampSpot(desk, (desk.type === 'desk' ? -1 : 1) * (M(desk.w) / 2 - 0.12), -M(desk.d) / 2 + 0.12, 0.085)}>
          <group rotation={[0, desk.type === 'desk' ? 0 : (-Math.PI * 3) / 4, 0]}>
            <DeskLamp on={lampOn} />
          </group>
        </OnFurniture>
      ) : (
        lampSlot()
      )}
    </>
  );
}
