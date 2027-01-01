import { useEffect, useRef, useState, type ComponentType, type ReactNode, type TouchEvent } from 'react';
import { useGuideStore } from '../store/guideStore';
import { Panel } from './layout/Panel';
import { BarLegend, SceneBar } from './guide/barScene';
import { TopBarCards } from './guide/topBars';
import { SCENE_CSS, ScenePlace, SceneRoom, SceneShare, SceneShop, SceneSun } from './guide/scenes';

/** 화면에 있는 버튼 이름 */
const B = ({ children }: { children: ReactNode }) => <b className="whitespace-nowrap rounded bg-indigo-50 px-0.5 font-semibold text-indigo-700">{children}</b>;

interface Step {
  tab: string;
  title: string;
  /** 없으면 글 자리에 싣는 카드가 그림을 대신함 */
  Art?: ComponentType;
  /** 좁은 화면에서도 두 줄에 들어가는 설명 */
  short: ReactNode;
  long: ReactNode;
  /** 글 대신 싣는 번호 설명이나 카드. 한 화면에 들어가도록 그림을 낮춤 */
  legend?: ReactNode;
}

const STEPS: Step[] = [
  { tab: '상단 바', title: '상단 바 버튼 한눈에 보기', Art: SceneBar, short: null, long: null, legend: <BarLegend /> },
  {
    tab: '방 꾸미기',
    title: '방 크기 & 벽·바닥 꾸미기',
    Art: SceneRoom,
    short: (
      <>
        <B>방 크기</B>로 치수를 맞추고, <B>인테리어</B> 탭에서 벽과 바닥을 1초 만에 바꿔보세요.
      </>
    ),
    long: (
      <>
        상단 <B>방 크기</B>로 내 방 치수를 맞추고, <B>인테리어</B> 탭의 추천 무드 프리셋으로 벽과 바닥을 1초 만에 바꿔보세요.
      </>
    ),
  },
  { tab: '2D·3D', title: '2D · 3D 화면의 상단 바', short: null, long: null, legend: <TopBarCards /> },
  {
    tab: '가구 배치',
    title: '2D · 3D 가구 배치 & 조작법',
    Art: ScenePlace,
    short: <>2D와 3D 어디서든 끌어서 놓고 돌려 보세요. 가구 겹침과 통로는 자동으로 확인해 드려요.</>,
    long: <>2D와 3D 어디서든 가구를 끌어 배치하고 회전할 수 있어요. 하단 진단 바가 가구 겹침과 통로 여유를 자동 체크합니다.</>,
  },
  {
    tab: '햇빛',
    title: '실내뷰 & 실시간 햇빛 채광',
    Art: SceneSun,
    short: (
      <>
        <B>실내뷰</B>로 들어가 창문 방위를 고르고 <B>▶</B>를 누르면 하루 햇빛이 흘러가요.
      </>
    ),
    long: (
      <>
        <B>실내뷰</B>로 방 안에 들어가 보세요. 창문 방위를 고르고 <B>▶</B> 재생을 누르면 하루 종일 햇빛 흐름을 미리 볼 수 있어요.
      </>
    ),
  },
  {
    tab: '가구 찾기',
    title: '원룸 쇼룸 & 딱 맞는 가구 찾기',
    Art: SceneShop,
    short: (
      <>
        막막할 땐 <B>템플릿</B>에서 원룸 4곳을 3D로 둘러보고, <B>이 배치 가구 찾기</B>로 크기가 맞는 가구를 확인하세요.
      </>
    ),
    long: (
      <>
        배치가 막막할 땐 <B>원룸 쇼룸</B>에서 3D로 둘러본 방을 불러와 고쳐 쓰고, 배치가 끝나면 <B>이 배치 가구 찾기</B>로 내 방 치수에 맞는 실물 가구를 바로 확인하세요.
      </>
    ),
  },
  {
    tab: '저장·공유',
    title: '내 방 저장 · 이미지 · 공유',
    Art: SceneShare,
    short: (
      <>
        자동 저장되고 <B>내 방 저장함</B>에 모아 둬요. <B>공유</B> 버튼에서 링크, QR, 4컷, 이사용 <B>치수 도면</B>으로 나눠 보세요.
      </>
    ),
    long: (
      <>
        작업 내용은 자동 저장되며 <B>내 방 저장함</B>에 여러 안을 보관할 수 있어요. 완성한 방은 링크·QR로 공유하고, <B>이미지 저장</B>에서 4컷이나 이사용 <B>치수 도면</B>으로 내려받아 보세요.
      </>
    ),
  },
];
const LAST = STEPS.length - 1;
/** 이만큼 옆으로 밀면 넘김 (px) */
const SWIPE = 45;

/** 그림으로 보는 7단계 사용법. 뒤의 방은 그대로 두고 위에 뜨는 창 */
export function UserGuideModal({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const { auto, snooze, finish } = useGuideStore();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const go = (n: number) => setStep(Math.max(0, Math.min(LAST, n)));

  // 포커스가 창의 어느 버튼에 있든 좌우 화살표로 넘김. 창(Panel)이 글쇠를 뒤로 보내지 않으므로 먼저 받음
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      setStep((s) => Math.max(0, Math.min(LAST, s + by)));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const onTouchStart = (e: TouchEvent) => {
    touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const from = touch.current;
    touch.current = null;
    if (!from || e.touches.length) return;
    const dx = e.changedTouches[0].clientX - from.x;
    const dy = e.changedTouches[0].clientY - from.y;
    if (Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5) go(step + (dx < 0 ? 1 : -1));
  };

  return (
    <Panel title="사용법" aside={`${step + 1} / ${STEPS.length}`} wide onClose={onClose}>
      <style>{SCENE_CSS}</style>
      <div role="group" aria-label="단계 바로 가기" className="flex gap-0.5 rounded-xl bg-slate-100 p-1 md:gap-1">
        {STEPS.map((s, i) => (
          <button
            key={s.tab}
            type="button"
            aria-current={i === step ? 'step' : undefined}
            onClick={() => go(i)}
            className={`min-h-9 min-w-0 flex-auto whitespace-nowrap px-0.5 rounded-lg text-[11.5px] font-semibold tracking-tight transition max-[359px]:px-0 max-[359px]:text-[10px] coarse:min-h-10 md:text-xs ${i === step ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-600 dark:text-white' : 'text-slate-600 hover:text-slate-900'}`}
          >
            {s.tab}
          </button>
        ))}
      </div>

      <div className="mt-3 touch-pan-y overflow-hidden rounded-2xl ring-1 ring-slate-200" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="flex transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `translateX(-${step * 100}%)` }}>
          {/* 휴대폰의 창은 아래에 붙어 있어 단계마다 높이가 달라도 버튼 자리는 그대로임. 긴 단계 때문에 다른 단계에 빈칸이 생기지 않게 보는 단계의 높이만 씀 */}
          {STEPS.map(({ title, Art, short, long, legend }, i) => (
            <section key={title} data-on={i === step ? '' : undefined} aria-hidden={i !== step} aria-label={`${i + 1}단계`} className={`w-full shrink-0 ${i === step ? '' : 'max-md:h-0'}`}>
              {Art && (
                <div className={`w-full border-b border-slate-200 bg-indigo-50 dark:bg-[#161b26] md:aspect-auto ${legend ? 'aspect-[360/134] md:h-[clamp(150px,27dvh,215px)]' : 'aspect-[360/250] md:h-[clamp(200px,40dvh,300px)]'}`}>
                  <Art />
                </div>
              )}
              <div className={`bg-white text-center md:px-8 ${legend ? 'px-3 pb-2 pt-3 md:pb-4 md:pt-4' : 'px-4 pb-8 pt-6 md:pb-10 md:pt-8'}`}>
                <h3 className="text-base font-bold text-slate-900 md:text-lg">
                  <span className="mr-1.5 inline-grid h-[22px] w-[22px] -translate-y-px place-items-center rounded-full bg-indigo-600 align-middle text-xs font-bold text-white">{i + 1}</span>
                  {title}
                </h3>
                {legend ?? (
                  <>
                    <p className="mt-2.5 min-h-[2lh] break-keep text-sm leading-relaxed text-slate-700 [text-wrap:balance] md:hidden">{short}</p>
                    <p className="mt-2.5 hidden min-h-[2lh] break-keep text-[15px] leading-relaxed text-slate-700 [text-wrap:balance] md:block">{long}</p>
                  </>
                )}
              </div>
            </section>
          ))}
        </div>
      </div>
      <p className="sr-only" role="status">
        {step + 1}단계, {STEPS[step].title}
      </p>

      {/* 내용이 길어 스크롤되는 작은 화면에서도 버튼은 늘 보이게 (창의 아래 여백까지 덮음). 가로로 눕힌 휴대폰은 너무 낮아 내용과 함께 스크롤 */}
      <div className="sticky bottom-[calc(-1*var(--foot))] mb-[calc(-1*var(--foot))] mt-1 bg-white pb-[var(--foot)] pt-2 [--foot:max(1rem,env(safe-area-inset-bottom))] [@media(max-height:480px)]:static">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <button type="button" onClick={() => go(step - 1)} disabled={step === 0} className="min-h-11 justify-self-start whitespace-nowrap rounded-xl border border-slate-300 bg-white px-5 max-[359px]:px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:invisible">
            이전
          </button>
          <div className="flex">
            {STEPS.map((s, i) => (
              <button key={s.tab} type="button" onClick={() => go(i)} aria-label={`${i + 1}단계로`} className="grid h-11 w-6 place-items-center max-[359px]:w-5">
                <span className={`h-2 rounded-full transition-all ${i === step ? 'w-5 bg-indigo-600' : 'w-2 bg-slate-300'}`} />
              </button>
            ))}
          </div>
          <button type="button" onClick={step === LAST ? finish : () => go(step + 1)} className="min-h-11 justify-self-end whitespace-nowrap rounded-xl bg-indigo-600 px-5 max-[359px]:px-3.5 text-sm font-semibold text-white transition hover:bg-indigo-700">
            {step === LAST ? '시작하기' : '다음'}
          </button>
        </div>
        {auto && (
          <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-1">
            <button type="button" onClick={snooze} className="min-h-11 rounded-lg px-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100">
              오늘 하루 다시 보지 않기
            </button>
            <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-100">
              닫기
            </button>
          </div>
        )}
      </div>
    </Panel>
  );
}
