import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect } from 'react';
import { dayHour, dayWaiting, holdDay, tickDay, useDayClock } from '../../store/dayClock';
import { useLayoutStore } from '../../store/layoutStore';
import { useSheetStore } from '../../store/sheetStore';
import { useUiStore } from '../../store/uiStore';
import { showDaylight } from './daylight';
import { useLookStore } from './look';
import { requestShadowUpdate } from './shadowUpdate';

/** 사진을 찍거나 창을 띄우는 동안에는 시간을 멈춤 */
const held = () => useLookStore.getState().shot !== null || useSheetStore.getState().busy || useUiStore.getState().rendering;

/**
 * 채광의 시간을 3D 에 전함. Canvas 의 맨 앞에 두어 다른 것들이 그려지기 전에 지금 시각의 빛을 정한다.
 * 재생 중에는 매 프레임 재생 시계를 읽어 광원·재질을 바로 고치고, 스토어(시간 글자·슬라이더·2D)는 125ms 마다 따라온다.
 */
export function DayDriver() {
  useLayoutEffect(() => {
    const show = () => {
      const { hour, facing, interior } = useLayoutStore.getState();
      showDaylight(useDayClock.getState().playing ? dayHour() : hour, facing, interior);
    };
    show();
    return useLayoutStore.subscribe((s, prev) => {
      const setting = s.facing !== prev.facing || s.interior !== prev.interior;
      // 재생 중에 바뀐 시각은 이미 화면에 있음
      if (setting || (s.hour !== prev.hour && !useDayClock.getState().playing)) show();
    });
  }, []);

  // 멈추면 마지막에 보인 시각이 그대로 남게 함
  useEffect(
    () =>
      useDayClock.subscribe((s) => {
        if (s.playing) return;
        const { hour, facing, interior } = useLayoutStore.getState();
        showDaylight(hour, facing, interior);
      }),
    [],
  );

  useFrame((_, delta) => {
    if (!useDayClock.getState().playing) return;
    if (held()) {
      holdDay();
      return;
    }
    // 첫 장을 준비하는 동안에도 빛은 지금 시각으로 되돌려 둠 (미리 그리기가 앞선 시각으로 바꿔 놓음)
    if (dayWaiting()) holdDay();
    else tickDay(delta);
    const { facing, interior } = useLayoutStore.getState();
    showDaylight(dayHour(), facing, interior);
    requestShadowUpdate(1);
  }, -1);

  return null;
}
