import type { FinishPreset } from '../data/interiorCatalog';
import { finishSpec, type FinishSpec } from './finishes';
import { plasterTexture } from './textures';

/** 백그라운드 스레드가 그려 보낸 한 벌. pictures = 색 · 노멀 · 거칠기 */
export interface DrawnFinish {
  spec: Omit<FinishSpec, 'canvas' | 'relief'>;
  pictures: ImageBitmap[];
}

/**
 * 1024px 마감재 그림을 화면과 다른 스레드에서 그린다. 한 벌에 0.5~1초가 걸려, 화면 쪽에서 그리면 그동안 멈춘다.
 * 그림을 그리는 코드는 finishes.ts 그대로라 결과가 같다. preset 이 null 이면 천장 벽지
 */
self.onmessage = ({ data }: MessageEvent<FinishPreset | null>) => {
  const { canvas, relief, ...spec } = data ? finishSpec(data, true) : (plasterTexture() as FinishSpec);
  const { normal, rough } = relief!();
  const pictures = [canvas, normal, rough].map((c) => (c as unknown as OffscreenCanvas).transferToImageBitmap());
  (self as unknown as Worker).postMessage({ spec, pictures } satisfies DrawnFinish, pictures);
};
