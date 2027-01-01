/**
 * 2D 도면의 SVG 를 캔버스에 직접 그림.
 *
 * SVG 를 그림 파일(<img>)로 바꿔 캔버스에 붙이면 간단하지만, 삼성 인터넷처럼 다크 모드에서 웹페이지의 색을 억지로 바꾸는
 * 브라우저는 그 그림 속 가구까지 검게 칠해 버린다. 페이지에서 끌 방법이 통하지 않으므로, 캔버스 명령으로 하나씩 그려
 * 어느 기기에서나 정한 색 그대로 저장되게 한다. 도면 심볼이 쓰는 기능만 다룬다.
 */

type Ctx = CanvasRenderingContext2D;
type Recolor = (hex: string) => string;

/** 부모에게서 물려받는 속성과 처음 값 */
const INHERITED = {
  fill: '#000000',
  stroke: 'none',
  'stroke-width': '1',
  'stroke-linecap': 'butt',
  'stroke-linejoin': 'miter',
  'stroke-dasharray': 'none',
  'stroke-opacity': '1',
  'fill-opacity': '1',
  'fill-rule': 'nonzero',
  'clip-rule': 'nonzero',
  'font-size': '16',
  'font-weight': '400',
  'font-family': 'sans-serif',
  'text-anchor': 'start',
  'dominant-baseline': 'auto',
  'letter-spacing': '0',
  'paint-order': 'normal',
} as const;
type Style = Record<keyof typeof INHERITED, string>;
const KEYS = Object.keys(INHERITED) as (keyof Style)[];

/** 화면의 테마 변수는 저장하는 그림에 쓰지 않고, 쉼표 뒤의 밝은 테마 색을 씀 */
const light = (v: string) => v.replace(/var\(\s*--[\w-]+\s*,\s*([^()]+|[^()]*\([^()]*\)[^()]*)\)/g, '$1').trim();

const read = (el: Element, name: string): string | null => {
  const v = (el as SVGElement).style?.getPropertyValue(name) || el.getAttribute(name);
  return v ? light(v) : null;
};
const num = (el: Element, name: string, or = 0) => {
  const v = parseFloat(el.getAttribute(name) ?? '');
  return Number.isFinite(v) ? v : or;
};

function inherit(el: Element, from: Style): Style {
  const style = { ...from };
  for (const k of KEYS) {
    const v = read(el, k);
    if (v && v !== 'inherit') style[k] = v;
  }
  return style;
}

/** translate · rotate · scale · matrix */
function matrixOf(value: string | null): DOMMatrix {
  const m = new DOMMatrix();
  for (const [, kind, list] of (value ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [a = 0, b, c = 0, d = 0, e = 0, f = 0] = list.split(/[\s,]+/).filter(Boolean).map(Number);
    if (kind === 'translate') m.translateSelf(a, b ?? 0);
    else if (kind === 'scale') m.scaleSelf(a, b ?? a);
    else if (kind === 'rotate') m.translateSelf(b ?? 0, c).rotateSelf(a).translateSelf(-(b ?? 0), -c);
    else if (kind === 'matrix') m.multiplySelf(new DOMMatrix([a, b ?? 0, c, d, e, f]));
  }
  return m;
}

function shapeOf(el: Element): Path2D | null {
  const n = (name: string) => num(el, name);
  const path = new Path2D();
  switch (el.tagName) {
    case 'path':
      return new Path2D(el.getAttribute('d') ?? '');
    case 'line':
      path.moveTo(n('x1'), n('y1'));
      path.lineTo(n('x2'), n('y2'));
      return path;
    case 'circle':
    case 'ellipse': {
      const [rx, ry] = el.tagName === 'circle' ? [n('r'), n('r')] : [n('rx'), n('ry')];
      if (rx > 0 && ry > 0) path.ellipse(n('cx'), n('cy'), rx, ry, 0, 0, Math.PI * 2);
      path.closePath();
      return path;
    }
    case 'rect': {
      const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')];
      if (w <= 0 || h <= 0) return null;
      const rx = Math.min(num(el, 'rx', num(el, 'ry')), w / 2);
      const ry = Math.min(num(el, 'ry', num(el, 'rx')), h / 2);
      if (rx <= 0 || ry <= 0) {
        path.rect(x, y, w, h);
        return path;
      }
      const arc = `A ${rx} ${ry} 0 0 1`;
      return new Path2D(`M ${x + rx} ${y} H ${x + w - rx} ${arc} ${x + w} ${y + ry} V ${y + h - ry} ${arc} ${x + w - rx} ${y + h} H ${x + rx} ${arc} ${x} ${y + h - ry} V ${y + ry} ${arc} ${x + rx} ${y} Z`);
    }
    case 'polygon':
    case 'polyline':
      return new Path2D(`M ${el.getAttribute('points') ?? ''}${el.tagName === 'polygon' ? ' Z' : ''}`);
    default:
      return null;
  }
}

const sheet = (width: number, height: number): Ctx => {
  const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
  if (!ctx) throw new Error('2D 캔버스를 만들 수 없습니다');
  return ctx;
};
/** 지금 확대 배율 (한 단위가 몇 px 인지) */
const scaleOf = (ctx: Ctx) => {
  const t = ctx.getTransform();
  return Math.sqrt(Math.abs(t.a * t.d - t.b * t.c)) || 1;
};

class Painter {
  constructor(
    private readonly root: Element,
    private readonly recolor: Recolor,
  ) {}

  private find(ref: string | null): Element | null {
    const id = ref?.match(/url\(["']?#([^"')]+)/)?.[1];
    return id ? this.root.querySelector(`[id="${id}"]`) : null;
  }

  private color = (v: string) => v.replace(/#[0-9a-f]{6}\b/gi, this.recolor);

  /** 색 · 무늬 · 그러데이션. 칠하지 않으면 null */
  private paint(ctx: Ctx, value: string): string | CanvasPattern | CanvasGradient | null {
    if (value === 'none' || value === 'transparent') return null;
    if (!value.startsWith('url(')) return this.color(value);
    const def = this.find(value);
    if (def?.tagName === 'pattern') return this.pattern(ctx, def);
    if (def?.tagName === 'linearGradient') return this.gradient(ctx, def);
    return null;
  }

  /** 무늬 한 칸을 화면보다 촘촘하게 그려 이어 붙임 */
  private pattern(ctx: Ctx, def: Element): CanvasPattern | null {
    const [w, h] = [num(def, 'width'), num(def, 'height')];
    if (w <= 0 || h <= 0) return null;
    const k = scaleOf(ctx) * 2;
    const tile = sheet(Math.max(1, Math.min(2048, Math.ceil(w * k))), Math.max(1, Math.min(2048, Math.ceil(h * k))));
    const [sx, sy] = [tile.canvas.width / w, tile.canvas.height / h];
    tile.scale(sx, sy);
    for (const child of def.children) this.draw(tile, child, inherit(def, INHERITED));
    const pattern = ctx.createPattern(tile.canvas, 'repeat');
    pattern?.setTransform(matrixOf(def.getAttribute('patternTransform')).translate(num(def, 'x'), num(def, 'y')).scale(1 / sx, 1 / sy));
    return pattern;
  }

  private gradient(ctx: Ctx, def: Element): CanvasGradient {
    const g = ctx.createLinearGradient(num(def, 'x1'), num(def, 'y1'), num(def, 'x2'), num(def, 'y2'));
    for (const stop of def.querySelectorAll('stop')) {
      const color = this.color(read(stop, 'stop-color') ?? '#000000');
      const alpha = Number(read(stop, 'stop-opacity') ?? 1);
      const hex = /^#[0-9a-f]{6}$/i.test(color) ? color + Math.round(alpha * 255).toString(16).padStart(2, '0') : color;
      const at = read(stop, 'offset') ?? '0';
      g.addColorStop(Math.min(1, Math.max(0, parseFloat(at) / (at.endsWith('%') ? 100 : 1))), hex);
    }
    return g;
  }

  /** 자르는 모양. 여러 도형은 하나로 합침 */
  private clip(ctx: Ctx, def: Element) {
    const area = new Path2D();
    let rule: CanvasFillRule = 'nonzero';
    for (const child of def.children) {
      const shape = shapeOf(child);
      if (!shape) continue;
      area.addPath(shape, matrixOf(child.getAttribute('transform')));
      if (read(child, 'clip-rule') === 'evenodd') rule = 'evenodd';
    }
    ctx.clip(area, rule);
  }

  /** 따로 그린 뒤 한꺼번에 흐리거나(opacity) 가려서(mask) 얹음 */
  private layered(ctx: Ctx, opacity: number, mask: Element | null, body: (layer: Ctx) => void) {
    const { width, height } = ctx.canvas;
    const layer = sheet(width, height);
    layer.setTransform(ctx.getTransform());
    body(layer);
    if (mask) {
      // 마스크는 밝은 곳만 보이게 하므로 밝기를 투명도로 바꿈
      const shade = sheet(width, height);
      shade.setTransform(ctx.getTransform());
      for (const child of mask.children) this.draw(shade, child, inherit(mask, INHERITED));
      const pixels = shade.getImageData(0, 0, width, height);
      const { data } = pixels;
      for (let i = 0; i < data.length; i += 4) data[i + 3] = ((data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722) * data[i + 3]) / 255;
      shade.putImageData(pixels, 0, 0);
      layer.setTransform(1, 0, 0, 1, 0, 0);
      layer.globalCompositeOperation = 'destination-in';
      layer.drawImage(shade.canvas, 0, 0);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha *= opacity;
    ctx.drawImage(layer.canvas, 0, 0);
    ctx.restore();
  }

  draw(ctx: Ctx, el: Element, from: Style) {
    if (/^(defs|title|desc|style|pattern|clipPath|mask|linearGradient)$/.test(el.tagName)) return;
    if (read(el, 'display') === 'none' || read(el, 'visibility') === 'hidden') return;
    const style = inherit(el, from);
    ctx.save();
    const t = matrixOf(el.getAttribute('transform'));
    ctx.transform(t.a, t.b, t.c, t.d, t.e, t.f);
    const clip = this.find(read(el, 'clip-path'));
    if (clip) this.clip(ctx, clip);
    const mask = this.find(read(el, 'mask'));
    const opacity = Number(read(el, 'opacity') ?? 1);
    const body = (to: Ctx) => {
      if (el.tagName === 'text') this.text(to, el, style);
      else if (el.tagName === 'g' || el.tagName === 'svg') for (const child of el.children) this.draw(to, child, style);
      else this.shape(to, el, style);
    };
    if (opacity > 0) {
      if (opacity < 1 || mask) this.layered(ctx, opacity, mask, body);
      else body(ctx);
    }
    ctx.restore();
  }

  private pen(ctx: Ctx, s: Style, k = 1) {
    ctx.lineWidth = parseFloat(s['stroke-width']) * k;
    ctx.lineCap = s['stroke-linecap'] as CanvasLineCap;
    ctx.lineJoin = s['stroke-linejoin'] as CanvasLineJoin;
    ctx.miterLimit = 4;
    ctx.setLineDash(s['stroke-dasharray'] === 'none' ? [] : s['stroke-dasharray'].split(/[\s,]+/).filter(Boolean).map((v) => parseFloat(v) * k));
  }

  private fillAnd(ctx: Ctx, s: Style, fill: () => void, stroke: () => void) {
    const alpha = ctx.globalAlpha;
    const inside = () => {
      const paint = this.paint(ctx, s.fill);
      if (!paint) return;
      ctx.fillStyle = paint;
      ctx.globalAlpha = alpha * Number(s['fill-opacity']);
      fill();
    };
    const edge = () => {
      const paint = this.paint(ctx, s.stroke);
      if (!paint || !(ctx.lineWidth > 0) || parseFloat(s['stroke-width']) <= 0) return;
      ctx.strokeStyle = paint;
      ctx.globalAlpha = alpha * Number(s['stroke-opacity']);
      stroke();
    };
    if (s['paint-order'].startsWith('stroke')) {
      edge();
      inside();
    } else {
      inside();
      edge();
    }
    ctx.globalAlpha = alpha;
  }

  private shape(ctx: Ctx, el: Element, s: Style) {
    const shape = shapeOf(el);
    if (!shape) return;
    this.pen(ctx, s);
    this.fillAnd(
      ctx,
      el.tagName === 'line' ? { ...s, fill: 'none' } : s,
      () => ctx.fill(shape, s['fill-rule'] as CanvasFillRule),
      () => ctx.stroke(shape),
    );
  }

  private text(ctx: Ctx, el: Element, s: Style) {
    // 작은 글자를 키워 그리면 글자 사이가 어긋나므로, 실제 px 크기의 글자로 그림
    const k = scaleOf(ctx);
    ctx.translate(num(el, 'x'), num(el, 'y'));
    ctx.scale(1 / k, 1 / k);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const runs = [...el.childNodes].flatMap((node) => {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ');
      if (!text) return [];
      const style = node instanceof Element ? inherit(node, s) : s;
      const font = `${style['font-weight']} ${parseFloat(style['font-size']) * k}px ${style['font-family']}`;
      const spacing = `${(parseFloat(style['letter-spacing']) || 0) * k}px`;
      return [{ text, style, font, spacing }];
    });
    const use = (run: (typeof runs)[number]) => {
      ctx.font = run.font;
      if ('letterSpacing' in ctx) ctx.letterSpacing = run.spacing;
      return ctx.measureText(run.text);
    };
    const widths = runs.map((run) => use(run).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = s['text-anchor'] === 'middle' ? -total / 2 : s['text-anchor'] === 'end' ? -total : 0;
    runs.forEach((run, i) => {
      const box = use(run);
      const y = /central|middle/.test(s['dominant-baseline']) ? (box.fontBoundingBoxAscent - box.fontBoundingBoxDescent) / 2 : 0;
      this.pen(ctx, run.style, k);
      this.fillAnd(
        ctx,
        run.style,
        () => ctx.fillText(run.text, x, y),
        () => ctx.strokeText(run.text, x, y),
      );
      x += widths[i];
    });
  }
}

/**
 * svg 를 지금 캔버스 좌표계에 그림 (svg 의 한 단위 = 캔버스의 한 단위).
 * recolor: 여섯 자리 색을 바꿈 (흑백 도면)
 */
export function drawSvg(ctx: Ctx, svg: SVGSVGElement, recolor: Recolor = (hex) => hex) {
  new Painter(svg, recolor).draw(ctx, svg, INHERITED);
}
