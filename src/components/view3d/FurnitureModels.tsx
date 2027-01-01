import { memo } from 'react';
import type { Furniture, FurnitureType, PlantStyle } from '../../types/layout';
import { Bed } from './BedModels';
import { CATALOG_MODELS } from './CatalogModels';
import { M } from './coords';
import { Merged } from './Merged';
import { OfficeChair } from './OfficeChair';
import { Bookshelf } from './ShelfModels';
import { Nightstand, Wardrobe } from './StorageModels';
import { Desk } from './TableModels';

/**
 * 가구 상세 모델. 로컬 좌표: 중심 바닥 원점, 폭 = x, 깊이 = z, 앞(사용자 쪽) = +z.
 * 책상·의자에 앉은 사람은 -z 를 바라보고, 침대 머리맡은 -z.
 */

interface SizeProps {
  w: number;
  d: number;
  h: number;
  /** 직접 고른 색. 없으면 종류별 기본 색. 무늬(나뭇결·직조)와 요철은 그대로 두고 색만 곱함 */
  tint?: string;
}

interface ModelProps extends Pick<Furniture, 'isOn' | 'lightTone'> {
  type: FurnitureType;
  w: number;
  d: number;
  h: number;
  seed: string;
  color?: string;
  plantStyle?: PlantStyle;
}

/** 타입별 모델. 종류·크기·색이 같으면 다시 만들지 않아 드래그 중에도 가볍다. */
export const FurnitureModel = memo(function FurnitureModel({ type, w, d, h, seed, color, plantStyle, isOn, lightTone }: ModelProps) {
  const size = { w: M(w), d: M(d), h: M(h), tint: color };
  return <Merged>{modelOf(type, size, seed, { plantStyle, isOn, lightTone })}</Merged>;
});

function modelOf(type: FurnitureType, size: SizeProps, seed: string, more: Pick<ModelProps, 'plantStyle' | 'isOn' | 'lightTone'>) {
  switch (type) {
    case 'bed':
      return <Bed {...size} />;
    case 'desk':
      return <Desk {...size} />;
    case 'chair':
      return <OfficeChair {...size} />;
    case 'wardrobe':
      return <Wardrobe {...size} />;
    case 'nightstand':
      return <Nightstand {...size} />;
    case 'bookshelf':
      return <Bookshelf {...size} seed={seed} />;
    default: {
      const Model = CATALOG_MODELS[type];
      return <Model {...size} {...more} />;
    }
  }
}
