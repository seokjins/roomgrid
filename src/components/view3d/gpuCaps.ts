import type { WebGLRenderer } from 'three';
import { MOBILE_LIMIT, isMobileGPU } from '../../lib/gpuProfile';

/** 이 형식들의 버퍼에 (한꺼번에) 그릴 수 있는지 실제로 만들어 확인. 확장 이름만 있고 막상 안 되는 드라이버도 걸러짐 */
function drawable(gl: WebGL2RenderingContext, formats: number[]): boolean {
  const before = { frame: gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, texture: gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null };
  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  const textures = formats.map((format, i) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, 4, 4);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0);
    return texture;
  });
  gl.drawBuffers(formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, before.frame);
  gl.bindTexture(gl.TEXTURE_2D, before.texture);
  gl.deleteFramebuffer(frame);
  textures.forEach((t) => gl.deleteTexture(t));
  return ok;
}

export interface GpuCaps {
  /** 후처리(16비트 실수 버퍼)를 쓸 수 있는지 */
  effects: boolean;
  /** 접촉 음영(N8AO)을 쓸 수 있는지. 깊이를 32비트 실수 버퍼에 옮겨 담으므로, 거기에 그리지 못하면 음영이 0 이 되어 방이 통째로 검어짐 */
  shade: boolean;
}

const known = new WeakMap<object, GpuCaps>();

export function gpuCaps(renderer: WebGLRenderer): GpuCaps {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let caps = known.get(gl);
  if (!caps) {
    const float = renderer.extensions.has('EXT_color_buffer_float');
    const effects = (float || renderer.extensions.has('EXT_color_buffer_half_float')) && drawable(gl, [gl.RGBA16F]);
    // 모바일 GPU 는 지원한다고 해도 드라이버마다 결과가 달라 쓰지 않음. 대신 바닥·모서리에 미리 그려 둔 그늘이 짙어짐
    caps = { effects, shade: effects && float && !isMobileGPU() && drawable(gl, [gl.R32F, gl.RGBA16F]) };
    known.set(gl, caps);
  }
  return caps;
}

/** 이 크기로 그려도 되게 줄이는 비율 (1 이하). 그래픽 장치의 한계와 모바일 메모리를 넘지 않게 */
export function safeScale(renderer: WebGLRenderer, width: number, height: number): number {
  const gl = renderer.getContext();
  const side = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number);
  return Math.min(1, side / Math.max(width, height), isMobileGPU() ? Math.sqrt(MOBILE_LIMIT.pixels / (width * height)) : 1);
}

const PROBE = { width: 48, height: 32 };
/** 이보다 어두운 점은 검은 점으로 셈 (0~255) */
const BLACK = 14;
/** 이보다 밝은 점은 하얗게 날아간 점으로 셈 */
const WHITE = 250;

export interface Darkness {
  /** 평균 밝기 (0~255) */
  mean: number;
  /** 검은 점의 비율 (0~1) */
  black: number;
  /** 하얗게 날아간 점의 비율 (0~1) */
  white: number;
}

/** 방금 그린 그림을 작게 줄여 얼마나 어둡고 하얀지 잼. 비어 있는(투명한) 그림도 검은 것으로 셈 */
export function darkness(source: CanvasImageSource): Darkness {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, PROBE);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { mean: 128, black: 0, white: 0 };
  ctx.fillRect(0, 0, PROBE.width, PROBE.height);
  ctx.drawImage(source, 0, 0, PROBE.width, PROBE.height);
  const { data } = ctx.getImageData(0, 0, PROBE.width, PROBE.height);
  let sum = 0;
  let black = 0;
  let white = 0;
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    sum += luma;
    if (luma < BLACK) black++;
    else if (luma > WHITE) white++;
  }
  const count = data.length / 4;
  return { mean: sum / count, black: black / count, white: white / count };
}

/** 고장 난 그림인지 의심할 만큼 검거나 하얀지. 불 끈 밤도 여기에 걸릴 수 있으므로, 다시 그린 그림과 견줘 본 뒤에 정함 */
export const suspicious = (d: Darkness) => d.black > 0.5 || d.white > 0.5;

/** 같은 장면을 기본 방법으로 그린 것이 훨씬 밝거나, 처음 것만 하얗게 날아갔으면 처음 것이 고장. 밤이라 둘 다 어두우면 고장이 아님 */
export const broken = (first: Darkness, plain: Darkness) =>
  (first.black - plain.black > 0.25 && plain.mean > first.mean * 1.5) || (first.white > 0.5 && first.white - plain.white > 0.25);
