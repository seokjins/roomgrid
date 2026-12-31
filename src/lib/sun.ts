import { mixHex, rgbHex } from './srgb';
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

/** 화면에 적는 창문 방위. 창이 여러 개면 대표 창 기준임을 밝히고, 없으면 없다고 적음 */
export const windowFacingText = (openings: Opening[], facing: Facing): string => {
  const count = openings.filter((o) => o.kind === 'window').length;
  return count ? `${count > 1 ? '큰 창' : '창문'} ${FACING_LABEL[mainWindowFacing(openings, facing)]}` : '창문 없음';
};

/** 대표 창의 실제 방위 (창이 없으면 아래쪽 벽 방위) */
export const mainWindowFacing = (openings: Opening[], facing: Facing): Facing => wallFacing(mainWindow(openings)?.wall ?? 'S', facing);

/** 3D 방 좌표계(+x = 오른쪽 벽, +z = 아래쪽 벽)에서 벽 바깥 방향 */
const WALL_OUT: Record<Wall, [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

/** 해가 이 벽을 비추는 각도: 1 = 정면, 0 = 벽과 나란함, 음수 = 벽 뒤쪽 (평면에서 본 각도의 코사인) */
export function sunOnWall(sun: Pick<SunState, 'direction'>, wall: Wall): number {
  const [dx, , dz] = sun.direction;
  const [ox, oz] = WALL_OUT[wall];
  return (dx * ox + dz * oz) / (Math.hypot(dx, dz) || 1);
}

/** 이보다 비스듬한 햇살은 창 두께에 가려 방에 들지 않음 */
export const MIN_INCIDENCE = 0.05;

/** 해가 떠 있고 이 벽 바깥쪽 하늘에 있어 이 벽의 창으로 직사광이 들어올 수 있는지 */
export const sunHitsWall = (sun: SunState, wall: Wall): boolean => sun.sunIntensity > 0 && sunOnWall(sun, wall) > MIN_INCIDENCE;

/**
 * 시간대별 햇빛 색온도 (K).
 * 아침: 상쾌한 웜 화이트 → 한낮: 투명한 중성 백색 → 골든아워·노을: 앰버와 골드.
 */
const SUN_KELVIN: [number, number][] = [
  [6, 4800],
  [9, 5200],
  [10, 5600],
  [12.5, 6000],
  [15, 5600],
  [16, 3800],
  [17.5, 3500],
  [19, 3200],
];

/** 색온도 → 색 (흑체 복사 근사식, 6600K 아래) */
function kelvin(k: number): string {
  const t = k / 100;
  const g = 99.4708 * Math.log(t) - 161.1196;
  const b = 138.5177 * Math.log(t - 10) - 305.0448;
  return rgbHex(255, Math.round(g), Math.round(b));
}

function sunKelvin(h: number): number {
  const i = Math.max(1, SUN_KELVIN.findIndex(([at]) => at > h));
  const [[h0, k0], [h1, k1]] = h >= SUNSET ? SUN_KELVIN.slice(-2) : SUN_KELVIN.slice(i - 1, i + 1);
  return k0 + (k1 - k0) * Math.min(1, (h - h0) / (h1 - h0));
}

/**
 * 시간대별 조명 키프레임 (사이 시간은 선형 보간). 햇빛 색은 위의 색온도 표를 따름.
 * 낮: 창가에 시원한 하늘빛 → 노을: 따뜻한 하늘 → 해가 진 직후: 푸른 여명이 잠깐 남음 → 밤: 창밖 딥 네이비.
 * envI(반사 환경)는 해가 지면 함께 가라앉아, 밤에 가구가 혼자 빛나지 않고 스탠드 불빛이 또렷이 보인다.
 * exp 는 톤매핑 노출: 해가 강한 한낮은 낮추고, 어두운 시간에는 눈이 적응하듯 조금 올린다.
 */
const KEYS = [
  { h: 6, sunI: 1.8, sky: '#ffd9c4', ground: '#3a2c20', hemiI: 0.37, ambI: 0.19, envI: 0.17, winI: 1.6, exp: 1.26, bgTop: '#f3cdb8', bgBottom: '#fbeee6' },
  { h: 7.5, sunI: 3.6, sky: '#fbe9da', ground: '#3f3226', hemiI: 0.50, ambI: 0.23, envI: 0.23, winI: 3.2, exp: 1.20, bgTop: '#f1dccb', bgBottom: '#fbf4ec' },
  { h: 9.5, sunI: 4.2, sky: '#e2edff', ground: '#443a2e', hemiI: 0.58, ambI: 0.28, envI: 0.26, winI: 5, exp: 1.14, bgTop: '#d3e4f8', bgBottom: '#f3f8fd' },
  { h: 12.5, sunI: 4.5, sky: '#e5f1fd', ground: '#473d31', hemiI: 0.63, ambI: 0.30, envI: 0.29, winI: 5.6, exp: 1.10, bgTop: '#dde9f5', bgBottom: '#f7f9fb' },
  { h: 15, sunI: 4.4, sky: '#edf0f5', ground: '#46392c', hemiI: 0.58, ambI: 0.28, envI: 0.27, winI: 5.1, exp: 1.13, bgTop: '#eae5da', bgBottom: '#f9f7f2' },
  { h: 16.5, sunI: 4.4, sky: '#f4ebe1', ground: '#433526', hemiI: 0.49, ambI: 0.24, envI: 0.23, winI: 4.3, exp: 1.16, bgTop: '#e6dccf', bgBottom: '#f8f4ee' },
  { h: 17.3, sunI: 4.4, sky: '#ffd9ae', ground: '#40301f', hemiI: 0.43, ambI: 0.21, envI: 0.20, winI: 3.8, exp: 1.20, bgTop: '#ebcbab', bgBottom: '#f9ebdd' },
  { h: 18.6, sunI: 2.8, sky: '#e9a07c', ground: '#35261b', hemiI: 0.30, ambI: 0.15, envI: 0.13, winI: 1.8, exp: 1.26, bgTop: '#c79a9b', bgBottom: '#ecccb9' },
  { h: 19, sunI: 0, sky: '#5a5f96', ground: '#1c1712', hemiI: 0.19, ambI: 0.07, envI: 0.135, winI: 1.1, exp: 1.25, bgTop: '#1b2250', bgBottom: '#3c447a' },
  { h: 19.7, sunI: 0, sky: '#2f3d6e', ground: '#19140f', hemiI: 0.13, ambI: 0.042, envI: 0.125, winI: 0.25, exp: 1.25, bgTop: '#121939', bgBottom: '#2b3565' },
  { h: 20.5, sunI: 0, sky: '#22305c', ground: '#17120d', hemiI: 0.10, ambI: 0.035, envI: 0.11, winI: 0, exp: 1.26, bgTop: '#0b1229', bgBottom: '#1c2a52' },
  { h: 24, sunI: 0, sky: '#182347', ground: '#120e0a', hemiI: 0.08, ambI: 0.032, envI: 0.1, winI: 0, exp: 1.3, bgTop: '#060b1b', bgBottom: '#131d3d' },
];

const mix = mixHex;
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
  /** 창으로 들어오는 하늘 확산광 세기 */
  windowIntensity: number;
  /** 톤매핑 노출 */
  exposure: number;
  /** 창밖이 야경으로 바뀐 정도 (0 = 낮, 1 = 밤). 해 질 무렵부터 바뀌기 시작해 19시에는 완전한 야경 */
  nightAmount: number;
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
    sunColor: kelvin(sunKelvin(h)),
    sunIntensity: isDay ? lerp(a.sunI, b.sunI, k) : 0,
    sky: mix(a.sky, b.sky, k),
    ground: mix(a.ground, b.ground, k),
    hemiIntensity: lerp(a.hemiI, b.hemiI, k),
    ambientIntensity: lerp(a.ambI, b.ambI, k),
    envIntensity: lerp(a.envI, b.envI, k),
    windowIntensity: lerp(a.winI, b.winI, k),
    exposure: lerp(a.exp, b.exp, k),
    nightAmount: Math.min(Math.max((h - 18.2) / (NIGHT_START - 18.2), 0), 1),
    backgroundTop: mix(a.bgTop, b.bgTop, k),
    backgroundBottom: mix(a.bgBottom, b.bgBottom, k),
  };
}
