import { RoomTracer } from './engine';
import type { Snapshot } from './snapshot';

/** 실사 렌더 한 번: 장면 옮기기 → 셰이더 준비 → 빛 맞추기 → 표본 누적 → 결과를 그림으로 떠 두고 GPU 메모리 해제 */

export type PresetId = 'quick' | 'standard' | 'best';

export interface RenderPreset {
  id: PresetId;
  label: string;
  spp: number;
  note: string;
  /** 이 시간 안에 끝나도록 기기 속도에 맞춰 그림 크기를 정함 (초) */
  budget: number;
  /** 그림의 긴 변 상한 (px): PC · 휴대폰/태블릿 */
  side: { desktop: number; touch: number };
}

export const RENDER_PRESETS: RenderPreset[] = [
  { id: 'quick', label: '빠른 미리보기', spp: 64, note: '축소 해상도', budget: 40, side: { desktop: 1280, touch: 960 } },
  { id: 'standard', label: '표준 화질', spp: 128, note: '기본', budget: 150, side: { desktop: 1920, touch: 1280 } },
  { id: 'best', label: '최고 화질', spp: 256, note: '고해상도', budget: 480, side: { desktop: 2560, touch: 1600 } },
];

/** 아무리 느린 기기라도 이보다 작게 그리지는 않음 (긴 변, px) */
const MIN_SIDE = 640;

export type Stage = 'load' | 'compile' | 'tune' | 'trace';

export interface Progress {
  stage: Stage;
  samples: number;
  /** 시작한 뒤 지난 시간, 남은 시간 어림 (ms) */
  elapsed: number;
  left: number | null;
  size: { width: number; height: number } | null;
}

export interface RenderResult {
  /** 노이즈를 지운 그림과 지우지 않은 그림 */
  clean: HTMLCanvasElement;
  raw: HTMLCanvasElement;
  samples: number;
  elapsed: number;
}

interface Input {
  preset: RenderPreset;
  shot: Snapshot;
  /** 같은 시점의 실시간 화면 (밝기를 맞추는 기준) */
  before: HTMLCanvasElement;
  touch: boolean;
}

/** 화면을 고쳐 그리는 간격 (ms). 노이즈 완화까지 다시 하므로 표본이 쌓일수록 뜸하게 */
const refreshEvery = (samples: number) => (samples < 16 ? 450 : 1500);

const paint = () => new Promise<void>((done) => (document.hidden ? done() : requestAnimationFrame(() => window.setTimeout(done, 0))));

export class RenderJob {
  private tracer: RoomTracer | null = null;
  private stopping = false;
  private closed = false;
  private startedAt = performance.now();
  private stage: Stage = 'load';
  private shownAt = 0;
  /** 화면과 저장에 노이즈 완화를 쓸지 */
  clean = true;

  constructor(
    private input: Input,
    private on: { progress: (p: Progress) => void; canvas: (canvas: HTMLCanvasElement) => void },
  ) {}

  private report(stage = this.stage) {
    this.stage = stage;
    const t = this.tracer;
    const tracing = stage === 'trace' && t !== null;
    const { width, height } = tracing ? t.size : { width: 0, height: 0 };
    const samples = tracing ? t.samples : 0;
    this.on.progress({
      stage,
      samples,
      elapsed: performance.now() - this.startedAt,
      left: tracing && t.speed > 0 ? ((this.input.preset.spp - samples) * width * height * 1000) / t.speed : null,
      size: tracing ? { width, height } : null,
    });
  }

  /** 끝까지(또는 멈출 때까지) 그림. 취소하면 null */
  async run(): Promise<RenderResult | null> {
    const { preset, shot, before, touch } = this.input;
    const { aspect, fov } = shot.camera;
    try {
      this.report('load');
      await paint();
      if (this.closed) return null;
      const tracer = (this.tracer = new RoomTracer());
      tracer.load(shot);
      this.report('compile');
      await paint();
      await tracer.compile();
      this.report('tune');
      await tracer.tune(before, aspect, fov);
      const long = Math.sqrt(((tracer.speed * preset.budget) / preset.spp) * Math.max(aspect, 1 / aspect));
      const side = Math.round(Math.min(preset.side[touch ? 'touch' : 'desktop'], Math.max(MIN_SIDE, long)));
      const [width, height] = aspect >= 1 ? [side, Math.round(side / aspect)] : [Math.round(side * aspect), side];
      tracer.resize(width, height, fov);
      await tracer.trackGuides();
      this.report('trace');
      await tracer.accumulate(preset.spp, () => {
        const now = performance.now();
        if (tracer.samples > 0 && now - this.shownAt > refreshEvery(tracer.samples)) {
          tracer.present(this.clean);
          if (!this.shownAt) this.on.canvas(tracer.canvas);
          this.shownAt = performance.now();
        }
        this.report();
        return !this.stopping;
      });
      return { raw: this.picture(false), clean: this.picture(true), samples: tracer.samples, elapsed: performance.now() - this.startedAt };
    } catch (error) {
      if (this.closed) return null;
      throw error;
    } finally {
      this.tracer?.dispose();
      this.tracer = null;
    }
  }

  /** 지금까지의 그림을 따로 떠 옴 */
  private picture(clean: boolean) {
    const tracer = this.tracer!;
    tracer.present(clean);
    const copy = document.createElement('canvas');
    copy.width = tracer.canvas.width;
    copy.height = tracer.canvas.height;
    copy.getContext('2d')?.drawImage(tracer.canvas, 0, 0);
    return copy;
  }

  /** 계산을 멈추지 않고 지금 상태의 그림을 가져옴. 아직 그릴 것이 없으면 null */
  peek() {
    return this.tracer && this.stage === 'trace' && this.tracer.samples > 0 ? this.picture(this.clean) : null;
  }

  /** 노이즈 완화를 켜고 끈 모습을 바로 보여 줌 */
  refresh() {
    if (this.shownAt) this.tracer?.present(this.clean);
  }

  /** 여기까지의 표본으로 마무리 */
  stop() {
    this.stopping = true;
  }

  /** 결과를 버리고 바로 정리 */
  cancel() {
    this.closed = true;
    this.stopping = true;
    this.tracer?.dispose();
  }
}
