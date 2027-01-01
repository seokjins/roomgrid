import { SIZE, makeSpec, rng, shade, speckle } from './textures';

/**
 * 책장에 꽂힌 책의 겉 그림 한 장 (512px). 위 3/4 은 나란히 세운 책등 16권, 그 아래는 같은 차례의 표지 색과 속지.
 * 책이 몇 권이든 재질 하나로 한 번에 그린다. 제목 자리는 글자 대신 짧은 획으로만 나타냄.
 */

/** 책등: [바탕, 제목]. 채도를 낮춘 베이지 · 아이보리 · 테라코타 · 세이지 · 네이비 */
const COVERS: readonly (readonly [cloth: string, ink: string])[] = [
  ['#d8c6aa', '#5b4a38'],
  ['#efe7d8', '#8a5a44'],
  ['#c17f61', '#f3e7d3'],
  ['#93a28a', '#f4efe2'],
  ['#38475f', '#d9bd86'],
  ['#e2d6c0', '#38475f'],
  ['#b99f80', '#f6efe1'],
  ['#a8664c', '#ecd9b8'],
  ['#6f7f73', '#ece5d2'],
  ['#5a6b83', '#f1eadb'],
  ['#f3ecdd', '#5f6d5e'],
  ['#d6ab92', '#6d3f2f'],
  ['#aab5a4', '#3f4c42'],
  ['#2f3a4d', '#cbb389'],
  ['#cdb894', '#6a4a33'],
  ['#8c9b86', '#2f3a33'],
];

export const BOOKS = COVERS.length;
/** 책등이 차지하는 아래 끝 · 표지 색 · 속지의 높이 (그림의 세로, 아래가 0) */
export const SPINE_V = 0.25;
export const CLOTH_V = 0.18;
export const PAGE_V = 0.05;

/** 세로로 선 제목: 낱말처럼 끊어진 짧은 획들 */
function lettering(ctx: CanvasRenderingContext2D, rand: () => number, x: number, from: number, to: number, size: number) {
  for (let y = from; y < to; ) {
    const word = 3 + Math.floor(rand() * 5);
    for (let i = 0; i < word && y < to; i++) {
      const tall = size * (0.34 + rand() * 0.3);
      const wide = size * (rand() > 0.3 ? 0.78 : 1);
      ctx.fillRect(x - size / 2, y, wide, tall * 0.42);
      if (rand() > 0.4) ctx.fillRect(x - size / 2 + (rand() > 0.5 ? 0 : wide - size * 0.2), y, size * 0.2, tall);
      y += tall + size * 0.16;
    }
    y += size * 0.5;
  }
}

function drawBooks(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rand = rng(77);
  const cw = w / BOOKS;
  const tall = h * (1 - SPINE_V);
  COVERS.forEach(([cloth, ink], k) => {
    const x = k * cw;
    const mid = x + cw / 2;
    ctx.fillStyle = cloth;
    ctx.fillRect(x, 0, cw, h);
    ctx.fillStyle = ink;
    const band = (at: number, thick: number) => ctx.fillRect(x, tall * at, cw, thick);
    switch (k % 6) {
      case 0:
        band(0.07, 2);
        band(0.085, 1);
        lettering(ctx, rand, mid, tall * 0.16, tall * 0.56, 11);
        band(0.9, 3);
        break;
      case 1: {
        // 제목표를 붙인 천 양장
        ctx.fillRect(x + 4, tall * 0.14, cw - 8, tall * 0.2);
        ctx.fillStyle = cloth;
        for (const at of [0.17, 0.205, 0.24, 0.29]) ctx.fillRect(x + 8, tall * at, cw - 16 - (at > 0.28 ? 6 : 0), 3);
        break;
      }
      case 2:
        lettering(ctx, rand, mid, tall * 0.1, tall * 0.62, 15);
        ctx.beginPath();
        ctx.arc(mid, tall * 0.88, 5, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 3:
        for (const at of [0.1, 0.3, 0.72, 0.92]) {
          band(at, 2);
          band(at + 0.012, 1);
        }
        lettering(ctx, rand, mid, tall * 0.36, tall * 0.68, 9);
        break;
      case 4:
        ctx.globalAlpha = 0.9;
        ctx.fillRect(x, tall * 0.74, cw, tall * 0.26);
        ctx.globalAlpha = 1;
        lettering(ctx, rand, mid, tall * 0.1, tall * 0.5, 12);
        break;
      default:
        lettering(ctx, rand, mid, tall * 0.3, tall * 0.84, 10);
        band(0.04, 4);
    }
    // 둥근 책등의 옅은 명암과 표지 이음선
    const round = ctx.createLinearGradient(x, 0, x + cw, 0);
    round.addColorStop(0, 'rgba(0,0,0,0.26)');
    round.addColorStop(0.2, 'rgba(0,0,0,0)');
    round.addColorStop(0.42, 'rgba(255,255,255,0.1)');
    round.addColorStop(0.8, 'rgba(0,0,0,0)');
    round.addColorStop(1, 'rgba(0,0,0,0.26)');
    ctx.fillStyle = round;
    ctx.fillRect(x, 0, cw, tall);
    ctx.fillStyle = cloth;
    ctx.fillRect(x, tall, cw, h - tall);
  });
  speckle(ctx, w, h, rand, 9000, ['#ffffff', '#3a2f25'], [0.03, 0.08]);
  // 속지: 낱장이 겹친 가는 줄
  const from = h * (1 - PAGE_V * 2);
  ctx.fillStyle = '#f1e9d8';
  ctx.fillRect(0, from, w, h - from);
  for (let x = 0; x < w; x += 2) {
    ctx.fillStyle = shade('#e3d8c2', -rand() * 0.16);
    ctx.fillRect(x, from, 1, h - from);
  }
}

export const bookTexture = () => makeSpec('books', [SIZE, SIZE], [1, 1], drawBooks);
