import type { Opening, Room, Wall } from '../types/layout';
import { mixColor } from './colors';
import { wallHit, type WallBox } from './innerWalls';
import { offWall } from './interiorView';
import { MIN_INCIDENCE, mainWindow, sunOnWall, type SunState } from './sun';
import { coverOf, roomDimming } from './treatments';
import { sunWindows, verandaDim } from './veranda';

/**
 * 실내를 채우는 보조광(Fake GI) 계산 (순수 함수, 단위 m · 방 중심 원점).
 * 그림자는 태양 하나만 만들고, 천장등·바닥에 되튄 빛은 그림자 없는 빛 몇 개로 흉내 낸다.
 */

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 불을 끈 밤에 남는 푸르스름한 빛 */
const MOON = '#8c9ccb';

/** 실내뷰: 방을 본뜬 반사 환경의 세기 · 창 확산광 배율 */
const ROOM_PROBE = 0.66;
export const WINDOW_GAIN = 1.5;

/**
 * 전체뷰에서 방 위에 띄운 빛의 크기 (m). 한 점이 아니라 넓은 빛으로 셈해,
 * 바로 아래를 지나는 내부 벽 윗면과 키 큰 가구가 하얗게 타지 않게 함 (shaderTuning 의 SOFT_ABOVE)
 */
export const ABOVE_SIZE = 1.7;

export interface RoomLight {
  /** 위를 보는 면은 sky, 천장처럼 아래를 보는 면은 ground 색을 받음 */
  hemi: { sky: string; ground: string; intensity: number };
  ambient: { color: string; intensity: number };
  /** 환경맵(반사·간접광) 세기 */
  environment: number;
  /** 천장등 광원 4개 각각의 세기 */
  spot: number;
  /** 되튄 빛: 낮에는 햇살이 닿은 바닥·벽 위를 따라다니고, 밤에는 방 가운데 */
  bounce: { color: string; intensity: number; decay: number; position: [number, number, number] };
  /** 창 전체로 드는 하늘빛 세기 */
  window: number;
}

interface Input {
  sun: SunState;
  room: Room;
  openings: Opening[];
  /** 천장등 색 · 간접등 색 · 바닥 색 */
  light: string;
  cove: string;
  floor: string;
  /** 벽 색. 햇살이 벽을 타고 오를 때 되튀는 빛에 섞임 */
  wall?: string;
  coveOn: boolean;
  /** 천장등이 켜진 정도 0~1 */
  level: number;
  /** 천장까지 닫힌 실내뷰인지 */
  inside: boolean;
  /** 햇살을 가로막는 내부 벽 */
  walls?: WallBox[];
}

type Point = [number, number, number];

/** 이 벽의 창으로 직사광이 드는 정도 0~1. 해가 벽을 돌아 나올 때와 질 때 서서히 바뀜 */
export const sunEntering = (sun: SunState, wall: Wall): number => smooth(MIN_INCIDENCE, 0.32, sunOnWall(sun, wall)) * clamp(sun.sunIntensity / 3, 0, 1);

/** 되튄 빛을 바닥·벽에서 띄우는 거리 (m) */
const LIFT = 0.1;

/**
 * 햇살이 방 안에서 닿는 자리. 창의 트인 부분 한가운데를 지나는 햇살이 바닥이나 맞은편 벽과 만나는 점을 구한다.
 * 해가 움직이면 바닥을 훑고 지나가고, 해가 낮아지면 벽을 타고 오른다.
 * 가는 길에 내부 벽이 있으면 그 벽에서 멈춘다.
 * 두 창에 함께 들면 빛이 많이 드는 창 쪽으로 기움. amount = 직사광이 드는 정도 0~1, up = 벽으로 올라간 정도 0~1
 */
export function sunPatch(sun: SunState, room: Room, openings: Opening[], walls: WallBox[] = []): { at: Point; amount: number; up: number } {
  const [w, h, d] = [room.width / 200, room.wallHeight / 100, room.depth / 200];
  const [dx, dy, dz] = sun.direction;
  const at: Point = [0, 0, 0];
  let total = 0;
  let amount = 0;
  for (const clear of sunWindows(openings, sun.direction)) {
    const enter = sunEntering(sun, clear.wall) * (clear.share ?? 1);
    if (enter <= 0) continue;
    const from = offWall(clear.wall, clear.offset + clear.width / 2, 0, room);
    const y = (clear.sillHeight + clear.height / 2) / 100;
    // 창에서 나아가 바닥·벽 가운데 가장 먼저 닿는 면까지의 거리
    const reach = Math.min(y / dy, (from.x + Math.sign(dx) * w) / (dx || 1e-9), (from.z + Math.sign(dz) * d) / (dz || 1e-9), wallHit([from.x, y, from.z], [-dx, -dy, -dz], walls));
    const weight = (enter * clear.width * clear.height) ** 3;
    at[0] += clamp(from.x - dx * reach, LIFT - w, w - LIFT) * weight;
    at[1] += clamp(y - dy * reach, LIFT, h - LIFT) * weight;
    at[2] += clamp(from.z - dz * reach, LIFT - d, d - LIFT) * weight;
    total += weight;
    amount = Math.max(amount, enter);
  }
  if (total <= 0) return { at: [0, LIFT, 0], amount: 0, up: 0 };
  const patch: Point = [at[0] / total, at[1] / total, at[2] / total];
  return { at: patch, amount, up: smooth(LIFT, 0.7, patch[1]) };
}

export function roomLight({ sun, room, openings, light, cove, floor, wall = '#f4f1ea', coveOn, level, inside, walls }: Input): RoomLight {
  // 낮과 밤의 값을 해 질 무렵 천천히 이어 붙여, 재생할 때 밝기가 툭 바뀌지 않게 함
  const night = sun.nightAmount;
  // 넓은 방에서도 바닥 밝기가 비슷하도록 (기준 360×320cm)
  const scale = clamp((room.width * room.depth) / 115200, 0.8, 1.8);
  const win = mainWindow(openings);
  const window = sun.windowIntensity * (win ? coverOf(win).sky * verandaDim(win) : 1);
  const warm = mixColor('#fff3e4', sun.sunColor, 0.4);
  // 밤에 불을 끄면 간접광도 함께 어두워짐
  const dim = mix(1, 0.4 + 0.6 * level, night);
  // 암막 커튼을 친 낮: 사방에서 밀어 주는 빛도 함께 줄임. 밤이거나 불을 켜면 커튼과 상관없는 밝기로
  const shade = mix(roomDimming(openings), 1, Math.max(night, 0.75 * level));
  const airy = mix(1, shade, 0.5);
  const environment = sun.envIntensity * dim * airy;
  const spot = 1.45 * scale * level * (coveOn ? 0.9 : 1);

  if (!inside) {
    // 천장을 걷은 전체뷰: 방 한가운데 위에서 내려와 가장자리로 갈수록 옅어지는 빛이 윗면과 옆면의 밝기를 가름.
    // 큰 방일수록 높이 띄우고 그만큼 세게 해, 8~10m 방의 구석까지 작은 방과 같은 비율로 닿음
    const above = Math.max(2.4, (room.width + room.depth) / 300);
    // 불을 켠 밤: 벽과 천장을 오간 등불이 방 바깥쪽을 보는 옆면에도 어렴풋이 닿음 (키 큰 가구가 새까맣게 뭉치지 않게)
    const glow = night * level;
    const lampFloor = mixColor(mixColor(floor, light, 0.4), '#2a1c10', 0.35);
    return {
      hemi: {
        sky: mixColor(sun.sky, light, 0.92 * glow),
        ground: mixColor(mixColor(sun.ground, mixColor(floor, '#ffffff', 0.4), 0.45 * (1 - night)), lampFloor, 0.9 * glow),
        intensity: sun.hemiIntensity * mix(0.86, 1, night) * airy + (0.17 + 0.09 * (scale - 0.8)) * glow,
      },
      ambient: { color: mixColor(warm, mixColor(MOON, cove, level), night), intensity: sun.ambientIntensity * mix(0.56, 1, night) * airy },
      environment: environment * mix(1.2, 1, night),
      spot: spot * mix(1, 0.86, night),
      bounce: {
        color: mixColor(mixColor(light, sun.sunColor, 0.35 * (1 - night)), cove, level),
        // 바닥 한가운데의 밝기는 방 크기나 빛의 크기와 상관없이 같게
        intensity: Math.hypot(above ** 2, ABOVE_SIZE ** 2) * mix(mix(0.62 * shade, 0.05, night), mix(0.75, 0.82, night), level),
        decay: 2,
        position: [0, above, 0],
      },
      window,
    };
  }

  // 실내뷰: 사방에서 고르게 미는 보조광은 최소로 두고(뿌연 화면의 원인), 방향이 있는 빛
  // (창 면광원 · 방을 본뜬 반사 환경 · 햇살이 닿은 바닥의 반사광)이 밝고 어두운 자리를 만들게 함
  const patch = sunPatch(sun, room, openings, walls);
  const day = clamp(sun.windowIntensity / 5, 0, 1);
  const lit = level * mix(0.7, 1, night);
  // 오후에는 햇살이 닿은 자리만 따뜻하게: 되튄 빛에서 햇빛 색을 덜어 흰 벽·천장이 누렇게 뜨지 않게 하고, 노을이 되면 다시 물들임
  const hour = 6 + ((sun.azimuth - 90) / 180) * 13;
  const calm = smooth(15, 16, hour) * (1 - smooth(16.8, 18, hour));
  const tint = 1 - 0.7 * calm;
  const floorGlow = mixColor(mixColor(floor, '#ffffff', 0.5 + 0.25 * calm), sun.sunColor, 0.2 * day * tint);
  const wallGlow = mixColor(wall, sun.sunColor, 0.3 * tint);
  const lampGlow = mixColor(mixColor(floor, '#ffffff', 0.45), light, 0.6);
  // 직사광이 없을 때: 창 앞 바닥에 고인 하늘빛
  const near = win ? offWall(win.wall, win.offset + win.width / 2, 1, room) : { x: 0, z: 0 };
  const [px, py, pz] = patch.at;
  const place = (sky: number, direct: number, lamp: number) => mix(mix(sky, direct, patch.amount), lamp, lit);
  return {
    hemi: {
      sky: mixColor(sun.sky, light, 0.75 * lit),
      ground: mixColor(mixColor(sun.ground, floorGlow, day), lampGlow, 0.85 * lit),
      intensity: sun.hemiIntensity * mix(0.4, 0.7, night) * shade + 0.3 * lit,
    },
    ambient: {
      color: mixColor(mixColor(warm, MOON, night), light, 0.8 * lit),
      intensity: sun.ambientIntensity * mix(0.35, 0.9, night) * shade + 0.06 * lit,
    },
    // 방을 본떠 구운 환경은 그 안의 밝기가 이미 시간·조명에 맞춰져 있음
    environment: ROOM_PROBE * shade,
    spot,
    bounce: {
      color: mixColor(mixColor(sun.sky, mixColor(mixColor(floorGlow, wallGlow, patch.up), sun.sunColor, 0.5 * tint), patch.amount), lampGlow, lit),
      intensity: mix(mix(0.7 * day * shade, (2.2 * sun.sunIntensity) / 4.4, patch.amount), 1.2 * scale, lit),
      decay: 2,
      // 햇살이 닿은 바로 그 자리에서 퍼져, 책상 밑과 흰 벽이 햇살을 따라 따뜻하게 물듦
      position: [place(near.x, px, 0), place(0.6, py, 1), place(near.z, pz, 0)],
    },
    window: window * WINDOW_GAIN,
  };
}
