import {
  Color,
  Mesh,
  Scene,
  Vector2,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type MeshPhysicalMaterial,
  type MeshStandardMaterial,
  type Object3D,
  type PerspectiveCamera,
  type PlaneGeometry,
  type PointLight,
} from 'three';
import { FLOOR_Y, M, wallTransform } from '../../components/view3d/coords';
import { expandInstances } from '../../components/view3d/WallRelief';
import { floorShownColor, getLight } from '../../data/interiorCatalog';
import type { Facing, InteriorSettings, Opening, Room } from '../../types/layout';
import { COVE_COLOR, COVE_DEPTH, LENS, LINE_RECESS, LINE_W, RECESS, ceilingLevel, ceilingPlan } from '../ceiling';
import { WINDOW_GAIN, roomLight } from '../roomLight';
import { computeSun } from '../sun';
import { GLOW, KIND, LIGHT } from './kernel';
import type { Lamp, Surface } from './pack';
import type { TraceTag } from './tags';

/**
 * 지금 실내뷰를 그대로 얼린 추적용 장면. 형상·재질은 실시간 화면에서 빌려 오고(원본은 건드리지 않음),
 * 실시간 화면이 눈속임으로 흉내 낸 빛은 버리고 진짜 자리에 진짜 크기의 광원을 둔다.
 */

export interface RoomLayout {
  room: Room;
  openings: Opening[];
  interior: InteriorSettings;
  hour: number;
  facing: Facing;
}

export interface Snapshot {
  /** 추적할 메시만 담은 장면 */
  scene: Scene;
  surfaces: Map<Material, Surface>;
  lamps: Lamp[];
  sun: { direction: Vector3; color: Color };
  /** 창밖: 창이 보는 쪽 (월드 xz), 창이 여러 벽에 있어 한 바퀴가 다 필요한지 */
  sky: { front: Vector2; around: boolean; hour: number; facing: Facing };
  camera: PerspectiveCamera;
  exposure: number;
}

const tagOf = (o: { userData: Record<string, unknown> }) => o.userData.trace as TraceTag | undefined;

/** 화면에 보이지 않는 클릭 판정용 물체의 층 */
const PICK_MASK = 4;
/** 이보다 멀리 닿는 점광원은 실시간 화면의 간접광 흉내라 쓰지 않음 (m) */
const LAMP_REACH = 60;

const KINDS: Partial<Record<TraceTag, number>> = { pane: KIND.pane, fluted: KIND.fluted, mirror: KIND.mirror, cloth: KIND.cloth };

/** 깊은 주름 안에서 빛이 여러 번 되튀며 천 색이 거듭 곱해져 진해지는 만큼 미리 옅게 해 둠 */
const unfold = (c: Color) => new Color(c.r ** 0.75, c.g ** 0.75, c.b ** 0.75);

function toSurface(m: MeshStandardMaterial): Surface {
  const tag = tagOf(m);
  const p = m as MeshPhysicalMaterial;
  const physical = p.isMeshPhysicalMaterial === true;
  const cloth = tag === 'cloth';
  const emissive = new Color(m.emissive).multiplyScalar(tag === 'fill' || cloth ? 0 : m.emissiveIntensity);
  const lit = emissive.r + emissive.g + emissive.b > 0;
  const bulb = tag === 'bulb' && lit;
  return {
    kind: bulb ? KIND.bulb : (tag && KINDS[tag]) ?? KIND.solid,
    color: tag === 'mirror' ? new Color(0.9, 0.915, 0.91) : tag === 'drape' ? unfold(m.color) : m.color,
    roughness: m.roughness,
    metalness: m.metalness,
    emissive,
    glow: !lit ? 0 : tag === 'listed' || bulb ? GLOW.listed | GLOW.end : tag === 'shade' ? GLOW.end : 0,
    // 거울의 무늬(가짜 반사)와 모루유리의 골 그림은 실시간 화면에서만 씀: 여기서는 실제로 반사하고 꺾음
    map: tag === 'mirror' || tag === 'fluted' ? null : m.map,
    normalMap: m.normalMap,
    roughnessMap: m.roughnessMap,
    emissiveMap: lit ? m.emissiveMap : null,
    normalScale: m.normalScale.x,
    // 얇은 코팅막(포세린 바닥)은 그만큼 센 표면 반사로 셈
    specular: physical ? p.specularIntensity + p.clearcoat : 1,
    sheen: physical ? p.sheen : 0,
    sheenColor: physical ? p.sheenColor : new Color(0, 0, 0),
    sheenRoughness: physical ? Math.max(0.3, p.sheenRoughness) : 1,
    opacity: cloth ? m.opacity : 1,
  };
}

/** 실시간 장면에서 추적에 쓸 것만 고름. 안내선·선택 테두리·빛줄기·접촉 그림자·빛 번짐은 빠짐 (표준 재질이 아님) */
function collect(live: Object3D) {
  const scene = new Scene();
  const surfaces = new Map<Material, Surface>();
  const windows: Mesh<PlaneGeometry>[] = [];
  const bulbs: PointLight[] = [];
  live.updateMatrixWorld(true);
  live.traverseVisible((o) => {
    if (tagOf(o) === 'window') windows.push(o as Mesh<PlaneGeometry>);
    const lamp = o as PointLight;
    if (lamp.isPointLight && lamp.intensity > 0 && lamp.distance > 0 && lamp.distance < LAMP_REACH) bulbs.push(lamp);
    const mesh = o as Mesh<BufferGeometry, MeshStandardMaterial>;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !mesh.material.isMeshStandardMaterial) return;
    const m = mesh.material;
    if (!m.colorWrite || mesh.layers.mask & PICK_MASK || (m.transparent && !tagOf(m))) return;
    if (!surfaces.has(m)) surfaces.set(m, toSurface(m));
    // 템바보드 루버는 낱개로 펼쳐 담음
    const many = mesh as unknown as InstancedMesh;
    const copy = new Mesh(many.isInstancedMesh ? expandInstances(many) : mesh.geometry, m);
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(mesh.matrixWorld);
    scene.add(copy);
  });
  scene.updateMatrixWorld(true);
  return { scene, surfaces, windows, bulbs };
}

const axis = (o: Object3D, i: 0 | 1 | 2) => new Vector3().setFromMatrixColumn(o.matrixWorld, i).normalize();

/** 창밖 풍경판 자리에 꼭 맞는 면광원 (빛은 방 안쪽으로) */
function windowLamp(o: Mesh<PlaneGeometry>, color: Color): Lamp {
  const { width, height } = o.geometry.parameters;
  return {
    type: LIGHT.window,
    position: new Vector3().setFromMatrixPosition(o.matrixWorld),
    color,
    u: axis(o, 0).multiplyScalar(width),
    v: axis(o, 1).multiplyScalar(height),
  };
}

/** 갓에 가려 아래로만 비추는 등의 반지름 (m) · 전구 반지름 */
const DOWN_RADIUS = 0.05;
const BULB_RADIUS = 0.03;
/** 갓이 빛을 막는 만큼 전구를 밝게: 실시간 화면의 스탠드는 갓이 빛을 막지 않음 */
const SHADE_GAIN = 1.7;

/** 켜진 스탠드 */
function bulbLamp(o: PointLight): Lamp {
  const position = new Vector3().setFromMatrixPosition(o.matrixWorld);
  const color = new Color(o.color).multiplyScalar(o.intensity * SHADE_GAIN);
  if (tagOf(o) !== 'down') return { type: LIGHT.ball, position, color, radius: BULB_RADIUS };
  return {
    type: LIGHT.disc,
    position,
    color: color.multiplyScalar(1 / (Math.PI * DOWN_RADIUS ** 2)),
    u: axis(o, 0).multiplyScalar(DOWN_RADIUS * 2),
    v: axis(o, 2).multiplyScalar(DOWN_RADIUS * 2),
  };
}

/** 간접등 띠: 홈 안쪽에서 벽을 보는 가는 면광원의 높이 (천장면 위 m) · 폭 · 밝기 */
const COVE_STRIP = { y: 0.07, height: 0.05, glow: 26 };

/** 천장 조명: 기구 자리마다 디퓨저 크기 그대로의 면광원. candela = 실시간 화면의 천장 광원 네 개를 합친 세기 */
function ceilingLamps({ room, openings, interior }: RoomLayout, level: number, candela: number): Lamp[] {
  if (level <= 0) return [];
  const plan = ceilingPlan(room, openings, interior.ceilingLight, interior.coveOn);
  const light = getLight(interior.lightId).color;
  const H = M(room.wallHeight) + FLOOR_Y;
  const lamps: Lamp[] = [];
  const r = LENS * 0.96;
  for (const [x, z] of plan.spots) {
    lamps.push({
      type: LIGHT.disc,
      position: new Vector3(x, H + RECESS - 0.004, z),
      color: new Color(light).multiplyScalar(candela / plan.spots.length / (Math.PI * r * r)),
      u: new Vector3(2 * r, 0, 0),
      v: new Vector3(0, 0, 2 * r),
    });
  }
  if (plan.line) {
    const { x, z, length, alongX } = plan.line;
    lamps.push({
      type: LIGHT.rect,
      position: new Vector3(x, H + LINE_RECESS - 0.002, z),
      color: new Color(light).multiplyScalar(candela / (length * LINE_W)),
      u: new Vector3(alongX ? length : LINE_W, 0, 0),
      v: new Vector3(0, 0, alongX ? LINE_W : length),
    });
  }
  const glow = new Color(COVE_COLOR).multiplyScalar(COVE_STRIP.glow * level);
  for (const wall of interior.coveOn ? plan.coves : []) {
    const { position, rotationY, length } = wallTransform(wall, room);
    const along = new Vector3(Math.cos(rotationY), 0, -Math.sin(rotationY));
    const inward = new Vector3(Math.sin(rotationY), 0, Math.cos(rotationY));
    const span = M(length) - COVE_DEPTH * 2;
    lamps.push({
      type: LIGHT.rect,
      position: new Vector3(...position).addScaledVector(along, M(length) / 2).addScaledVector(inward, COVE_DEPTH - 0.004).setY(H + COVE_STRIP.y),
      color: glow,
      // u × v 가 벽 쪽을 보게
      u: along.clone().multiplyScalar(-span),
      v: new Vector3(0, COVE_STRIP.height, 0),
    });
  }
  return lamps;
}

/** 창도 없고 불도 모두 꺼진 방은 진짜로 계산하면 깜깜하므로, 실시간 화면의 기본 밝기 대신 천장에 넓고 부드러운 빛을 하나 둠 */
const softPanel = (room: Room): Lamp => ({
  type: LIGHT.rect,
  position: new Vector3(0, M(room.wallHeight) + FLOOR_Y - 0.01, 0),
  color: new Color(0.62, 0.6, 0.57),
  u: new Vector3(M(room.width) * 0.7, 0, 0),
  v: new Vector3(0, 0, M(room.depth) * 0.7),
});

/** 해가 진 뒤 창으로 스며드는 푸르스름한 빛 */
const MOON = new Color('#8c9ccb').multiplyScalar(0.3);

/** 햇빛이 닿은 자리가 하얗게 날아가지 않게 낮춤 (하늘빛은 방 밝기에 맞춰 따로 키움) */
const SUN_GAIN = 0.5;

export function takeSnapshot(live: Object3D, camera: PerspectiveCamera, layout: RoomLayout): Snapshot {
  const { room, openings, interior, hour, facing } = layout;
  const { scene, surfaces, windows, bulbs } = collect(live);
  const sun = computeSun(hour, facing);
  const level = Math.round(ceilingLevel(interior.lightPower, hour) * 50) / 50;
  const light = getLight(interior.lightId).color;
  const { spot } = roomLight({ sun, room, openings, light, cove: light, floor: floorShownColor(interior), coveOn: interior.coveOn, level, inside: true });
  // 창마다 하늘빛을 그대로: 커튼·블라인드는 진짜로 빛을 가림
  const daylight = new Color(sun.sky).multiplyScalar(sun.windowIntensity * WINDOW_GAIN).add(MOON);
  const outward = windows.map((o) => axis(o, 2).negate());
  const front = outward[0] ?? new Vector3(0, 0, 1);
  const lamps = [...windows.map((o) => windowLamp(o, daylight)), ...ceilingLamps(layout, level, spot * 4), ...bulbs.map(bulbLamp)];
  const view = camera.clone();
  view.copy(camera);
  view.updateMatrixWorld(true);
  return {
    scene,
    surfaces,
    lamps: lamps.length ? lamps : [softPanel(room)],
    sun: { direction: new Vector3(...sun.direction), color: new Color(sun.sunColor).multiplyScalar(sun.sunIntensity * SUN_GAIN) },
    sky: { front: new Vector2(front.x, front.z).normalize(), around: outward.some((o) => o.dot(front) < 0.9), hour, facing },
    camera: view,
    exposure: sun.exposure,
  };
}
