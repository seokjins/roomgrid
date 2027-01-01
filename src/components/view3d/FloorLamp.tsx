import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { floorLampShade } from '../../lib/furnitureSize';
import type { PieceProps } from './CatalogModels';
import { spun } from './casing';
import { LAMP_COLOR } from './lampColor';
import { useLampGlow } from './lampGlow';
import { LampShade, drumShade } from './LampShade';
import { Part } from './legs';
import { metalMat, plasticMat } from './materials';
import { Ball, Cyl, Hoop, Rod, WIDE } from './pieces';

/** 장스탠드: 모서리를 깎은 묵직한 원판 받침 + 가는 브러시드 기둥 + 팽팽한 패브릭 갓. 밤이 되면(또는 [스탠드 켜기]) 갓과 전구가 2700K 로 빛남 */
export function FloorLamp({ w, h, tint }: PieceProps) {
  const metal = metalMat(tint ?? FURNITURE_CATALOG.floorLamp.color);
  const shade = floorLampShade(w, h);
  const glow = useLampGlow({ shade: 'linen', color: FURNITURE_CATALOG.floorLamp.accent, light: LAMP_COLOR, power: { shade: 4.4, bulb: 4.4 }, level: (d) => d.lamp }, []);
  const r = w * 0.425;
  const [upper, lower] = [shade.y + shade.height / 2, shade.y - shade.height / 2];
  const hold = upper - shade.height * 0.14;
  const reach = shade.top + (shade.bottom - shade.top) * 0.14 - 0.004;

  return (
    <>
      <Cyl r={r * 0.9} h={0.004} seg={20} position={[0, 0.002, 0]} material={plasticMat('#1b1e22', 0.8)} />
      <Part id={`floor-base|${r}`} make={() => spun([[r * 0.88, 0.0034, 0.7], [r * 0.97, 0.0036, 0.5], [r * 0.994, 0.0052, 0.1], [r, 0.0082], [r, 0.0138], [r * 0.984, 0.0172], [r * 0.95, 0.0186], [r * 0.3, 0.0214], [0.027, 0.0226, 0.25], [0.018, 0.0262, 0.2], [0.0128, 0.036], [0.0108, 0.056], [0.0102, 0.075]], WIDE)} material={metal} />
      <Cyl r={0.0101} r2={0.0078} h={hold - 0.07} seg={16} position={[0, (hold + 0.07) / 2, 0]} material={metal} />
      {/* 기둥의 이음 마디 */}
      <Part id="floor-node" make={() => spun([[0.0094, -0.0115, 0.2], [0.0118, -0.009], [0.0128, -0.004], [0.0112, -0.0008, 0.3], [0.0112, 0.0008, 0.3], [0.0128, 0.004], [0.0118, 0.009], [0.0094, 0.0115, 0.2]], 18)} position={[0, h * 0.42, 0]} material={metal} />
      <Part id="floor-socket" make={() => spun([[0.009, -0.088, 0.1], [0.0125, -0.078], [0.0185, -0.068], [0.0198, -0.06], [0.0198, -0.032, 0.2], [0.016, -0.027, 0.4], [0, -0.027, 0.5]], 18)} position={[0, shade.y, 0]} material={metal} />
      <Ball r={0.034} seg={18} position={[0, shade.y, 0]} material={glow.bulb} castShadow={false} />
      <LampShade line={drumShade(shade.top, shade.bottom, shade.height)} position={[0, shade.y, 0]} material={glow.shade} />
      {/* 갓을 잡는 가운데 고리와 살 셋 */}
      <Part id="floor-hub" make={() => spun([[0.0125, -0.003, 0.3], [0.014, -0.0015], [0.014, 0.0025], [0.0095, 0.0045], [0.0055, 0.0125], [0, 0.0135]], 16)} position={[0, hold, 0]} material={metal} />
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return <Rod key={i} from={[0, hold, 0]} to={[Math.cos(a) * reach, hold, Math.sin(a) * reach]} r={0.0017} seg={6} material={metal} />;
      })}
      {/* 갓 아래로 늘어진 당김 줄 */}
      <Hoop r={0.0032} tube={0.0009} seg={10} round={4} position={[0.0195, shade.y - 0.05, 0.006]} material={metal} />
      <Rod from={[0.0198, shade.y - 0.053, 0.006]} to={[0.0205, lower - 0.055, 0.0065]} r={0.001} seg={6} material={metal} />
      <Part id="floor-drop" make={() => spun([[0, -0.0145], [0.0042, -0.0125], [0.0052, -0.009], [0.0034, -0.0035], [0.0016, 0]], 12)} position={[0.0205, lower - 0.054, 0.0065]} material={metal} />
    </>
  );
}
