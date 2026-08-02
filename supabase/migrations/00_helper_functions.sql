-- 00_helper_functions.sql
-- SECURITY DEFINER 헬퍼 3종. RLS를 켜기 전에 반드시 먼저 실행한다.
-- 이 함수들이 없으면 01~05의 정책이 전부 깨진다.

-- 내가 이 그룹의 멤버인가?
-- groups / group_members / boards 정책이 공유한다.
-- group_members를 RLS 우회로 조회 → 정책 무한 재귀 차단.
create or replace function public.is_group_member(p_group_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = p_group_id
      and gm.user_id  = auth.uid()
  );
$$;

-- 내가 이 보드에 접근 가능한가? board_items 정책 전용.
-- board_id → boards.group_id → group_members 체인.
-- author_id는 보지 않는다 → 다른 멤버가 만든 요소도 이동/수정/삭제 가능.
create or replace function public.is_board_member(p_board_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.boards b
    join public.group_members gm
      on gm.group_id = b.group_id
    where b.id = p_board_id
      and gm.user_id = auth.uid()
  );
$$;

-- 초대 코드 → group_id 단건 조회.
-- groups에 RLS가 걸리면 비멤버는 invite_code로 직접 조회할 수 없다
-- (정책은 행 단위라 "코드를 아는 사람만"을 표현하지 못함) → SECURITY DEFINER로 우회.
-- id만 반환하므로 다른 그룹의 이름/초대코드가 새지 않는다.
-- 앱 호출부: app/join-group.tsx
create or replace function public.find_group_by_invite_code(p_code text)
returns uuid
language sql
security definer
stable
set search_path = ''
as $$
  select g.id
  from public.groups g
  where g.invite_code = upper(trim(p_code))
  limit 1;
$$;

-- 실행 권한: 로그인 사용자만 (anon 차단)
revoke all on function public.is_group_member(uuid)           from public, anon;
revoke all on function public.is_board_member(uuid)           from public, anon;
revoke all on function public.find_group_by_invite_code(text) from public, anon;

grant execute on function public.is_group_member(uuid)           to authenticated;
grant execute on function public.is_board_member(uuid)           to authenticated;
grant execute on function public.find_group_by_invite_code(text) to authenticated;
