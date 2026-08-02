// 보드에 첨부하는 사진 — Supabase Storage 업로드
import { supabase } from '@/lib/supabase';

// 대시보드 Storage에서 미리 만들어둔 public 버킷 이름
const BUCKET = 'board-photos';

// 로컬 파일(uri)을 Storage에 올리고 public URL을 돌려준다
export async function uploadBoardPhoto(
  boardId: string,
  localUri: string,
  mimeType?: string | null,
): Promise<string | null> {
  try {
    // RN의 fetch().blob()은 로컬 file:// 파일을 온전히 못 읽어서 손상된 파일이 올라가는 경우가 있음
    // → arrayBuffer()로 읽어서 업로드 (Supabase의 React Native 업로드 권장 방식)
    const response = await fetch(localUri);
    const arrayBuffer = await response.arrayBuffer();

    const ext = mimeType?.split('/')[1] ?? 'jpg';
    const path = `${boardId}/${Date.now()}-${Math.floor(Math.random() * 1e6)}.${ext}`;

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, arrayBuffer, { contentType: mimeType ?? 'image/jpeg' });

    if (error) {
      console.warn('uploadBoardPhoto failed:', error.message);
      return null;
    }

    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return data.publicUrl;
  } catch (err) {
    console.warn('uploadBoardPhoto failed:', err);
    return null;
  }
}
