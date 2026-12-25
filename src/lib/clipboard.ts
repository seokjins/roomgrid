/** 클립보드 복사 (Clipboard API가 막힌 환경은 textarea 방식으로 대체). 아직 만드는 중인 글자는 Promise 로 넘김 */
export async function copyText(text: string | Promise<string>): Promise<void> {
  try {
    if (typeof text !== 'string' && typeof ClipboardItem !== 'undefined') {
      const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
      blob.catch(() => {}); // 실패는 아래 await text 에서 다룸
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    } else {
      await navigator.clipboard.writeText(await text);
    }
  } catch {
    const ta = document.createElement('textarea');
    ta.value = await text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('클립보드 복사 실패');
  }
}
