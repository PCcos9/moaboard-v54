-- 03_group_members.sql
-- 무한 재귀 최대 주의 구역.
-- 정책 안에서 group_members를 직접 서브쿼리하면 재귀한다.
-- 반드시 SECURITY DEFINER 함수(is_group_member)만 사용할 것.

-- "내가 속한 그룹의 멤버 행은 전부 조회 가능" → 멤버 수 집계가 동작한다.
-- is_group_member가 RLS를 우회하므로 이 정책이 자기 자신을 재평가하지 않는다.
drop policy if exists "group_members_select_same_group" on public.group_members;
create policy "group_members_select_same_group"
  on public.group_members for select to authenticated
  using (public.is_group_member(group_id));

-- 그룹 생성 직후 본인 추가 + 초대 코드 참여.
-- "자기 자신만 추가 가능" — 남을 임의로 그룹에 넣을 수 없다.
-- 비멤버도 통과해야 하므로 is_group_member를 걸지 않는다(걸면 참여 불가).
drop policy if exists "group_members_insert_self" on public.group_members;
create policy "group_members_insert_self"
  on public.group_members for insert to authenticated
  with check (user_id = auth.uid());

-- 그룹 탈퇴 (현재 앱에 쿼리 없음 — 대비용). 자기 자신만 제거 가능.
drop policy if exists "group_members_delete_self" on public.group_members;
create policy "group_members_delete_self"
  on public.group_members for delete to authenticated
  using (user_id = auth.uid());

-- UPDATE 정책 없음
--   (group_id, user_id) 복합 PK 뿐이라 갱신할 컬럼이 없고 앱에도 쿼리가 없다.

alter table public.group_members enable row level security;
