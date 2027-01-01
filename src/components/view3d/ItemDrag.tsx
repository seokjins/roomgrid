import { useThree } from '@react-three/fiber';
import { useEffect, useRef, type RefObject } from 'react';
import { Plane, Ray, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { floorPoint } from '../../lib/floorDrag';
import { restHeight } from '../../lib/footprints';
import { snapOffset } from '../../lib/openings';
import { forgetTap, PICK_SLOP_PX } from '../../lib/touchTap';
import { spaceRect } from '../../lib/veranda';
import { useDragStore } from '../../store/dragStore';
import { useLayoutSource, type MoveStart } from '../../store/layoutStore';
import type { Room, Wall, WallFrame } from '../../types/layout';
import { FLOOR_Y, M, toPlan, toWorld, wallTransform } from './coords';
import { PICK_LAYER } from './parts';

/** 마우스는 4px 만 움직여도 끌기 시작 (2D 평면과 같게) */
const MOUSE_SLOP_PX = 4;
/** 벽면을 이보다 비스듬히 보면 벽 위 좌표를 믿지 않음 (광선과 벽면 사이 각의 사인) */
const MIN_WALL_ANGLE = 0.06;

type Controls = { enabled: boolean; enableDamping: boolean; update: () => void };

/** 잡은 것: 가구는 바닥 위(dx·dz = 잡은 자리 − 가구 중심, level = 잡은 순간 놓여 있던 면의 높이, m), 액자는 걸린 벽 위(grab = 잡은 자리 − 액자 시작점, cm) */
type Target =
  | { kind: 'furniture'; id: string; shift: Vector2; dx: number; dz: number; level: number }
  | { kind: 'frame'; id: string; wall: Wall; grab: number };

interface Press {
  pointer: number;
  type: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  target: Target;
  controls: Controls | null;
  /** 끌기 시작하기 전의 배치. null 이면 아직 탭 */
  start: MoveStart | null;
  /** 마지막으로 내가 옮긴 배치. 다른 곳에서 배치가 바뀌었는지 확인용 */
  last: unknown[];
}

const owner = (o: Object3D | null): string | null => {
  for (let at = o; at; at = at.parent) if (typeof at.userData.item === 'string') return at.userData.item;
  return null;
};

const wallPlane = new Plane();
const wallHit = new Vector3();
const wallNormal = new Vector3();

/** 광선이 가리키는 벽 위 자리 (벽 시작점에서 cm). 벽면과 거의 나란하면 null */
function alongWall(caster: Raycaster, wall: Wall, room: Room): number | null {
  const t = wallTransform(wall, room);
  wallNormal.set(Math.sin(t.rotationY), 0, Math.cos(t.rotationY));
  if (Math.abs(caster.ray.direction.dot(wallNormal)) < MIN_WALL_ANGLE) return null;
  wallPlane.setFromNormalAndCoplanarPoint(wallNormal, wallHit.set(...t.position));
  if (!caster.ray.intersectPlane(wallPlane, wallHit)) return null;
  const u = ((wallHit.x - t.position[0]) * Math.cos(t.rotationY) - (wallHit.z - t.position[2]) * Math.sin(t.rotationY)) * 100;
  return t.flip ? t.length - u : u;
}

/**
 * 선택한 가구·액자를 3D 화면에서 직접 끌어 옮긴다.
 *  - 선택하지 않은 것·빈 바닥·벽을 끌면 아무것도 하지 않아 카메라가 그대로 돈다
 *  - 선택한 것을 누르면 카메라를 잠그고, 손을 떼거나 취소되면 어느 경우에도 다시 푼다
 *  - 두 번째 손가락이 닿으면 끌기를 취소하고 처음 자리로 되돌린 뒤 두 손가락을 카메라에 넘긴다
 * 카메라 조작보다 먼저 판단해야 하므로 같은 요소에 캡처 단계로 듣는다.
 */
export function ItemDrag({ items, room, enabled }: { items: RefObject<Object3D>; room: Room; enabled: boolean }) {
  const get = useThree((s) => s.get);
  const gl = useThree((s) => s.gl);
  const connected = useThree((s) => s.events.connected) as HTMLElement | undefined;
  const element = connected ?? gl.domElement;
  const layout = useLayoutSource();
  const latest = useRef({ room, enabled });
  latest.current = { room, enabled };
  const stop = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = gl.domElement;
    const caster = new Raycaster();
    caster.layers.enable(PICK_LAYER);
    const touching = new Set<number>();
    let press: Press | null = null;
    /** 첫 손가락을 카메라에 다시 넘기는 중 */
    let replaying = false;
    /** 끌고 난 뒤 따라오는 클릭은 선택·회전으로 보지 않음 */
    let swallow = false;

    const screen = (x: number, y: number) => {
      const r = canvas.getBoundingClientRect();
      return new Vector2(((x - r.left) / Math.max(1, r.width)) * 2 - 1, 1 - ((y - r.top) / Math.max(1, r.height)) * 2);
    };
    const aim = (at: Vector2) => {
      const { camera } = get();
      camera.updateMatrixWorld();
      caster.setFromCamera(at, camera);
    };
    const arrays = () => {
      const { furniture, wallFrames } = layout.getState();
      return [furniture, wallFrames];
    };

    /** 누른 자리에서 가장 앞에 보이는 것이 선택한 가구·액자이면 그 잡은 자리 */
    const grab = (x: number, y: number): Target | null => {
      const { selectedId, furniture, wallFrames } = layout.getState();
      if (!selectedId || !items.current) return null;
      const at = screen(x, y);
      aim(at);
      // 잘린 벽 너머로 보이는 다른 액자의 판정 상자는 건너뜀 (탭으로 고를 때와 같게)
      const first = caster.intersectObject(items.current, true).find((h) => {
        const id = owner(h.object);
        return id !== null && (id === selectedId || !h.object.userData.backdrop);
      });
      if (!first || owner(first.object) !== selectedId) return null;
      const { room: r } = latest.current;
      const item = furniture.find((f) => f.id === selectedId);
      // 잠긴 것은 잡지 않음 → 끌어도 카메라만 돎
      if (item?.locked) return null;
      if (item) {
        // 잡은 자리 바로 아래 바닥이 손가락을 따라오게: 키 큰 옷장 위쪽을 잡거나 실내뷰에서 눈높이 위를 잡아도 튀지 않음
        const level = FLOOR_Y + M(restHeight(item, furniture));
        const foot = new Vector3(first.point.x, level, first.point.z);
        const seen = foot.clone().applyMatrix4(get().camera.matrixWorldInverse);
        if (seen.z > -0.1) return null; // 발밑이라 화면으로 가늠할 수 없음
        foot.project(get().camera);
        const [cx, cz] = toWorld(item.x, item.y, r);
        return { kind: 'furniture', id: item.id, shift: new Vector2(foot.x, foot.y).sub(at), dx: first.point.x - cx, dz: first.point.z - cz, level };
      }
      const frame = wallFrames.find((f) => f.id === selectedId);
      const along = frame && alongWall(caster, frame.wall, r);
      return frame && typeof along === 'number' ? { kind: 'frame', id: frame.id, wall: frame.wall, grab: along - frame.offset } : null;
    };

    /** 손가락 자리로 옮김. 스냅과 벽 제한은 2D 평면과 같은 store 함수가 맡고, 자리를 믿을 수 없으면 직전 자리를 지킴 */
    const slide = (p: Press) => {
      const { room: r } = latest.current;
      const { target } = p;
      const at = screen(p.x, p.y);
      const s = layout.getState();
      if (target.kind === 'furniture') {
        aim(at.add(target.shift));
        // 베란다가 있으면 베란다까지 끌고 나갈 수 있게, 방과 베란다를 감싸는 사각형에서 계산
        const all = spaceRect(r, s.veranda);
        const [ox, oz] = toWorld(all.x + all.w / 2, all.y + all.h / 2, r);
        const spot = floorPoint(s.veranda ? new Ray(caster.ray.origin.clone().sub(new Vector3(ox, 0, oz)), caster.ray.direction) : caster.ray, target.level, M(all.w) / 2, M(all.h) / 2);
        if (spot) s.moveFurniture(target.id, ...toPlan(spot.x + ox - target.dx, spot.z + oz - target.dz, r), true);
      } else {
        aim(at);
        const along = alongWall(caster, target.wall, r);
        const frame: WallFrame | undefined = s.wallFrames.find((f) => f.id === target.id);
        if (along !== null && frame) s.moveWallFrame(target.id, target.wall, snapOffset(along - target.grab), true);
      }
      p.last = arrays();
    };

    /** 끝내기. keep: 옮긴 자리를 남기고 기록 한 번 / 아니면 처음 자리로. 어느 쪽이든 카메라 잠금을 풂 */
    const finish = (keep: boolean) => {
      const p = press;
      if (!p) return;
      press = null;
      if (p.controls) p.controls.enabled = true;
      canvas.style.cursor = '';
      useDragStore.setState({ held: false, moving: null });
      if (!p.start) return;
      swallow = true;
      // 끄는 사이 다른 곳에서 배치가 바뀌었으면(불러오기 등) 건드리지 않음
      if (arrays().some((a, i) => a !== p.last[i])) return;
      if (keep) layout.getState().commitMove(p.target.id, p.start);
      else layout.getState().revertMove(p.start);
    };
    stop.current = () => finish(true);

    const down = (e: PointerEvent) => {
      if (replaying) return;
      swallow = false;
      if (e.isPrimary) touching.clear(); // 떼는 신호를 놓친 손가락이 남아 있지 않게
      touching.add(e.pointerId);
      // 뗀 신호를 놓친 채 다시 누른 것이면 옮긴 자리를 남기고, 이번 누름은 처음부터 판단
      if (press?.pointer === e.pointerId) {
        finish(true);
        swallow = false;
      }
      if (press) {
        const { pointer, type, x, y } = press;
        finish(false);
        // 첫 손가락은 카메라가 모르고 있으므로 지금 자리에서 다시 눌러 줌 → 이어지는 두 번째 손가락과 함께 확대·이동
        replaying = true;
        canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: pointer, pointerType: type, isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1 }));
        replaying = false;
        return;
      }
      if (!latest.current.enabled || touching.size > 1 || !e.isPrimary || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = grab(e.clientX, e.clientY);
      if (!target) return;
      const controls = get().controls as unknown as Controls | null;
      if (controls) {
        // 직전에 돌리던 관성이 남아 있으면 비움 (놓은 뒤 화면이 혼자 돌지 않게)
        const { enableDamping } = controls;
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = enableDamping;
        controls.enabled = false;
      }
      press = { pointer: e.pointerId, type: e.pointerType, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, target, controls, start: null, last: arrays() };
      useDragStore.setState({ held: true });
    };

    const move = (e: PointerEvent) => {
      const p = press;
      if (!p || e.pointerId !== p.pointer) return;
      // 마우스·펜을 뗀 신호를 놓친 경우 (창 밖에서 놓기 등)
      if (e.buttons === 0 && p.type !== 'touch') return finish(true);
      p.x = e.clientX;
      p.y = e.clientY;
      if (arrays().some((a, i) => a !== p.last[i])) return finish(true);
      if (!p.start) {
        if (Math.hypot(p.x - p.startX, p.y - p.startY) <= (p.type === 'mouse' ? MOUSE_SLOP_PX : PICK_SLOP_PX)) return;
        p.start = layout.getState().beginMove();
        forgetTap();
        canvas.style.cursor = 'grabbing';
        useDragStore.setState({ moving: p.target.id });
        if (p.type === 'touch') navigator.vibrate?.(10);
      }
      slide(p);
    };

    const up = (e: PointerEvent) => {
      touching.delete(e.pointerId);
      if (press?.pointer === e.pointerId) finish(e.type === 'pointerup');
    };
    const click = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.stopImmediatePropagation();
    };
    const leave = () => {
      touching.clear();
      finish(true);
    };
    /** 끄는 동안의 단축키(회전·삭제·되돌리기)는 막고, Esc 는 끌기 취소 */
    const key = (e: KeyboardEvent) => {
      if (!press?.start) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') finish(false);
    };

    element.addEventListener('pointerdown', down, true);
    element.addEventListener('click', click, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', leave);
    document.addEventListener('visibilitychange', leave);
    return () => {
      finish(true);
      element.removeEventListener('pointerdown', down, true);
      element.removeEventListener('click', click, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', leave);
      document.removeEventListener('visibilitychange', leave);
    };
  }, [element, gl, get, layout, items]);

  // 쇼룸·4컷 시트·실사 렌더가 시작되면 끌던 것을 그 자리에 놓음
  useEffect(() => {
    if (!enabled) stop.current();
  }, [enabled]);

  return null;
}
