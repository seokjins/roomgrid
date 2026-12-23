import type { ArtStyle } from '../types/layout';
import { CPU_CANVAS } from './relief';
import { rng, shade, speckle } from './textures';

/**
 * 벽걸이 액자 속 그림 4종. 외부 이미지 없이 캔버스에 직접 그린다.
 * 액자 비율(세로·가로·정사각)이 달라도 도형이 찌그러지지 않도록 짧은 변(u)을 기준으로 크기를 정하고 자리만 비율로 잡는다.
 */

/** 그림의 긴 변 (px) */
const LONG = 768;

type Ctx = CanvasRenderingContext2D;

const disc = (c: Ctx, x: number, y: number, r: number, from = 0, to = Math.PI * 2) => {
  c.beginPath();
  c.arc(x, y, r, from, to);
  c.closePath();
  c.fill();
};

/** 위가 둥근 아치 면 */
const arch = (c: Ctx, x: number, bottom: number, half: number, height: number) => {
  c.beginPath();
  c.moveTo(x - half, bottom);
  c.lineTo(x - half, bottom - height + half);
  c.arc(x, bottom - height + half, half, Math.PI, 0);
  c.lineTo(x + half, bottom);
  c.closePath();
};

/** 미니멀 추상: 베이지 바탕 위 테라코타·차콜 도형 */
function abstract(c: Ctx, w: number, h: number, u: number) {
  c.fillStyle = '#efe5d6';
  c.fillRect(0, 0, w, h);
  const cx = w / 2;
  const floor = h * 0.8;
  c.fillStyle = '#dcc3a3';
  arch(c, cx - u * 0.17, floor, u * 0.2, u * 0.68);
  c.fill();
  c.fillStyle = '#c0694c';
  disc(c, cx + u * 0.16, floor - u * 0.47, u * 0.2);
  c.fillStyle = '#34363a';
  disc(c, cx + u * 0.12, floor, u * 0.24, Math.PI, 0);
  c.strokeStyle = '#34363a';
  c.lineWidth = u * 0.007;
  for (const k of [0.29, 0.325, 0.36]) {
    arch(c, cx - u * 0.17, floor, u * (k - 0.13), u * (0.68 + k - 0.33));
    c.stroke();
  }
  c.fillRect(cx - u * 0.42, floor, u * 0.84, u * 0.007);
  c.fillStyle = '#d8a24a';
  disc(c, cx - u * 0.17, floor - u * 0.4, u * 0.055);
}

/** 보태니컬 라인: 아이보리 바탕 위 가는 선으로 그린 식물 */
function botanical(c: Ctx, w: number, h: number, u: number) {
  c.fillStyle = '#f7f2e7';
  c.fillRect(0, 0, w, h);
  const rand = rng(4021);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const leaf = (x: number, y: number, a: number, len: number, fat: number, fill: string | null) => {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(len * 0.25, -fat, len * 0.72, -fat * 0.9, len, 0);
    c.bezierCurveTo(len * 0.72, fat * 0.9, len * 0.25, fat, 0, 0);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    c.stroke();
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.5, -fat * 0.12, len * 0.9, 0);
    for (let k = 0.25; k < 0.85; k += 0.15) {
      c.moveTo(len * k, 0);
      c.lineTo(len * (k + 0.1), -fat * 0.5 * Math.sin(Math.PI * k));
      c.moveTo(len * k, 0);
      c.lineTo(len * (k + 0.1), fat * 0.5 * Math.sin(Math.PI * k));
    }
    c.stroke();
    c.restore();
  };
  c.strokeStyle = '#4a5843';
  c.lineWidth = u * 0.0052;
  // 가로로 긴 액자에는 줄기를 더 심어 빈 곳을 채움
  const n = Math.max(1, Math.round((w / h) * 1.35));
  for (let s = 0; s < n; s++) {
    const x0 = w * ((s + 0.5) / n) + (n > 1 ? 0 : -u * 0.04);
    const lean = (s % 2 ? -1 : 1) * u * 0.07;
    const height = Math.min(h * 0.74, u * 1.05) * (s % 2 ? 0.82 : 1);
    const y0 = h * 0.9;
    const at = (t: number): [number, number] => [x0 + lean * Math.sin(t * Math.PI * 0.9), y0 - height * t];
    c.beginPath();
    c.moveTo(...at(0));
    for (let t = 0.05; t <= 1.001; t += 0.05) c.lineTo(...at(t));
    c.stroke();
    const pairs = 6;
    for (let i = 0; i < pairs; i++) {
      const t = 0.2 + (0.72 * i) / (pairs - 1);
      const len = u * (0.25 - 0.022 * i) * (0.92 + rand() * 0.16);
      for (const side of [-1, 1]) {
        const [x, y] = at(t + (side > 0 ? 0.035 : 0));
        const up = 0.55 + i * 0.09 + rand() * 0.12;
        leaf(x, y, side > 0 ? -up : Math.PI + up, len, len * 0.24, (i + (side > 0 ? 1 : 0)) % 3 === 0 ? 'rgba(138,160,122,0.34)' : null);
      }
    }
    leaf(...at(1), -Math.PI / 2 - lean / u, u * 0.15, u * 0.034, null);
  }
}

/** 건축 그리드: 격자 위에 놓은 면과 사분원, 계단과 창 */
function architecture(c: Ctx, w: number, h: number, u: number) {
  c.fillStyle = '#f2efe8';
  c.fillRect(0, 0, w, h);
  // 칸 크기가 어느 비율에서도 정사각형이 되게 맞춤
  const g = u / 6;
  const cols = Math.floor(w / g);
  const rows = Math.floor(h / g);
  const ox = (w - cols * g) / 2;
  const oy = (h - rows * g) / 2;
  const X = (i: number) => ox + i * g;
  const Y = (j: number) => oy + j * g;
  const ink = '#25282c';
  const block = (i: number, j: number, a: number, b: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(X(i), Y(j), a * g, b * g);
  };
  const cx = Math.floor((cols - 4) / 2);
  const cy = Math.floor((rows - 5) / 2);
  block(cx, cy + 2, 2, 3, '#2f4b66');
  block(cx + 2, cy + 3, 2, 2, '#d9cdb8');
  block(cx + 2, cy, 1, 3, '#d8a13f');
  c.fillStyle = '#c0593c';
  c.beginPath();
  c.moveTo(X(cx + 2), Y(cy + 2));
  c.arc(X(cx + 2), Y(cy + 2), g * 2, Math.PI, Math.PI * 1.5);
  c.closePath();
  c.fill();
  c.fillStyle = ink;
  disc(c, X(cx + 3.5), Y(cy + 1), g * 0.42);
  // 창
  c.fillStyle = '#f2efe8';
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) c.fillRect(X(cx + 0.25 + i * 0.55), Y(cy + 2.35 + j * 0.62), g * 0.34, g * 0.4);
  // 계단
  c.fillStyle = ink;
  c.beginPath();
  c.moveTo(X(cx + 2), Y(cy + 5));
  for (let k = 0; k < 8; k++) {
    c.lineTo(X(cx + 2 + k * 0.25), Y(cy + 5 - k * 0.25));
    c.lineTo(X(cx + 2 + k * 0.25), Y(cy + 4.75 - k * 0.25));
  }
  c.lineTo(X(cx + 4), Y(cy + 3));
  c.lineTo(X(cx + 4), Y(cy + 5));
  c.closePath();
  c.fill();
  // 격자와 굵은 기준선
  c.strokeStyle = 'rgba(37,40,44,0.26)';
  c.lineWidth = Math.max(1, u * 0.0024);
  c.beginPath();
  for (let i = 0; i <= cols; i++) {
    c.moveTo(X(i), 0);
    c.lineTo(X(i), h);
  }
  for (let j = 0; j <= rows; j++) {
    c.moveTo(0, Y(j));
    c.lineTo(w, Y(j));
  }
  c.stroke();
  c.strokeStyle = ink;
  c.lineWidth = u * 0.011;
  c.beginPath();
  c.moveTo(0, Y(cy + 5));
  c.lineTo(w, Y(cy + 5));
  c.moveTo(X(cx + 2), Y(cy - 0.5));
  c.lineTo(X(cx + 2), Y(cy + 5));
  c.stroke();
}

/** 모노톤 풍경: 안개 낀 산 능선이 겹치는 그레이·블루 그라데이션 */
function landscape(c: Ctx, w: number, h: number, u: number) {
  const sky = c.createLinearGradient(0, 0, 0, h * 0.75);
  sky.addColorStop(0, '#aebbc8');
  sky.addColorStop(0.6, '#d5dce2');
  sky.addColorStop(1, '#ebecea');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(250,248,242,0.92)';
  disc(c, w * 0.66, h * 0.27, u * 0.085);
  const ridges = [
    { y: 0.46, amp: 0.1, color: '#b3bfca' },
    { y: 0.55, amp: 0.12, color: '#93a3b1' },
    { y: 0.65, amp: 0.1, color: '#6f8293' },
    { y: 0.76, amp: 0.085, color: '#4c5f70' },
    { y: 0.88, amp: 0.05, color: '#2f3f4d' },
  ];
  ridges.forEach(({ y, amp, color }, k) => {
    const top = (x: number) => {
      const t = x / u;
      return h * y - u * amp * (0.62 * Math.sin(t * (3.1 + k * 0.7) + k * 2.1) + 0.28 * Math.sin(t * (7.3 + k) + k * 4.3) + 0.12 * Math.sin(t * 19 + k * 1.7));
    };
    const fog = c.createLinearGradient(0, h * (y - amp), 0, h * (y + 0.2));
    fog.addColorStop(0, color);
    // 산 아래로 갈수록 안개에 잠김
    fog.addColorStop(1, k === ridges.length - 1 ? color : shade(color, 0.42));
    c.fillStyle = fog;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 3) c.lineTo(x, top(x));
    c.lineTo(w, top(w));
    c.lineTo(w, h);
    c.closePath();
    c.fill();
  });
}

const DRAW: Record<ArtStyle, (c: Ctx, w: number, h: number, u: number) => void> = { abstract, botanical, architecture, landscape };

/** 가로·세로 비율(aspect = 가로 / 세로)에 맞춰 그림 한 장을 새로 그림 */
export function drawArtwork(style: ArtStyle, aspect: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(aspect >= 1 ? LONG : LONG * aspect);
  canvas.height = Math.round(aspect >= 1 ? LONG / aspect : LONG);
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext('2d', CPU_CANVAS);
  if (ctx) {
    DRAW[style](ctx, w, h, Math.min(w, h));
    // 인쇄용지의 잔 입자
    speckle(ctx, w, h, rng(77), 5200, ['#000000', '#ffffff'], [0.015, 0.045]);
  }
  return canvas;
}
