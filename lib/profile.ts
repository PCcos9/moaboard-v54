import { supabase } from '@/lib/supabase';

// profiles.id는 auth.users.id를 참조하는 FK라, 가입/로그인 트리거가 없는 지금은
// boards.created_by 같은 FK insert가 실패하지 않도록 로그인/부팅 시점마다 보장해준다.
export async function ensureProfile(userId: string): Promise<void> {
  const { error } = await supabase.from('profiles').upsert({ id: userId });
  if (error) {
    console.warn('ensureProfile failed:', error.message);
  }
}
