import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import { spun } from './casing';
import type { PieceProps } from './CatalogModels';
import { Part } from './legs';
import { fabricMat, glossMat, ledMat, plasticMat, satinMat } from './materials';
import { Cyl, Dot, Rod, Slab, WIDE } from './pieces';
import { Skin } from './skin';

/** 화면의 기울기 (rad) · 화면의 세로 비율 · 기둥이 가운데에서 뒤로 물러난 거리 (m) */
const TILT = 0.12;
const RATIO = 0.585;
const POLE = -0.05;

/** 이동식 TV: 바퀴를 숨긴 얇은 원판 받침 + 가는 기둥 + 테가 거의 없는 화면(뒤는 패브릭 덮개). 화면은 꺼진 검은 유리 */
export function MobileTv({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.mobileTv.color;
  const shell = satinMat(color);
  const dark = plasticMat('#22262b', 0.7);
  const r = Math.min(w, d) / 2 - 0.01;
  const sh = w * RATIO;
  const y = h - (sh / 2) * Math.cos(TILT) - 0.0008;
  const [gw, gh, edge] = [w - 0.005, sh - 0.005, 0.0075];

  return (
    <>
      {/* 받침 밑에 숨은 바퀴 다섯과 바닥판 */}
      {Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
        return <Cyl key={i} r={0.0115} h={0.016} seg={14} position={[Math.cos(a) * r * 0.76, 0.0115, Math.sin(a) * r * 0.76]} rotation={[0, a * -1, Math.PI / 2]} material={dark} />;
      })}
      <Part id={`tv-under|${r}`} make={() => spun([[0, 0.013, 0.8], [r * 0.9, 0.013, 0.8], [r * 0.95, 0.017, 0.7], [r * 0.95, 0.022, 0.9]], 20)} material={dark} />
      <Part id={`tv-base|${r}`} make={() => spun([[r * 0.93, 0.018, 0.6], [r * 0.985, 0.0185, 0.3], [r, 0.022], [r, 0.0262], [r * 0.987, 0.0296], [r * 0.9, 0.0315], [r * 0.4, 0.0335], [0, 0.034]], WIDE)} material={shell} />
      <Part id="tv-collar" make={() => spun([[0.036, 0, 0.45], [0.035, 0.002, 0.2], [0.024, 0.006], [0.0175, 0.014], [0.0152, 0.028], [0.0152, 0.05], [0.0132, 0.052, 0.3]], 20)} position={[0, 0.0325, POLE]} material={shell} />
      <Rod from={[0, 0.06, POLE]} to={[0, y, POLE]} r={0.0132} seg={18} material={shell} />
      {/* 기울기 관절: 기둥 끝의 가로 원통 + 화면을 잡는 판 */}
      <Cyl r={0.0185} h={0.058} seg={18} position={[0, y, POLE]} rotation={[0, 0, Math.PI / 2]} material={shell} />
      {[-1, 1].map((s) => (
        <Cyl key={s} r={0.0125} h={0.0035} seg={18} position={[s * 0.0305, y, POLE]} rotation={[0, 0, Math.PI / 2]} material={dark} />
      ))}
      <group position={[0, y, 0]} rotation={[-TILT, 0, 0]}>
        <Slab upright size={[0.1, 0.1, 0.02]} corner={0.014} position={[0, 0, -0.034]} material={shell} />
        {/* 뒤를 감싼 패브릭 덮개 */}
        <Slab upright size={[w * 0.84, sh * 0.76, 0.02]} corner={0.035} position={[0, 0, -0.0155]} material={fabricMat(toneColor(color, -0.16))} />
        <Slab upright size={[w, sh, 0.0125]} corner={0.012} position={[0, 0, -0.0005]} material={shell} />
        {/* 꺼진 화면: 둘레의 검은 인쇄 띠가 화면보다 조금 더 짙음 */}
        <Part
          id={`tv-glass|${w}`}
          make={() => {
            const line = (k: number) => [-k / 2, -k / 2 + 0.006, -k / 2 + edge, -k / 2 + edge, k / 2 - edge, k / 2 - edge, k / 2 - 0.006, k / 2];
            const [xs, ys] = [line(gw), line(gh)];
            const rim = (i: number, n: number) => i < 3 || i > n - 4;
            return new Skin().grid(xs.length - 1, ys.length - 1, (i, j) => [xs[i], ys[j], 0, xs[i], ys[j], rim(i, xs.length) || rim(j, ys.length) ? 0.72 : 0], true).build();
          }}
          position={[0, 0, 0.0062]}
          material={glossMat('#10161d')}
        />
        <Dot r={0.0015} seg={10} position={[0, -gh / 2 + 0.0038, 0.0064]} material={ledMat('#ff6a52')} />
      </group>
    </>
  );
}
