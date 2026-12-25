/** 2D offset/width → 벽 로컬 u 구간 (cm). flip 인 벽은 로컬 축이 도면과 반대 */
export function wallSpan(offset: number, width: number, length: number, flip: boolean): [number, number] {
  return flip ? [length - offset - width, length - offset] : [offset, offset + width];
}
