import { DEFAULT_TITLE } from '../../store/layoutStore';
import { roomArea } from '../roomSize';
import type { DrawingItem } from './items';
import { Pen } from './pen';
import { drawPlan, framePlan, type PlanInput } from './plan';
import { FAINT, HAIR, INK, SUB } from './style';

/**
 * 치수 도면 한 장 (HTML5 Canvas, 외부 리소스 없음): 제목 바 · 치수 평면도 · 가구 치수표.
 * 화면을 찍지 않고 배치 데이터에서 새로 그림
 */

/** 그림의 가로 (px). 2480 은 A4 를 300dpi 로 인쇄하는 폭이고, 가로로 큰 방은 가구 글자가 들어가게 더 넓게 */
const WIDTH = 2480;
const WIDE = 3000;
const BIG_ROOM = 700;
/** 평면도의 가장 긴 높이. 세로로 긴 방이 휴대폰 화면에서 지나치게 길어지지 않게 */
const PLAN_HEIGHT = 3200;
/** 휴대폰에서 만들 수 있는 캔버스 넓이 (iOS 한도 16,777,216px 아래) */
const MAX_AREA = 16_000_000;
const MIN_WIDTH = 2000;

const PAD = 90;
const HEAD = { top: 70, height: 190 };
const TABLE = { title: 110, row: 70, bottom: 80 };

export interface DrawingInfo extends PlanInput {
  title: string;
  date: Date;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function drawHead(pen: Pen, { title, room, date }: DrawingInfo, width: number, icon: HTMLImageElement | null) {
  const { top, height } = HEAD;
  const right = width - PAD;
  // 오른쪽: 로고와 이름, 날짜, 단위
  const brand = pen.measure('RoomGrid', 46, 800);
  pen.text('RoomGrid', right, top + 32, { size: 46, weight: 800, align: 'right' });
  if (icon) {
    const { ctx } = pen;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(icon, right - brand - 76, top + 2, 60, 60);
  }
  const note = `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}  ·  단위: cm`;
  pen.text(note, right, top + 116, { size: 38, color: SUB, align: 'right' });
  // 왼쪽: 방 제목과 크기
  const titleW = right - PAD - Math.max(brand + 90, pen.measure(note, 38)) - PAD;
  const name = title.trim() && title !== DEFAULT_TITLE ? title.trim() : '원룸 배치 치수 도면';
  const { m2, pyeong } = roomArea(room);
  pen.text(pen.clip(name, titleW, 70, 800), PAD, top + 36, { size: 70, weight: 800 });
  const spec = `${room.width} × ${room.depth} cm`;
  pen.text(spec, PAD, top + 116, { size: 44, weight: 700 });
  pen.text(`·  약 ${pyeong.toFixed(1)}평 / ${m2.toFixed(1)}㎡  ·  천장고 ${room.wallHeight}`, PAD + pen.measure(spec, 44, 700) + 18, top + 116, { size: 40, color: SUB });
  pen.line({ x: PAD, y: top + height - 20 }, { x: right, y: top + height - 20 }, 6, INK);
}

const columnsOf = (count: number) => (count <= 8 ? 2 : 3);
const tableHeight = (count: number) => TABLE.title + Math.max(1, Math.ceil(count / columnsOf(count))) * TABLE.row + TABLE.bottom;

function drawTable(pen: Pen, items: DrawingItem[], width: number, top: number) {
  const right = width - PAD;
  pen.line({ x: PAD, y: top }, { x: right, y: top }, 3, INK);
  pen.text('배치 가구 치수표', PAD, top + 58, { size: 44, weight: 800 });
  pen.text(items.length ? `가로 × 깊이 × 높이  ·  총 ${items.length}개` : '', right, top + 58, { size: 34, color: SUB, align: 'right' });
  const body = top + TABLE.title;
  if (!items.length) {
    pen.text('배치된 가구 없음', width / 2, body + TABLE.row / 2, { size: 40, color: SUB, align: 'center' });
    return;
  }
  const columns = columnsOf(items.length);
  const perColumn = Math.ceil(items.length / columns);
  const gap = 56;
  const colW = (right - PAD - gap * (columns - 1)) / columns;
  const dash = ' — ';
  items.forEach((item, i) => {
    const x = PAD + Math.floor(i / perColumn) * (colW + gap);
    const y = body + (i % perColumn) * TABLE.row;
    const mid = y + TABLE.row / 2;
    const text = x + 66;
    const space = colW - 66;
    const sized = (size: number) => ({ size, tail: pen.measure(dash + item.size, size, 600), name: pen.measure(item.name, size, 600) });
    const fit = [38, 34, 30].map(sized).find((t) => t.name + t.tail <= space) ?? sized(30);
    const name = pen.clip(item.name, space - fit.tail, fit.size, 600);
    pen.badge(item.no, x + 26, mid, 50);
    pen.text(name, text, mid, { size: fit.size, weight: 600 });
    const after = text + pen.measure(name, fit.size, 600);
    pen.text(dash, after, mid, { size: fit.size, color: FAINT });
    pen.text(item.size, after + pen.measure(dash, fit.size, 500), mid, { size: fit.size, weight: 600 });
    pen.line({ x, y: y + TABLE.row }, { x: x + colW, y: y + TABLE.row }, 1.6, HAIR);
  });
}

/** 도면을 그려 캔버스로 돌려줌 */
export async function drawBlueprint(info: DrawingInfo, icon: HTMLImageElement | null, family: string): Promise<HTMLCanvasElement> {
  const { room, items } = info;
  const width = room.width > BIG_ROOM ? WIDE : WIDTH;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('캔버스를 만들 수 없습니다');
  const pen = new Pen(ctx, family);
  const plan = framePlan(pen, info, width - PAD * 2, PLAN_HEIGHT);
  const planTop = HEAD.top + HEAD.height + 30;
  const tableTop = planTop + plan.height + 50;
  const height = Math.round(tableTop + tableHeight(items.length));
  // 가구가 아주 많아 그림이 지나치게 길어지면 전체를 조금 줄임
  const k = Math.max(MIN_WIDTH / width, Math.min(1, Math.sqrt(MAX_AREA / (width * height))));
  canvas.width = Math.round(width * k);
  canvas.height = Math.round(height * k);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(k, k);
  drawHead(pen, info, width, icon);
  await drawPlan(pen, info, plan, PAD, planTop);
  drawTable(pen, items, width, tableTop);
  return canvas;
}
