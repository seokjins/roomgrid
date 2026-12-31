import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  MathUtils,
  Object3D,
  type AmbientLight,
  type DirectionalLight,
  type HemisphereLight,
  type PointLight,
  type RectAreaLight,
  type SpotLight,
} from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { floorShownColor, wallShownColor } from '../../data/interiorCatalog';
import { ceilingPlan, deskLampLevel, lightSlots } from '../../lib/ceiling';
import { lightness } from '../../lib/colors';
import { entrywayPlace } from '../../lib/entryway';
import { tableUnder } from '../../lib/footprints';
import { floorLampShade } from '../../lib/furnitureSize';
import { wallBoxes } from '../../lib/innerWalls';
import { roomLight } from '../../lib/roomLight';
import { sunDistance, sunFrame } from '../../lib/sunShadow';
import { LAMP_LIGHTS, isBarLamp, lampLights } from '../../lib/tabletop';
import type { TraceTag } from '../../lib/trace/tags';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import type { Room, WindowOpening } from '../../types/layout';
import { useCeilingLight } from './ceilingLight';
import { M, toWorld, wallSpan, wallTransform } from './coords';
import { useDaylight, type Daylight } from './daylight';
import { barHead } from './DeskLamp';
import { useSceneEnvironment } from './environment';
import { LAMP_COLOR, LIGHT_TONE } from './lampColor';
import { useLook } from './look';
import type { V3 } from './parts';
import { restPose } from './restPose';
import { DIFFUSE_ONLY } from './shaderTuning';
import { requestShadowUpdate } from './shadowUpdate';
import { fitShadowMap, freeShadowMaps, sunMapSize } from './sunMap';
import { WALL_T } from './wallMarks';
import { usePatternOf } from './wallPattern';

RectAreaLightUniformsLib.init();

/** 실사 렌더에 알려 주는 표시: 아래만 비추는 등 */
const DOWN: { trace: TraceTag } = { trace: 'down' };

const NO_TAG = {};
const NOWHERE: V3 = [0, 1, 0];

/** 스탠드 하나가 둘레를 비추는 불빛 (m). color·power(cd)·reach 는 켠 뒤의 색·세기·닿는 거리 */
interface Glow {
  at: V3;
  color: string;
  power: number;
  reach: number;
  /** 아래로만 비추는 등 */
  down: boolean;
  /** 지금 시각에 켜진 정도 */
  level: (d: Daylight) => number;
}

/**
 * 스탠드 불빛 하나의 자리. 모든 셰이더는 광원의 개수에 맞춰 만들어지므로 개수는 늘 그대로 두고(LAMP_LIGHTS), 비면 세기만 0 으로 둔다.
 * 그림자를 만들지 않아 휴대폰에서도 가볍다.
 */
function LampLight({ glow }: { glow: Glow | undefined }) {
  const ref = useRef<PointLight>(null);
  useDaylight((d) => {
    if (ref.current) ref.current.intensity = glow ? glow.power * glow.level(d) : 0;
  }, [glow]);
  return <pointLight ref={ref} position={glow?.at ?? NOWHERE} color={glow?.color ?? LAMP_COLOR} distance={glow?.reach ?? 5} decay={2} castShadow={false} userData={glow?.down ? DOWN : NO_TAG} />;
}

/** 장스탠드와 켜 둔 책상 스탠드의 불빛. 갓·전구의 발광은 가구 모델이 맡으므로, 자리를 얻지 못한 스탠드도 똑같이 빛나 보임 */
function LampLights({ room }: { room: Room }) {
  const furniture = useLayoutStore((s) => s.furniture);
  const entryway = useLayoutStore((s) => s.entryway);
  const openings = useLayoutStore((s) => s.openings);
  const patternOf = usePatternOf();
  const glows = useMemo(() => {
    const place = entrywayPlace(entryway, room, openings);
    return lampLights(furniture).map((f): Glow => {
      const pose = restPose(f, tableUnder(f, furniture), room, place, patternOf);
      const [x, z] = toWorld(pose.x, pose.y, room);
      const y = M(pose.lift);
      if (f.type === 'floorLamp') {
        const shade = floorLampShade(M(f.w), M(f.h));
        return { at: [x, y + shade.y - shade.height * 0.15, z], color: LAMP_COLOR, power: 4, reach: 6.5, down: false, level: (d) => d.lamp };
      }
      const tone = f.lightTone ?? 'warm';
      const color = LIGHT_TONE[tone];
      // 하얀 빛은 같은 세기라도 더 밝아 보여 벽이 날아가므로 그만큼 낮춤
      const dim = tone === 'cool' ? 0.74 : 1;
      const level = (d: Daylight) => deskLampLevel(d.hour);
      if (!isBarLamp(f)) return { at: [x, y + M(f.h) * 0.72, z], color, power: 1.5 * dim, reach: 4.8, down: false, level };
      const head = barHead(M(f.d), M(f.h));
      const turn = (-f.rotation * Math.PI) / 180;
      return { at: [x + Math.sin(turn) * head.z, y + head.y - 0.05, z + Math.cos(turn) * head.z], color, power: 1.1 * dim, reach: 3.8, down: true, level };
    });
  }, [furniture, entryway, openings, room, patternOf]);
  return (
    <>
      {Array.from({ length: LAMP_LIGHTS }, (_, i) => (
        <LampLight key={i} glow={glows[i]} />
      ))}
    </>
  );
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
/** 전체뷰: 고르게 미는 빛을 줄인 만큼 노출을 조금 올림 */
const OVERVIEW_EXPOSURE = 1.04;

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
      gl.toneMappingExposure = sun.exposure * (inside ? indoorExposure(golden) : OVERVIEW_EXPOSURE);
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
      key.position.set(...sun.direction).multiplyScalar(sunDistance(room, openings, WALL_T));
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

  // 창 확산광은 가장 큰 창 하나만 계산 (면광원은 비싸서 개수를 늘리면 노트북·휴대폰 프레임이 크게 떨어짐)
  const mainWindow = openings
    .filter((o): o is WindowOpening => o.kind === 'window')
    .sort((a, b) => b.width * b.height - a.width * a.height)[0] as WindowOpening | undefined;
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

      {/* 광원 개수가 바뀌면 모든 셰이더를 다시 컴파일하므로, 창이나 스탠드가 없으면 밝기 0인 광원으로 개수를 유지 */}
      {mainWindow ? <WindowSkyLight win={mainWindow} room={room} light={windowRef} /> : <rectAreaLight intensity={0} />}

      {/* 천장등: 기구 모양과 발광면은 Ceiling, 여기서는 방으로 퍼지는 빛만. 벽 위쪽을 물들이는 간접광은 RoomShell */}
      {slots.map(([x, z], i) => (
        <CeilingSpot key={i} x={x} y={M(room.wallHeight) - 0.02} z={z} color={light} light={keepSpot[i]} angle={type === 'linear' ? 1.4 : 1.2} />
      ))}
      <pointLight ref={bounceRef} distance={inside ? DIFFUSE_ONLY : 0} />

      <LampLights room={room} />
    </>
  );
}
