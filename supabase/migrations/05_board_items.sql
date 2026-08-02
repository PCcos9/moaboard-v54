-- 05_board_items.sql
-- 협업/실시간 핵심. 선행 조건: 00 + 04 (is_board_member, boards 정책)
--
-- author_id는 "원작성자 고정값"이다. 절대 소유권 판정에 쓰지 말 것.
-- author_id = auth.uid()로 UPDATE/DELETE를 걸면, 다른 사람이 만든
-- 스티커를 내가 옮기는 순간 막히고 실시간 협업이 통째로 깨진다.
-- → 전부 is_board_member(board_id) 체인으로만 판정한다.

-- Realtime은 이 SELECT 정책을 그대로 평가한다:
--   INSERT/UPDATE 이벤트 → payload.new 로 판정
--   DELETE 이벤트        → payload.old 로 판정
--     REPLICA IDENTITY FULL(f)이라 old에 board_id가 실려 판정 통과
drop policy if exists "board_items_select_board_member" on public.board_items;
create policy "board_items_select_board_member"
  on public.board_items for select to authenticated
  using (public.is_board_member(board_id));

-- 획/사진/스티커/텍스트 생성.
-- author_id는 "누가 만들었나" 기록용이므로 위조만 막는다.
drop policy if exists "board_items_insert_board_member" on public.board_items;
create policy "board_items_insert_board_member"
  on public.board_items for insert to authenticated
  with check (
    public.is_board_member(board_id)
    and author_id = auth.uid()
  );

-- 이동/리사이즈/회전/텍스트수정.
-- author_id 조건 없음 = 다른 멤버가 만든 요소도 이동 가능 (요구사항).
-- with check로 남의 보드로 board_id 바꿔치기는 차단.
drop policy if exists "board_items_update_board_member" on public.board_items;
create policy "board_items_update_board_member"
  on public.board_items for update to authenticated
  using (public.is_board_member(board_id))
  with check (public.is_board_member(board_id));

-- undo, 텍스트 삭제.
-- author_id 조건 없음 = 협업 undo가 동작해야 하므로.
drop policy if exists "board_items_delete_board_member" on public.board_items;
create policy "board_items_delete_board_member"
  on public.board_items for delete to authenticated
  using (public.is_board_member(board_id));

alter table public.board_items enable row level security;
