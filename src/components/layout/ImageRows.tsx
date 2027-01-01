import { useSheetStore } from '../../store/sheetStore';
import { SheetRow } from './SheetRow';

/** 이미지로 저장하는 두 가지: 4컷과 치수 도면. PC 의 [이미지 저장] 창과 휴대폰의 [공유 · 저장] 시트가 함께 씀 */
export function ImageRows({ onPick }: { onPick: () => void }) {
  const exportSheet = useSheetStore((s) => s.exportSheet);
  const exportDrawing = useSheetStore((s) => s.exportDrawing);
  const pick = (run: () => Promise<void>) => () => {
    onPick();
    void run();
  };
  return (
    <>
      <SheetRow
        title="SNS 4컷 저장"
        note="평면도와 3D 세 장면을 사진 한 장으로 저장해요"
        onClick={pick(exportSheet)}
        icon={
          <>
            <rect x="3" y="3" width="14" height="14" rx="2" />
            <path d="M10 3v14M3 10h14" />
          </>
        }
      />
      <SheetRow
        title="치수 도면 1장 저장 (이사용)"
        note="벽·가구·통로 치수와 가구 목록을 담아요"
        onClick={pick(exportDrawing)}
        icon={
          <>
            <path d="M3 3.4h14M3 1.8V5M17 1.8V5" />
            <path d="M3 8h14v9.2H3Z" />
            <path d="M5.6 10.4h4v3.2h-4ZM17 12.6h-3.4" />
          </>
        }
      />
    </>
  );
}
