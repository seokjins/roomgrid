import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three';
import { RANDOM } from './kernel';

/**
 * 표본마다 새로 채우는 난수 텍스처 (라이브러리의 StratifiedSamplesTexture 자리에 끼움).
 * 두 수씩 짝지은 소볼 수열을 짝마다 따로 섞어, 적은 표본에서도 빈틈없이 고르게 뽑힌다. (Burley 2020, 해시 기반 오언 섞기)
 */

function reverse(x: number) {
  x = ((x >>> 1) & 0x55555555) | ((x & 0x55555555) << 1);
  x = ((x >>> 2) & 0x33333333) | ((x & 0x33333333) << 2);
  x = ((x >>> 4) & 0x0f0f0f0f) | ((x & 0x0f0f0f0f) << 4);
  x = ((x >>> 8) & 0x00ff00ff) | ((x & 0x00ff00ff) << 8);
  return ((x >>> 16) | (x << 16)) >>> 0;
}

function scramble(x: number, seed: number) {
  x = (reverse(x) + seed) | 0;
  x ^= Math.imul(x, 0x6c50b47c);
  x ^= Math.imul(x, 0xb82f1e52);
  x ^= Math.imul(x, 0xc7afe638);
  x ^= Math.imul(x, 0x8d22f6e6);
  return reverse(x);
}

function hash(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

/** 소볼 수열의 두 번째 축 */
function sobol(i: number) {
  let r = 0;
  for (let v = 1 << 31; i; i >>>= 1, v ^= v >>> 1) if (i & 1) r ^= v;
  return r >>> 0;
}

export class SampleTexture extends DataTexture {
  /** 라이브러리가 켜고 끄는 값 (늘 같은 순서로 뽑으므로 쓰지 않음) */
  stableNoise = true;
  private index = 0;

  constructor() {
    super(new Float32Array(RANDOM.perStep * RANDOM.steps * 4), RANDOM.perStep, RANDOM.steps, RGBAFormat, FloatType);
    this.minFilter = this.magFilter = NearestFilter;
  }

  /** 크기는 셰이더와 약속한 그대로라 라이브러리가 알려 주는 크기는 쓰지 않음 */
  init() {}

  reset() {
    this.index = 0;
  }

  /** 지금 몇 번째인지 알아 두었다가 되돌아감 */
  mark(index = this.index) {
    return (this.index = index);
  }

  next() {
    const data = this.image.data as unknown as Float32Array;
    for (let pair = 0; pair < data.length / 2; pair++) {
      const seed = hash(pair + 1);
      const i = scramble(this.index, seed);
      data[pair * 2] = scramble(reverse(i), hash(seed ^ 0x2c1b3c6d)) / 4294967296;
      data[pair * 2 + 1] = scramble(sobol(i), hash(seed ^ 0x297a2d39)) / 4294967296;
    }
    this.index++;
    this.needsUpdate = true;
  }
}
