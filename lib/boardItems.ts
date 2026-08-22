// board_items 테이블 접근 — 획/사진/스티커/텍스트를 type으로 구분해 한 테이블에 저장
import { supabase } from '@/lib/supabase';
import type { StrokeData } from '@/utils/storage';

export type BoardItemType = 'stroke' | 'photo' | 'sticker' | 'text';

// 사진(source=Storage URL)과 스티커(source=스티커 키)는 같은 모양 — 이동/리사이즈/회전 로직을 그대로 공유
export type MediaData = {
  source: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};

export type TextData = {
  content: string;
  fontFamily: string; // constants/textFonts.ts의 TextFontKey
  fontSize: number;
  color: string;
  x: number;
  y: number;
  rotation: number;
};

export type BoardItemRow =
  | { id: string; type: 'stroke'; data: StrokeData; z_index: number }
  | { id: string; type: 'photo' | 'sticker'; data: MediaData; z_index: number }
  | { id: string; type: 'text'; data: TextData; z_index: number };

// 복사처럼 type이 런타임에 정해지는 경우를 위해 export — 그 외에는 아래 타입별 래퍼를 쓸 것
export async function insertBoardItem(
  boardId: string,
  authorId: string,
  type: BoardItemType,
  data: unknown,
  zIndex = 0, // 호출부가 어느 층에 놓을지 정해서 넘긴다 — 새로 만드는 건 맨 위(top+1), 복사는 원본과 같은 층
): Promise<string | null> {
  const { data: row, error } = await supabase
    .from('board_items')
    .insert({ board_id: boardId, author_id: authorId, type, data, z_index: zIndex })
    .select('id')
    .single();

  if (error || !row) {
    console.warn(`insertBoardItem(${type}) failed:`, error?.message);
    return null;
  }
  return row.id;
}

export function insertStrokeItem(boardId: string, authorId: string, stroke: StrokeData, zIndex: number) {
  return insertBoardItem(boardId, authorId, 'stroke', stroke, zIndex);
}

export function insertPhotoItem(boardId: string, authorId: string, media: MediaData, zIndex: number) {
  return insertBoardItem(boardId, authorId, 'photo', media, zIndex);
}

export function insertStickerItem(boardId: string, authorId: string, media: MediaData, zIndex: number) {
  return insertBoardItem(boardId, authorId, 'sticker', media, zIndex);
}

export function insertTextItem(boardId: string, authorId: string, text: TextData, zIndex: number) {
  return insertBoardItem(boardId, authorId, 'text', text, zIndex);
}

// 삭제 성공 여부를 돌려준다 — 호출부가 낙관적 삭제를 롤백할지 판단해야 하므로.
// 이미 없는 id를 지우는 건 postgres에서 에러가 아니라 0행 삭제 → true (중복 삭제는 조용히 성공 처리)
export async function deleteBoardItem(itemId: string): Promise<boolean> {
  const { error } = await supabase.from('board_items').delete().eq('id', itemId);
  if (error) {
    console.warn(`[realtime] deleteBoardItem(${itemId}) 실패:`, error.message);
    return false;
  }
  return true;
}

// z-order(맨 앞/맨 뒤) 변경. 삭제와 같은 이유로 성공 여부를 돌려준다 — 호출부가 낙관적 변경을 롤백해야 함
export async function updateBoardItemZIndex(itemId: string, zIndex: number): Promise<boolean> {
  const { error } = await supabase.from('board_items').update({ z_index: zIndex }).eq('id', itemId);
  if (error) {
    console.warn(`[realtime] updateBoardItemZIndex(${itemId}) 실패:`, error.message);
    return false;
  }
  return true;
}

// 사진/스티커/텍스트 이동·리사이즈·회전·내용수정 결과 저장 (다른 참여자에게는 realtime UPDATE로 반영됨)
// 원인 추적용으로 성공/실패 여부와 실제 반영된 row 수를 항상 로그로 남긴다
export async function updateBoardItem(itemId: string, data: unknown): Promise<void> {
  const { data: rows, error } = await supabase.from('board_items').update({ data }).eq('id', itemId).select('id');
  if (error) {
    console.warn(`[realtime] updateBoardItem(${itemId}) 실패:`, error.message);
  } else {
    console.log(`[realtime] updateBoardItem(${itemId}) 성공 — 반영된 row: ${rows?.length ?? 0}개`);
  }
}

// data.source가 없는데 옛 필드 data.url이 있으면(리네임 전에 저장된 사진) source로 옮겨줌
function normalizeRow(row: { id: string; type: string; data: Record<string, unknown> }): BoardItemRow {
  if ((row.type === 'photo' || row.type === 'sticker') && !row.data.source && typeof row.data.url === 'string') {
    return { ...row, data: { ...row.data, source: row.data.url } } as BoardItemRow;
  }
  return row as BoardItemRow;
}

// 획+사진+스티커+텍스트 등 캔버스에 올라가는 모든 아이템을 뒤→앞 순서로 불러온다
// z_index 오름차순이 곧 렌더 순서. 같은 z_index면 생성 순서로 갈라 매 로드마다 순서가 흔들리지 않게 한다
export async function loadBoardItems(boardId: string): Promise<BoardItemRow[]> {
  const { data, error } = await supabase
    .from('board_items')
    .select('id, type, data, z_index')
    .eq('board_id', boardId)
    .in('type', ['stroke', 'photo', 'sticker', 'text'])
    .order('z_index', { ascending: true })
    .order('created_at', { ascending: true });

  if (error || !data) return [];
  return data.map(normalizeRow);
}
