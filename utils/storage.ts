// 공용 타입/날짜 헬퍼 — 보드/획 데이터는 Supabase(lib/boardItems.ts 등)에서 관리
// ── 타입 ──────────────────────────────────────────────────────

export type Point = { x: number; y: number };

// SkPath 대신 좌표 배열로 직렬화 (board_items.data(jsonb)에 그대로 저장)
export type StrokeData = {
  points: Point[];
  color: string;
  size: number;
};

// 홈 목록에 표시되는 보드 메타 정보 (Supabase boards 조회 결과를 담는 모양)
export type BoardMeta = {
  id: string;
  title: string;
  updatedAt: string;   // "2025.07.11" 형식
};

// ── 날짜 포맷 헬퍼 ───────────────────────────────────────────

export function formatDateLabel(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function todayLabel(): string {
  return formatDateLabel(new Date());
}

// Postgres date 컬럼(YYYY-MM-DD)에 넣을 오늘 날짜 문자열
export function todayISODate(): string {
  return new Date().toISOString().slice(0, 10);
}
