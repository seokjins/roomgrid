import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  DoubleSide,
  MathUtils,
  Object3D,
  type AmbientLight,
  type DirectionalLight,
  type HemisphereLight,
  type MeshStandardMaterial,
  type PointLight,
  type RectAreaLight,
  type SpotLight,
} from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { floorShownColor, wallShownColor } from '../../data/interiorCatalog';
import { ceilingPlan, lightSlots } from '../../lib/ceiling';
import { lightness } from '../../lib/colors';
import { floorLampShade } from '../../lib/furnitureSize';
import { wallBoxes } from '../../lib/innerWalls';
import { roomLight } from '../../lib/roomLight';
import { SUN_DISTANCE, sunFrame } from '../../lib/sunShadow';
import { createTexture, lampShadeTexture } from '../../lib/textures';
import type { TraceTag } from '../../lib/trace/tags';
import { curtainOver } from '../../lib/treatments';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import type { Furniture, Room, WindowOpening } from '../../types/layout';
import { useCeilingLight } from './ceilingLight';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { useDaylight } from './daylight';
import { useSceneEnvironment } from './environment';
import { LAMP_COLOR } from './lampColor';
import { useLook } from './look';
import { lampConeMat, metalMat } from './materials';
import { RBox, type V3 } from './parts';
import { DIFFUSE_ONLY } from './shaderTuning';
import { requestShadowUpdate } from './shadowUpdate';
import { fitShadowMap, freeShadowMaps, sunMapSize } from './sunMap';
import { WALL_T } from './wallMarks';

RectAreaLightUniformsLib.init();

/** 실사 렌더에 알려 주는 표시: 빛나는 갓 · 전구 · 아래만 비추는 등 */
const SHADE: { trace: TraceTag } = { trace: 'shade' };
const BULB: { trace: TraceTag } = { trace: 'bulb' };
const DOWN: { trace: TraceTag } = { trace: 'down' };

/** 스탠드가 켜진 정도에 맞춰 전구·갓·불빛의 밝기를 바꿈. [객체, 다 켰을 때의 밝기] */
function useLampGlow() {
  const parts = useRef(new Map<MeshStandardMaterial | PointLight, number>());
  useDaylight(({ lamp }) => {
    parts.current.forEach((power, part) => {
      if ('emissiveIntensity' in part) part.emissiveIntensity = power * lamp;
      else part.intensity = power * lamp;
    });
  }, []);
  /** ref 에 넣어 두면 그 객체가 power 까지 밝아짐 */
  return useMemo(() => {
    const refs = new Map<number, (part: MeshStandardMaterial | PointLight | null) => void>();
    return (power: number) => {
      let ref = refs.get(power);
      if (!ref) {
        let mine: MeshStandardMaterial | PointLight | null = null;
        ref = (part) => {
          if (mine) parts.current.delete(mine);
          if (part) parts.current.set(part, power);
          mine = part;
        };
        refs.set(power, ref);
      }
      return ref;
    };
  }, []);
}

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
function StandLamp() {
  const lit = useLampGlow();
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
        <meshStandardMaterial ref={lit(4)} color="#fff6e8" emissive={LAMP_COLOR} userData={BULB} />
      </mesh>
      <mesh position={[0, 0.32, 0]}>
        <cylinderGeometry args={[0.09, 0.115, 0.16, 40, 1, true]} />
        <meshStandardMaterial ref={lit(1.5)} color="#f3e9d8" emissive={LAMP_COLOR} emissiveMap={glow} roughness={0.95} side={DoubleSide} userData={SHADE} />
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
      <pointLight ref={lit(2.6)} position={[0, 0.3, 0]} color={LAMP_COLOR} distance={5} decay={2} />
    </>
  );
}

/** 데스크 조명: 꺾인 금속 암 + 아래를 비추는 갓 */
function DeskLamp() {
  const lit = useLampGlow();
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
          <meshStandardMaterial ref={lit(3.2)} color="#fff6e8" emissive={LAMP_COLOR} userData={BULB} />
        </mesh>
        <pointLight ref={lit(1.5)} position={[0, -0.09, 0]} color={LAMP_COLOR} distance={3} decay={2} userData={DOWN} />
      </group>
    </>
  );
}

/** 장스탠드 불빛 (갓·전구의 발광은 가구 모델이 맡음) */
function FloorLampLight({ host, room }: { host: Furniture; room: Room }) {
  const lit = useLampGlow();
  const [x, z] = toWorld(host.x, host.y, room);
  const shade = floorLampShade(M(host.w), M(host.h));
  return <pointLight ref={lit(3.2)} position={[x, shade.y - shade.height * 0.15, z]} color={LAMP_COLOR} distance={6} decay={2} />;
}

/**
 * 창 크기 그대로의 면광원: 직사광이 없어도 창가가 밝고 안쪽으로 갈수록 어두워지는 확산광,
 * 마루에 비치는 창 반사를 만든다. 밤에는 꺼짐.
 */
function WindowSkyLight({ win, room, light }: { win: WindowOpening; room: Room; light: RefObject<RectAreaLight> }) {
  const t = wallTransform(win.wall, room);
  const [u0, u1] = wallSpan(win.offset, win.width, t.length, t.flip);
  return (
    <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
      <rectAreaLight
        ref={light}
        // 매입된 개구부 안쪽: 창턱과 옆면에도 하늘빛이 걸리되, 가장자리에서 띄워 새하얗게 날아가지 않게 함
        position={[M((u0 + u1) / 2), M(win.sillHeight + win.height / 2), -0.05]}
        rotation={[0, Math.PI, 0]}
        width={Math.max(0.2, M(win.width) - 0.3)}
        height={Math.max(0.2, M(win.height) - 0.3)}
      />
    </group>
  );
}

/** 천장등 하나가 아래로 비추는 빛 (그림자 없음). 천장을 태우지 않도록 전구가 아니라 아래를 향한 넓은 스포트로 */
function CeilingSpot({ x, y, z, color, angle, light }: { x: number; y: number; z: number; color: string; angle: number; light: (l: SpotLight | null) => void }) {
  const target = useMemo(() => new Object3D(), []);
  return (
    <>
      <primitive object={target} position={[x, 0, z]} />
      <spotLight ref={light} position={[x, y, z]} target={target} color={color} angle={angle} penumbra={1} decay={2} />
    </>
  );
}

/** 방 안에서 볼 때 직사광 세기에 곱하는 값. 햇살이 닿은 책상과 마루가 하얗게 날아가지 않고 무늬가 남도록 낮춤. 골든아워에는 더 낮춰 앰버·골드빛이 살아나게 */
const indoorSun = (golden: number) => 0.82 - 0.24 * golden;
/** 밝은 타일·대리석 바닥은 햇살이 조금만 세도 하얗게 날아가 줄눈과 결이 사라지므로, 바닥이 밝을수록 직사광을 더 낮춤 */
const glareCut = (floor: string) => 1 - 0.38 * MathUtils.smoothstep(lightness(floor), 0.68, 0.9);
/** 골든아워에는 노출을 조금 내려 그늘은 깊어지고 햇살이 닿은 벽만 또렷하게 떠오르게 */
const indoorExposure = (golden: number) => 1 - 0.15 * golden;

/**
 * 태양광(DirectionalLight)·하늘 반사광(Hemisphere)·실내 조명·노출.
 * 그림자를 만드는 광원은 태양 하나뿐이고, 천장등과 바닥에 되튄 빛은 그림자 없는 보조광이다.
 * 시간에 따라 바뀌는 값은 모두 아래 useDaylight 한 곳에서 광원에 바로 써 넣는다. 재생 중에도 이 컴포넌트는 다시 그려지지 않는다.
 */
export function SceneLighting({ shadowSize }: { shadowSize: number }) {
  const gl = useThree((s) => s.gl);
  const mapSize = Math.min(shadowSize, gl.capabilities.maxTextureSize);
  const scene = useThree((s) => s.scene);
  const interior = useLayoutStore((s) => s.interior);
  const room = useLayoutStore((s) => s.room);
  const furniture = useLayoutStore((s) => s.furniture);
  const openings = useLayoutStore(selectRoomOpenings);
  const inside = useLook() === 'inside';
  const { type, color: light, cove, coveOn } = useCeilingLight();
  const floor = floorShownColor(interior);
  const wall = wallShownColor(interior);
  const walls = useMemo(() => wallBoxes(room, furniture), [room, furniture]);
  const slots = useMemo(() => lightSlots(ceilingPlan(room, openings, type, coveOn)), [room, openings, type, coveOn]);

  const sunRef = useRef<DirectionalLight>(null);
  const [sunTarget] = useState(() => new Object3D());
  const skyRef = useRef<HemisphereLight>(null);
  const ambientRef = useRef<AmbientLight>(null);
  const windowRef = useRef<RectAreaLight>(null);
  const bounceRef = useRef<PointLight>(null);
  const spots = useRef(new Set<SpotLight>());

  useSceneEnvironment(inside);
  useDaylight(
    ({ hour, sun, level }) => {
      const fill = roomLight({ sun, room, openings, light, cove, floor, wall, coveOn, level, inside, walls });
      const golden = MathUtils.smoothstep(hour, 15.5, 17.5) * (1 - sun.nightAmount);
      gl.toneMappingExposure = sun.exposure * (inside ? indoorExposure(golden) : 1);
      scene.environmentIntensity = fill.environment;
      skyRef.current?.color.set(fill.hemi.sky);
      skyRef.current?.groundColor.set(fill.hemi.ground);
      if (skyRef.current) skyRef.current.intensity = fill.hemi.intensity;
      ambientRef.current?.color.set(fill.ambient.color);
      if (ambientRef.current) ambientRef.current.intensity = fill.ambient.intensity;
      windowRef.current?.color.set(sun.sky);
      if (windowRef.current) windowRef.current.intensity = fill.window;
      spots.current.forEach((s) => (s.intensity = fill.spot));
      const bounce = bounceRef.current;
      if (bounce) {
        bounce.position.set(...fill.bounce.position);
        bounce.color.set(fill.bounce.color);
        bounce.intensity = fill.bounce.intensity;
        bounce.decay = fill.bounce.decay;
      }
      const key = sunRef.current;
      if (!key) return;
      const size = sunMapSize(mapSize);
      const frame = sunFrame(sun, room, openings, inside, WALL_T, size);
      const [x, y, z] = sun.direction;
      key.position.set(x * SUN_DISTANCE, y * SUN_DISTANCE, z * SUN_DISTANCE);
      key.color.set(sun.sunColor);
      // 실내뷰에서 해가 드는 창이 없으면 직사광 계산을 통째로 건너뜀
      key.intensity = frame ? sun.sunIntensity * (inside ? indoorSun(golden) * glareCut(floor) : 1) : 0;
      if (frame) fitShadowMap(key, frame, size, inside);
    },
    [gl, scene, room, openings, light, cove, floor, wall, coveOn, inside, mapSize, walls],
  );

  // 화질을 바꾸거나 실내뷰를 드나들면 그림자 맵의 칸 수·범위가 달라짐
  useEffect(() => requestShadowUpdate(), [inside, mapSize]);
  useEffect(() => freeShadowMaps, []);

  const nightstand = furniture.find((f) => f.type === 'nightstand');
  const desk = furniture.find((f) => f.type === 'desk') ?? furniture.find((f) => f.type === 'cornerDesk');
  // 장스탠드 불빛 자리는 하나. 협탁·책상이 없어 비는 자리에는 두 번째·세 번째 장스탠드가 들어감
  const floorLamps = furniture.filter((f) => f.type === 'floorLamp');
  const lampSlot = () => {
    const host = floorLamps.shift();
    return host ? <FloorLampLight host={host} room={room} /> : <pointLight intensity={0} />;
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
  const keepSpot = useMemo(
    () =>
      slots.map(() => {
        let mine: SpotLight | null = null;
        return (l: SpotLight | null) => {
          if (mine) spots.current.delete(mine);
          if (l) spots.current.add(l);
          mine = l;
        };
      }),
    [slots],
  );

  return (
    <>
      <hemisphereLight ref={skyRef} />
      <ambientLight ref={ambientRef} />

      {/* 창 방향에서 들어오는 주광. 그림자 범위·칸 수·바이어스는 sunMap 이 해의 움직임에 맞춰 정함 */}
      <primitive object={sunTarget} />
      <directionalLight ref={sunRef} castShadow target={sunTarget} />

      {/* 광원 개수가 바뀌면 모든 셰이더를 다시 컴파일하므로, 창·스탠드·책상·장스탠드가 없으면 밝기 0인 광원으로 개수를 유지 */}
      {mainWindow ? <WindowSkyLight win={mainWindow} room={room} light={windowRef} /> : <rectAreaLight intensity={0} />}

      {/* 천장등: 기구 모양과 발광면은 Ceiling, 여기서는 방으로 퍼지는 빛만. 벽 위쪽을 물들이는 간접광은 RoomShell */}
      {slots.map(([x, z], i) => (
        <CeilingSpot key={i} x={x} y={M(room.wallHeight) - 0.02} z={z} color={light} light={keepSpot[i]} angle={type === 'linear' ? 1.4 : 1.2} />
      ))}
      <pointLight ref={bounceRef} distance={inside ? DIFFUSE_ONLY : 0} />

      {lampSlot()}
      {nightstand ? (
        <OnFurniture host={nightstand} room={room} local={lampSpot(nightstand, -M(nightstand.w) * 0.18, -M(nightstand.d) * 0.12, 0.12)}>
          <StandLamp />
        </OnFurniture>
      ) : (
        lampSlot()
      )}
      {desk ? (
        // ㄱ자 책상은 두 상판이 만나는 구석에 놓고 갓이 앉는 쪽을 향하게 함
        <OnFurniture host={desk} room={room} local={lampSpot(desk, (desk.type === 'desk' ? -1 : 1) * (M(desk.w) / 2 - 0.12), -M(desk.d) / 2 + 0.12, 0.085)}>
          <group rotation={[0, desk.type === 'desk' ? 0 : (-Math.PI * 3) / 4, 0]}>
            <DeskLamp />
          </group>
        </OnFurniture>
      ) : (
        lampSlot()
      )}
    </>
  );
}
