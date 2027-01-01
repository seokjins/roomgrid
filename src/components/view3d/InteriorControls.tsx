import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import type { PerspectiveCamera } from 'three';
import {
  PITCH,
  forwardOf,
  insideFocus,
  insideFov,
  insidePreset,
  keepInside,
  pathBlocked,
  rightOf,
  softPitch,
  turnTo,
  roamable,
  type InsidePose,
  type InsidePreset,
} from '../../lib/interiorView';
import { useDragStore } from '../../store/dragStore';
import { useLayoutSource } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import type { Furniture, Opening, Room } from '../../types/layout';
import { focusBox } from './focusBox';
import { aimInside } from './insideCamera';
import { useLookStore } from './look';

/** 구도 버튼을 눌렀을 때 카메라가 옮겨 가는 시간 (ms) */
const MOVE_MS = 650;
/** 손을 뗀 뒤 마우스·손가락 속도만큼 더 도는 시간 (ms) */
const GLIDE_MS = 110;
/** 한 번에 이만큼씩 나눠 걸어 얇은 파티션을 건너뛰지 않게 (m) */
const STEP = 0.08;
/** 옆으로 끌 때 눈앞 이 거리의 물체가 손가락을 따라옴 (m) */
const NEAR_DEPTH = 2.5;

/** 손가락이 한 번 움직인 신호로 걸을 수 있는 최대 거리 (m): 손가락이 튀어도 멀리 날아가지 않게 */
const STRIDE = 0.8;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** 부드러운 제한(softPitch)을 거친 뒤 각도가 원하는 값이 되도록 */
const rawPitch = (pitch: number) => {
  const limit = pitch < 0 ? -PITCH.min : PITCH.max;
  return Math.sign(pitch) * limit * Math.atanh(Math.min(0.95, Math.abs(pitch) / limit));
};

/** 캔버스를 새로 만들 때 서 있던 자리를 넘겨 주는 곳 */
export interface InsideMemory {
  /** 지금 서 있는 자리. 실내뷰가 켜져 있는 동안만 */
  here: (() => InsidePose | null) | null;
  /** 새 캔버스가 이어받을 자리 (한 번 쓰고 비움) */
  kept: InsidePose | null;
}

interface Props {
  room: Room;
  openings: Opening[];
  furniture: Furniture[];
  /** 고른 구도. 같은 구도를 다시 눌러도 움직이도록 nonce 를 올림 */
  request: { preset: InsidePreset; nonce: number };
  memory: MutableRefObject<InsideMemory>;
  /** 키 큰 가구를 가로질러야 하는 이동: 화면을 잠깐 가린 사이 자리를 옮김 */
  onCut: (move: () => void) => void;
  /** 손으로 시점을 바꾸기 시작함 (고른 구도에서 벗어남) */
  onMove: () => void;
}

/**
 * 실내뷰 시점 조작. 눈높이(1.5m)를 지키며 방 안을 둘러보고 걸어 다닌다.
 *  - 한 손가락·왼쪽 드래그: 둘러보기 (장면이 손가락을 따라옴)
 *  - 휠·두 손가락 벌리기: 앞뒤로 걷기 / 오른쪽 드래그·두 손가락 끌기: 옆으로 걷기
 * 벽과 키 큰 가구는 뚫지 않는다.
 */
export function InteriorControls({ room, openings, furniture, request, memory, onCut, onMove }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const connected = useThree((s) => s.events.connected) as HTMLElement | undefined;
  const element = connected ?? gl.domElement;

  const area = useMemo(() => roamable(room, openings, furniture), [room, openings, furniture]);
  const latest = useRef({ room, openings, furniture, area, size, onCut, onMove });
  latest.current = { room, openings, furniture, area, size, onCut, onMove };

  /** now = 지금 화면, goal = 향하는 곳. pitch 는 제한을 거치기 전 값 */
  const view = useRef<{ now: InsidePose; goal: InsidePose; tween: { from: InsidePose; start: number } | null } | null>(null);

  /** 부드럽게 옮겨 감. 키 큰 가구를 가로질러야 하면 화면을 잠깐 가리고 옮김 */
  const goTo = useRef((pose: InsidePose) => {
    const v = view.current;
    if (!v) return;
    if (pathBlocked(latest.current.area, v.now, pose)) {
      latest.current.onCut(() => {
        view.current = { now: { ...pose }, goal: { ...pose }, tween: null };
      });
    } else {
      v.goal = { ...pose, yaw: v.now.yaw + turnTo(v.now.yaw, pose.yaw) };
      v.tween = { from: { ...v.now }, start: performance.now() };
    }
  }).current;

  useLayoutEffect(() => {
    const m = memory.current;
    const here = () => view.current && { ...view.current.goal };
    m.here = here;
    return () => {
      if (m.here === here) m.here = null;
    };
  }, [memory]);

  // 구도 버튼 (처음에는 바로 그 자리에서 시작. 캔버스를 새로 만든 것이면 서 있던 자리에서)
  useLayoutEffect(() => {
    const l = latest.current;
    const aspect = l.size.width / Math.max(1, l.size.height);
    const kept = view.current ? null : memory.current.kept;
    memory.current.kept = null;
    const pose = kept ?? insidePreset(request.preset, l.room, l.openings, l.furniture, aspect, useUiStore.getState().fov);
    if (!kept) pose.pitch = rawPitch(pose.pitch);
    if (!view.current) {
      view.current = { now: { ...pose }, goal: { ...pose }, tween: null };
      aimInside(camera, { ...pose, pitch: softPitch(pose.pitch) }, useUiStore.getState().fov, aspect);
      return;
    }
    goTo(pose);
  }, [request, camera, goTo, memory]);

  // 쇼룸 상품 바에서 고른 가구를 바라봄 (이미 고른 채로 실내뷰에 들어온 경우는 구도 그대로)
  const layout = useLayoutSource();
  const focus = useUiStore((s) => s.showroomFocus);
  const seen = useRef(focus);
  useEffect(() => {
    if (focus === seen.current) return;
    seen.current = focus;
    const l = latest.current;
    const box = focus && focusBox(focus.id, layout.getState());
    if (!box || !view.current) return;
    const { x, y, z } = box.center;
    const pose = insideFocus(view.current.now, { x, y, z, id: focus.id }, l.room, l.openings, l.furniture, l.size.width / Math.max(1, l.size.height), useUiStore.getState().fov);
    goTo({ ...pose, pitch: rawPitch(pose.pitch) });
    l.onMove();
  }, [focus, layout, goTo]);

  // 방 크기·가구가 바뀌어 지금 자리가 막히면 빈 자리로 (가구를 끄는 동안에는 시점을 붙잡아 두고, 놓은 뒤에)
  const dragging = useDragStore((s) => s.moving !== null);
  useEffect(() => {
    if (dragging) return;
    const goal = view.current?.goal;
    if (goal) Object.assign(goal, keepInside(area, goal.x, goal.z));
  }, [area, dragging]);

  useFrame((_, delta) => {
    const v = view.current;
    if (!v || useLookStore.getState().shot !== null) return;
    const { now, goal, tween } = v;
    if (tween) {
      const t = Math.min(1, (performance.now() - tween.start) / MOVE_MS);
      const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      for (const key of ['x', 'z', 'yaw', 'pitch'] as const) now[key] = tween.from[key] + (goal[key] - tween.from[key]) * k;
      if (t >= 1) v.tween = null;
    } else {
      const k = 1 - Math.exp(-15 * Math.min(delta, 0.1));
      // 목표에 거의 닿으면 딱 멈춰, 멈춘 화면을 선명하게 한 번만 그릴 수 있게
      for (const key of ['x', 'z', 'yaw', 'pitch'] as const) now[key] = Math.abs(goal[key] - now[key]) < 3e-4 ? goal[key] : now[key] + (goal[key] - now[key]) * k;
    }
    aimInside(camera, { ...now, pitch: softPitch(now.pitch) }, useUiStore.getState().fov, size.width / Math.max(1, size.height));
  });

  useEffect(() => {
    const touchAction = element.style.touchAction;
    element.style.touchAction = 'none';
    const held = new Map<number, { x: number; y: number }>();
    /** 두 손가락을 쓴 뒤에는 모두 뗄 때까지 한 손가락 둘러보기를 하지 않음 */
    let pinching = false;
    let spread = 0;
    let glide = { yaw: 0, pitch: 0, time: 0 };

    /** 화면 1px 이 도는 각도·옮겨 가는 거리 */
    const perPixel = () => {
      const { width, height } = latest.current.size;
      const vertical = (insideFov(useUiStore.getState().fov, width / Math.max(1, height)) * Math.PI) / 180;
      const half = Math.tan(vertical / 2) * (width / Math.max(1, height));
      return { yaw: (2 * Math.atan(half)) / Math.max(1, width), pitch: vertical / Math.max(1, height), walk: (2 * half * NEAR_DEPTH) / Math.max(1, width) };
    };
    const stopTween = () => {
      const v = view.current;
      if (!v?.tween) return;
      v.tween = null;
      v.goal = { ...v.now };
    };
    const look = (yaw: number, pitch: number) => {
      const goal = view.current?.goal;
      if (!goal || !Number.isFinite(yaw + pitch)) return;
      if (yaw || pitch) latest.current.onMove();
      goal.yaw += yaw;
      goal.pitch = clamp(goal.pitch + pitch, PITCH.min * 1.7, PITCH.max * 1.7);
    };
    const walk = (forward: number, side: number) => {
      const goal = view.current?.goal;
      if (!goal || !Number.isFinite(forward + side)) return;
      forward = clamp(forward, -STRIDE, STRIDE);
      side = clamp(side, -STRIDE, STRIDE);
      if (forward || side) latest.current.onMove();
      const [fx, fz] = forwardOf(goal.yaw);
      const [rx, rz] = rightOf(goal.yaw);
      const dx = fx * forward + rx * side;
      const dz = fz * forward + rz * side;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STEP));
      for (let i = 0; i < steps; i++) Object.assign(goal, keepInside(latest.current.area, goal.x + dx / steps, goal.z + dz / steps));
    };
    const distance = () => {
      const [a, b] = [...held.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    const down = (e: PointerEvent) => {
      if (useDragStore.getState().held) return; // 선택한 가구를 잡은 손가락
      stopTween();
      held.set(e.pointerId, { x: e.clientX, y: e.clientY });
      element.setPointerCapture?.(e.pointerId);
      glide = { yaw: 0, pitch: 0, time: 0 };
      if (held.size === 2) {
        pinching = true;
        spread = distance();
      }
    };
    const move = (e: PointerEvent) => {
      const p = held.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      const px = perPixel();
      if (held.size === 2) {
        const next = distance();
        walk((next - spread) * px.walk * 1.4, (-dx / 2) * px.walk);
        spread = next;
      } else if (held.size === 1 && !pinching) {
        if (e.pointerType === 'mouse' && !(e.buttons & 1)) walk(dy * px.walk, -dx * px.walk);
        else {
          look(dx * px.yaw, dy * px.pitch);
          const dt = Math.max(1, e.timeStamp - glide.time);
          if (glide.time) glide = { yaw: glide.yaw * 0.5 + ((dx * px.yaw) / dt) * 0.5, pitch: glide.pitch * 0.5 + ((dy * px.pitch) / dt) * 0.5, time: e.timeStamp };
          else glide.time = e.timeStamp;
        }
      }
    };
    const up = (e: PointerEvent) => {
      if (!held.delete(e.pointerId)) return;
      if (held.size > 0) return;
      if (!pinching && e.type === 'pointerup' && e.timeStamp - glide.time < 60) look(glide.yaw * GLIDE_MS, glide.pitch * GLIDE_MS);
      pinching = false;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (useDragStore.getState().held) return;
      stopTween();
      const dy = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
      walk(clamp(-dy * (e.ctrlKey ? 0.012 : 0.0025), -0.4, 0.4), 0);
    };
    const menu = (e: Event) => e.preventDefault();

    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('contextmenu', menu);
    return () => {
      element.style.touchAction = touchAction;
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('contextmenu', menu);
    };
  }, [element]);

  return null;
}
