import type { ReactNode } from 'react';

/** 화면의 상단 바를 줄여 그린 띠 */
const Bar = ({ children }: { children: ReactNode }) => (
  <div aria-hidden="true" className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800">
    {children}
  </div>
);
const Dot = () => <span className="text-slate-300">·</span>;
const Name = ({ children }: { children: ReactNode }) => <b className="font-bold text-slate-900">{children}</b>;

function Arrow({ flip = false }: { flip?: boolean }) {
  return (
    <span className="grid h-6 w-6 place-items-center rounded-md border border-slate-200 text-slate-600">
      <svg viewBox="0 0 16 16" className={`h-3 w-3 ${flip ? '-scale-x-100' : ''}`} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <path d="M5.5 3.5 2.5 6.5l3 3M3 6.5h6.5a4 4 0 0 1 0 8H7" />
      </svg>
    </span>
  );
}

function BarCard({ title, bar, children }: { title: string; bar: ReactNode; children: ReactNode }) {
  return (
    <li className="rounded-xl bg-slate-50 p-2 md:p-2.5">
      <h4 className="mb-1.5 text-[12.5px] font-bold leading-[18px] text-slate-900 md:text-[13.5px]">{title}</h4>
      <Bar>{bar}</Bar>
      <ul className="mt-1.5 flex flex-col gap-0.5 break-keep text-[11.5px] leading-[16px] text-slate-600 md:text-xs md:leading-[17px]">{children}</ul>
    </li>
  );
}

/** 3D 화면과 2D 평면 에디터의 상단 바 설명 */
export function TopBarCards() {
  return (
    <ul className="mt-3 grid gap-2 text-left md:grid-cols-2">
      <BarCard
        title="3D 상단 바: 시간 · 창문 방위 · 채광"
        bar={
          <>
            <span>☀️ 15:30 오후</span>
            <Dot />
            <span>남향</span>
            <Dot />
            <span className="text-amber-700">직사광</span>
            <span className="ml-auto border-l border-slate-200 pl-2 text-[10px]">▶</span>
          </>
        }
      >
        <li>
          지금 시간, 방위, 채광을 한눈에 봐요. <Name>▶</Name>를 누르면 하루 햇빛이 흐르고, 다시 누르면 멈춰요.
        </li>
        <li>
          <span className="md:hidden">바를 눌러 펼치면 </span>
          <Name>남향 · 동향 · 서향 · 북향</Name>을 고르고, <Name><span className="whitespace-nowrap">06시~24시</span> 슬라이더</Name>로 아침 햇살부터 밤 조명까지 바로 볼 수 있어요.
        </li>
      </BarCard>
      <BarCard
        title="2D 평면 에디터 상단 바"
        bar={
          <>
            <span className="text-indigo-700">+ 가구 / 인테리어</span>
            <span className="ml-auto flex gap-1">
              <Arrow />
              <Arrow flip />
            </span>
          </>
        }
      >
        <li>
          <Name>+ 가구 / 인테리어</Name>: 침대, 책상 같은 가구와 벽·바닥을 골라요.<span className="hidden md:inline"> 넓은 화면에서는 왼쪽에 펼쳐져 있어요.</span>
        </li>
        <li>
          <Name>↩ 실행 취소 · ↪ 다시 실행</Name>: 잘못 옮기거나 지웠을 때 되돌리고, 다시 적용해요.
        </li>
      </BarCard>
    </ul>
  );
}
