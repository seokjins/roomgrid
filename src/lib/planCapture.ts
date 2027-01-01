/**
 * 2D 평면도 캡처: 에디터 SVG 를 복제해 스타일을 인라인으로 굳힌 뒤,
 * 원하는 픽셀 크기의 벡터 이미지로 래스터화 (외부 리소스 없이 data URL 사용).
 */

import type { Rect } from '../types/layout';

export const PLAN_SVG_ATTR = 'data-roomgrid-plan';
/** 편집 화면에만 보이고 4컷 시트에는 찍지 않는 것 */
export const SCREEN_ONLY_ATTR = 'data-screen-only';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** 화면에서 CSS 로만 정해질 수 있는 속성들을 복제본에 인라인으로 고정 */
const INLINE_PROPS = ['font-family', 'font-size', 'font-weight'] as const;

function inlineStyles(source: Element, clone: Element) {
  const cs = getComputedStyle(source);
  const el = clone as SVGElement;
  if (source.tagName.toLowerCase() === 'text') {
    for (const p of INLINE_PROPS) el.style.setProperty(p, cs.getPropertyValue(p));
  }
  el.style.removeProperty('cursor');
  for (let i = 0; i < source.children.length; i++) inlineStyles(source.children[i], clone.children[i]);
}

/** 카드 가장자리와 라벨에서 도면까지의 최소 여백 (px) */
const MARGIN = 18;
const LABEL_GAP = 10;

interface Size {
  w: number;
  h: number;
}

async function drawPlan(source: string, size: Size): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'sync';
  // 그릴 크기를 SVG 에 직접 적어, 어떤 크기에서도 벡터 그대로 선명하게
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source.replace('<svg ', `<svg width="${size.w}" height="${size.h}" `))}`;
  await img.decode();
  return img;
}

/**
 * 방이 카드 정중앙에 오는 가장 큰 배율 (probe 1px 이 카드의 몇 px 인지).
 * 치수선은 왼쪽·위, 방위표는 오른쪽 위에만 있어 도면 상자째 가운데에 두면 방이 한쪽으로 쏠린다.
 * 그래서 실제로 그려진 범위를 재고, 방 중심에서 가장 멀리 나간 쪽만큼을 양쪽에 똑같이 비워 둔다.
 */
function centeredScale(probe: CanvasRenderingContext2D, center: { x: number; y: number }, cell: Size, label: Size): number {
  const { width, height } = probe.canvas;
  const { data } = probe.getImageData(0, 0, width, height);
  /** 줄마다 가장 왼쪽에 그려진 자리 */
  const left: number[] = [];
  let [reachX, reachY] = [1, 1];
  for (let y = 0; y < height; y++) {
    let [first, last] = [Infinity, -1];
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 8) continue;
      if (first === Infinity) first = x;
      last = x + 1;
    }
    left.push(first);
    if (last < 0) continue;
    reachX = Math.max(reachX, center.x - first, last - center.x);
    reachY = Math.max(reachY, center.y - y, y + 1 - center.y);
  }
  let scale = Math.min((cell.w / 2 - MARGIN) / reachX, (cell.h / 2 - MARGIN) / reachY);
  // 왼쪽 위 라벨에 가리는 것이 있으면, 가운데에 둔 채 겹치지 않을 때까지만 줄임
  const covered = (s: number) => {
    const right = center.x + (label.w + LABEL_GAP - cell.w / 2) / s;
    const bottom = center.y + (label.h + LABEL_GAP - cell.h / 2) / s;
    return left.some((x, y) => y < bottom && x < right);
  };
  while (covered(scale)) scale *= 0.995;
  return scale;
}

/** 화면의 2D 평면도 SVG 를 cell 크기 캔버스에, 방(베란다 포함, space)이 정중앙에 오도록 비율 유지(contain)로 그려 반환 */
export async function capturePlan(space: Rect, cell: Size, label: Size, background = '#ffffff'): Promise<HTMLCanvasElement> {
  const svg = document.querySelector<SVGSVGElement>(`svg[${PLAN_SVG_ATTR}]`);
  if (!svg) throw new Error('2D 평면도를 찾을 수 없습니다');
  const context = (w: number, h: number) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
    if (!ctx) throw new Error('2D 캔버스를 만들 수 없습니다');
    return ctx;
  };

  const clone = svg.cloneNode(true) as SVGSVGElement;
  inlineStyles(svg, clone);
  clone.querySelectorAll(`[${SCREEN_ONLY_ATTR}]`).forEach((el) => el.remove());
  clone.setAttribute('xmlns', SVG_NS);
  for (const a of ['class', 'width', 'height']) clone.removeAttribute(a);
  clone.style.fontFamily = getComputedStyle(svg).fontFamily;
  const source = new XMLSerializer().serializeToString(clone);

  // 1) 투명한 바탕에 한 번 그려 실제로 그려진 범위를 잼
  const vb = svg.viewBox.baseVal;
  const k = Math.min(cell.w / vb.width, cell.h / vb.height);
  const size = { w: Math.round(vb.width * k), h: Math.round(vb.height * k) };
  const probe = context(size.w, size.h);
  probe.drawImage(await drawPlan(source, size), 0, 0, size.w, size.h);
  const center = { x: (space.x + space.w / 2 - vb.x) * k, y: (space.y + space.h / 2 - vb.y) * k };
  const scale = centeredScale(probe, center, cell, label);

  // 2) 정해진 배율로 다시 선명하게
  const ctx = context(cell.w, cell.h);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, cell.w, cell.h);
  const full = { w: size.w * scale, h: size.h * scale };
  ctx.drawImage(await drawPlan(source, full), cell.w / 2 - center.x * scale, cell.h / 2 - center.y * scale, full.w, full.h);
  return ctx.canvas;
}
