import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, BackSide, BoxGeometry, Color, Matrix3, NormalBlending, ShaderMaterial, Vector3, type Mesh } from 'three';
import { wallBoxes, type WallBox } from '../../lib/innerWalls';
import { sunHitsWall } from '../../lib/sun';
import { sunWindows, type SunWindow } from '../../lib/veranda';
import type { Furniture, Opening, Room, WindowOpening } from '../../types/layout';
import { M, wallSpan, wallTransform } from './coords';
import { useDaylight } from './daylight';
import { useLook, useLookStore } from './look';
import { DecorLayer } from './parts';

/**
 * 창으로 들어오는 햇살 빔 (반투명 볼륨).
 * 창 사각형을 햇빛 방향으로 밀어낸 기둥과 시선이 겹치는 길이를 픽셀마다 계산해 농도로 쓴다.
 * → 창의 위치·크기·태양 각도가 바뀌면 그대로 따라가고, 옆에서 보면 옅게·따라 보면 짙게 보인다.
 * 실내뷰에서는 빛을 더하기만 하는(Additive) 아주 옅은 먼지 광선으로, 낮(08~17시)에만 보인다.
 * 해가 드는 창을 바라볼 때만 살짝 보이고, 햇살이 닿은 바닥·가구를 내려다볼 때는 사라져 그 대비를 가리지 않는다.
 */

/** 단위 기둥: x·y 는 창 가로·세로(-1~1), z 는 빛이 나아간 거리(0~1) */
const PRISM = new BoxGeometry(2, 2, 1).translate(0, 0, 0.5);

const VERT = /* glsl */ `
uniform mat3 uFromBeam; // (창 가로, 창 세로, 빛이 나아간 거리) → 방 좌표
uniform vec3 uCenter;
uniform vec2 uHalf;
uniform float uReach;
varying vec3 vLocal;
varying vec3 vCam;
void main() {
  // 방 전체가 아니라 빔이 지나는 기둥만 그려, 빔이 없는 화면 영역은 계산하지 않음
  vLocal = uCenter + uFromBeam * vec3(position.xy * uHalf, position.z * uReach);
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vLocal, 1.0);
}`;

const FRAG = /* glsl */ `
uniform mat4 projectionMatrix;
uniform mat4 modelViewMatrix;
uniform mat3 uFromBeam;
uniform mat3 uToBeam;   // 방 좌표 → (창 가로, 창 세로, 빛이 나아간 거리)
uniform vec3 uCenter;   // 창 중심
uniform vec2 uHalf;     // 창 반폭·반높이
uniform vec3 uRoomMin;
uniform vec3 uRoomMax;
uniform vec3 uColor;
uniform float uStrength;
uniform float uShafts;   // 창살 사이로 갈라지는 결의 진하기 (실내뷰)
#ifdef WALLS
uniform vec3 uWallMin[WALLS]; // 햇살을 가로막는 내부 벽
uniform vec3 uWallMax[WALLS];
#endif
varying vec3 vLocal;
varying vec3 vCam;

void slab(float o, float d, float lo, float hi, inout float t0, inout float t1) {
  float inv = 1.0 / (abs(d) < 1e-5 ? 1e-5 : d);
  float a = (lo - o) * inv;
  float b = (hi - o) * inv;
  t0 = max(t0, min(a, b));
  t1 = min(t1, max(a, b));
}

#ifdef WALLS
// 이 자리에서 창 쪽으로 되짚어 갈 때 내부 벽에 막히는지 (0 = 막힘). back = 창까지의 거리
float reached(vec3 p, float back) {
  vec3 toSun = -uFromBeam[2];
  for (int i = 0; i < WALLS; i++) {
    float a = 0.0;
    float b = back;
    slab(p.x, toSun.x, uWallMin[i].x, uWallMax[i].x, a, b);
    slab(p.y, toSun.y, uWallMin[i].y, uWallMax[i].y, a, b);
    slab(p.z, toSun.z, uWallMin[i].z, uWallMax[i].z, a, b);
    if (b > a) return 0.0;
  }
  return 1.0;
}
#endif

void main() {
  vec3 rd = normalize(vLocal - vCam);
  float t0 = 0.0;
  float t1 = 100.0;
  slab(vCam.x, rd.x, uRoomMin.x, uRoomMax.x, t0, t1);
  slab(vCam.y, rd.y, uRoomMin.y, uRoomMax.y, t0, t1);
  slab(vCam.z, rd.z, uRoomMin.z, uRoomMax.z, t0, t1);
  vec3 o = uToBeam * (vCam - uCenter);
  vec3 d = uToBeam * rd;
  slab(o.x, d.x, -uHalf.x, uHalf.x, t0, t1);
  slab(o.y, d.y, -uHalf.y, uHalf.y, t0, t1);
  slab(o.z, d.z, 0.0, 12.0, t0, t1);
  float len = t1 - t0;
  if (len <= 0.001) discard;

  vec3 mid = o + d * (t0 + t1) * 0.5;
  // 창에서 멀어질수록 옅게, 기둥 가장자리는 부드럽게.
  // 실내뷰는 창가에서만 또렷하고 빨리 옅어져, 눈앞의 어두운 가구가 뿌옇게 뜨지 않음
  float fade = exp(-max(mid.z, 0.0) * mix(0.38, 0.75, uShafts));
  vec2 rim = 1.0 - smoothstep(0.55, 1.0, abs(mid.xy) / uHalf);
  float soft = rim.x * rim.y;
  float alpha = uStrength * (1.0 - exp(-len * 1.5)) * fade * mix(0.45 + 0.55 * soft, soft, uShafts);
  // 창짝마다 갈라진 빛 속의 폭이 다른 줄기와 먼지 농담 (고정 무늬라 멈춘 화면이 흔들리지 않음).
  // 고르게 깔면 어두운 가구만 뿌옇게 뜨므로, 줄기 사이는 거의 비워 결로 읽히게 함
  float across = mid.x / uHalf.x;
  float wide = 0.5 + 0.5 * sin(across * 8.0 + 0.9);
  float fine = 0.5 + 0.5 * sin(across * 21.0 + 2.2);
  float shaft = smoothstep(0.02, 0.14, abs(across)) * (0.16 + 1.3 * wide * wide * (0.5 + 0.5 * fine));
  float dust = 0.86 + 0.14 * sin(mid.z * 3.1 + across * 4.0) * sin(mid.z * 1.3 - mid.y * 5.0);
  // 먼지는 해 쪽을 볼 때 빛나고, 아래를 내려다보면 뿌연 막이 되므로 걷어 냄
  float glint = mix(0.2, 1.0, smoothstep(-0.1, 0.85, -dot(rd, normalize(uFromBeam[2])))) * smoothstep(-0.42, -0.06, rd.y);
  alpha *= mix(1.0, shaft * dust * glint, uShafts);
#ifdef WALLS
  float lit = 0.0;
  for (int i = 0; i < 6; i++) {
    float t = mix(t0, t1, (float(i) + 0.5) / 6.0);
    lit += reached(vCam + rd * t, max(o.z + d.z * t, 0.0));
  }
  alpha *= lit / 6.0;
#endif
  gl_FragColor = vec4(uColor, alpha);
  #include <colorspace_fragment>

  // 빔이 시작되는 지점의 깊이로 판정 → 앞에 있는 가구 뒤로는 가려짐
  vec3 entry = vCam + rd * max(t0, 0.12);
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(entry, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
}`;

/** 실내뷰 광선의 세기: 안개처럼 뿌옇게 뜨지 않을 만큼만 [기본 렌더, 후처리] */
const DUST = [0.06, 0.11];
/** 실내뷰에서 광선이 보이는 시간. 양 끝 30분은 서서히 */
const DUST_HOURS = [8, 17];
const dustLevel = (hour: number) => Math.max(0, Math.min(1, (hour - DUST_HOURS[0]) * 2 + 0.2, (DUST_HOURS[1] - hour) * 2 + 0.2));

/** 후처리 버퍼에서는 빛을 실제 밝기로 더해 어두운 가구가 훨씬 뿌옇게 보이므로 빔을 옅게 */
const FX_STRENGTH = 0.3;

/** 창 하나의 자리와 방향 (m) */
function shapeOf(win: SunWindow, room: Room) {
  const t = wallTransform(win.wall, room);
  const [u0, u1] = wallSpan(win.offset, win.width, t.length, t.flip);
  const along = new Vector3(Math.cos(t.rotationY), 0, -Math.sin(t.rotationY));
  const inward = new Vector3(Math.sin(t.rotationY), 0, Math.cos(t.rotationY));
  const center = new Vector3(...t.position).addScaledVector(along, M((u0 + u1) / 2));
  center.y = M(win.sillHeight + win.height / 2);
  // 창틀 두께(5cm)만큼 안쪽 유리 면적으로
  return { along, inward, center, halfW: M(win.width) / 2 - 0.05, halfH: M(win.height) / 2 - 0.05, beam: win.beam };
}

function Beam({ win, room, walls }: { win: WindowOpening; room: Room; walls: WallBox[] }) {
  const inside = useLook() === 'inside';
  const fx = useLookStore((s) => s.fx);
  const mesh = useRef<Mesh>(null);
  const count = walls.length;
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: BackSide,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        // 내부 벽이 없는 방은 막힘 계산이 아예 없는 셰이더를 씀
        ...(count > 0 && { defines: { WALLS: count } }),
        uniforms: {
          ...(count > 0 && { uWallMin: { value: walls.map(() => new Vector3()) }, uWallMax: { value: walls.map(() => new Vector3()) } }),
          uFromBeam: { value: new Matrix3() },
          uToBeam: { value: new Matrix3() },
          uReach: { value: 1 },
          uCenter: { value: new Vector3() },
          uHalf: { value: [1, 1] },
          uRoomMin: { value: new Vector3() },
          uRoomMax: { value: new Vector3() },
          uColor: { value: new Color() },
          uStrength: { value: 0 },
          uShafts: { value: 0 },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 벽 자리는 아래에서 값만 바꿔 넣음
    [count],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  const still = useMemo(() => (win.veranda ? null : shapeOf(sunWindows([win], [0, 1, 0])[0], room)), [win, room]);

  useDaylight(
    ({ sun, hour }) => {
      // 베란다를 거치는 햇살은 해가 움직일 때마다 유리 중문을 지나는 부분이 달라짐
      const passing = still ? null : sunWindows([win], sun.direction)[0];
      const shape = still ?? (passing && shapeOf(passing, room));
      if (!shape || shape.halfW < 0.03 || shape.halfH < 0.03) {
        if (mesh.current) mesh.current.visible = false;
        return;
      }
      const { along, inward, center, halfW, halfH } = shape;
      const [W, D, H] = [M(room.width), M(room.depth), M(room.wallHeight)];
      const travel = new Vector3(...sun.direction).negate();
      // 창에 비스듬히 스칠수록 들어오는 빛이 줄어듦
      const facing = sunHitsWall(sun, win.wall) ? Math.max(0, travel.dot(inward)) : 0;
      const sunny = Math.min(1, sun.sunIntensity / 4) * Math.sqrt(facing);
      const strength = sunny * (shape.beam ?? 1) * (inside ? DUST[fx ? 1 : 0] * dustLevel(hour) : 0.7 * (fx ? FX_STRENGTH : 1));
      if (mesh.current) mesh.current.visible = strength > 0.001;
      if (strength <= 0.001) return;
      const u = mat.uniforms;
      u.uCenter.value.copy(center);
      u.uHalf.value = [halfW, halfH];
      u.uReach.value = beamReach(center, along.clone().multiplyScalar(halfW), halfH, travel, W, H, D);
      // P = 중심 + a·가로 + b·세로 + s·빛방향, 그리고 이를 (a, b, s) 로 푸는 행렬
      u.uFromBeam.value.set(along.x, 0, travel.x, along.y, 1, travel.y, along.z, 0, travel.z);
      u.uToBeam.value.copy(u.uFromBeam.value).invert();
      u.uRoomMin.value.set(-W / 2, 0, -D / 2);
      u.uRoomMax.value.set(W / 2, H, D / 2);
      walls.forEach((w, i) => {
        u.uWallMin.value[i].set(...w.min);
        u.uWallMax.value[i].set(...w.max);
      });
      // 햇빛 색을 밝게 띄워 먼지에 산란된 빛처럼
      u.uColor.value.set(sun.sunColor).lerp(new Color('#ffffff'), 0.35);
      u.uStrength.value = strength;
      u.uShafts.value = inside ? 1 : 0;
      mat.blending = inside ? AdditiveBlending : NormalBlending;
    },
    [still, room, win, inside, fx, mat, walls],
  );

  // 형상이 셰이더에서 정해지므로 화면 밖 판정(frustumCulled)은 끔
  return <mesh ref={mesh} geometry={PRISM} material={mat} renderOrder={5} frustumCulled={false} raycast={() => null} />;
}

/** 창 네 모서리에서 출발한 햇빛이 방(바닥·벽)을 벗어날 때까지 가장 멀리 가는 거리 (m) */
function beamReach(center: Vector3, side: Vector3, halfH: number, travel: Vector3, W: number, H: number, D: number): number {
  const exit = (p: number, d: number, lo: number, hi: number) => (Math.abs(d) < 1e-4 ? Infinity : ((d > 0 ? hi : lo) - p) / d);
  const corners = [-1, 1].flatMap((a) => [-1, 1].map((b) => center.clone().addScaledVector(side, a).setY(center.y + halfH * b)));
  return Math.max(0.1, ...corners.map((p) => Math.min(exit(p.x, travel.x, -W / 2, W / 2), exit(p.y, travel.y, 0, H), exit(p.z, travel.z, -D / 2, D / 2), 30)));
}

/** 햇살을 가로막는지 따져 볼 내부 벽 수 (픽셀마다 계산하므로 큰 벽부터 이만큼만) */
const MAX_WALLS = 4;
/** 방문을 낸 벽은 세 조각으로 나뉘므로 조금 더 */
const MAX_PIECES = 6;
const area = ({ min, max }: WallBox) => (max[0] - min[0] + max[2] - min[2]) * (max[1] - min[1]);

export function SunBeams({ room, openings, furniture }: { room: Room; openings: Opening[]; furniture: Furniture[] }) {
  const walls = useMemo(() => {
    const all = wallBoxes(room, furniture);
    const most = furniture.some((f) => f.door) ? MAX_PIECES : MAX_WALLS;
    return all.length > most ? [...all].sort((a, b) => area(b) - area(a)).slice(0, most) : all;
  }, [room, furniture]);
  // 커튼·블라인드가 가리지 않은 부분으로만 햇살이 듦. 유리 중문은 베란다 바깥창마다 하나씩
  const windows = useMemo(
    () =>
      openings.flatMap((o): WindowOpening[] => {
        if (o.kind !== 'window') return [];
        const { veranda } = o;
        return veranda ? veranda.outer.map((w, i) => ({ ...o, id: `${o.id}-${i}`, veranda: { ...veranda, outer: [w] } })) : [o];
      }),
    [openings],
  );
  return (
    <DecorLayer>
      {windows.map((w) => (
        <Beam key={w.id} win={w} room={room} walls={walls} />
      ))}
    </DecorLayer>
  );
}
