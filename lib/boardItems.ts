// board_items 테이블 접근 — 획/사진/스티커 등을 type으로 구분해 한 테이블에 저장
import { supabase } from '@/lib/supabase';
import type { StrokeData } from '@/utils/storage';

// 앞으로 'photo' | 'sticker' 등이 여기 추가될 예정. data의 실제 구조는 type에 따라 달라진다.
export type BoardItemType = 'stroke';

async function insertBoardItem(
  boardId: string,
  authorId: string,
  type: BoardItemType,
  data: unknown,
): Promise<string | null> {
  const { data: row, error } = await supabase
    .from('board_items')
    .insert({ board_id: boardId, author_id: authorId, type, data })
    .select('id')
    .single();

  if (error || !row) {
    console.warn(`insertBoardItem(${type}) failed:`, error?.message);
    return null;
  }
  return row.id;
}

export function insertStrokeItem(boardId: string, authorId: string, stroke: StrokeData) {
  return insertBoardItem(boardId, authorId, 'stroke', stroke);
}

export async function deleteBoardItem(itemId: string): Promise<void> {
  const { error } = await supabase.from('board_items').delete().eq('id', itemId);
  if (error) console.warn('deleteBoardItem failed:', error.message);
}

export async function loadStrokeItems(
  boardId: string,
): Promise<{ id: string; data: StrokeData }[]> {
  const { data, error } = await supabase
    .from('board_items')
    .select('id, data')
    .eq('board_id', boardId)
    .eq('type', 'stroke')
    .order('created_at', { ascending: true });

  if (error || !data) return [];
  return data as { id: string; data: StrokeData }[];
}
