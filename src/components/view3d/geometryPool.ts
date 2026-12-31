import { useEffect, useMemo } from 'react';
import type { BufferGeometry } from 'three';

/**
 * 가구 부재의 형상을 치수별로 하나만 만들어 나눠 쓰는 곳.
 * 같은 의자를 네 개 놓아도 형상은 한 벌이고, 마지막으로 쓰던 부재가 사라질 때 GPU 메모리에서 내린다.
 */

interface Entry {
  geometry: BufferGeometry;
  users: number;
}

const pool = new Map<string, Entry>();

function find(key: string, make: () => BufferGeometry): BufferGeometry {
  const hit = pool.get(key);
  if (hit) return hit.geometry;
  const geometry = make();
  pool.set(key, { geometry, users: 0 });
  return geometry;
}

/** 쓰기 시작함. 돌려주는 함수를 부르면 다 쓴 것으로 셈 */
export function holdGeometry(key: string, geometry: BufferGeometry): () => void {
  // 같은 화면 갱신 안에서 앞사람이 먼저 내려놓았으면(목록에서 빠졌으면) 다시 넣음. 해제된 형상도 다시 그리면 three 가 새로 올림
  let entry = pool.get(key);
  if (!entry) pool.set(key, (entry = { geometry, users: 0 }));
  const mine = entry;
  mine.users++;
  return () => {
    if (--mine.users > 0) return;
    mine.geometry.dispose();
    if (pool.get(key) === mine) pool.delete(key);
  };
}

/** key 가 같으면 같은 형상. key 에는 모양을 정하는 값을 모두 넣어야 함 */
export function useSharedGeometry(key: string, make: () => BufferGeometry): BufferGeometry {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geometry = useMemo(() => find(key, make), [key]);
  useEffect(() => holdGeometry(key, geometry), [key, geometry]);
  return geometry;
}

export const sharedGeometry = find;
