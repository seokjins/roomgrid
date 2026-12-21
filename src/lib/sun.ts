import { Color } from 'three';
import type { Facing, Opening, Wall, WindowOpening } from '../types/layout';

/**
 * 간이 태양 모델 (외부 기상/천문 API 미사용).
 * 춘·추분 무렵 서울(북위 37.5°) 기준: 06시 동쪽에서 떠서 12:30 남중(고도 약 52°), 19시 서쪽으로 짐.
 */

export const SUNRISE = 6;
export const SUNSET = 19;
/** 이 시각부터 야간 실내 조명·스탠드 자동 점등 */
export const NIGHT_START = 19;
export const MIN_HOUR = 6;
export const MAX_HOUR = 24;
const MAX_ELEVATION = 52;

/** 방위 → 나침반 각도 (북 0°, 동 90°, 남 180°, 서 270°) */
export const FACING_AZIMUTH: Record<Facing, number> = { N: 0, E: 90, S: 180, W: 270 };
export const FACING_LABEL: Record<Facing, string> = { S: '남향', E: '동향', W: '서향', N: '북향' };
export const FACING_SHORT: Record<Facing, string> = { S: '남', E: '동', W: '서', N: '북' };
export const FACING_ORDER: Facing[] = ['S', 'E', 'W', 'N'];

/**
 * 평면 벽별 바깥 방향이 아래쪽 벽(S) 기준으로 몇 도 돌아가 있는지.
 * 위에서 내려다본 평면에서 아래쪽 벽이 방위각 A 를 보면 오른쪽 벽은 A-90°, 위쪽 벽 A+180°, 왼쪽 벽 A+90°.
 */
const WALL_TURN: Record<Wall, number> = { S: 0, E: -90, N: 180, W: 90 };

const norm360 = (deg: number) => ((deg % 360) + 360) % 360;

function nearestFacing(azimuth: number): Facing {
  const a = norm360(azimuth);
  return FACING_ORDER.reduce((best, f) => {
    const d = (x: Facing) => Math.min(Math.abs(norm360(FACING_AZIMUTH[x] - a)), 360 - Math.abs(norm360(FACING_AZIMUTH[x] - a)));
    return d(f) < d(best) ? f : best;
  }, 'S' as Facing);
}

/** 방 방위(아래쪽 벽 방위)가 facing 일 때 해당 벽이 실제로 바라보는 방위 */
export const wallFacing = (wall: Wall, facing: Facing): Facing => nearestFacing(FACING_AZIMUTH[facing] + WALL_TURN[wall]);

/** 이 벽의 창이 target 방위를 보게 하려면 방 방위를 어떻게 둬야 하는지 */
export const roomFacingFor = (wall: Wall, target: Facing): Facing => nearestFacing(FACING_AZIMUTH[target] - WALL_TURN[wall]);

/** 대표 창: 가장 큰 창 (방위 표시·창문 방위 버튼 기준) */
export function mainWindow(openings: Opening[]): WindowOpening | null {
  let best: WindowOpening | null = null;
  for (const o of openings) {
    if (o.kind !== 'window') continue;
    if (!best || o.width * o.height > best.width * best.height) best = o;
  }
  return best;
}

/** 대표 창의 실제 방위 (창이 없으면 아래쪽 벽 방위) */
export const mainWindowFacing = (openings: Opening[], facing: Facing): Facing => wallFacing(mainWindow(openings)?.wall ?? 'S', facing);

/** 3D 방 좌표계(+x = 오른쪽 벽, +z = 아래쪽 벽)에서 벽 바깥 방향 */
const WALL_OUT: Record<Wall, [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

/** 해가 떠 있고 이 벽 바깥쪽 하늘에 있어 이 벽의 창으로 직사광이 들어올 수 있는지 */
export function sunHitsWall(sun: SunState, wall: Wall): boolean {
  if (sun.sunIntensity <= 0) return false;
  const [dx, , dz] = sun.direction;
  const h = Math.hypot(dx, dz) || 1;
  const [ox, oz] = WALL_OUT[wall];
  return (dx * ox + dz * oz) / h > 0.05;
}

/**
 * 시간대별 조명 키프레임 (사이 시간은 선형 보간).
 * 오전: 푸른빛이 섞인 청량한 자연광 → 한낮: 중성 백색 → 오후·노을: 골든아워 금빛 → 밤: 태양 소등.
 * 낮 하늘 반사광은 #e8f4fd / 바닥 반사광 #2c241c / 0.6 을 기준으로 한다.
 */
const KEYS = [
  { h: 6, sun: '#ffb98a', sunI: 1.3, sky: '#ffd9c4', ground: '#2c241c', hemiI: 0.38, ambI: 0.13, envI: 0.16, bgTop: '#f3cdb8', bgBottom: '#fbeee6' },
  { h: 8.5, sun: '#e4eeff', sunI: 2.7, sky: '#d3e7ff', ground: '#2c241c', hemiI: 0.58, ambI: 0.19, envI: 0.26, bgTop: '#cfe2fb', bgBottom: '#f2f7fd' },
  { h: 12.5, sun: '#fff6ea', sunI: 3.1, sky: '#e8f4fd', ground: '#2c241c', hemiI: 0.6, ambI: 0.2, envI: 0.28, bgTop: '#dde9f5', bgBottom: '#f7f9fb' },
  { h: 15.5, sun: '#ffe0ad', sunI: 3.0, sky: '#f1eee8', ground: '#2c241c', hemiI: 0.58, ambI: 0.2, envI: 0.26, bgTop: '#eee2d2', bgBottom: '#faf6f0' },
  { h: 17.3, sun: '#ffab55', sunI: 2.9, sky: '#ffd4a3', ground: '#2c241c', hemiI: 0.46, ambI: 0.16, envI: 0.2, bgTop: '#f2c08f', bgBottom: '#fbe7d2' },
  { h: 18.6, sun: '#ff7838', sunI: 1.9, sky: '#e9a07c', ground: '#2c241c', hemiI: 0.32, ambI: 0.12, envI: 0.13, bgTop: '#c9868a', bgBottom: '#efc2a8' },
  { h: 19, sun: '#ff6a3d', sunI: 0, sky: '#5b5888', ground: '#1c1712', hemiI: 0.16, ambI: 0.06, envI: 0.06, bgTop: '#34345a', bgBottom: '#69587c' },
  { h: 20.5, sun: '#1e293b', sunI: 0, sky: '#2b3550', ground: '#15110d', hemiI: 0.08, ambI: 0.05, envI: 0.035, bgTop: '#161d33', bgBottom: '#2a3350' },
  { h: 24, sun: '#0f172a', sunI: 0, sky: '#1a2238', ground: '#100c09', hemiI: 0.06, ambI: 0.05, envI: 0.03, bgTop: '#0b1020', bgBottom: '#1b2236' },
];

const mix = (a: string, b: string, t: number) => `#${new Color(a).lerp(new Color(b), t).getHexString()}`;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export interface Phase {
  label: string;
  icon: string;
}

export function phaseOf(hour: number): Phase {
  if (hour < 10) return { label: '아침', icon: '🌅' };
  if (hour < 15) return { label: '낮', icon: '☀️' };
  if (hour < 17.5) return { label: '오후', icon: '🌤️' };
  if (hour < NIGHT_START) return { label: '노을', icon: '🌇' };
  return { label: '밤', icon: '🌙' };
}

export function formatHour(hour: number): string {
  const total = Math.round(hour * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface SunState {
  isNight: boolean;
  phase: Phase;
  /** 태양 고도 (도) */
  elevation: number;
  /** 태양 방위각 (도, 북 0° 시계방향) */
  azimuth: number;
  /** 방 중심에서 태양을 향하는 3D 단위 벡터 (방 좌표계: +z = 아래쪽 벽 바깥) */
  direction: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  sky: string;
  ground: string;
  hemiIntensity: number;
  ambientIntensity: number;
  /** 주변 반사(IBL) 세기: 금속·유리 반사에 쓰임 */
  envIntensity: number;
  /** 3D 뷰 배경 그라데이션 */
  backgroundTop: string;
  backgroundBottom: string;
}

export function computeSun(hour: number, facing: Facing): SunState {
  const h = Math.min(Math.max(hour, MIN_HOUR), MAX_HOUR);
  const t = Math.min(Math.max((h - SUNRISE) / (SUNSET - SUNRISE), 0), 1);
  const isDay = h >= SUNRISE && h < SUNSET;

  // 동(90°) → 남(180°) → 서(270°) 로 이동, 고도는 사인 곡선 (일출·일몰 직후에도 낮게 유지)
  const azimuth = 90 + 180 * t;
  const elevation = isDay ? Math.max(3, MAX_ELEVATION * Math.sin(Math.PI * t)) : -10;

  // 아래쪽 벽 바깥 방향(평면 +y = 3D +z)을 기준으로 한 태양의 상대 각도
  const rel = ((azimuth - FACING_AZIMUTH[facing]) * Math.PI) / 180;
  const e = (Math.max(elevation, 3) * Math.PI) / 180;
  const direction: [number, number, number] = [-Math.sin(rel) * Math.cos(e), Math.sin(e), Math.cos(rel) * Math.cos(e)];

  let i = KEYS.findIndex((k) => k.h > h);
  if (i <= 0) i = i === 0 ? 1 : KEYS.length - 1;
  const a = KEYS[i - 1];
  const b = KEYS[i];
  const k = Math.min(Math.max((h - a.h) / (b.h - a.h), 0), 1);

  return {
    isNight: h >= NIGHT_START,
    phase: phaseOf(h),
    elevation,
    azimuth,
    direction,
    sunColor: mix(a.sun, b.sun, k),
    sunIntensity: isDay ? lerp(a.sunI, b.sunI, k) : 0,
    sky: mix(a.sky, b.sky, k),
    ground: mix(a.ground, b.ground, k),
    hemiIntensity: lerp(a.hemiI, b.hemiI, k),
    ambientIntensity: lerp(a.ambI, b.ambI, k),
    envIntensity: lerp(a.envI, b.envI, k),
    backgroundTop: mix(a.bgTop, b.bgTop, k),
    backgroundBottom: mix(a.bgBottom, b.bgBottom, k),
  };
}
