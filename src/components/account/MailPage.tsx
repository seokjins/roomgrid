import type { ReactNode } from 'react';
import { APP_ICON } from '../../lib/appIcon';
import { BUTTON } from './formParts';

export const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;

/** 메일의 링크로 여는 화면(/reset-password, /confirm-email). 시작 화면과 같은 바탕과 카드 */
export function MailPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div data-scroll className="h-[100dvh] overflow-y-auto overscroll-contain bg-[radial-gradient(60%_45%_at_50%_42%,#121d33_0%,#0e1626_100%)]">
      <div className="flex min-h-full px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <main className="m-auto w-full max-w-[400px] rounded-3xl bg-white px-5 pb-6 pt-7 shadow-2xl sm:px-7">
          <div className="mb-5 flex flex-col items-center text-center">
            <img src={APP_ICON} width={64} height={64} alt="RoomGrid" draggable={false} className="h-16 w-16 rounded-2xl shadow-md ring-1 ring-black/5" />
            <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900">{title}</h1>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
