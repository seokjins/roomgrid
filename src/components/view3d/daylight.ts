import { useLayoutEffect, type DependencyList } from 'react';
import { ceilingLevel, lampLevel } from '../../lib/ceiling';
import { computeSun, type SunState } from '../../lib/sun';
import type { Facing, InteriorSettings } from '../../types/layout';

/** 지금 이 순간의 빛 */
export interface Daylight {
  hour: number;
  facing: Facing;
  sun: SunState;
  /** 천장 조명이 켜진 정도 0~1 */
  level: number;
  /** 장스탠드·탁상 조명이 켜진 정도 0~1 */
  lamp: number;
}

export type LightSetting = Pick<InteriorSettings, 'lightPower' | 'lampOn'>;

const light = (hour: number, facing: Facing, { lightPower, lampOn }: LightSetting): Daylight => ({
  hour,
  facing,
  sun: computeSun(hour, facing),
  level: ceilingLevel(lightPower, hour),
  lamp: lampLevel(lampOn, hour),
});

/**
 * 시간에 따라 바뀌는 햇빛·하늘·조명을 리액트를 거치지 않고 Three.js 객체에 바로 써 넣는 통로.
 * 채광 재생 중에는 매 프레임(DayDriver 의 useFrame), 슬라이더를 움직일 때는 그때 한 번 불린다.
 * 여기에 연결된 값(광원 세기·재질 색·유니폼)은 JSX 에 적지 않는다. 적어 두면 다시 그려질 때 옛 값으로 되돌아간다.
 */
let now = light(14, 'S', { lightPower: 'auto', lampOn: false });
const listeners = new Set<(d: Daylight) => void>();

export const daylight = () => now;

export function showDaylight(hour: number, facing: Facing, setting: LightSetting) {
  now = light(hour, facing, setting);
  for (const apply of listeners) apply(now);
}

/** 빛이 바뀔 때마다 apply 로 자기 객체를 고침. deps = apply 가 쓰는 값(방·재질 등) */
export function useDaylight(apply: (d: Daylight) => void, deps: DependencyList) {
  useLayoutEffect(() => {
    apply(now);
    listeners.add(apply);
    return () => void listeners.delete(apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** 시각은 그대로 두고 연결된 객체에 한 번 더 써 넣음 (그림자 맵 크기처럼 시간 밖의 것이 바뀌었을 때) */
export function repeatDaylight() {
  for (const apply of listeners) apply(now);
}
