import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import { toneColor } from '../../lib/colors';
import type { Furniture, FurnitureType, PlantStyle } from '../../types/layout';
import { StandAC, WallAC } from './AirconModels';
import { Fridge, Washer } from './ApplianceModels';
import { Beanbag } from './BeanbagModel';
import { LowMattress } from './BedModels';
import { ClothesRack } from './ClothesRack';
import { DeskLamp } from './DeskLamp';
import { DryingRack } from './DryingRack';
import { FloorLamp } from './FloorLamp';
import { Apron, TaperLegs } from './joinery';
import { ceramicMat, paintMat, plasticMat, steelMat, woodMat } from './materials';
import { Mirror } from './MirrorModels';
import { MobileTv } from './MobileTv';
import { FlutedPartition, SlatPartition } from './Partitions';
import { RBox } from './parts';
import { Mug, Slab, Turned, WIDE } from './pieces';
import { PottedPlant } from './PottedPlant';
import { DiningChair, RoundStool, SquareStool } from './SeatModels';
import { MicrowaveRack, TvStand } from './ShelfModels';
import { Sink } from './SinkModel';
import { Armchair, Sofa, SofaBed } from './SofaModels';
import { Drawers, ShoeRack } from './StorageModels';
import { CornerDesk, DiningTable } from './TableModels';
import { Trolley } from './Trolley';
import { Vanity } from './VanityModel';

/**
 * 확장 카탈로그 상세 모델 (좌표 기준은 FurnitureModels 와 같음: 중심 바닥 원점, 앞 = +z).
 * 전체를 늘이는 scale 대신 다리·판 두께·쿠션 두께를 실제 치수로 두고 폭·깊이·높이에 맞춰 다시 배치한다.
 */

export interface PieceProps extends Pick<Furniture, 'isOn' | 'lightTone'> {
  w: number;
  d: number;
  h: number;
  tint?: string;
  plantStyle?: PlantStyle;
}

/* ---------- 거실·식사 ---------- */

function CafeTable({ w, h, tint }: PieceProps) {
  const r = w / 2;
  const post = steelMat(FURNITURE_CATALOG.cafeTable.accent);
  return (
    <>
      {/* 가장자리 아래를 안으로 깎아 얇아 보이는 상판 */}
      <Turned
        seg={WIDE}
        profile={[[0, h - 0.03], [r - 0.03, h - 0.03], [r - 0.012, h - 0.022], [r - 0.002, h - 0.013], [r, h - 0.009], [r - 0.0015, h - 0.004], [r - 0.006, h - 0.0008], [r - 0.012, h], [0, h]]}
        material={woodMat(tint ?? FURNITURE_CATALOG.cafeTable.color)}
      />
      <Turned profile={[[0, h - 0.05], [0.05, h - 0.05], [Math.min(0.16, r * 0.45), h - 0.031], [0, h - 0.031]]} material={post} />
      {/* 가운데 기둥이 아래로 넓게 퍼지는 원형 받침 */}
      <Turned profile={[[0, 0], [r * 0.54, 0], [r * 0.54, 0.004], [0, 0.004]]} material={plasticMat('#22262b', 0.8)} />
      <Turned
        seg={WIDE}
        profile={[[0, 0.003], [r * 0.555, 0.003], [r * 0.565, 0.008], [r * 0.555, 0.014], [r * 0.3, 0.024], [r * 0.12, 0.052], [0.032, 0.13], [0.026, 0.22], [0.026, h - 0.04], [0, h - 0.04]]}
        material={post}
      />
      <Mug position={[r * 0.34, h, r * 0.12]} />
      <Turned profile={[[0, 0], [0.05, 0], [0.088, 0.012], [0.086, 0.015], [0.048, 0.005], [0, 0.005]]} position={[-r * 0.3, h, -r * 0.1]} material={ceramicMat('#f2efe8')} />
    </>
  );
}

function FloorTable({ w, d, h, tint }: PieceProps) {
  const color = tint ?? FURNITURE_CATALOG.floorTable.color;
  const leg = tint ? toneColor(tint, -0.2) : FURNITURE_CATALOG.floorTable.accent;
  const [x, z] = [w / 2 - 0.09, d / 2 - 0.09];
  return (
    <>
      <Slab size={[w, d, 0.026]} corner={0.08} position={[0, h - 0.013, 0]} material={woodMat(color)} />
      <Apron x={x} z={z} y={h - 0.025} h={Math.min(0.04, h * 0.14)} material={woodMat(leg)} />
      <TaperLegs x={x} z={z} h={h - 0.026} r={0.021} splay={0.014} color={leg} />
      <RBox args={[0.15, 0.014, 0.21]} radius={0.003} position={[-w * 0.2, h + 0.007, 0.01]} rotation={[0, 0.22, 0]} material={paintMat('#c2573a', 0.65)} />
      <Turned profile={[[0, 0], [0.035, 0], [0.04, 0.004], [0.075, 0.045], [0.08, 0.06], [0.075, 0.06], [0.04, 0.014], [0, 0.01]]} position={[w * 0.2, h, -0.02]} material={ceramicMat('#7a8b6f')} />
    </>
  );
}

const PlantModel = ({ w, h, tint, plantStyle }: PieceProps) => <PottedPlant w={w} h={h} pot={tint ?? FURNITURE_CATALOG.plant.color} plantStyle={plantStyle ?? 'medium'} />;

/** 러그(Rug3D)와 내부 벽(InnerWall3D), 화장실(Bathroom3D)은 따로 그림 */
const NoModel = () => null;

export const CATALOG_MODELS: Record<Exclude<FurnitureType, 'bed' | 'desk' | 'chair' | 'wardrobe' | 'nightstand' | 'bookshelf'>, (p: PieceProps) => JSX.Element | null> = {
  mattress: LowMattress,
  deskLamp: DeskLamp,
  sofabed: SofaBed,
  cornerDesk: CornerDesk,
  trolley: Trolley,
  hanger: ClothesRack,
  drawers: Drawers,
  sofa: Sofa,
  armchair: Armchair,
  beanbag: Beanbag,
  diningChair: DiningChair,
  roundStool: RoundStool,
  squareStool: SquareStool,
  cafeTable: CafeTable,
  floorTable: FloorTable,
  tvStand: TvStand,
  fridge: Fridge,
  microwaveRack: MicrowaveRack,
  vanity: Vanity,
  mirror: Mirror,
  dryingRack: DryingRack,
  floorLamp: FloorLamp,
  rug: NoModel,
  plant: PlantModel,
  slatPartition: SlatPartition,
  flutedPartition: FlutedPartition,
  sink: Sink,
  diningTable: DiningTable,
  mobileTv: MobileTv,
  washer: Washer,
  standAC: StandAC,
  wallAC: WallAC,
  shoeRack: ShoeRack,
  innerWall: NoModel,
  bathroom: NoModel,
};
