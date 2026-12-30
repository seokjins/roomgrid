import { useState } from 'react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useLayoutStore } from '../../store/layoutStore';
import { lazyPanel } from '../layout/lazyPanel';

const ReportPanel = lazyPanel(() => import('./ReportPanel').then((m) => m.ReportPanel));

/** [신고하기]를 여는 함수와 신고 창. 공유받은 방을 보고 있으면 그 방을, 아니면 링크를 적어 신고함 */
export function useReport() {
  // 여는 순간의 방. undefined 면 닫힘
  const [roomId, setRoomId] = useState<string | null | undefined>();
  return {
    openReport: () => {
      const { visiting, cloudId } = useLayoutStore.getState();
      setRoomId(visiting ? cloudId : null);
    },
    reportPanel: roomId !== undefined && <ReportPanel roomId={roomId} onClose={() => setRoomId(undefined)} />,
  };
}

/** 깃발 (20×20 칸) */
export const FLAG = <path d="M5 17.5V3M5 3.8c3.6-1.9 6 1.7 10 0v7.4c-4 1.7-6.4-1.9-10 0" />;

export function FlagIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {FLAG}
    </svg>
  );
}

/** 공유 링크로 연 방: 상단 바 아래 얇은 한 줄. 내 방 저장함에 저장하면 내 방이 되므로 사라짐 */
export function SharedRoomBar() {
  const visiting = useLayoutStore((s) => s.visiting && s.roomId === null);
  const { openReport, reportPanel } = useReport();
  if (!isSupabaseConfigured || (!visiting && !reportPanel)) return null;
  return (
    <div className="px-safe flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 text-xs text-slate-600 [--safe-pad:0.75rem] md:[--safe-pad:1.25rem] dark:border-white/10">
      <span className="truncate">공유받은 방을 보고 있어요</span>
      <button type="button" onClick={openReport} aria-haspopup="dialog" className="-mr-2 flex min-h-9 shrink-0 items-center gap-1 rounded-md px-2 font-semibold text-slate-700 transition hover:bg-slate-100 coarse:min-h-10">
        <FlagIcon className="h-3.5 w-3.5" />
        신고하기
      </button>
      {reportPanel}
    </div>
  );
}
