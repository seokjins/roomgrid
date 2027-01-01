import type { ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { isBathroom, isFloorDecor, isStructure } from '../../data/furnitureCatalog';
import { forgetTap, rememberTap, PICK_SLOP_PX, repeatTapTarget, TAP_MAX_MS } from '../../lib/touchTap';
import { curtainOver, type Sides } from '../../lib/treatments';
import { entrywayPlace } from '../../lib/entryway';
import { tableUnder } from '../../lib/footprints';
import { selectRoomOpenings, useLayoutStore } from '../../store/layoutStore';
import { useUiStore } from '../../store/uiStore';
import type { Furniture, Room } from '../../types/layout';
import { Bathroom3D } from './Bathroom3D';
import { M, toWorld } from './coords';
import { FloorShade } from './FloorShade';
import { usePatternOf } from './wallPattern';
import { FurnitureModel } from './FurnitureModels';
import { InnerWall3D } from './InnerWall3D';
import { useLookStore } from './look';
import { restPose } from './restPose';
import { Rug3D } from './Rug3D';
import { FloorHandle, SelectionMark } from './SelectionMark';

interface Props {
  item: Furniture;
  room: Room;
  selected: boolean;
  conflict: boolean;
  onSelect: (id: string) => void;
  onRotate: (id: string) => void;
}

const NO_CURTAIN: Sides = [0, 0, 0, 0];

export function Furniture3D({ item, room, selected, conflict, onSelect, onRotate }: Props) {
  const table = useLayoutStore((s) => tableUnder(item, s.furniture));
  const entryway = useLayoutStore((s) => s.entryway);
  const doors = useLayoutStore((s) => s.openings);
  const place = useMemo(() => entrywayPlace(entryway, room, doors), [entryway, room, doors]);
  const pose = restPose(item, table, room, place, usePatternOf());
  const [x, z] = toWorld(pose.x, pose.y, room);
  // 2D 시계방향 회전 = 위에서 볼 때 시계방향 = Y축 음의 회전
  const rotY = (-item.rotation * Math.PI) / 180;
  const press = useRef<{ time: number; touch: boolean; wasSelected: boolean } | null>(null);
  const showroom = useUiStore((s) => s.showroom !== null);
  const marks = useLookStore((s) => s.marks);
  // 책상은 창가 커튼이 윗면을 지나가는 만큼 소품을 앞으로 당겨 놓음
  const curtain = useLayoutStore(useShallow((s) => (item.type === 'desk' || item.type === 'cornerDesk' ? curtainOver(item, room, selectRoomOpenings(s)) : NO_CURTAIN)));

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    press.current = { time: e.nativeEvent.timeStamp, touch: e.nativeEvent.pointerType !== 'mouse', wasSelected: selected };
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const p = press.current;
    press.current = null;
    // 가구 위에서 시작했어도 화면을 돌리려고 끈 것은 선택이 아님
    if (e.delta > PICK_SLOP_PX) return;
    // 손가락·펜으로 이미 선택된 가구를 짧게 다시 탭 → 시계 방향 90° (2D 평면과 같게). 마우스 클릭은 선택만
    const tap = p && p.touch && e.nativeEvent.timeStamp - p.time < TAP_MAX_MS;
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
    <group position={[x, M(pose.lift), z]} userData={{ item: item.id }}>
      <group rotation={[0, rotY, 0]} onPointerDown={handlePointerDown} onClick={handleClick}>
        <FloorShade item={item} room={room} at={pose} />
        {/* 위치만 바뀌는 드래그 중에는 모델을 다시 만들지 않음 */}
        {isFloorDecor(item.type) ? (
          <Rug3D w={item.w} d={item.d} color={item.color} />
        ) : isStructure(item.type) ? (
          <InnerWall3D item={item} room={room} />
        ) : isBathroom(item.type) ? (
          <Bathroom3D item={item} room={room} />
        ) : (
          <FurnitureModel type={item.type} w={item.w} d={item.d} h={item.h} seed={item.id} color={item.color} plantStyle={item.plantStyle} isOn={item.isOn} lightTone={item.lightTone} curtain={curtain} />
        )}
      </group>
      {(selected || conflict) && marks && <SelectionMark item={item} room={room} selected={selected} conflict={conflict} movable={!showroom} />}
      {selected && !showroom && <FloorHandle item={item} />}
    </group>
  );
}
