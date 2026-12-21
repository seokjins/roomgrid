import { Color } from 'three';
import type { Facing } from '../types/layout';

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
export const FACING_ORDER: Facing[] = ['S', 'E', 'W', 'N'];

/** 시간대별 하늘·햇빛 색 키프레임 (사이 시간은 선형 보간) */
const KEYS = [
  { h: 6, sun: '#ffb47e', sunI: 0.9, sky: '#ffd9bd', ground: '#d6c6b5', hemiI: 0.5, bg: '#fbe6d6' },
  { h: 9, sun: '#ffeacc', sunI: 2.2, sky: '#eef4ff', ground: '#e2e3e5', hemiI: 0.8, bg: '#f1f5f9' },
  { h: 13, sun: '#fffaf0', sunI: 2.8, sky: '#ffffff', ground: '#e5e7eb', hemiI: 0.95, bg: '#f8fafc' },
  { h: 16, sun: '#ffe1b0', sunI: 2.4, sky: '#fff3e3', ground: '#e7dccd', hemiI: 0.8, bg: '#fbf2e7' },
  { h: 18, sun: '#ff9556', sunI: 1.8, sky: '#ffc59c', ground: '#c9b09b', hemiI: 0.55, bg: '#f9d3b8' },
  { h: 19, sun: '#ff6a3d', sunI: 0, sky: '#7d6a9c', ground: '#3d3652', hemiI: 0.22, bg: '#5a4a70' },
  { h: 20.5, sun: '#1e293b', sunI: 0, sky: '#334155', ground: '#1e293b', hemiI: 0.1, bg: '#1e293b' },
  { h: 24, sun: '#0f172a', sunI: 0, sky: '#1e293b', ground: '#0f172a', hemiI: 0.07, bg: '#0f172a' },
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
  /** 방 중심에서 태양을 향하는 3D 단위 벡터 (방 좌표계: +z = 창문 바깥) */
  direction: [number, number, number];
  /** 해가 창문 쪽 하늘에 있어 직사광이 들어올 수 있는지 */
  sunTowardWindow: boolean;
  sunColor: string;
  sunIntensity: number;
  sky: string;
  ground: string;
  hemiIntensity: number;
  background: string;
}

export function computeSun(hour: number, facing: Facing): SunState {
  const h = Math.min(Math.max(hour, MIN_HOUR), MAX_HOUR);
  const t = Math.min(Math.max((h - SUNRISE) / (SUNSET - SUNRISE), 0), 1);
  const isDay = h >= SUNRISE && h < SUNSET;

  // 동(90°) → 남(180°) → 서(270°) 로 이동, 고도는 사인 곡선 (일출·일몰 직후에도 낮게 유지)
  const azimuth = 90 + 180 * t;
  const elevation = isDay ? Math.max(3, MAX_ELEVATION * Math.sin(Math.PI * t)) : -10;

  // 창문 바깥 방향(평면 +y = 3D +z)을 기준으로 한 태양의 상대 각도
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
    sunTowardWindow: isDay && Math.cos(rel) > 0.05,
    sunColor: mix(a.sun, b.sun, k),
    sunIntensity: isDay ? lerp(a.sunI, b.sunI, k) : 0,
    sky: mix(a.sky, b.sky, k),
    ground: mix(a.ground, b.ground, k),
    hemiIntensity: lerp(a.hemiI, b.hemiI, k),
    background: mix(a.bg, b.bg, k),
  };
}
