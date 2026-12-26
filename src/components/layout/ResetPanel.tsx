import { resetRoom } from '../../lib/resetRoom';
import { useCloudStore } from '../../store/cloudStore';
import { Panel } from './Panel';
import { SheetRow } from './SheetRow';

/** 초기화 확인 창: 기본 배치와 빈 방 중에 고름 */
export function ResetPanel({ onClose }: { onClose: () => void }) {
  const run = (blank: boolean) => {
    const kept = resetRoom(blank);
    const { showToast } = useCloudStore.getState();
    if (kept) showToast('info', `${blank ? '방을 비웠어요' : '기본 배치로 바꿨어요'}. 되돌리기로 복구할 수 있어요`, 3500);
    else showToast('error', '저장 공간이 부족해 하던 방을 보관하지 못했어요. 필요하면 지금 되돌리기를 눌러 주세요', 6000);
    onClose();
  };
  return (
    <Panel title="방 초기화" onClose={onClose}>
      <p className="mb-2 break-keep text-sm text-slate-600">어떤 방으로 다시 시작할까요? 저장하지 않은 작업은 저장함의 자동 보관에 남겨 둬요.</p>
      <div className="-mx-2">
        <SheetRow
          title="기본 배치로"
          note="처음에 열렸던 방으로 돌아가요"
          onClick={() => run(false)}
          icon={
            <>
              <path d="M4 10a6 6 0 1 0 1.9-4.4" />
              <path d="M3.6 3.2v3.6h3.6" />
            </>
          }
        />
        <SheetRow title="빈 방으로" note="방 크기와 문·창문은 두고 가구와 액자만 모두 빼요" onClick={() => run(true)} icon={<rect x="3.5" y="3.5" width="13" height="13" rx="1.5" />} />
      </div>
      <button type="button" onClick={onClose} className="mt-2 min-h-11 w-full rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">
        취소
      </button>
    </Panel>
  );
}
