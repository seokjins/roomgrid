import type { ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import { forgetTap, rememberTap, repeatTapTarget, TAP_MAX_MS, TAP_SLOP_PX } from '../../lib/touchTap';
import type { Furniture, Room } from '../../types/layout';
import { M, toWorld } from './coords';
import { FurnitureModel } from './FurnitureModels';
import { DecorLayer } from './parts';

interface Props {
  item: Furniture;
  room: Room;
  selected: boolean;
  conflict: boolean;
  onSelect: (id: string) => void;
  onRotate: (id: string) => void;
}

export function Furniture3D({ item, room, selected, conflict, onSelect, onRotate }: Props) {
  const [x, z] = toWorld(item.x, item.y, room);
  // 2D 시계방향 회전 = 위에서 볼 때 시계방향 = Y축 음의 회전
  const rotY = (-item.rotation * Math.PI) / 180;
  const press = useRef<{ time: number; touch: boolean; wasSelected: boolean } | null>(null);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    press.current = { time: e.nativeEvent.timeStamp, touch: e.nativeEvent.pointerType !== 'mouse', wasSelected: selected };
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const p = press.current;
    press.current = null;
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
      <FurnitureModel type={item.type} w={item.w} d={item.d} h={item.h} seed={item.id} />
      {(selected || conflict) && (
        <DecorLayer>
          <mesh position={[0, 0.016, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
            <planeGeometry args={[M(item.w) + 0.08, M(item.d) + 0.08]} />
            <meshBasicMaterial color={conflict ? '#ef4444' : '#6366f1'} transparent opacity={0.38} depthWrite={false} toneMapped={false} />
          </mesh>
        </DecorLayer>
      )}
    </group>
  );
}
