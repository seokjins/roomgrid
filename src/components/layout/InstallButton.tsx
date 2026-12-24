import { useState } from 'react';
import { promptInstall, useInstallState } from '../../lib/pwaInstall';
import { useCloudStore } from '../../store/cloudStore';
import { InstallGuideModal } from './InstallGuideModal';

function InstallIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <path d="M8 2v7.5M5 6.8 8 9.8l3-3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.5 10.5v1.5A1.5 1.5 0 0 0 4 13.5h8a1.5 1.5 0 0 0 1.5-1.5v-1.5" strokeLinecap="round" />
    </svg>
  );
}

/** 상단 [앱 설치] 버튼. 홈 화면 앱(standalone)으로 실행 중이면 숨김 */
export function InstallButton() {
  const { standalone } = useInstallState();
  const [guideOpen, setGuideOpen] = useState(false);

  if (standalone) return null;

  const handleClick = async () => {
    const result = await promptInstall();
    if (result === 'unavailable') {
      setGuideOpen(true);
    } else if (result === 'accepted') {
      useCloudStore.getState().showToast('success', '홈 화면에 RoomGrid를 설치했어요');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="앱 설치"
        title="홈 화면에 RoomGrid 앱 설치"
        className="touch-target inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-100 sm:px-3"
      >
        <InstallIcon />
        <span className="hidden min-[1800px]:inline">앱 설치</span>
      </button>
      {guideOpen && <InstallGuideModal onClose={() => setGuideOpen(false)} />}
    </>
  );
}
