-- 06_realtime.sql
-- board_items 실시간 동기화의 전제 조건 2가지. 선행 조건: 05
--
-- 05의 주석과 README는 이 두 설정을 "이미 그런 상태"라고 전제하고 쓰여 있었지만
-- 정작 그걸 만드는 SQL이 어디에도 없었다 (대시보드 토글로만 켜둔 상태였음).
-- 새 환경을 마이그레이션만으로 복제하면 실시간이 통째로 죽는다 → 여기에 기록한다.

-- (1) 이 테이블의 변경을 realtime이 흘려보내도록 publication에 넣는다.
--     빠져 있으면 INSERT/UPDATE/DELETE 이벤트가 아예 발생하지 않는다.
--     이미 들어있으면 duplicate_object가 나므로 삼킨다 (재실행 가능하게).
do $$
begin
  alter publication supabase_realtime add table public.board_items;
exception
  when duplicate_object then null;
end $$;

-- (2) DELETE 이벤트의 payload.old에 전체 컬럼을 싣는다.
--     기본값(REPLICA IDENTITY DEFAULT)이면 old에 PK(id)만 담긴다. 그러면:
--       - SELECT 정책 is_board_member(board_id)가 board_id를 못 읽어 판정 실패
--       - 앱의 filter: board_id=eq.<보드> 도 매칭 실패
--     → 삭제 이벤트가 조용히 사라져서 남의 화면에서 요소가 안 지워진다.
--     UPDATE/INSERT는 payload.new로 판정하므로 이 설정과 무관하다 (그래서 이동만 멀쩡해 보인다).
alter table public.board_items replica identity full;
