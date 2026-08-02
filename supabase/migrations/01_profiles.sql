-- 01_profiles.sql
-- 앱 사용처: lib/profile.ts 의 ensureProfile() → supabase.upsert({ id })
-- upsert = INSERT ... ON CONFLICT DO UPDATE → INSERT + UPDATE 정책 둘 다 필요.
-- 전제: profiles.id 는 auth.users.id 와 1:1 이므로 auth.uid() 와 직접 비교 가능.

-- 본인 행만 조회 (현재 앱은 profiles를 읽지 않지만 upsert 안전판)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (id = auth.uid());

-- ensureProfile() 최초 생성 경로. 남의 id로 프로필 생성 금지.
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (id = auth.uid());

-- ensureProfile() 재호출 시 ON CONFLICT DO UPDATE 경로
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- DELETE 정책 없음 = 아무도 프로필을 지울 수 없다 (앱에 삭제 기능 없음)

alter table public.profiles enable row level security;
