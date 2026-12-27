import type { FinishPreset } from '../data/interiorCatalog';
import { fineKey, finishSpec, keepFine, readyFine } from './finishes';
import type { DrawnFinish } from './finishWorker';
import { CPU_CANVAS, newCanvas } from './relief';
import { hasSpec, keepSpec, plasterTexture } from './textures';

/** 고화질 마감재 그림을 백그라운드 스레드에 맡기고 받아 오기. 쓸 수 없는 브라우저에서는 화면 쪽에서 그림 */

const PLASTER = 'plaster';
const pending = new Map<string, Promise<void>>();
let worker: Worker | null = null;
/** 스레드가 순서대로 처리하므로 답도 맡긴 순서대로 옴 */
let waiting: { done: (drawn: DrawnFinish) => void; fail: () => void }[] = [];

function close() {
  worker?.terminate();
  worker = null;
}

function ask(preset: FinishPreset | null): Promise<DrawnFinish> {
  return new Promise((done, fail) => {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return fail();
    if (!worker) {
      worker = new Worker(new URL('./finishWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<DrawnFinish>) => {
        waiting.shift()?.done(data);
        // 다 그렸으면 스레드가 쥔 메모리까지 돌려줌
        if (!waiting.length) close();
      };
      worker.onerror = (e) => {
        e.preventDefault();
        const left = waiting;
        waiting = [];
        close();
        left.forEach((w) => w.fail());
      };
    }
    waiting.push({ done, fail });
    worker.postMessage(preset);
  });
}

function toCanvas(picture: ImageBitmap): HTMLCanvasElement {
  const canvas = newCanvas(picture.width, picture.height);
  canvas.getContext('2d', CPU_CANVAS)?.drawImage(picture, 0, 0);
  picture.close();
  return canvas;
}

function load(key: string, preset: FinishPreset | null, keep: (s: DrawnFinish['spec'], canvas: HTMLCanvasElement, relief: { normal: HTMLCanvasElement; rough: HTMLCanvasElement }) => void, draw: () => void): Promise<void> {
  const hit = pending.get(key);
  if (hit) return hit;
  const job = ask(preset)
    .then(({ spec, pictures }) => {
      const [canvas, normal, rough] = pictures.map(toCanvas);
      keep(spec, canvas, { normal, rough });
    })
    .catch(draw)
    .finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

/** 이 마감재의 고화질 그림을 준비. 이미 있거나 고화질이 따로 없는 마감이면 바로 끝남 */
export function loadFine(preset: FinishPreset): Promise<void> {
  const key = fineKey(preset);
  if (!key || readyFine(preset)) return Promise.resolve();
  return load(
    key,
    preset,
    (spec, canvas, relief) => keepFine({ ...spec, canvas, relief: () => relief }),
    () => void finishSpec(preset, true).relief?.(),
  );
}

/** 실내뷰 천장 벽지를 미리 준비 */
export function loadPlaster(): Promise<void> {
  if (hasSpec(PLASTER)) return Promise.resolve();
  return load(
    PLASTER,
    null,
    (spec, canvas, relief) => {
      if (!hasSpec(PLASTER)) keepSpec({ ...spec, canvas, relief: () => relief });
    },
    () => void plasterTexture().relief?.(),
  );
}

/** 맡겨 둔 그림이 모두 끝날 때까지 (사진을 찍기 전에) */
export const finesReady = () => Promise.all(pending.values());
