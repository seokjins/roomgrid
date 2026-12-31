/** 글자를 입력하는 중인 키 입력인지: 이때는 삭제·회전·이동·되돌리기 단축키를 쓰지 않음 */
export function isTyping(e: KeyboardEvent): boolean {
  if (e.isComposing) return true;
  const target = e.target as HTMLElement | null;
  return !!target?.closest?.('input, textarea, select, [contenteditable]');
}
