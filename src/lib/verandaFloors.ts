import { getFloor, type FloorPreset } from '../data/interiorCatalog';
import type { VerandaFloor } from '../types/layout';

/** 도면과 견본에 그리는 무늬 */
export type FloorMark = 'grid' | 'chips' | 'slats' | 'blades';

export interface VerandaFloorDef {
  id: VerandaFloor;
  /** 견본 아래 두 줄 이름 */
  label: [string, string];
  /** 3D 무늬 (방 바닥 마감과 같은 방식으로 캔버스에 그림)와 색 */
  finish: FloorPreset;
  color: string;
  /** 무늬를 키우는 배율. 1 이면 마감 원래 크기 */
  scale: number;
  mark: FloorMark;
  /** 도면·견본 무늬 한 칸 (cm) */
  cell: number;
  /** 도면의 옅은 바탕 · 무늬 선 · 글자 색 */
  plan: { fill: string; line: string; text: string };
}

/** 베란다에만 까는 마감. 방 바닥 목록에는 나오지 않음 */
const only = (id: string, name: string, pattern: FloorPreset['pattern'], base: string): FloorPreset => ({ id, category: 'floor', name, description: name, pattern, base, keywords: [] });

const TEXT = '#64748b';

export const VERANDA_FLOORS: VerandaFloorDef[] = [
  { id: 'lightGray', label: ['라이트', '그레이 타일'], finish: getFloor('floor-tile'), color: '#d3d7da', scale: 1, mark: 'grid', cell: 30, plan: { fill: '#eceff2', line: '#c5ccd3', text: TEXT } },
  { id: 'beige', label: ['베이지', '포세린 타일'], finish: getFloor('floor-tile'), color: '#dfceb1', scale: 4 / 3, mark: 'grid', cell: 40, plan: { fill: '#f4ecde', line: '#d8c6a8', text: '#6b6254' } },
  { id: 'terrazzo', label: ['테라조', '타일'], finish: getFloor('floor-terrazzo'), color: '#e4e0d9', scale: 1, mark: 'chips', cell: 60, plan: { fill: '#f3f1ec', line: '#cfc9be', text: TEXT } },
  { id: 'deck', label: ['조립식', '우드 데크'], finish: only('veranda-deck', '조립식 우드 데크', 'deck', '#ad875f'), color: '#ad875f', scale: 1, mark: 'slats', cell: 60, plan: { fill: '#f0dfc6', line: '#cfa97b', text: '#6b5236' } },
  { id: 'grass', label: ['인조', '잔디'], finish: only('veranda-grass', '인조잔디', 'grass', '#4d7040'), color: '#4d7040', scale: 1, mark: 'blades', cell: 24, plan: { fill: '#dbe8cf', line: '#94b67d', text: '#46603a' } },
  { id: 'slate', label: ['다크', '슬레이트 타일'], finish: only('veranda-slate', '다크 슬레이트 타일', 'slate', '#4f5458'), color: '#4f5458', scale: 1, mark: 'grid', cell: 60, plan: { fill: '#cdd2d8', line: '#a3abb5', text: '#475569' } },
];

export const isVerandaFloor = (v: unknown): v is VerandaFloor => VERANDA_FLOORS.some((f) => f.id === v);

/** 고른 바닥재. 값이 없는 이전 저장본은 라이트 그레이 타일 */
export const verandaFloor = (id: VerandaFloor | undefined): VerandaFloorDef => VERANDA_FLOORS.find((f) => f.id === id) ?? VERANDA_FLOORS[0];

export const verandaFloorName = (id: VerandaFloor | undefined) => verandaFloor(id).label.join(' ');
