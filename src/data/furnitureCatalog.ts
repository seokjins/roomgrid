import type { FurnitureType } from '../types/layout';

export interface CatalogItem {
  type: FurnitureType;
  label: string;
  w: number;
  d: number;
  h: number;
  /** 3D 주 재질 색 */
  color: string;
  /** 3D 보조 재질 색 */
  accent: string;
  /** 2D 평면 채움 색 */
  fill: string;
}

export const FURNITURE_CATALOG: Record<FurnitureType, CatalogItem> = {
  bed: { type: 'bed', label: '침대', w: 100, d: 200, h: 45, color: '#c8a27a', accent: '#f4f1ea', fill: '#f3e7d8' },
  desk: { type: 'desk', label: '책상', w: 120, d: 60, h: 74, color: '#b98b5e', accent: '#4b5563', fill: '#ecdcc8' },
  chair: { type: 'chair', label: '의자', w: 45, d: 45, h: 85, color: '#475569', accent: '#1f2937', fill: '#dbe1ea' },
  wardrobe: { type: 'wardrobe', label: '옷장', w: 90, d: 60, h: 200, color: '#e7e1d7', accent: '#9ca3af', fill: '#ece8e1' },
  nightstand: { type: 'nightstand', label: '협탁', w: 40, d: 40, h: 50, color: '#a47148', accent: '#e5d3bf', fill: '#e8d5c2' },
  bookshelf: { type: 'bookshelf', label: '책장', w: 80, d: 30, h: 180, color: '#d6c3a5', accent: '#6b7280', fill: '#efe5d6' },
};

export const CATALOG_ORDER: FurnitureType[] = ['bed', 'desk', 'chair', 'wardrobe', 'nightstand', 'bookshelf'];
