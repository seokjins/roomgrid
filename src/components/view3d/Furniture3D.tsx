import type { ThreeEvent } from '@react-three/fiber';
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
}

export function Furniture3D({ item, room, selected, conflict, onSelect }: Props) {
  const [x, z] = toWorld(item.x, item.y, room);
  // 2D 시계방향 회전 = 위에서 볼 때 시계방향 = Y축 음의 회전
  const rotY = (-item.rotation * Math.PI) / 180;

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(item.id);
  };

  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]} onClick={handleClick}>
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
