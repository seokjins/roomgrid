/** 지금 뒤 화면을 막고 있는 창의 수 */
let holders = 0;

/**
 * 창이 떠 있는 동안 앱 화면(#root)을 누르거나 포커스할 수 없게 막음. 돌려받은 함수를 부르면 풂.
 * 겹쳐 열린 창들이 어떤 순서로 닫히든 마지막 하나가 닫힐 때 반드시 풀리도록 수로 셈.
 * (저마다 열기 전의 값을 기억했다 되돌리면, 한꺼번에 닫힐 때 위 창이 "막힌 상태"를 마지막에 되돌려 놓아 화면이 잠긴 채 남음)
 */
export function blockRoot(): () => void {
  const root = document.getElementById('root')!;
  holders++;
  root.inert = true;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (--holders === 0) root.inert = false;
  };
}
