import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { ExtrudeGeometry, PlaneGeometry, Shape, ShapeGeometry, type BufferGeometry } from 'three';

import { getFloor } from '../../data/interiorCatalog';
import { ENTRYWAY_ID, entrywayTile, placeAt, type EntrywayPlace } from '../../lib/entryway';
import { wallLength } from '../../lib/openings';
import { PICK_SLOP_PX } from '../../lib/touchTap';
import type { Point, Room } from '../../types/layout';
import { M, toWorld } from './coords';
import { useLookStore } from './look';
import { paintMat, woodMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, type V3 } from './parts';
import { useFinish } from './RoomShell';
import { FloorOutline } from './Veranda3D';
import { WALL_T } from './wallMarks';

/**
 * 문 앞의 현관 구역: 방바닥보다 한 단 낮은 타일 바닥.
 * 바닥판과 모형 받침을 현관 모양대로 도려내고 그 자리에 낮은 바닥을 깐다. 현관이 없는 방은 이 파일을 거치지 않는다.
 */

const TILE = 'floor-tile';
/** 현관 타일은 방 타일(60cm)보다 작은 30cm */
const TILE_SCALE = 2;
const SLAB = { color: '#e8e3db', top: -0.002, height: 0.14, out: 21 };
/** 마루 끝을 마감하는 나무 턱의 폭 · 방바닥 위로 올라오는 높이 (m) */
const SILL = { width: 0.04, lip: 0.005 };

/** 벽을 따라 a, 벽에서 안쪽으로 t (cm) 로 적은 꼭짓점들을 바닥판 좌표(m, 위에서 본 x · 북쪽이 +y)로 */
function outline(points: [number, number][], at: (a: number, t: number) => Point, room: Room): Shape {
  const shape = new Shape();
  points
    .filter(([a, t], i) => i === 0 || a !== points[i - 1][0] || t !== points[i - 1][1])
    .forEach(([a, t], i) => {
      const [x, z] = toWorld(at(a, t).x, at(a, t).y, room);
      if (i) shape.lineTo(x, -z);
      else shape.moveTo(x, -z);
    });
  shape.closePath();
  return shape;
}

function useDisposed<T extends BufferGeometry>(geometry: T): T {
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

/** 현관 자리를 비운 방바닥 판. 무늬(UV)는 현관이 없을 때와 같은 자리에서 이어짐 */
export function useFloorAround(place: EntrywayPlace, room: Room): BufferGeometry {
  return useDisposed(
    useMemo(() => {
      const { wall, from, to, depth } = place;
      const L = wallLength(wall, room);
      const P = place.room.across;
      const points: [number, number][] = [];
      if (from > 0) points.push([0, 0], [from, 0]);
      points.push([from, depth], [to, depth]);
      if (to < L) points.push([to, 0], [L, 0]);
      points.push([L, P], [0, P]);
      const g = new ShapeGeometry(outline(points, placeAt(wall, room), room));
      const { position, uv } = g.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) + M(room.width) / 2, position.getY(i) + M(room.depth) / 2);
      return g;
    }, [place, room]),
  );
}

/** 모형 받침: 현관과 문 밑은 단차만큼 낮음 */
function Slab({ place, room }: { place: EntrywayPlace; room: Room }) {
  const step = M(place.step);
  const upper = useDisposed(
    useMemo(() => {
      const { wall, from, to, depth, door } = place;
      const L = wallLength(wall, room);
      const m = SLAB.out;
      const [d0, d1] = [door.offset, door.offset + door.width];
      const points: [number, number][] = [
        [-m, -m], [d0, -m], [d0, 0], [from, 0], [from, depth], [to, depth], [to, 0], [d1, 0], [d1, -m],
        [L + m, -m], [L + m, place.room.across + m], [-m, place.room.across + m],
      ];
      return new ExtrudeGeometry(outline(points, placeAt(wall, room), room), { depth: Math.max(step, 0.001), bevelEnabled: false });
    }, [place, room, step]),
  );
  const [w, d] = [M(room.width) + WALL_T * 2 + 0.08, M(room.depth) + WALL_T * 2 + 0.08];
  const material = paintMat(SLAB.color, 0.9);
  const height = SLAB.height - step;
  return (
    <>
      <RBox args={[w, height, d]} radius={0.025} position={[0, SLAB.top - step - height / 2, 0]} material={material} castShadow={false} />
      {step > 0 && <mesh geometry={upper} material={material} rotation={[-Math.PI / 2, 0, 0]} position={[0, SLAB.top - step, 0]} castShadow receiveShadow />}
    </>
  );
}

export function Entryway3D({ place, room, selected, onSelect, showGuides }: { place: EntrywayPlace; room: Room; selected: boolean; onSelect: (id: string) => void; showGuides: boolean }) {
  const marks = useLookStore((s) => s.marks);
  const { rect, wall, from, to, depth, door } = place;
  const step = M(place.step);
  const tile = entrywayTile(place.tile);
  const { material } = useFinish(getFloor(TILE), tile.color);
  const [w, d] = [M(rect.w), M(rect.h)];
  const floor = useDisposed(
    useMemo(() => {
      const g = new PlaneGeometry(w, d);
      const { uv } = g.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * TILE_SCALE, uv.getY(i) * d * TILE_SCALE);
      return g;
    }, [w, d]),
  );
  const center = toWorld(rect.x + rect.w / 2, rect.y + rect.h / 2, room);
  const at = placeAt(wall, room);
  const flat = wall === 'N' || wall === 'S';
  const L = wallLength(wall, room);

  /** 벽 좌표(cm)의 네모 기둥을 장면 좌표(m)로. y0~y1 은 m */
  const box = (a0: number, a1: number, t0: number, t1: number, y0: number, y1: number): { args: V3; position: V3 } => {
    const [p, q] = [at(a0, t0), at(a1, t1)];
    const [x, z] = toWorld((p.x + q.x) / 2, (p.y + q.y) / 2, room);
    return { args: [M(Math.abs(p.x - q.x)), y1 - y0, M(Math.abs(p.y - q.y))], position: [x, (y0 + y1) / 2, z] };
  };
  const sill = SILL.width * 100;
  const [left, right] = [from > 0, to < L];
  /** 방바닥과 만나는 세 변의 나무 턱 (벽에 붙은 변은 없음) */
  const sills = [
    box(left ? from - sill : from, right ? to + sill : to, depth, depth + sill, -step, SILL.lip),
    ...(left ? [box(from - sill, from, 0, depth, -step, SILL.lip)] : []),
    ...(right ? [box(to, to + sill, 0, depth, -step, SILL.lip)] : []),
  ];
  /** 단차만큼 드러난 벽 아래를 덮는 타일 걸레받이 (문 자리는 비움) */
  const lip = 0.8;
  const skirts = step
    ? [
        ...(door.offset - from > 1 ? [box(from, door.offset, 0, lip, -step, 0)] : []),
        ...(to - door.offset - door.width > 1 ? [box(door.offset + door.width, to, 0, lip, -step, 0)] : []),
        ...(left ? [] : [box(from, from + lip, 0, depth, -step, 0)]),
        ...(right ? [] : [box(to - lip, to, 0, depth, -step, 0)]),
      ]
    : [];
  const wood = woodMat('#b08a5f', false);
  const skirt = paintMat(tile.color, 0.5);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > PICK_SLOP_PX) return;
    e.stopPropagation();
    onSelect(ENTRYWAY_ID);
  };

  return (
    <>
      <Slab place={place} room={room} />
      <mesh geometry={floor} material={material} position={[center[0], -step, center[1]]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={onClick} />
      <DecorLayer>
        <Merged>
          {sills.map(({ args: [sw, sh, sd], position }, i) => (
            // 나뭇결이 턱의 긴 쪽을 따라 흐르게
            <RBox key={`sill${i}${flat}`} args={sd > sw ? [sd, sh, sw] : [sw, sh, sd]} rotation={sd > sw ? [0, Math.PI / 2, 0] : undefined} position={position} radius={0.003} material={wood} />
          ))}
          {skirts.map((b, i) => (
            <RBox key={`skirt${i}${flat}`} {...b} radius={0.001} material={skirt} castShadow={false} />
          ))}
        </Merged>
        {selected && showGuides && marks && <FloorOutline width={w} depth={d} at={[center[0], 0.004, center[1]]} />}
      </DecorLayer>
    </>
  );
}
