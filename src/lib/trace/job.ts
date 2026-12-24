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
  /** 그림의 긴 변 (px): 아무리 느린 기기라도 이보다 작게는 그리지 않는 크기(대신 시간이 더 걸림) · 상한 */
  side: { desktop: [number, number]; touch: [number, number] };
}

export const RENDER_PRESETS: RenderPreset[] = [
  { id: 'quick', label: '빠른 미리보기', spp: 64, note: '축소 해상도', budget: 40, side: { desktop: [800, 1280], touch: [640, 960] } },
  { id: 'standard', label: '표준 화질', spp: 128, note: '기본', budget: 150, side: { desktop: [1280, 1920], touch: [960, 1280] } },
  { id: 'best', label: '최고 화질', spp: 256, note: '고해상도', budget: 480, side: { desktop: [1600, 2560], touch: [1200, 1600] } },
];

/** 정한 크기로 이만큼 그려 보고, 어림한 속도와 이 비율 넘게 다르면 크기를 한 번 더 고침 */
const PROBE = { samples: 3, off: 0.1 };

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
    // 준비가 길어지는 기기에서도 경과 시간이 계속 흐르게
    const clock = window.setInterval(() => this.report(), 500);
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
      // 작은 그림으로 잰 속도는 그 순간 PC 가 바빴다면 실제와 크게 다르므로, 정한 크기로 몇 장 그려 보고 다시 잼
      const [least, most] = preset.side[touch ? 'touch' : 'desktop'];
      const fit = () => Math.round(Math.min(most, Math.max(least, Math.sqrt(((tracer.speed * preset.budget) / preset.spp) * Math.max(aspect, 1 / aspect)))));
      const resize = (side: number) => tracer.resize(aspect >= 1 ? side : Math.round(side * aspect), aspect >= 1 ? Math.round(side / aspect) : side, fov);
      const first = fit();
      resize(first);
      await tracer.measure(PROBE.samples);
      if (Math.abs(fit() / first - 1) > PROBE.off) resize(fit());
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
      window.clearInterval(clock);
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
