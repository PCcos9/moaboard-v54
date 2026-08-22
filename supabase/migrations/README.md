# Supabase RLS 마이그레이션

이 앱의 모든 테이블은 RLS로 보호된다. 이 폴더는 **현재 운영 DB에 실제로 적용된 상태**를 기록한 것이다.

## 실행 순서

번호 순서대로, **한 파일씩** 실행한다. 순서를 지켜야 하는 이유가 파일마다 다르다.

| # | 파일 | 반드시 앞에 와야 하는 것 |
|---|------|--------------------------|
| 00 | `00_helper_functions.sql` | 없음. **무조건 제일 먼저.** 01~05의 모든 정책이 이 함수에 의존한다 |
| 01 | `01_profiles.sql` | 00 |
| 02 | `02_groups.sql` | 00, + 앱이 초대 코드 RPC를 쓰는 빌드여야 함 (아래 참고) |
| 03 | `03_group_members.sql` | 00 |
| 04 | `04_boards.sql` | 00, 03 |
| 05 | `05_board_items.sql` | 00, 04 |
| 06 | `06_realtime.sql` | 05 |

각 파일은 정책 생성 + `enable row level security`까지 포함한다. `enable`은 항상 파일의 **마지막 줄**이다 — 정책 없이 RLS만 켜면 그 순간 모든 접근이 막힌다.

전부 재실행 가능하다(`drop policy if exists` → `create policy`). 상태가 불확실하면 그냥 처음부터 다시 돌리면 된다.

### 02 실행 전 주의

`groups`에 RLS를 켜는 순간 `invite_code` 직접 조회가 막힌다. 정책은 행 단위라 "코드를 아는 사람만"을 표현할 수 없기 때문이다. 그래서 앱은 `find_group_by_invite_code` RPC를 거쳐야 한다 (커밋 `7d59536`, `app/join-group.tsx`). **해당 빌드가 기기에 올라간 뒤에** 02를 실행할 것.

## 설계상 놓치면 안 되는 것

- **무한 재귀** — `group_members` 정책 안에서 `group_members`를 서브쿼리하면 재귀한다. `is_group_member()`가 `SECURITY DEFINER`로 RLS를 우회하기 때문에 이게 성립한다.
- **`author_id`는 소유권이 아니다** — `board_items`의 UPDATE/DELETE를 `author_id = auth.uid()`로 걸면 남이 만든 스티커를 못 옮기게 되어 협업이 깨진다. 전부 `is_board_member(board_id)` 체인으로만 판정한다.
- **`groups` SELECT의 `created_by` 절** — 이게 없으면 그룹 생성 시 `insert→select`가 0행을 받아 100% 실패한다. `group_members` INSERT는 그 다음 단계라 아직 멤버가 아니기 때문.
- **Realtime** — SELECT 정책을 그대로 평가한다. DELETE 이벤트는 `payload.old`로 판정하는데, `board_items`가 `REPLICA IDENTITY FULL`이라 `old`에 `board_id`가 실려 통과한다. 이 설정을 끄면 실시간 삭제 동기화가 깨진다. 이 설정과 publication 등록은 `06_realtime.sql`이 만든다 — 원래 대시보드 토글로만 켜져 있어서 마이그레이션만으로는 재현되지 않았다.

## 적용 이력

2026-08-02 ~ 08-03, Supabase 대시보드 SQL Editor에서 수동 실행. 여러 문장을 한 번에 붙여넣으면 문법 오류가 나서 한 문장씩 나눠 실행했다.

적용 후 `pg_policies` 조회로 **18개 정책 전부 확인**했고, 이 폴더의 파일 내용과 일치한다 (profiles 3, groups 4, group_members 3, boards 4, board_items 4).

## 검증

현재 DB가 이 파일들과 맞는지 확인하려면:

```sql
-- 정책 목록 — 18행, 이 폴더의 정의와 일치해야 한다
select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- RLS 활성화 여부 — 5개 전부 relrowsecurity = true 여야 한다
select relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in ('profiles','groups','group_members','boards','board_items');

-- 헬퍼 함수 3개 + SECURITY DEFINER 여부 — prosecdef = true 여야 한다
select proname, prosecdef
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('is_group_member','is_board_member','find_group_by_invite_code');

-- 실시간 전제 조건 — relreplident = 'f'(FULL) 여야 하고, 1행이 나와야 한다
select relname, relreplident
from pg_class
where relnamespace = 'public'::regnamespace and relname = 'board_items';

select tablename from pg_publication_tables
where pubname = 'supabase_realtime' and tablename = 'board_items';
```
