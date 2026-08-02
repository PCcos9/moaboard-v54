-- 04_boards.sql
-- 선행 조건: 00 + 03 (is_group_member, group_members 정책)

-- groups와 달리 created_by 절이 불필요하다:
-- 보드는 "이미 멤버인 그룹"에 만들므로 insert 직후에도 is_group_member가 참.
drop policy if exists "boards_select_group_member" on public.boards;
create policy "boards_select_group_member"
  on public.boards for select to authenticated
  using (public.is_group_member(group_id));

-- 내가 멤버인 그룹에만 생성 + created_by 위조 금지
drop policy if exists "boards_insert_group_member" on public.boards;
create policy "boards_insert_group_member"
  on public.boards for insert to authenticated
  with check (
    public.is_group_member(group_id)
    and created_by = auth.uid()
  );

-- 미래 대비 — 현재 앱에 boards UPDATE 쿼리 없음.
-- 그룹 멤버 누구나 수정 가능(협업). with check로 다른 그룹 이전은 차단.
drop policy if exists "boards_update_group_member" on public.boards;
create policy "boards_update_group_member"
  on public.boards for update to authenticated
  using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

-- 미래 대비 — 현재 앱에 boards DELETE 쿼리 없음.
-- 결정: 생성자 한정(실수 방지). 나중에 멤버 전체로 완화 가능.
drop policy if exists "boards_delete_creator" on public.boards;
create policy "boards_delete_creator"
  on public.boards for delete to authenticated
  using (created_by = auth.uid());

alter table public.boards enable row level security;
