-- 02_groups.sql
-- 선행 조건: 00_helper_functions.sql 실행 완료 +
--            초대 코드 RPC 전환(커밋 7d59536)이 반영된 빌드가 기기에 올라가 있을 것.
--            RLS를 켜는 순간 invite_code 직접 조회가 막히므로 앱이 먼저 RPC를 써야 한다.

-- created_by 절이 없으면 app/create-group.tsx 의 insert→select 가 0행을 받아
-- 그룹 생성이 100% 실패한다 (group_members INSERT 는 그 다음 단계이므로).
drop policy if exists "groups_select_member_or_creator" on public.groups;
create policy "groups_select_member_or_creator"
  on public.groups for select to authenticated
  using (
    created_by = auth.uid()
    or public.is_group_member(id)
  );

-- 로그인 사용자 누구나 그룹 생성. 단 created_by 위조 금지.
drop policy if exists "groups_insert_authenticated" on public.groups;
create policy "groups_insert_authenticated"
  on public.groups for insert to authenticated
  with check (created_by = auth.uid());

-- 생성자만 수정 (현재 앱에 groups UPDATE 쿼리 없음 — 대비용)
drop policy if exists "groups_update_creator" on public.groups;
create policy "groups_update_creator"
  on public.groups for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- 생성자만 삭제 (현재 앱에 groups DELETE 쿼리 없음 — 대비용)
drop policy if exists "groups_delete_creator" on public.groups;
create policy "groups_delete_creator"
  on public.groups for delete to authenticated
  using (created_by = auth.uid());

-- 여기서부터 초대 코드 직접 조회가 차단되고
-- find_group_by_invite_code RPC 경로만 동작한다.
alter table public.groups enable row level security;
