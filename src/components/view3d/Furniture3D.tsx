import type { ThreeEvent } from '@react-three/fiber';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import type { Furniture, Room } from '../../types/layout';
import { M, toWorld } from './coords';

type V3 = [number, number, number];

function Box({ size, position, color }: { size: V3; position: V3; color: string }) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.75} />
    </mesh>
  );
}

/** 가구 모델 (로컬: 중심 바닥 원점, 폭=x, 깊이=z, 앞면=+z) */
function Model({ item }: { item: Furniture }) {
  const { color, accent } = FURNITURE_CATALOG[item.type];
  const w = M(item.w);
  const d = M(item.d);
  const h = M(item.h);

  switch (item.type) {
    case 'bed':
      return (
        <>
          <Box size={[w, 0.25, d]} position={[0, 0.125, 0]} color={color} />
          <Box size={[w - 0.04, 0.18, d - 0.06]} position={[0, 0.34, 0.01]} color={accent} />
          <Box size={[w * 0.7, 0.1, 0.32]} position={[0, 0.48, -d / 2 + 0.26]} color="#ffffff" />
          <Box size={[w - 0.04, 0.05, d * 0.55]} position={[0, 0.45, d * 0.2]} color="#a5b4fc" />
          <Box size={[w, 0.9, 0.06]} position={[0, 0.45, -d / 2 + 0.03]} color={color} />
        </>
      );
    case 'desk': {
      const legH = h - 0.04;
      const lx = w / 2 - 0.04;
      const lz = d / 2 - 0.04;
      return (
        <>
          <Box size={[w, 0.04, d]} position={[0, h - 0.02, 0]} color={color} />
          {[
            [-lx, -lz],
            [lx, -lz],
            [-lx, lz],
            [lx, lz],
          ].map(([x, z], i) => (
            <Box key={i} size={[0.04, legH, 0.04]} position={[x, legH / 2, z]} color={accent} />
          ))}
          <Box size={[0.34, 0.22, 0.02]} position={[0, h + 0.14, -d / 2 + 0.12]} color="#1f2937" />
        </>
      );
    }
    case 'chair': {
      const seatY = 0.45;
      const lx = w / 2 - 0.04;
      const lz = d / 2 - 0.04;
      return (
        <>
          <Box size={[w, 0.05, d]} position={[0, seatY, 0]} color={color} />
          {[
            [-lx, -lz],
            [lx, -lz],
            [-lx, lz],
            [lx, lz],
          ].map(([x, z], i) => (
            <Box key={i} size={[0.03, seatY, 0.03]} position={[x, seatY / 2, z]} color={accent} />
          ))}
          <Box size={[w, h - seatY, 0.04]} position={[0, seatY + (h - seatY) / 2, d / 2 - 0.03]} color={color} />
        </>
      );
    }
    case 'wardrobe':
      return (
        <>
          <Box size={[w, h, d]} position={[0, h / 2, 0]} color={color} />
          <Box size={[0.006, h - 0.06, 0.006]} position={[0, h / 2, d / 2 + 0.003]} color={accent} />
          <Box size={[0.015, 0.25, 0.02]} position={[-0.04, h * 0.55, d / 2 + 0.01]} color={accent} />
          <Box size={[0.015, 0.25, 0.02]} position={[0.04, h * 0.55, d / 2 + 0.01]} color={accent} />
        </>
      );
    case 'nightstand':
      return (
        <>
          <Box size={[w, h, d]} position={[0, h / 2, 0]} color={color} />
          <Box size={[w - 0.04, 0.005, 0.005]} position={[0, h * 0.55, d / 2 + 0.003]} color={accent} />
          <Box size={[0.08, 0.015, 0.02]} position={[0, h * 0.75, d / 2 + 0.01]} color={accent} />
        </>
      );
    case 'bookshelf': {
      const shelves = 5;
      const books = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];
      return (
        <>
          <Box size={[0.02, h, d]} position={[-w / 2 + 0.01, h / 2, 0]} color={color} />
          <Box size={[0.02, h, d]} position={[w / 2 - 0.01, h / 2, 0]} color={color} />
          <Box size={[w, h, 0.01]} position={[0, h / 2, -d / 2 + 0.005]} color={color} />
          {Array.from({ length: shelves + 1 }, (_, i) => (
            <Box key={i} size={[w - 0.04, 0.02, d - 0.01]} position={[0, (h - 0.02) * (i / shelves) + 0.01, 0.005]} color={color} />
          ))}
          {Array.from({ length: shelves - 1 }, (_, i) => (
            <Box
              key={`b${i}`}
              size={[w * 0.45, (h / shelves) * 0.7, d * 0.7]}
              position={[i % 2 ? 0.1 : -0.1, (h / shelves) * (i + 1) + (h / shelves) * 0.36, 0]}
              color={books[i % books.length]}
            />
          ))}
        </>
      );
    }
  }
}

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
      <Model item={item} />
      {(selected || conflict) && (
        <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[M(item.w) + 0.08, M(item.d) + 0.08]} />
          <meshBasicMaterial color={conflict ? '#ef4444' : '#6366f1'} transparent opacity={0.4} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}
