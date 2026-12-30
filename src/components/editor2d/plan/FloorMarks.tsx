import type { VerandaFloorDef } from '../../../lib/verandaFloors';

/** 테라조 칩 · 잔디 잎의 자리 (한 칸을 1로 본 좌표). 칸 가장자리에 걸치지 않게 */
const CHIPS = [[0.14, 0.2, 0.05], [0.42, 0.12, 0.032], [0.74, 0.24, 0.056], [0.28, 0.46, 0.036], [0.58, 0.5, 0.05], [0.88, 0.58, 0.034], [0.16, 0.76, 0.05], [0.46, 0.84, 0.036], [0.76, 0.84, 0.05]];
const BLADES = [[0.12, 0.3, -0.06], [0.38, 0.22, 0.07], [0.66, 0.34, -0.05], [0.88, 0.24, 0.05], [0.2, 0.72, 0.06], [0.5, 0.64, -0.06], [0.76, 0.76, 0.06]];

/** 베란다 바닥재 무늬 한 칸 (0,0 부터 cell×cell). 도면과 견본이 같은 그림을 씀 */
export function FloorMarks({ floor: { mark, cell: c }, line, width }: { floor: VerandaFloorDef; line: string; width: number }) {
  const grid = <path d={`M ${c} 0 L 0 0 0 ${c}`} fill="none" stroke={line} strokeWidth={width} />;
  if (mark === 'chips') {
    return (
      <>
        {CHIPS.map(([x, y, r]) => (
          <circle key={`${x}${y}`} cx={x * c} cy={y * c} r={r * c} fill={line} fillOpacity={0.75} />
        ))}
        {grid}
      </>
    );
  }
  if (mark === 'blades') return <path d={BLADES.map(([x, y, lean]) => `M ${x * c} ${y * c} l ${lean * c} ${-0.17 * c} M ${x * c} ${y * c} l ${-lean * 0.8 * c} ${-0.13 * c}`).join(' ')} fill="none" stroke={line} strokeWidth={width} strokeLinecap="round" />;
  if (mark === 'slats') {
    // 30cm 데크타일 네 장: 결 방향이 번갈아 놓임
    const h = c / 2;
    const slats = [1, 2, 3].map((i) => (i * h) / 4);
    const across = slats.map((v) => `M 0 ${v} H ${h} M ${h} ${h + v} H ${c}`);
    const along = slats.map((v) => `M ${h + v} 0 V ${h} M ${v} ${h} V ${c}`);
    return (
      <>
        <path d={[...across, ...along].join(' ')} fill="none" stroke={line} strokeWidth={width * 0.8} />
        <path d={`M ${c} 0 L 0 0 0 ${c} M ${h} 0 V ${c} M 0 ${h} H ${c}`} fill="none" stroke={line} strokeWidth={width * 1.3} />
      </>
    );
  }
  return grid;
}
