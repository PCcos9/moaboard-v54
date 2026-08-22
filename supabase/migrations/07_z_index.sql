-- 07_z_index.sql
-- board_items의 겹침 순서(z-order). 선행 조건: 05
--
-- 06과 같은 이유로 기록해둔다 — 이 컬럼은 대시보드에서 먼저 추가됐고,
-- 마이그레이션만으로 새 환경을 만들면 앱이 없는 컬럼을 select/update하게 된다.

-- 렌더 순서: z_index 오름차순(작을수록 뒤), 같으면 created_at 오름차순.
-- 기존 행은 전부 0으로 채워져 생성 순서가 그대로 유지된다.
-- 맨 앞으로 = max+1, 맨 뒤로 = min-1 이라 음수도 정상 값 → 부호 제한을 걸지 않는다.
alter table public.board_items add column if not exists z_index integer not null default 0;

-- 보드를 열 때마다 (board_id, z_index, created_at) 순으로 전체를 읽으므로 그 순서 그대로 인덱스를 만든다
create index if not exists board_items_board_z_idx
  on public.board_items (board_id, z_index, created_at);
