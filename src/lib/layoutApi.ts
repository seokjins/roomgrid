import type { LayoutSnapshot, OptionName } from '../types/layout';
import { isSnapshot, toOptionName } from './snapshot';
import { supabase } from './supabase';

export interface LayoutSummary {
  id: string;
  title: string;
  option_name: OptionName;
  created_at: string;
}

export interface LayoutRecord extends LayoutSummary {
  room_data: LayoutSnapshot;
}

function client() {
  if (!supabase) throw new Error('Supabase 환경변수가 없습니다 (.env.local 확인)');
  return supabase;
}

/** 현재 배치를 새 행으로 저장 (공유 링크가 가리키는 내용은 바뀌지 않도록 항상 insert) */
export async function saveLayout(input: {
  title: string;
  optionName: OptionName;
  snapshot: LayoutSnapshot;
}): Promise<LayoutSummary> {
  const { data, error } = await client()
    .from('layouts')
    .insert({ title: input.title, option_name: input.optionName, room_data: input.snapshot })
    .select('id, title, option_name, created_at')
    .single();
  if (error) throw new Error(`저장 실패: ${error.message}`);
  return { ...data, option_name: toOptionName(data.option_name) } as LayoutSummary;
}

export async function loadLayout(id: string): Promise<LayoutRecord> {
  const { data, error } = await client()
    .from('layouts')
    .select('id, title, option_name, room_data, created_at')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`불러오기 실패: ${error.message}`);
  if (!data) throw new Error('해당 ID의 레이아웃을 찾을 수 없습니다');
  if (!isSnapshot(data.room_data)) throw new Error('레이아웃 데이터 형식이 올바르지 않습니다');
  return { ...data, option_name: toOptionName(data.option_name) } as LayoutRecord;
}
