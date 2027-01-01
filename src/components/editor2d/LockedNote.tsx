import { LockIcon } from './ItemActions';

/** 편집 패널 맨 위의 잠금 안내 */
export function LockedNote({ locked }: { locked: boolean | undefined }) {
  if (!locked) return null;
  return (
    <p className="mb-1.5 flex items-center gap-1.5 break-keep rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold leading-snug text-amber-800" data-locked-note>
      <LockIcon locked className="h-3 w-3" />
      잠겨 있어 위치와 크기를 바꿀 수 없어요
    </p>
  );
}
