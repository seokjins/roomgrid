import { useEffect, useState } from 'react';
import { APP_ICON } from '../../lib/appIcon';
import { useBootStore } from '../../store/bootStore';

/** 걷히는 시간 (ms). 아래 duration-300 과 같게 */
const FADE_MS = 300;

/** 3D 칸의 준비 화면. 3D 엔진을 받고 텍스처와 셰이더가 준비될 때까지 덮고 있다가 부드럽게 걷힘 */
export function SceneSkeleton() {
  const waiting = useBootStore((s) => s.scene === 'waiting');
  const [shown, setShown] = useState(waiting);
  if (waiting && !shown) setShown(true);
  useEffect(() => {
    if (waiting) return;
    const timer = window.setTimeout(() => setShown(false), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  if (!shown) return null;
  return (
    <div
      role="status"
      data-scene-skeleton
      className={`pointer-events-none absolute inset-0 grid place-items-center bg-gradient-to-b from-slate-50 to-slate-200 dark:from-[#1c2434] dark:to-[#141923] transition-opacity duration-300 ${waiting ? '' : 'opacity-0'}`}
    >
      <div className="flex flex-col items-center gap-3.5">
        <img src={APP_ICON} width={72} height={72} alt="" draggable={false} className="h-[72px] w-[72px] animate-breathe motion-reduce:animate-none rounded-2xl shadow-lg ring-1 ring-black/5" />
        <p className="text-sm font-medium text-slate-600">3D 공간 준비 중...</p>
      </div>
    </div>
  );
}
