// 로컬 저장소 유틸리티 — AsyncStorage 기반, 백엔드 없음
import AsyncStorage from '@react-native-async-storage/async-storage';

// ── 타입 ──────────────────────────────────────────────────────

export type Point = { x: number; y: number };

// SkPath 대신 좌표 배열로 직렬화 (JSON 저장 가능)
export type StrokeData = {
  points: Point[];
  color: string;
  size: number;
};

// 홈 목록에 표시되는 보드 메타 정보
export type BoardMeta = {
  id: string;
  title: string;
  updatedAt: string;   // "2025.07.11" 형식
};

// ── 스토리지 키 ───────────────────────────────────────────────

const BOARDS_LIST_KEY = '@moaboard/boards';
const strokesKey = (id: string) => `@moaboard/strokes/${id}`;

// ── 보드 목록 ─────────────────────────────────────────────────

export async function loadBoardList(): Promise<BoardMeta[]> {
  const json = await AsyncStorage.getItem(BOARDS_LIST_KEY);
  return json ? (JSON.parse(json) as BoardMeta[]) : [];
}

export async function upsertBoardMeta(meta: BoardMeta): Promise<void> {
  const list = await loadBoardList();
  const idx = list.findIndex((b) => b.id === meta.id);
  if (idx >= 0) {
    list[idx] = meta;
  } else {
    list.unshift(meta); // 최신 보드가 맨 위
  }
  await AsyncStorage.setItem(BOARDS_LIST_KEY, JSON.stringify(list));
}

// ── 획 데이터 ─────────────────────────────────────────────────

export async function loadStrokes(boardId: string): Promise<StrokeData[]> {
  const json = await AsyncStorage.getItem(strokesKey(boardId));
  return json ? (JSON.parse(json) as StrokeData[]) : [];
}

export async function saveStrokes(
  boardId: string,
  strokes: StrokeData[],
): Promise<void> {
  await AsyncStorage.setItem(strokesKey(boardId), JSON.stringify(strokes));
}

// ── 날짜 포맷 헬퍼 ───────────────────────────────────────────

export function todayLabel(): string {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}
