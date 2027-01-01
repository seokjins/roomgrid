import type { BufferGeometry } from 'three';
import { BOOKS, CLOTH_V, PAGE_V, SPINE_V } from '../../lib/bookArt';
import { rng, seedOf } from '../../lib/textures';
import type { V3 } from './parts';
import { Skin, between, clamp01, lerp } from './skin';

/**
 * 책장 칸마다 책과 소품을 놓는 규칙과, 책 한 무더기를 한 형상으로 묶는 도구. 단위 m.
 * 칸마다 10~15권을 키와 두께를 달리해 꽂고 끝의 한두 권은 옆 책에 기댄다. 나머지 자리에는 도자기나 바구니를 하나씩.
 */

interface Volume {
  /** 겉 그림의 번호 · 두께 · 키 · 책등에서 책배까지 */
  art: number;
  t: number;
  h: number;
  d: number;
  /** 책 아래쪽 가운데의 자리 (z 는 책등) 와 기울기. 눕힌 책은 90° */
  at: V3;
  lean: number;
}

export interface Ornament {
  kind: 'vase' | 'bowl' | 'ring' | 'basket';
  at: V3;
  /** 놓을 수 있는 폭과 높이 */
  room: number;
  tall: number;
  tone: number;
}

/** 책등의 둥근 정도를 나눈 자리 (-1 ~ 1) */
const ROUND = [-1, -0.62, 0, 0.62, 1];

/** 책 한 권: 둥근 책등 + 표지 + 위로 보이는 속지 */
function bind(skin: Skin, { art, t, h, d, at, lean }: Volume) {
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  const put = (x: number, y: number, z: number): V3 => [at[0] + x * c - y * s, at[1] + x * s + y * c, at[2] + z];
  const half = t / 2;
  const bulge = Math.min(0.005, t * 0.16);
  const front = (u: number) => -bulge * u * u;
  const cloth = (art + 0.5) / BOOKS;
  const back = bulge - d;
  const levels = [h, Math.min(0.03, h * 0.2), 0];
  // 책등: 이웃 책과 맞닿는 가장자리와 선반에 닿는 아래쪽이 어두움
  skin.grid(ROUND.length - 1, 2, (i, j) => {
    const u = ROUND[i];
    return [...put(u * half, levels[j], front(u)), (art + 0.5 + u * 0.46) / BOOKS, lerp(SPINE_V + 0.004, 0.998, levels[j] / h), Math.max(0.5 * Math.abs(u) ** 4, j > 1 ? 0.5 : 0)];
  });
  for (const e of [-1, 1]) {
    skin.grid(1, 1, (i, j) => [...put(e * half, j ? 0 : h, (e > 0 ? i : 1 - i) ? back : -bulge), cloth, CLOTH_V, (e > 0 ? i : 1 - i) ? 0.75 : 0.5]);
  }
  // 윗면: 책등과 두 표지의 두께, 그 안의 속지
  const board = Math.min(0.0026, t * 0.16);
  const u = (half - board) / half;
  skin.grid(ROUND.length - 1, 1, (i, j) => [...put(ROUND[i] * half, h, j ? front(ROUND[i]) : -bulge - 0.003), cloth, CLOTH_V, 0]);
  for (const e of [-1, 1]) skin.grid(1, 1, (i, j) => [...put(e < 0 ? lerp(-half, -half + board, i) : lerp(half - board, half, i), h, j ? -bulge - 0.003 : back), cloth, CLOTH_V, 0.05]);
  skin.grid(1, 1, (i, j) => [...put((i * 2 - 1) * u * half, h - 0.0008, j ? -bulge - 0.003 : back), 0.02 + i * between(t * 14, 0.1, 0.9), PAGE_V, j ? 0.3 : 0.5]);
}

export function bindBooks(books: readonly Volume[]): BufferGeometry {
  const skin = new Skin();
  for (const b of books) bind(skin, b);
  return skin.build(0.72, false);
}

const mm = (v: number, step = 2) => Math.round((v * 1000) / step) * (step / 1000);

export interface ShelfPlan {
  seed: string;
  /** 칸마다의 왼쪽 끝과 선반 윗면 (아래 칸부터) */
  cells: readonly { x: number; y: number }[];
  /** 칸의 폭 · 높이 · 책등이 서는 앞줄 · 책이 들어갈 깊이 */
  wide: number;
  clear: number;
  front: number;
  depth: number;
}

/** 칸마다 돌아가며 놓는 소품. 무거운 바구니는 아래 칸부터 */
const SCENES: readonly (Ornament['kind'] | 'stack' | 'full')[] = ['basket', 'stack', 'vase', 'full', 'ring'];

export function stockShelves({ seed, cells, wide, clear, front, depth }: ShelfPlan): { books: Volume[]; ornaments: Ornament[] } {
  const rand = rng(seedOf(seed) + 11);
  const books: Volume[] = [];
  const ornaments: Ornament[] = [];
  let art = Math.floor(rand() * BOOKS);
  /** 옆 책과 다른 색으로 한 권. 낮은 칸에서는 키도 함께 줄어듦 */
  const make = () => {
    art = (art + 1 + Math.floor(rand() * (BOOKS - 2))) % BOOKS;
    return { art, t: mm(0.014 + rand() ** 1.5 * 0.022), h: mm(Math.min(0.285, clear * (0.6 + rand() * 0.31)), 5), d: mm(Math.min(0.22, depth * (0.72 + rand() * 0.22)), 5) };
  };

  cells.forEach(({ x: left, y }, cell) => {
    const scene = SCENES[cell % SCENES.length];
    // 책은 한쪽 벽에 붙여 꽂고 반대쪽을 비움. dir = 책이 늘어서는 쪽
    const dir = (cell + (rand() > 0.72 ? 1 : 0)) % 2 ? 1 : -1;
    const from = dir > 0 ? left + 0.003 : left + wide - 0.003;
    const keep = scene === 'basket' ? between(wide * 0.42, 0.15, 0.3) : scene === 'stack' ? between(wide * 0.3, 0.13, 0.2) : scene === 'full' ? 0.03 : between(wide * 0.2, 0.09, 0.15);
    // 기댄 책과 눕힌 책까지 모두 합쳐 10~15권
    const most = scene === 'full' ? 13 : 9 + Math.floor(rand() * (scene === 'stack' ? 2 : 4));
    let run = 0;
    let twins = 0;
    let book = make();
    for (let i = 0; i < most; i++) {
      // 가끔 같은 전집이 두세 권 이어짐
      if (twins-- <= 0) {
        book = make();
        twins = rand() > 0.8 ? 1 + Math.floor(rand() * 2) : 0;
      }
      if (run + book.t > wide - keep - 0.05) break;
      books.push({ ...book, at: [from + dir * (run + book.t / 2), y, front - mm(rand() * 0.012)], lean: 0 });
      run += book.t + 0.0008;
    }
    // 끝의 한두 권은 옆 책에 비스듬히: 윗모서리가 옆 책에 닿고 아랫모서리(foot)가 선반을 디딤
    const leaning = scene === 'basket' ? 1 : rand() > 0.35 ? 2 : 1;
    const a = 0.16 + rand() * 0.1;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    let foot = 0;
    for (let i = 0; i < leaning; i++) {
      const b = make();
      b.h = Math.min(b.h, mm(clear * 0.72, 5));
      if (!i) foot = run + b.h * sin;
      if (foot + b.t * cos > wide - keep) break;
      const near: V3 = [from + dir * (foot + (b.t / 2) * cos), y + (b.t / 2) * sin, front - 0.004];
      books.push({ ...b, at: near, lean: dir * a });
      run = foot + b.t * cos;
      foot += b.t / cos + 0.001;
    }
    const free = wide - run - 0.02;
    if (free < 0.085) return;
    const cx = from + dir * (run + 0.01 + free / 2);
    const tone = Math.floor(rand() * 97);
    if (scene === 'stack' && free > 0.13) {
      // 눕혀 쌓은 세 권 위의 작은 그릇
      const size = Math.min(0.215, free - 0.01);
      let top = y;
      for (let i = 0; i < 3; i++) {
        const b = make();
        b.h = mm(size * (1 - i * 0.08), 5);
        books.push({ ...b, at: [cx + b.h / 2 + (rand() - 0.5) * 0.01, top + b.t / 2, front - 0.006 - i * 0.004], lean: Math.PI / 2 });
        top += b.t;
      }
      if (y + clear - top > 0.08) ornaments.push({ kind: 'bowl', at: [cx, top, front - depth * 0.42], room: free, tall: y + clear - top, tone });
      return;
    }
    const kind = scene === 'basket' && free > 0.14 ? 'basket' : scene === 'ring' && free > 0.1 ? 'ring' : 'vase';
    ornaments.push({ kind, at: [cx, y, front - depth * (kind === 'basket' ? 0.5 : 0.4)], room: clamp01(free), tall: clear, tone });
  });
  return { books, ornaments };
}
