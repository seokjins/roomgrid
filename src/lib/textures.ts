import { useEffect, useMemo } from 'react';
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import type { FloorPreset, WallPreset } from '../data/interiorCatalog';

/**
 * 외부 이미지 없이 캔버스에 직접 그리는 절차적 텍스처.
 * 캔버스는 프리셋별로 한 번만 그리고 캐시한다.
 */

export interface TextureSpec {
  key: string;
  canvas: HTMLCanvasElement;
  /** 텍스처 한 장이 덮는 실제 크기 (m) */
  tileW: number;
  tileH: number;
}

const canvasCache = new Map<string, HTMLCanvasElement>();
const urlCache = new Map<string, string>();

function cached(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const hit = canvasCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  canvasCache.set(key, canvas);
  return canvas;
}

/** 시드 고정 난수: 새로고침해도 같은 무늬 */
function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** hex 색을 밝게(+)/어둡게(-) */
function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(Math.min(255, Math.max(0, amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function drawPlanks(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, accent: string, seed: number) {
  const rand = rng(seed);
  const rows = 6; // 1m 에 약 16.7cm 폭 마루 6줄
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    let x = -rand() * w * 0.6;
    while (x < w) {
      const len = w * (0.35 + rand() * 0.4);
      const color = shade(base, (rand() - 0.5) * 0.16);
      // 가로로 반복되도록 좌우 경계에 걸친 판재는 반대편에도 그림
      for (const dx of [0, w, -w]) {
        ctx.fillStyle = color;
        ctx.fillRect(x + dx, y, len, rowH);
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.12;
        ctx.lineWidth = 1;
        for (let g = 0; g < 5; g++) {
          const gy = y + rowH * (0.15 + 0.7 * ((g * 0.37 + rand() * 0.2) % 1));
          ctx.beginPath();
          ctx.moveTo(x + dx, gy);
          ctx.bezierCurveTo(x + dx + len * 0.3, gy + 3, x + dx + len * 0.6, gy - 3, x + dx + len, gy);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = accent;
        ctx.fillRect(x + dx + len - 1.5, y, 1.5, rowH);
        ctx.globalAlpha = 1;
      }
      x += len;
    }
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = accent;
    ctx.fillRect(0, y, w, 1.5);
    ctx.globalAlpha = 1;
  }
}

function drawTile(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, accent: string, seed: number) {
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // 은은한 석재 얼룩
  for (let i = 0; i < 260; i++) {
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = rand() > 0.5 ? shade(base, 0.2) : shade(base, -0.12);
    const r = 4 + rand() * 18;
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // 2x2 타일(600각) 줄눈
  ctx.fillStyle = accent;
  for (const p of [0, w / 2]) {
    ctx.fillRect(p, 0, 2, h);
    ctx.fillRect(0, p, w, 2);
  }
}

function drawCarpet(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, accent: string, seed: number) {
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 5000; i++) {
    ctx.globalAlpha = 0.08 + rand() * 0.08;
    ctx.fillStyle = rand() > 0.5 ? accent : shade(base, 0.3);
    ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
  }
  ctx.globalAlpha = 0.06;
  ctx.strokeStyle = accent;
  for (let y = 0; y < h; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawTambour(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, grain: string) {
  const pitch = w / 32; // 1m 에 32개 슬랫 (약 3cm)
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 32; i++) {
    const x = i * pitch;
    const g = ctx.createLinearGradient(x, 0, x + pitch * 0.8, 0);
    g.addColorStop(0, shade(color, -0.12));
    g.addColorStop(0.5, shade(color, 0.1));
    g.addColorStop(1, shade(color, -0.15));
    ctx.fillStyle = g;
    ctx.fillRect(x + pitch * 0.1, 0, pitch * 0.8, h);
  }
}

const specCache = new Map<string, TextureSpec>();

function spec(key: string, make: () => TextureSpec): TextureSpec {
  const hit = specCache.get(key);
  if (hit) return hit;
  const s = make();
  specCache.set(key, s);
  return s;
}

/** 프리셋별로 항상 같은 객체를 돌려줘 텍스처가 매 렌더마다 재생성되지 않게 함 */
export function floorTexture(p: FloorPreset): TextureSpec {
  const seed = [...p.id].reduce((a, c) => a + c.charCodeAt(0), 0);
  return spec(p.id, () => {
    switch (p.pattern) {
      case 'planks':
        return { key: p.id, canvas: cached(p.id, 512, 512, (c, w, h) => drawPlanks(c, w, h, p.base, p.accent, seed)), tileW: 1, tileH: 1 };
      case 'tile':
        return { key: p.id, canvas: cached(p.id, 512, 512, (c, w, h) => drawTile(c, w, h, p.base, p.accent, seed)), tileW: 1.2, tileH: 1.2 };
      case 'carpet':
        return { key: p.id, canvas: cached(p.id, 256, 256, (c, w, h) => drawCarpet(c, w, h, p.base, p.accent, seed)), tileW: 0.5, tileH: 0.5 };
    }
  });
}

export function accentWallTexture(p: WallPreset): TextureSpec | null {
  const accent = p.accent;
  if (accent?.pattern !== 'tambour') return null;
  const { color, grain = '#6b4a2f' } = accent;
  return spec(p.id, () => ({
    key: p.id,
    canvas: cached(p.id, 512, 32, (c, w, h) => drawTambour(c, w, h, color, grain)),
    tileW: 1,
    tileH: 2.4,
  }));
}

/** UI 스와치용 data URL (캔버스 그대로 재사용) */
export function textureDataUrl(spec: TextureSpec): string {
  const hit = urlCache.get(spec.key);
  if (hit) return hit;
  const url = spec.canvas.toDataURL('image/png');
  urlCache.set(spec.key, url);
  return url;
}

/** 면 크기에 맞춰 반복되는 Three.js 텍스처 (언마운트·변경 시 해제) */
export function useTiledTexture(spec: TextureSpec | null, widthM: number, heightM: number): Texture | null {
  const tex = useMemo(() => {
    if (!spec) return null;
    const t = new CanvasTexture(spec.canvas);
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.repeat.set(widthM / spec.tileW, heightM / spec.tileH);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [spec, widthM, heightM]);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}
