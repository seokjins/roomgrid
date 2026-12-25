/**
 * 색 두 가지를 섞는 계산. 3D 엔진(three 의 Color)과 똑같이 빛의 세기로 바꿔 섞고 같은 자리에서 반올림한다.
 * 2D 편집기와 상단 바도 시간대 색을 쓰므로, 3D 엔진을 받기 전에 화면을 그릴 수 있게 따로 둠.
 */
const toLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
const toSrgb = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);

/** '#rrggbb' → 빛의 세기 */
const read = (hex: string) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
const write = (rgb: number[]) => `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, toSrgb(c) * 255))).toString(16).padStart(2, '0')).join('')}`;

export function mixHex(a: string, b: string, t: number): string {
  const to = read(b);
  return write(read(a).map((c, i) => c + (to[i] - c) * t));
}

/** 0~255 세 값 → '#rrggbb' */
export const rgbHex = (r: number, g: number, b: number) => write([r, g, b].map((c) => toLinear(Math.min(255, Math.max(0, c)) / 255)));
