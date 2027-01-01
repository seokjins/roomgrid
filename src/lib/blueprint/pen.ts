import type { Point, Rect } from '../../types/layout';
import { INK, PAPER } from './style';

type Align = 'left' | 'center' | 'right';
export interface TextStyle {
  size: number;
  weight?: number;
  color?: string;
  align?: Align;
}

/** 캔버스에 도면을 그리는 도구 (단위 px). 글자는 언제나 가로로, y 는 글자의 세로 가운데 */
export class Pen {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    private readonly family: string,
  ) {}

  measure(text: string, size: number, weight = 500): number {
    this.ctx.font = `${weight} ${size}px ${this.family}`;
    return this.ctx.measureText(text).width;
  }

  text(text: string, x: number, y: number, { size, weight = 500, color = INK, align = 'left' }: TextStyle) {
    const { ctx } = this;
    ctx.font = `${weight} ${size}px ${this.family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    // 글꼴마다 다른 middle 기준 대신 대문자·숫자 높이의 가운데에 맞춤
    ctx.fillText(text, x, y + size * 0.355);
  }

  /** 폭에 맞춰 줄임표로 자름 */
  clip(text: string, max: number, size: number, weight = 500): string {
    if (this.measure(text, size, weight) <= max) return text;
    const chars = [...text];
    while (chars.length > 1 && this.measure(`${chars.join('')}…`, size, weight) > max) chars.pop();
    return `${chars.join('').trimEnd()}…`;
  }

  line(a: Point, b: Point, width: number, color: string, dash: number[] = []) {
    this.path([a, b], { stroke: color, width, dash });
  }

  path(points: Point[], { stroke, width = 1, fill, dash = [], close = false }: { stroke?: string; width?: number; fill?: string; dash?: number[]; close?: boolean }) {
    const { ctx } = this;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (close) ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  box(r: Rect, style: { stroke?: string; width?: number; fill?: string; dash?: number[] }) {
    this.path([{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }], { ...style, close: true });
  }

  /** 글자 뒤의 선을 가리는 바탕 */
  mask(r: Rect, fill = 'rgba(255, 255, 255, 0.86)') {
    const { ctx } = this;
    const k = 8;
    ctx.beginPath();
    ctx.moveTo(r.x + k, r.y);
    ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, k);
    ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, k);
    ctx.arcTo(r.x, r.y + r.h, r.x, r.y, k);
    ctx.arcTo(r.x, r.y, r.x + r.w, r.y, k);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  /** 번호 배지: 채운 원에 흰 숫자. x, y 는 원의 가운데 */
  badge(no: number, x: number, y: number, size: number) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = Math.max(2, size * 0.06);
    ctx.stroke();
    const label = String(no);
    this.text(label, x, y, { size: size * (label.length > 2 ? 0.44 : 0.58), weight: 700, color: PAPER, align: 'center' });
  }

  /** 바닥 타일처럼 얇은 격자. 사각형의 왼쪽 위에서 시작 */
  tiles(r: Rect, cell: number, color: string, width: number) {
    for (let x = r.x + cell; x < r.x + r.w - 1; x += cell) this.line({ x, y: r.y }, { x, y: r.y + r.h }, width, color);
    for (let y = r.y + cell; y < r.y + r.h - 1; y += cell) this.line({ x: r.x, y }, { x: r.x + r.w, y }, width, color);
  }
}
