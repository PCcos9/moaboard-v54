-- 08_canvas_size.sql
-- 보드별 논리 캔버스 크기. 선행 조건: 04
--
-- 요소 좌표를 "그 기기 화면 기준"으로 저장하면 큰 폰에서 만든 보드를 작은 폰에서 열 때
-- 배치가 어긋나고, 크기가 다른 기기로 동시 편집하면 한쪽에서 붙인 스티커가 다른 쪽에선
-- 화면 밖으로 나간다. 보드마다 고정된 논리 좌표계를 두고 모든 기기가 같은 좌표를 공유하게 한다.
-- 각 기기는 이 캔버스를 화면에 맞춰(fit) 렌더할 뿐, 저장되는 좌표는 기기와 무관하다.

-- 비율 이름이 아니라 실제 논리 크기로 저장한다 — 렌더링/줌/이미지 저장 전부 구체적인 숫자가 필요하다.
-- 프리셋(다이어리 1080x1440 · 스토리 1080x1920 · 정사각 1080x1080)은 생성 UI의 편의일 뿐이다.
-- default는 다이어리 크기 — 이 컬럼이 생기기 전에 만들어진 보드가 값 없이 남지 않게 한다.
-- 생성 후 변경 불가(이미 배치된 요소를 전부 재배치·clamp 해야 해서)라 앱에 UPDATE 쿼리는 없다.
alter table public.boards add column if not exists canvas_width  integer not null default 1080;
alter table public.boards add column if not exists canvas_height integer not null default 1440;

-- 0이나 음수가 들어가면 fit 배율 계산에서 0으로 나누기/좌표 반전이 생긴다.
-- 상한은 두지 않는다 — 프리셋 외의 크기를 나중에 추가할 여지를 남겨둔다.
alter table public.boards drop constraint if exists boards_canvas_size_positive;
alter table public.boards add constraint boards_canvas_size_positive
  check (canvas_width > 0 and canvas_height > 0);

-- RLS 정책은 건드리지 않는다 — 컬럼 추가라 04의 정책이 그대로 적용된다.
