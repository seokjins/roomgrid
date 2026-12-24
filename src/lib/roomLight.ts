import type { CeilingLightType, Opening, Room } from '../types/layout';
import { mixColor } from './colors';
import { offWall } from './interiorView';
import { mainWindow, sunHitsWall, type SunState } from './sun';
import { coverOf } from './treatments';

/**
 * 실내를 채우는 보조광(Fake GI) 계산 (순수 함수, 단위 m · 방 중심 원점).
 * 그림자는 태양 하나만 만들고, 천장등·바닥에 되튄 빛은 그림자 없는 빛 몇 개로 흉내 낸다.
 */

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** 불을 끈 밤에 남는 푸르스름한 빛 */
const MOON = '#8c9ccb';

/** 실내뷰: 방을 본뜬 반사 환경의 세기 · 창 확산광 배율 */
const ROOM_PROBE = 0.66;
export const WINDOW_GAIN = 1.5;

export interface RoomLight {
  /** 위를 보는 면은 sky, 천장처럼 아래를 보는 면은 ground 색을 받음 */
  hemi: { sky: string; ground: string; intensity: number };
  ambient: { color: string; intensity: number };
  /** 환경맵(반사·간접광) 세기 */
  environment: number;
  /** 천장등 광원 4개 각각의 세기 */
  spot: number;
  /** 바닥에 되튄 빛: 낮에는 햇살이 닿은 자리, 밤에는 방 가운데 */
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
  type: CeilingLightType;
  /** 천장등이 켜진 정도 0~1 */
  level: number;
  /** 천장까지 닫힌 실내뷰인지 */
  inside: boolean;
}

/** 창으로 든 햇살이 바닥에 닿는 자리. 방 밖이면 벽 앞까지로 당김 */
function sunPatch(sun: SunState, room: Room, openings: Opening[]): { x: number; z: number; direct: boolean } {
  const win = mainWindow(openings);
  if (!win) return { x: 0, z: 0, direct: false };
  const at = offWall(win.wall, win.offset + win.width / 2, 0, room);
  const direct = sunHitsWall(sun, win.wall);
  const reach = direct ? (win.sillHeight + win.height / 2) / 100 / sun.direction[1] : 0;
  const near = offWall(win.wall, win.offset + win.width / 2, 1, room);
  const [x, z] = direct ? [at.x - sun.direction[0] * reach, at.z - sun.direction[2] * reach] : [near.x, near.z];
  const [w, d] = [room.width / 200 - 0.6, room.depth / 200 - 0.6];
  return { x: clamp(x, -w, w), z: clamp(z, -d, d), direct };
}

export function roomLight({ sun, room, openings, light, cove, floor, type, level, inside }: Input): RoomLight {
  const night = sun.isNight;
  const H = room.wallHeight / 100;
  // 넓은 방에서도 바닥 밝기가 비슷하도록 (기준 360×320cm)
  const scale = clamp((room.width * room.depth) / 115200, 0.8, 1.8);
  const win = mainWindow(openings);
  const window = sun.windowIntensity * (win ? coverOf(win).sky : 1);
  const warm = mixColor('#fff3e4', sun.sunColor, 0.4);
  // 밤에 불을 끄면 간접광도 함께 어두워짐
  const dim = night ? 0.4 + 0.6 * level : 1;
  const environment = sun.envIntensity * dim;
  const spot = 1.45 * scale * level * (type === 'cove' ? 0.85 : 1);

  if (!inside) {
    return {
      hemi: { sky: sun.sky, ground: sun.ground, intensity: sun.hemiIntensity },
      ambient: { color: night ? mixColor(MOON, cove, level) : warm, intensity: sun.ambientIntensity },
      environment,
      spot,
      // 낮에는 은은한 보조광, 불을 켜면 천장 가까이에서 벽으로 퍼지는 빛
      bounce: {
        color: level > 0 ? mixColor(light, cove, level) : light,
        intensity: mix(night ? 0.12 : 1, 2.4 * scale, level),
        decay: mix(2, 1.6, level),
        position: [0, H - 0.22, 0],
      },
      window,
    };
  }

  // 실내뷰: 사방에서 고르게 미는 보조광은 최소로 두고(뿌연 화면의 원인), 방향이 있는 빛
  // (창 면광원 · 방을 본뜬 반사 환경 · 햇살이 닿은 바닥의 반사광)이 밝고 어두운 자리를 만들게 함
  const patch = sunPatch(sun, room, openings);
  const day = clamp(sun.windowIntensity / 5, 0, 1);
  const lit = level * (night ? 1 : 0.7);
  const floorGlow = mixColor(mixColor(floor, '#ffffff', 0.66), sun.sunColor, 0.2 * day);
  const lampGlow = mixColor(mixColor(floor, '#ffffff', 0.45), light, 0.6);
  return {
    hemi: {
      sky: mixColor(sun.sky, light, 0.75 * lit),
      ground: mixColor(mixColor(sun.ground, floorGlow, day), lampGlow, 0.85 * lit),
      intensity: sun.hemiIntensity * (night ? 0.7 : 0.4) + 0.3 * lit,
    },
    ambient: { color: mixColor(night ? MOON : warm, light, 0.8 * lit), intensity: sun.ambientIntensity * (night ? 0.9 : 0.35) + 0.06 * lit },
    // 방을 본떠 구운 환경은 그 안의 밝기가 이미 시간·조명에 맞춰져 있음
    environment: ROOM_PROBE,
    spot,
    bounce: {
      color: mixColor(patch.direct ? mixColor(floorGlow, sun.sunColor, 0.5) : sun.sky, lampGlow, lit),
      intensity: mix(day * (patch.direct ? 2.2 : 0.7), 1.2 * scale, lit),
      decay: 2,
      // 햇살이 닿은 바닥 바로 위에서 위로 퍼져, 책상 밑과 흰 벽 아래쪽부터 따뜻하게 물듦
      position: [mix(patch.x, 0, lit), mix(patch.direct ? 0.1 : 0.6, 1, lit), mix(patch.z, 0, lit)],
    },
    window: window * WINDOW_GAIN,
  };
}
