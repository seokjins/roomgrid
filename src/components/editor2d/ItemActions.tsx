import { duplicateOrExplain } from '../../lib/itemActions';
import { useLayoutStore } from '../../store/layoutStore';

const ICON = { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

/** 잠근 것의 회전·삭제 버튼: 흐리게 보이되 누르면 잠금 안내가 뜨도록 눌리기는 함 */
export const heldLook = (locked: boolean | undefined) => (locked ? 'opacity-40' : '');

export function LockIcon({ locked, className = 'h-4 w-4' }: { locked: boolean; className?: string }) {
  return (
    <svg {...ICON} className={`shrink-0 ${className}`}>
      <rect x={3} y={7} width={10} height={7} rx={1.6} fill={locked ? 'currentColor' : 'none'} />
      <path d={locked ? 'M5.2 7V4.8a2.8 2.8 0 0 1 5.6 0V7' : 'M5.2 7V4.6a2.8 2.8 0 0 1 5.3-1.3'} />
    </svg>
  );
}

export function CopyIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...ICON} className={`shrink-0 ${className}`}>
      <rect x={5.5} y={5.5} width={8} height={8} rx={1.6} />
      <path d="M10.5 3.2a1.6 1.6 0 0 0-1.4-.7H4.1a1.6 1.6 0 0 0-1.6 1.6v5a1.6 1.6 0 0 0 .8 1.4" />
    </svg>
  );
}

export function TrashIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 5.5h13M8 5.5V3.5h4v2M5.5 5.5l.8 11h7.4l.8-11M8.5 8.5v5M11.5 8.5v5" />
    </svg>
  );
}

interface Props {
  id: string;
  className: string;
  icon?: string;
  /** 글자에 붙일 클래스 (좁은 화면에서 숨기기 등) */
  text?: string;
}

/** [잠금] ↔ [잠금 해제]. 잠겨 있으면 호박색. idle: 잠그지 않았을 때의 색 */
export function LockButton({ id, locked, className, idle, icon, text }: Props & { locked: boolean | undefined; idle: string }) {
  const toggleLock = useLayoutStore((s) => s.toggleLock);
  const label = locked ? '잠금 해제' : '잠금';
  return (
    <button
      type="button"
      onClick={() => toggleLock(id)}
      aria-label={label}
      aria-pressed={!!locked}
      title={locked ? '잠금 해제: 다시 옮기고 수정할 수 있어요' : '잠금: 실수로 옮기거나 지우지 않게'}
      className={`${className} ${locked ? 'border-amber-400 bg-amber-100 text-amber-900 hover:bg-amber-200' : idle}`}
    >
      <LockIcon locked={!!locked} className={icon} />
      <span className={`whitespace-nowrap ${text ?? ''}`}>{label}</span>
    </button>
  );
}

/** [복제] 고른 가구를 옆에 하나 더 */
export function CopyButton({ id, className, icon, text }: Props) {
  return (
    <button type="button" onClick={() => duplicateOrExplain(id)} aria-label="복제" title="복제 (Ctrl+D)" className={className}>
      <CopyIcon className={icon} />
      <span className={`whitespace-nowrap ${text ?? ''}`}>복제</span>
    </button>
  );
}
