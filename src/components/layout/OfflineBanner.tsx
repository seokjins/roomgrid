import { useNetworkStatus } from '../../hooks/useNetworkStatus';

/** 인터넷이 끊긴 동안만 상단 바 아래에 보이는 얇은 한 줄. 다시 연결되면 저절로 사라짐 */
export function OfflineBanner() {
  if (useNetworkStatus()) return null;
  return (
    <p role="status" className="shrink-0 truncate bg-slate-800 px-2 text-center text-[11.5px] font-medium leading-6 text-white max-[359px]:text-[10.5px] max-[359px]:tracking-tight md:text-xs md:leading-7">
      오프라인 모드 · 편집과 기기 저장은 계속 사용할 수 있어요
    </p>
  );
}
