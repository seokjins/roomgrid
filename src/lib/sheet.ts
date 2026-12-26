/**
 * 4컷 건축 보드 시트 합성 (HTML5 Canvas, 외부 리소스 없음).
 * 2400×1750 · 상단 헤더(방 정보) · 2×2 카드(평면/투시/탑뷰/실내뷰) · 하단 진단 요약
 */

export const SHEET_W = 2400;
export const SHEET_H = 1750;
const PAD = 48;
const GAP = 24;
const HEADER_Y = 40;
const HEADER_H = 150;
const FOOTER_H = 150;
const FOOTER_Y = SHEET_H - 40 - FOOTER_H;
const GRID_Y = HEADER_Y + HEADER_H + GAP;
const GRID_H = FOOTER_Y - GAP - GRID_Y;

export const CELL_W = (SHEET_W - PAD * 2 - GAP) / 2;
export const CELL_H = Math.floor((GRID_H - GAP) / 2);
const RADIUS = 22;

const C = {
  bg: '#F8FAFC',
  card: '#FFFFFF',
  border: '#E2E8F0',
  ink: '#0F172A',
  sub: '#475569',
  muted: '#94A3B8',
  indigo: '#4F46E5',
  green: '#059669',
  amber: '#D97706',
  red: '#DC2626',
};

export interface SheetCell {
  no: string;
  title: string;
  caption: string;
  image: HTMLCanvasElement;
  /** 3D 컷 뒤에 깔 배경 그라데이션 (캔버스가 투명이라 화면의 하늘색 배경을 재현) */
  backdrop?: { top: string; bottom: string };
}

export interface SheetInfo {
  dimensions: string;
  /** 적용한 마감재. color 가 있으면 글자 앞에 색 견본을 그림 */
  finishes: { text: string; color?: string }[];
  context: string;
  diagnosis: { ok: boolean; text: string };
  passage: { value: string; detail: string; color: 'green' | 'amber' | 'red' | 'muted' };
  coaching: { ok: boolean; title: string; text: string };
}

const fontStack = () => getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = RADIUS) {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.06)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = C.card;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** 글자 단위 줄바꿈 (가능하면 공백에서 끊음) + 최대 줄 수 초과 시 말줄임 */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    const next = line + ch;
    if (ctx.measureText(next).width <= maxWidth || line === '') {
      line = next;
      continue;
    }
    const cut = line.lastIndexOf(' ');
    if (cut > line.length * 0.5) {
      lines.push(line.slice(0, cut));
      line = line.slice(cut + 1) + ch;
    } else {
      lines.push(line);
      line = ch;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

/** 카드 왼쪽 위 라벨의 자리와 높이 */
const LABEL = { inset: 22, h: 50 };
type CellLabel = Pick<SheetCell, 'no' | 'title' | 'caption'>;

function labelWidths(ctx: CanvasRenderingContext2D, { no, title, caption }: CellLabel, font: string) {
  const width = (style: string, text: string) => {
    ctx.font = `${style} ${font}`;
    return ctx.measureText(text).width;
  };
  const noW = width('800 24px', no);
  const titleW = width('700 24px', title);
  return { noW, titleW, pillW: 24 + noW + 12 + titleW + 14 + width('600 16px', caption) + 24 };
}

/** 카드 왼쪽 위 모서리에서 라벨까지 덮는 크기 (px). 도면의 치수선이 라벨에 가리지 않게 할 때 씀 */
export function labelArea(label: CellLabel): { w: number; h: number } {
  const ctx = document.createElement('canvas').getContext('2d');
  const pillW = ctx ? labelWidths(ctx, label, fontStack()).pillW : 380;
  return { w: LABEL.inset + pillW, h: LABEL.inset + LABEL.h };
}

function drawCell(ctx: CanvasRenderingContext2D, cell: SheetCell, x: number, y: number, font: string) {
  card(ctx, x, y, CELL_W, CELL_H);
  ctx.save();
  roundRect(ctx, x + 1, y + 1, CELL_W - 2, CELL_H - 2, RADIUS - 1);
  ctx.clip();

  if (cell.backdrop) {
    const g = ctx.createRadialGradient(x + CELL_W / 2, y + CELL_H * 0.15, 0, x + CELL_W / 2, y + CELL_H * 0.15, CELL_W * 0.75);
    g.addColorStop(0, cell.backdrop.bottom);
    g.addColorStop(1, cell.backdrop.top);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, CELL_W, CELL_H);
  }
  // 비율 유지(contain)로 카드 전체에 배치
  const img = cell.image;
  const s = Math.min(CELL_W / img.width, CELL_H / img.height);
  const iw = img.width * s;
  const ih = img.height * s;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, x + (CELL_W - iw) / 2, y + (CELL_H - ih) / 2, iw, ih);
  ctx.restore();

  // 좌측 상단 라벨
  const { noW, titleW, pillW } = labelWidths(ctx, cell, font);
  const px = x + LABEL.inset;
  const py = y + LABEL.inset;
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
  ctx.shadowBlur = 12;
  roundRect(ctx, px, py, pillW, LABEL.h, 25);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.restore();
  roundRect(ctx, px + 0.5, py + 0.5, pillW - 1, LABEL.h - 1, 24.5);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  let tx = px + 24;
  ctx.fillStyle = C.indigo;
  ctx.font = `800 24px ${font}`;
  ctx.fillText(cell.no, tx, py + 26);
  tx += noW + 12;
  ctx.fillStyle = C.ink;
  ctx.font = `700 24px ${font}`;
  ctx.fillText(cell.title, tx, py + 26);
  tx += titleW + 14;
  ctx.fillStyle = C.muted;
  ctx.font = `600 16px ${font}`;
  ctx.fillText(cell.caption, tx, py + 27);
}

/** 앱 아이콘을 상단 로고와 같은 둥근 모서리·테두리로. 아이콘을 받지 못했을 때만 도형 로고 */
function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, icon: HTMLImageElement | null) {
  const radius = size * 0.25;
  if (icon) {
    ctx.save();
    roundRect(ctx, x, y, size, size, radius);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(icon, x, y, size, size);
    ctx.restore();
    roundRect(ctx, x - 0.75, y - 0.75, size + 1.5, size + 1.5, radius + 0.75);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    return;
  }
  roundRect(ctx, x, y, size, size, radius);
  ctx.fillStyle = C.indigo;
  ctx.fill();
  const pad = size * 0.19;
  const gap = size * 0.06;
  const cell = (size - pad * 2 - gap) / 2;
  const alpha = [0.92, 0.5, 0.5, 0.92];
  for (let i = 0; i < 4; i++) {
    const cx = x + pad + (i % 2) * (cell + gap);
    const cy = y + pad + Math.floor(i / 2) * (cell + gap);
    roundRect(ctx, cx, cy, cell, cell, 2.5);
    ctx.fillStyle = `rgba(255,255,255,${alpha[i]})`;
    ctx.fill();
  }
}

function drawHeader(ctx: CanvasRenderingContext2D, info: SheetInfo, font: string, icon: HTMLImageElement | null) {
  const x = PAD;
  const y = HEADER_Y;
  const w = SHEET_W - PAD * 2;
  card(ctx, x, y, w, HEADER_H, 26);

  drawLogo(ctx, x + 36, y + 39, 72, icon);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.ink;
  ctx.font = `800 48px ${font}`;
  ctx.fillText('RoomGrid', x + 130, y + 82);
  ctx.fillStyle = C.sub;
  ctx.font = `500 22px ${font}`;
  ctx.fillText('공간 배치 4컷 시트 · Room Layout Sheet', x + 132, y + 116);

  ctx.textAlign = 'right';
  const rx = x + w - 40;
  ctx.fillStyle = C.ink;
  ctx.font = `700 30px ${font}`;
  ctx.fillText(info.dimensions, rx, y + 56);
  ctx.fillStyle = C.muted;
  ctx.font = `500 21px ${font}`;
  ctx.fillText(info.context, rx, y + 124);
  ctx.textAlign = 'left';
  drawFinishes(ctx, info.finishes, rx, y + 92, w - 620, font);
}

/** 마감재 줄: ● 바닥 … ● 벽 … 오른쪽 정렬. 길면 글자를 줄여 로고와 겹치지 않게 */
function drawFinishes(ctx: CanvasRenderingContext2D, finishes: SheetInfo['finishes'], right: number, y: number, maxWidth: number, font: string) {
  const CHIP = 24;
  const SPACE = 22;
  let size = 21;
  const measure = () => {
    ctx.font = `500 ${size}px ${font}`;
    return finishes.map((f) => (f.color ? CHIP : 0) + ctx.measureText(f.text).width);
  };
  let widths = measure();
  const total = () => widths.reduce((a, b) => a + b, SPACE * (finishes.length - 1));
  while (total() > maxWidth && size > 15) {
    size -= 1;
    widths = measure();
  }
  let x = right - total();
  finishes.forEach((f, i) => {
    if (f.color) {
      ctx.beginPath();
      ctx.arc(x + 8, y - 7, 8, 0, Math.PI * 2);
      ctx.fillStyle = f.color;
      ctx.fill();
      ctx.strokeStyle = C.muted;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = C.sub;
    ctx.fillText(f.text, x + (f.color ? CHIP : 0), y);
    x += widths[i] + SPACE;
  });
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawFooter(ctx: CanvasRenderingContext2D, info: SheetInfo, font: string) {
  const x = PAD;
  const y = FOOTER_Y;
  const w = SHEET_W - PAD * 2;
  card(ctx, x, y, w, FOOTER_H, 26);

  const cols = [x + 40, x + 760, x + 1240];
  const widths = [660, 420, w - 1240 - 40];
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  for (const cx of cols.slice(1)) {
    ctx.beginPath();
    ctx.moveTo(cx - 40, y + 28);
    ctx.lineTo(cx - 40, y + FOOTER_H - 28);
    ctx.stroke();
  }

  const caption = (text: string, cx: number) => {
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = C.muted;
    ctx.font = `700 18px ${font}`;
    ctx.fillText(text, cx, y + 46);
  };

  // 1) 공간 진단
  caption('공간 진단', cols[0]);
  const diagColor = info.diagnosis.ok ? C.green : C.red;
  dot(ctx, cols[0] + 7, y + 84, diagColor);
  ctx.fillStyle = info.diagnosis.ok ? C.ink : C.red;
  ctx.font = `600 24px ${font}`;
  wrapLines(ctx, info.diagnosis.text, widths[0] - 26, 2).forEach((l, i) => ctx.fillText(l, cols[0] + 26, y + 92 + i * 34));

  // 2) 최소 통로 폭
  caption('최소 통로 폭', cols[1]);
  const pColor = { green: C.green, amber: C.amber, red: C.red, muted: C.sub }[info.passage.color];
  ctx.fillStyle = pColor;
  ctx.font = `800 34px ${font}`;
  ctx.fillText(info.passage.value, cols[1], y + 94);
  ctx.fillStyle = C.sub;
  ctx.font = `500 20px ${font}`;
  ctx.fillText(wrapLines(ctx, info.passage.detail, widths[1], 1)[0] ?? '', cols[1], y + 126);

  // 3) 환경 코칭
  caption('환경 코칭', cols[2]);
  dot(ctx, cols[2] + 7, y + 84, info.coaching.ok ? C.green : C.amber);
  ctx.fillStyle = info.coaching.ok ? C.ink : '#92400E';
  ctx.font = `700 24px ${font}`;
  ctx.fillText(info.coaching.title, cols[2] + 26, y + 92);
  if (info.coaching.text) {
    ctx.fillStyle = C.sub;
    ctx.font = `500 20px ${font}`;
    ctx.fillText(wrapLines(ctx, info.coaching.text, widths[2] - 26, 1)[0] ?? '', cols[2] + 26, y + 126);
  }
}

export function composeSheet(cells: SheetCell[], info: SheetInfo, icon: HTMLImageElement | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_W;
  canvas.height = SHEET_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('캔버스를 만들 수 없습니다');
  const font = fontStack();

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, SHEET_W, SHEET_H);
  drawHeader(ctx, info, font, icon);
  cells.slice(0, 4).forEach((cell, i) => {
    const cx = PAD + (i % 2) * (CELL_W + GAP);
    const cy = GRID_Y + Math.floor(i / 2) * (CELL_H + GAP);
    drawCell(ctx, cell, cx, cy, font);
  });
  drawFooter(ctx, info, font);
  return canvas;
}

/** YYYYMMDD (로컬 날짜) */
export function dateStamp(d = new Date()): string {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** YYYYMMDD-HHmmss (로컬 시각). 저장하는 그림의 파일 이름에 붙여 여러 장이 겹치지 않게 함 */
export function fileStamp(d = new Date()): string {
  return `${dateStamp(d)}-${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('')}`;
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('PNG 변환 실패'));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // 휴대폰은 내려받기를 늦게 시작하기도 하므로 넉넉히 기다린 뒤 해제
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      resolve();
    }, 'image/png');
  });
}
