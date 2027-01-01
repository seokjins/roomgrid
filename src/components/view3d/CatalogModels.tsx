import { FURNITURE_CATALOG } from '../../data/furnitureCatalog';
import type { Furniture, FurnitureType, PlantStyle } from '../../types/layout';
import { StandAC, WallAC } from './AirconModels';
import { Fridge, Washer } from './ApplianceModels';
import { Beanbag } from './BeanbagModel';
import { LowMattress } from './BedModels';
import { ClothesRack } from './ClothesRack';
import { DeskLamp } from './DeskLamp';
import { DryingRack } from './DryingRack';
import { FloorLamp } from './FloorLamp';
import { Mirror } from './MirrorModels';
import { MobileTv } from './MobileTv';
import { FlutedPartition, SlatPartition } from './Partitions';
import { PottedPlant } from './PottedPlant';
import { DiningChair, RoundStool, SquareStool } from './SeatModels';
import { MicrowaveRack, TvStand } from './ShelfModels';
import { Sink } from './SinkModel';
import { Armchair, Sofa, SofaBed } from './SofaModels';
import { Drawers, ShoeRack } from './StorageModels';
import { CafeTable, CornerDesk, DiningTable, FloorTable } from './TableModels';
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
