import { wallLift } from '../../lib/wallRelief';
import { wallSpot } from '../../lib/wallUnits';
import type { Furniture, Room } from '../../types/layout';
import { M, wallSpan, wallTransform } from './coords';
import { FurnitureModel } from './FurnitureModels';
import { useLookStore } from './look';
import { DecorLayer, WallSide } from './parts';
import { SelectedOutline, WallGuide, WallPick, type Hole } from './wallMarks';
import { usePatternOf } from './wallPattern';

interface Props {
  item: Furniture;
  room: Room;
  selected: boolean;
  conflict: boolean;
  onSelect: (id: string) => void;
  /** 잘린 벽 가이드·선택 테두리 표시 (4컷 캡처 중에는 false) */
  showGuides: boolean;
}

/**
 * 벽 위쪽에 거는 가전(벽걸이 에어컨). 배치 자료는 가구와 같지만 3D 에서는 액자처럼 벽을 따라간다:
 * 벽이 잘려 안 보일 때는 허공에 뜨지 않게 자리만 가이드로 남고, 바닥 그늘도 만들지 않음.
 */
export function WallUnit3D({ item, room, selected, conflict, onSelect, showGuides }: Props) {
  const marks = useLookStore((s) => s.marks);
  const patternOf = usePatternOf();
  const spot = wallSpot(item, room);
  const t = wallTransform(spot.wall, room);
  const [u0, u1] = wallSpan(spot.offset, spot.width, t.length, t.flip);
  const lift = M(wallLift(patternOf(spot.wall)));
  const hole: Hole = { u0, u1, v0: spot.mountHeight, v1: spot.mountHeight + spot.height };
  const depth = lift + M(item.d);

  return (
    <>
      <WallSide position={t.position} rotationY={t.rotationY}>
        <DecorLayer>
          <group position={[M((u0 + u1) / 2), M(hole.v0), lift + M(item.d) / 2]}>
            <FurnitureModel type={item.type} w={item.w} d={item.d} h={item.h} seed={item.id} color={item.color} curtain={NO_CURTAIN} />
          </group>
        </DecorLayer>
      </WallSide>
      {showGuides && (
        <WallSide position={t.position} rotationY={t.rotationY} invert>
          <DecorLayer>
            <WallGuide kind="frame" hole={hole} />
          </DecorLayer>
        </WallSide>
      )}
      <group position={[...t.position]} rotation={[0, t.rotationY, 0]}>
        <WallPick id={item.id} hole={hole} depth={depth} onSelect={onSelect} />
        {(selected || conflict) && showGuides && marks && (
          <DecorLayer>
            <SelectedOutline hole={hole} margin={0.035} front={depth} danger={conflict} />
          </DecorLayer>
        )}
      </group>
    </>
  );
}

const NO_CURTAIN: [number, number, number, number] = [0, 0, 0, 0];
