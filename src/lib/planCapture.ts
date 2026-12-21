/**
 * 2D 평면도 캡처: 에디터 SVG 를 복제해 스타일을 인라인으로 굳힌 뒤,
 * 원하는 픽셀 크기의 벡터 이미지로 래스터화 (외부 리소스 없이 data URL 사용).
 */

export const PLAN_SVG_ATTR = 'data-roomgrid-plan';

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

/** 화면의 2D 평면도 SVG 를 width×height 캔버스에 비율 유지(contain)로 그려 반환 */
export async function capturePlan(width: number, height: number, background = '#ffffff'): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D 캔버스를 만들 수 없습니다');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const svg = document.querySelector<SVGSVGElement>(`svg[${PLAN_SVG_ATTR}]`);
  if (!svg) throw new Error('2D 평면도를 찾을 수 없습니다');

  const vb = svg.viewBox.baseVal;
  const scale = Math.min(width / vb.width, height / vb.height) * 0.94;
  const w = Math.round(vb.width * scale);
  const h = Math.round(vb.height * scale);

  const clone = svg.cloneNode(true) as SVGSVGElement;
  inlineStyles(svg, clone);
  clone.setAttribute('xmlns', SVG_NS);
  clone.removeAttribute('class');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  clone.style.fontFamily = getComputedStyle(svg).fontFamily;

  const markup = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  img.decoding = 'sync';
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  await img.decode();
  ctx.drawImage(img, Math.round((width - w) / 2), Math.round((height - h) / 2), w, h);
  return canvas;
}
