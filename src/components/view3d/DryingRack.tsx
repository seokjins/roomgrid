import type { BufferGeometry } from 'three';
import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import type { PieceProps } from './CatalogModels';
import { BentTube, Part } from './legs';
import { boucleMat, frameMat, plasticMat } from './materials';
import { Cyl, Rod } from './pieces';
import { Skin, ease, noise } from './skin';

/** 골조 파이프 · 날개 파이프 · 빨래를 너는 봉의 반지름 (m) */
const PIPE = 0.0095;
const WING = 0.0078;
const ROD = 0.0044;
/** 바닥에 끼운 고무 발의 반지름 · 봉에 걸친 수건의 두께 */
const SHOE = 0.0125;
const CLOTH = 0.0052;

/** 봉을 넘어 앞뒤로 늘어진 수건. 자락은 아래로 갈수록 물결치고, 밑단 위에 눌러 짠 줄이 있음. 원점 = 봉의 중심 */
function towelGeometry(w: number, front: number, back: number, seed: number): BufferGeometry {
  const r = ROD + 0.0006 + CLOTH / 2;
  const fall = (len: number, s: number) => [1, 0.985, 0.9, 0.885, 0.7, 0.48, 0.26, 0.1, 0].map((k) => ({ y: -len * k, z: s * r, a: s > 0 ? 0 : Math.PI, k }));
  const over = [1, 2, 3].map((i) => ({ y: Math.sin((i / 4) * Math.PI) * r, z: Math.cos((i / 4) * Math.PI) * r, a: (i / 4) * Math.PI, k: 0 }));
  const path = [...fall(front, 1), ...over, ...fall(back, -1).reverse()];
  const m = path.length;
  const cols = 14;
  return new Skin()
    .grid(
      cols,
      m * 2,
      (i, j) => {
        const u = (i / cols) * 2 - 1;
        // 겉을 다 돈 다음 안쪽 면으로 되돌아옴. 양옆과 밑단은 얇게 오므려 막음
        const inner = j >= m && j < m * 2;
        const p = path[inner ? m * 2 - 1 - j : j % m];
        const end = p === path[0] || p === path[m - 1];
        const thick = (CLOTH / 2) * (Math.abs(u) > 0.99 ? 0.15 : 1) * (end ? 0.35 : 1);
        const loose = ease(0.02, 0.3, -p.y);
        const wave = loose * (0.0085 * Math.sin(u * 5.2 + seed * 2.1) + 0.005 * noise(u * 2.4, p.y * 5, seed));
        const off = inner ? -thick : thick;
        const row = p.k > 0.88 && p.k < 0.95 ? 0.2 : 0;
        return [u * (w / 2) * (1 - 0.03 * loose), p.y + Math.sin(p.a) * off, p.z + Math.cos(p.a) * (off + 0.003 * loose) + wave, (u * w) / 2, p.y + (p.a > 2 ? 0.37 : 0), inner ? 0.7 : Math.max(row, 0.24 * ease(0, -0.008, Math.cos(p.a) * wave))];
      },
      true,
    )
    .build(0.3);
}

/** 접이식 빨래건조대: X 자로 접히는 둥근 파이프 다리, 양옆으로 펴지는 날개, 봉에 걸친 수건 석 장 */
export function DryingRack({ w, d, h, tint }: PieceProps) {
  const pipe = frameMat(tint ?? FURNITURE_CATALOG.dryingRack.color);
  const dark = plasticMat(FURNITURE_CATALOG.dryingRack.accent, 0.5);
  // 봉에 걸친 수건의 꼭대기가 h 에 닿는 높이
  const y = h - ROD - CLOTH - 0.0012;
  const pz = d / 2 - PIPE - 0.0005;
  // 가운데 몸체 + 양옆으로 펴지는 날개 (2D 심볼과 같은 비율)
  const cx = w / 2 - w * 0.24;
  const hx = w / 2 - WING - 0.0005;
  const rods = Math.max(5, Math.round((d * 100) / 8));
  const zs = Array.from({ length: rods }, (_, i) => -d / 2 + (d * (i + 0.5)) / rods);
  const mid = (y + SHOE) / 2;
  const cloths = [
    { row: 1, x: -cx * 0.45, w: Math.min(0.34, w * 0.32), drop: 0.46, color: '#e9e4da' },
    { row: Math.floor(rods / 2), x: cx * 0.42, w: Math.min(0.4, w * 0.36), drop: 0.38, color: '#8fa3b3' },
    { row: rods - 2, x: -cx * 0.2, w: Math.min(0.3, w * 0.28), drop: 0.3, color: '#d8a48f' },
  ].map((c) => ({ ...c, drop: Math.min(c.drop, h - 0.3) }));

  return (
    <>
      {[-1, 1].map((s) => {
        // 두 다리 틀은 폭이 조금 달라 서로 스치며 접힘
        const z = pz - (s > 0 ? 0 : PIPE * 2 + 0.002);
        return (
          <group key={s}>
            <BentTube path={[[-s * cx, y, -z], [s * cx, SHOE, -z], [s * cx, SHOE, z], [-s * cx, y, z]]} bend={0.03} r={PIPE} seg={5} material={pipe} />
            <BentTube path={[[s * cx, y, -pz], [s * hx, y, -pz], [s * hx, y, pz], [s * cx, y, pz]]} bend={0.026} r={WING} seg={5} material={pipe} />
            <Rod from={[s * cx, y, -pz]} to={[s * cx, y, pz]} r={WING} material={pipe} />
            {[-1, 1].map((e) => (
              <group key={e}>
                {/* 고무 발 · 날개의 경첩 · 날개를 받치는 지지대 · 다리의 축 */}
                <Cyl r={SHOE} h={0.034} seg={14} position={[s * cx, SHOE, e * (z - 0.055)]} rotation={[Math.PI / 2, 0, 0]} material={dark} />
                <Cyl r={0.0122} h={0.026} seg={14} position={[s * cx, y - 0.001, e * (pz - 0.006)]} rotation={[Math.PI / 2, 0, 0]} material={dark} />
                <Rod from={[s * cx * 0.7, mid + (y - mid) * 0.7, e * pz * 0.96]} to={[s * (cx + (hx - cx) * 0.62), y - 0.004, e * pz * 0.96]} r={0.0038} seg={8} material={pipe} />
                {s > 0 && <Cyl r={0.0115} h={0.03} seg={14} position={[0, mid, e * (pz - 0.0105)]} rotation={[Math.PI / 2, 0, 0]} material={dark} />}
              </group>
            ))}
          </group>
        );
      })}
      {zs.map((z) => (
        <Rod key={z} from={[-hx, y, z]} to={[hx, y, z]} r={ROD} seg={8} material={pipe} />
      ))}
      {cloths.map((c, i) => (
        <group key={i} position={[c.x, y, zs[c.row]]}>
          <Part id={`towel|${c.w}|${c.drop}|${i}`} make={() => towelGeometry(c.w, c.drop, c.drop * 0.78, i + 1)} material={boucleMat(c.color)} />
        </group>
      ))}
    </>
  );
}
