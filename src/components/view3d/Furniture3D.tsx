import type { ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { isFloorDecor, isRoundType } from '../../data/furnitureCatalog';
import { cornerDeskParts, isRoundRug } from '../../lib/furnitureSize';
import { forgetTap, rememberTap, repeatTapTarget, TAP_MAX_MS, TAP_SLOP_PX } from '../../lib/touchTap';
import { curtainOver, type Sides } from '../../lib/treatments';
import { useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import type { Furniture, Room } from '../../types/layout';
import { M, toWorld } from './coords';
import { FurnitureModel } from './FurnitureModels';
import { useLook, useLookStore } from './look';
import { DecorLayer } from './parts';
import { Rug3D } from './Rug3D';

interface Props {
  item: Furniture;
  room: Room;
  selected: boolean;
  conflict: boolean;
  onSelect: (id: string) => void;
  onRotate: (id: string) => void;
}

const NO_CURTAIN: Sides = [0, 0, 0, 0];

/** 선택·충돌 표시: 실제로 차지하는 바닥 모양 그대로 (원형 가구는 원, ㄱ자 책상은 ㄱ자) */
function FloorMark({ item, color }: { item: Furniture; color: string }) {
  const material = <meshBasicMaterial color={color} transparent opacity={0.38} depthWrite={false} toneMapped={false} />;
  const margin = 0.08;
  if (isRoundType(item.type) || (isFloorDecor(item.type) && isRoundRug(item))) {
    return (
      <mesh position={[0, 0.016, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <circleGeometry args={[(M(item.w) + margin) / 2, 48]} />
        {material}
      </mesh>
    );
  }
  const whole = { x: -item.w / 2, y: -item.d / 2, w: item.w, h: item.d };
  const parts = item.type === 'cornerDesk' ? Object.values(cornerDeskParts(item.w, item.d)) : [whole];
  return (
    <>
      {parts.map((r, i) => {
        // 이어지는 두 번째 조각은 첫 조각과 겹쳐 진해지지 않게 맞닿는 쪽 여백을 뺌
        const join = i ? margin / 2 : 0;
        return (
          <mesh key={i} position={[M(r.x + r.w / 2), 0.016, M(r.y + r.h / 2) + join / 2 + (i ? margin / 4 : 0)]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
            <planeGeometry args={[M(r.w) + margin, M(r.h) + (i ? 0 : margin)]} />
            {material}
          </mesh>
        );
      })}
    </>
  );
}

export function Furniture3D({ item, room, selected, conflict, onSelect, onRotate }: Props) {
  const [x, z] = toWorld(item.x, item.y, room);
  // 2D 시계방향 회전 = 위에서 볼 때 시계방향 = Y축 음의 회전
  const rotY = (-item.rotation * Math.PI) / 180;
  const press = useRef<{ time: number; touch: boolean; wasSelected: boolean } | null>(null);
  const inside = useLook() === 'inside';
  const showroom = useUiStore((s) => s.showroom !== null);
  const marks = useLookStore((s) => s.marks);
  // 책상은 창가 커튼이 윗면을 지나가는 만큼 소품을 앞으로 당겨 놓음
  const curtain = useLayoutStore(useShallow((s) => (item.type === 'desk' || item.type === 'cornerDesk' ? curtainOver(item, room, s.openings) : NO_CURTAIN)));

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    press.current = { time: e.nativeEvent.timeStamp, touch: e.nativeEvent.pointerType !== 'mouse', wasSelected: selected };
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const p = press.current;
    press.current = null;
    // 실내뷰는 사방이 가구와 벽이라, 둘러보려고 끈 것을 선택으로 보지 않음 (쇼룸에서는 상품 창이 열리므로 전체뷰도 같게)
    if ((inside || showroom) && e.delta > TAP_SLOP_PX) return;
    // 손가락·펜으로 이미 선택된 가구를 짧게 다시 탭 → 시계 방향 90° (2D 평면과 같은 기준: 10px·300ms)
    // 화면을 돌리던 드래그·마우스 클릭은 기존대로 선택만
    const tap = p && p.touch && e.delta < TAP_SLOP_PX && e.nativeEvent.timeStamp - p.time < TAP_MAX_MS;
    if (!tap) {
      forgetTap();
      onSelect(item.id);
      return;
    }
    // 같은 자리를 곧바로 다시 탭하면 직전에 탭한 가구로 (선택 직후 화면이 밀려 옆 가구에 떨어져도)
    const { clientX, clientY } = e.nativeEvent;
    const repeat = repeatTapTarget({ clientX, clientY, timeStamp: p.time });
    const id = repeat ?? item.id;
    if (repeat || p.wasSelected) onRotate(id);
    else onSelect(id);
    rememberTap(id, e.nativeEvent);
  };

  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]} onPointerDown={handlePointerDown} onClick={handleClick}>
      {/* 위치만 바뀌는 드래그 중에는 모델을 다시 만들지 않음 */}
      {isFloorDecor(item.type) ? (
        <Rug3D w={item.w} d={item.d} color={item.color} />
      ) : (
        <FurnitureModel type={item.type} w={item.w} d={item.d} h={item.h} seed={item.id} color={item.color} plantStyle={item.plantStyle} curtain={curtain} />
      )}
      {(selected || conflict) && marks && (
        <DecorLayer>
          <FloorMark item={item} color={conflict ? '#ef4444' : '#6366f1'} />
        </DecorLayer>
      )}
    </group>
  );
}
