// 보드 에디터 화면 — 저장/불러오기 포함
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Canvas, Path, Rect, Skia,
  Image as SkiaImage, Text as SkiaText,
  Group, useImage, useFont,
} from '@shopify/react-native-skia';
import type { SkPath } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import * as ImagePicker from 'expo-image-picker';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { colors, radius, spacing } from '@/constants/theme';
import { DEFAULT_CANVAS_PRESET } from '@/constants/canvasPresets';
import { supabase } from '@/lib/supabase';
import {
  insertStrokeItem,
  insertPhotoItem,
  insertStickerItem,
  insertTextItem,
  insertBoardItem,
  deleteBoardItem,
  updateBoardItem,
  updateBoardItemZIndex,
  loadBoardItems,
  type MediaData,
  type TextData,
  type BoardItemRow,
} from '@/lib/boardItems';
import { uploadBoardPhoto } from '@/lib/boardPhotos';
import { useBoardPresence, displayNameFromEmail, type PresencePeer } from '@/lib/boardPresence';
import { STICKER_CATEGORIES, resolveSticker } from '@/assets/stickers/manifest';
import { TEXT_FONTS, resolveTextFont, resolveRNFontFamily, type TextFontKey } from '@/constants/textFonts';
import { type StrokeData, todayLabel } from '@/utils/storage';

// ── 색상 팔레트 ───────────────────────────────────────────────
const PALETTE = [
  '#222222', '#FF4B55', '#FF8A00',
  '#FFD600', colors.primary, '#4B7BFF', '#B45FE8',
];

// ── 단위 구분 ─────────────────────────────────────────────────
// 이 파일에는 두 종류의 길이가 섞여 있다. 헷갈리면 좌표가 어긋나므로 상수마다 어느 쪽인지 밝혀둔다.
//
//  · 논리 단위(logical) — 보드에 저장되는 값. 기기와 무관하게 모든 참여자가 같은 값을 본다.
//    0~board.width, 0~board.height 범위. 아래 값들은 폭 1080 캔버스를 기준으로 잡았다.
//  · 화면 픽셀(screen)  — 손가락·핸들·메뉴처럼 기기에서 물리적으로 같은 크기여야 하는 것.
//    배율이 바뀌어도 그대로 두고, 논리 값과 섞을 때만 view.scale로 환산한다.

// ── 브러시 굵기 프리셋 (논리) ─────────────────────────────────
const SIZES = [8, 17, 30];
const SIZE_LABELS = ['얇게', '보통', '굵게'];

// 새 텍스트의 기본/최소/최대 크기와 조절 폭 (논리)
const TEXT_SIZE_DEFAULT = 78;
const TEXT_SIZE_MIN = 34;
const TEXT_SIZE_MAX = 200;
const TEXT_SIZE_STEP = 12;

// 리사이즈로 줄이거나 키울 수 있는 텍스트 크기 한계 (논리) — 위 슬라이더 범위보다 넉넉하게 둔다
const TEXT_SCALE_MIN = 28;
const TEXT_SCALE_MAX = 390;

// 새로 추가하는 사진/스티커의 최대 변 길이 (논리)
const PHOTO_MAX_SIZE = 610;
const STICKER_MAX_SIZE = 360;

// 모눈 한 칸 (논리)
const GRID_STEP = 66;

// 모눈 선 굵기 (논리) — fit 배율이 걸리면 화면에서 대략 0.6px가 된다
const GRID_LINE_WIDTH = 1.65;

// 선택된 아이템의 회전 핸들이 위쪽 가장자리에서 얼마나 떨어져 뜨는지 (화면)
const ROTATE_GAP = 30;

// 드래그·리사이즈·회전 중 서버로 보내는 최대 빈도 (80ms ≈ 초당 12.5회, 요청한 10~20회/초 범위)
const REALTIME_SEND_THROTTLE_MS = 80;

// 복사한 요소를 원본에서 얼마나 밀어서 놓을지 (논리) — 그대로 겹쳐 놓으면 복사됐는지 안 보임
const COPY_OFFSET = 32;

// 내가 보낸 UPDATE가 realtime으로 그대로 되돌아왔을 때(echo) 무시할 시간 창(ms)
const ECHO_SUPPRESS_MS = 1500;

// 길게 누르기로 액션 메뉴를 띄우는 시간(ms)과, 그 전에 손가락이 이만큼(화면 px) 이상 움직이면
// gesture-handler가 long-press를 실패시켜 메뉴 대신 이동(pan)으로만 처리된다
const LONG_PRESS_MS = 450;
const LONG_PRESS_MAX_DIST = 12;

// 액션 메뉴 박스 크기 (화면) — 뷰포트 밖으로 나갈 때 위치를 보정하려면 크기를 미리 알아야 해서
// 폭과 행 높이를 고정하고, 높이는 항목 수로 계산한다(항목을 늘리면 보정도 자동으로 맞음)
const MENU_WIDTH = 132;
const MENU_ROW_HEIGHT = 42;
const MENU_PADDING_V = 6;
const MENU_GAP = 10;    // 요소 아래 가장자리와 메뉴 사이 간격
const MENU_MARGIN = 8;  // 캔버스 가장자리와 메뉴 사이 최소 여백

type MenuAction = 'copy' | 'delete' | 'front' | 'back';

// 길게 누르기 메뉴 항목(위→아래)
const MENU_ACTIONS: { key: MenuAction; label: string; danger?: boolean }[] = [
  { key: 'copy', label: '복사' },
  { key: 'delete', label: '삭제', danger: true },
  { key: 'front', label: '맨 앞으로' },
  { key: 'back', label: '맨 뒤로' },
];

const MENU_HEIGHT = MENU_ACTIONS.length * MENU_ROW_HEIGHT + MENU_PADDING_V * 2;

// max < min인 경우(메뉴보다 캔버스가 작을 때)에도 min 쪽에 붙도록 min을 마지막에 적용한다
function clamp(v: number, min: number, max: number): number {
  return Math.max(Math.min(v, max), min);
}

// 보드의 고정 논리 캔버스 크기 (boards.canvas_width/canvas_height)
type BoardSize = { width: number; height: number };

// 논리 캔버스를 화면에 얹는 변환. 화면좌표 = t + logical * scale, 역변환은 (화면 - t) / scale.
// STEP 2(줌/팬)에서 scale/tx/ty가 제스처로 움직이게 되며, 좌표 변환 코드는 그대로 쓴다
type ViewTransform = { scale: number; tx: number; ty: number };

type Viewport = { width: number; height: number };

// 줌 한계는 fit 배율 대비 배수다. 절대값으로 두면 캔버스 크기·기기 화면에 따라 의미가 달라진다
// (폭 1080 캔버스의 fit 배율은 폰에서 0.36 근처라, 절대 0.5x는 오히려 확대가 돼버린다)
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 5;

// 더블탭 한 단계 확대 배수, 그리고 "이미 확대된 상태"로 보고 fit으로 되돌릴 기준
const DOUBLE_TAP_ZOOM = 2;
const ZOOMED_IN_EPSILON = 1.05;

// 캔버스가 뷰포트 밖으로 완전히 벗어나지 않게 위치를 잡는다.
// 축소돼서 뷰포트보다 작은 축은 가운데 정렬, 확대돼서 큰 축은 가장자리가 안으로 들어오지 않게 clamp.
// 배율을 바꾸는 모든 경로(핀치·더블탭·fit)가 마지막에 이걸 통과한다
function clampView(v: ViewTransform, viewport: Viewport, board: BoardSize): ViewTransform {
  const w = board.width * v.scale;
  const h = board.height * v.scale;
  return {
    scale: v.scale,
    tx: w <= viewport.width ? (viewport.width - w) / 2 : clamp(v.tx, viewport.width - w, 0),
    ty: h <= viewport.height ? (viewport.height - h) / 2 : clamp(v.ty, viewport.height - h, 0),
  };
}

// 초기(그리고 더블탭 리셋) 배율 — 폭 맞춤.
// 세로가 넘치면 clampView가 위쪽에 붙여주고, 넘친 부분은 팬으로 닿는다.
// 폭 맞춤이라 어느 프리셋이든 "1x = 폭을 꽉 채운 상태"가 되고 줌 한계도 여기를 기준으로 잡힌다
function fitTransform(viewport: Viewport, board: BoardSize): ViewTransform {
  if (viewport.width === 0 || viewport.height === 0) return { scale: 1, tx: 0, ty: 0 };
  return clampView({ scale: viewport.width / board.width, tx: 0, ty: 0 }, viewport, board);
}

// 화면 좌표 → 논리 좌표. 제스처 콜백은 렌더 클로저가 아니라 스냅샷을 기준으로 계산해야 해서
// view를 인자로 받는 형태로 따로 둔다
function screenToLogical(v: ViewTransform, sx: number, sy: number) {
  return { x: (sx - v.tx) / v.scale, y: (sy - v.ty) / v.scale };
}

// ── 모눈 격자 경로 (논리 좌표, 캔버스 안쪽만) ─────────────────
function buildGridPath(board: BoardSize): SkPath {
  const p = Skia.Path.Make();
  for (let x = 0; x <= board.width; x += GRID_STEP) { p.moveTo(x, 0); p.lineTo(x, board.height); }
  for (let y = 0; y <= board.height; y += GRID_STEP) { p.moveTo(0, y); p.lineTo(board.width, y); }
  return p;
}

// StrokeData(좌표 배열) → SkPath 변환 (렌더링용)
function strokeToSkPath(stroke: StrokeData): SkPath {
  const p = Skia.Path.Make();
  const pts = stroke.points;
  if (pts.length === 0) return p;
  p.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i].x, pts[i].y);
  return p;
}

type Tool = 'select' | 'brush' | 'eraser' | 'text' | 'sticker';

// 하단 시트에서 보여줄 도구 카드(아이콘 + 라벨)
const TOOL_META: { key: Tool; icon: React.ComponentProps<typeof FontAwesome>['name']; label: string }[] = [
  { key: 'select', icon: 'mouse-pointer', label: '선택' },
  { key: 'brush', icon: 'pencil', label: '펜' },
  { key: 'eraser', icon: 'eraser', label: '지우개' },
  { key: 'text', icon: 'font', label: '텍스트' },
  { key: 'sticker', icon: 'smile-o', label: '스티커' },
];

// 획 단위 지우개: 터치 지점에서 이 반경 안에 걸친 획을 통째로 지운다.
// 손가락 굵기라서 화면 px 기준 — 호출부에서 view.scale로 나눠 논리 반경으로 환산한다.
// (줌인하면 논리 반경이 작아져 촘촘한 획도 하나씩 지울 수 있다)
const ERASER_SCREEN_RADIUS = 18;

// 획 하나를 감싸는 사각형. 드래그 중 매 프레임 도는 선분 검사 전에 싼 비교로 먼저 걸러내려고 캐시해 둔다
type StrokeBounds = { minX: number; minY: number; maxX: number; maxY: number };

function strokeBounds(stroke: StrokeData): StrokeBounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

// 점 p와 선분 a—b 사이 거리의 '제곱'. sqrt를 피하려고 제곱으로 돌려주고, 호출부도 임계값을 제곱해서 비교한다
// a와 b가 같은 점이면(점 하나짜리 획) len2가 0이라 t=0 → 그 점까지의 거리로 자연스럽게 떨어진다
function distToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  let t = 0;
  if (len2 > 0) {
    t = ((px - ax) * vx + (py - ay) * vy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
  }
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return dx * dx + dy * dy;
}

// 터치 지점이 획에 닿았는지 — 획의 모든 선분 중 하나라도 임계 거리 안이면 hit.
// x,y와 radius는 전부 논리 단위 (호출부가 화면 좌표/반경을 환산해서 넘긴다)
function isStrokeHit(stroke: StrokeData, bounds: StrokeBounds, x: number, y: number, radius: number): boolean {
  const threshold = radius + stroke.size / 2;
  // 먼저 사각형으로 빠르게 거르기 — 대부분의 획은 여기서 비교 4번에 끝난다
  if (
    x < bounds.minX - threshold || x > bounds.maxX + threshold ||
    y < bounds.minY - threshold || y > bounds.maxY + threshold
  ) return false;

  const pts = stroke.points;
  if (pts.length === 0) return false;
  const thresholdSq = threshold * threshold;
  // 점 하나짜리 획도 검사되도록 i=0에서 자기 자신과의 선분(길이 0)부터 시작한다
  for (let i = 0; i < pts.length; i++) {
    const a = i === 0 ? pts[0] : pts[i - 1];
    const b = pts[i];
    if (distToSegmentSq(x, y, a.x, a.y, b.x, b.y) <= thresholdSq) return true;
  }
  return false;
}

// 캔버스 위 아이템의 위치/크기/회전 — 사진·스티커는 실제 값, 텍스트는 글자 수/폰트 크기로 추정한 값
type Box = { x: number; y: number; width: number; height: number; rotation: number };

// 캔버스에 올라가는 아이템(획/사진/스티커/텍스트) 하나 + 그 항목의 board_items 행 id (아직 insert 중이면 null)
// 배열 순서 = z-order (나중 항목이 위에 그려짐). zIndex 오름차순으로 항상 정렬된 상태를 유지한다(sortByZ)
// — 렌더도 히트테스트(뒤에서부터 훑음)도 이 배열 순서를 그대로 믿고 쓰기 때문
// 사진·스티커는 위치/이동/리사이즈/회전 로직을 완전히 공유하므로 media(MediaData)로 통일
type CanvasItem =
  | { tempId: string; itemId: string | null; zIndex: number; type: 'stroke'; stroke: StrokeData }
  | { tempId: string; itemId: string | null; zIndex: number; type: 'photo' | 'sticker'; media: MediaData }
  | { tempId: string; itemId: string | null; zIndex: number; type: 'text'; text: TextData };

// zIndex 오름차순 정렬. JS sort는 stable이라 zIndex가 같으면 기존 배열 순서(=생성 순서)가 그대로 유지된다
// — 서버에서 온 배열은 z_index, created_at 순으로 이미 정렬돼 있고, 로컬에서 만든 건 항상 뒤에 붙으므로
//   같은 층 안에서는 어느 경로로 들어와도 생성 순서가 되고 순서가 매번 뒤바뀌어 깜빡이지 않는다
function sortByZ(items: CanvasItem[]): CanvasItem[] {
  return [...items].sort((a, b) => a.zIndex - b.zIndex);
}

// 현재 캔버스의 맨 위/맨 아래 층. 새로 만드는 요소는 topZIndex+1, "맨 뒤로"는 bottomZIndex-1 —
// 층 계산은 전부 이 둘로만 한다.
// 빈 캔버스에서도 안전하도록 0을 시드로 둔다 (Math.max(...[])는 -Infinity라 그대로 쓰면 z_index가 깨진다)
function topZIndex(items: CanvasItem[]): number {
  return items.reduce((max, it) => Math.max(max, it.zIndex), 0);
}

function bottomZIndex(items: CanvasItem[]): number {
  return items.reduce((min, it) => Math.min(min, it.zIndex), 0);
}

// 텍스트는 width/height를 저장하지 않아서, 글자 수와 폰트 크기로 대략적인 박스를 추정한다
// (정확한 Skia 폰트 측정 대신 쓰는 단순화 — 한글/전각 문자는 폰트 크기만큼, 영문/숫자는 그보다 좁게 계산)
function estimateTextBox(text: TextData): Box {
  let width = 0;
  for (const ch of text.content) {
    width += ch.charCodeAt(0) > 0x2000 ? text.fontSize : text.fontSize * 0.56;
  }
  width = Math.max(width, text.fontSize * 0.8);
  const height = text.fontSize * 1.3;
  return { x: text.x, y: text.y, width, height, rotation: text.rotation };
}

// 아이템의 현재 박스(위치/크기/회전) — 획은 선택 대상이 아니라 null
function getItemBox(item: CanvasItem): Box | null {
  if (item.type === 'photo' || item.type === 'sticker') return item.media;
  if (item.type === 'text') return estimateTextBox(item.text);
  return null;
}

// board_items 행(서버 형태) → 캔버스 아이템(화면 상태 형태) — 최초 로드와 재연결 시 refetch에서 공통으로 씀
function rowToCanvasItem(row: BoardItemRow): CanvasItem {
  const base = { tempId: row.id, itemId: row.id, zIndex: row.z_index ?? 0 };
  if (row.type === 'stroke') return { ...base, type: 'stroke', stroke: row.data };
  if (row.type === 'text') return { ...base, type: 'text', text: row.data };
  return { ...base, type: row.type, media: row.data };
}

// 새 요소를 놓을 논리 좌표 — 캔버스 한가운데.
// 프리셋마다 캔버스 비율이 달라서 고정 좌표를 쓰면 어떤 비율에선 구석에, 어떤 비율에선 화면 밖에 놓인다
function centerPlacement(board: BoardSize, width: number, height: number) {
  return { x: (board.width - width) / 2, y: (board.height - height) / 2 };
}

// 아이템의 x,y만 바꾼 새 아이템을 만든다 (이동 제스처용)
function withPosition(item: CanvasItem, x: number, y: number): CanvasItem {
  if (item.type === 'text') return { ...item, text: { ...item.text, x, y } };
  if (item.type === 'photo' || item.type === 'sticker') return { ...item, media: { ...item.media, x, y } };
  return item;
}

// board_items.data로 저장할 실제 데이터 (획은 저장 대상 아님)
function getPersistData(item: CanvasItem): MediaData | TextData | null {
  if (item.type === 'text') return item.text;
  if (item.type === 'photo' || item.type === 'sticker') return item.media;
  return null;
}

// ── 사진/스티커 아이템 렌더링 (Skia Image) ─────────────────────
function MediaLayer({ type, media }: { type: 'photo' | 'sticker'; media: MediaData }) {
  const source = type === 'sticker' ? resolveSticker(media.source) : media.source;
  const image = useImage(source ?? undefined);
  if (!image) return null;

  const cx = media.x + media.width / 2;
  const cy = media.y + media.height / 2;

  return (
    <Group
      transform={[
        { translateX: cx }, { translateY: cy },
        { rotate: media.rotation },
        { translateX: -cx }, { translateY: -cy },
      ]}
    >
      <SkiaImage
        image={image}
        x={media.x}
        y={media.y}
        width={media.width}
        height={media.height}
        fit={type === 'sticker' ? 'contain' : 'cover'}
      />
    </Group>
  );
}

// ── 텍스트 아이템 렌더링 (Skia Text) ────────────────────────────
function TextLayer({ text }: { text: TextData }) {
  const font = useFont(resolveTextFont(text.fontFamily), text.fontSize);
  if (!font) return null;

  const box = estimateTextBox(text);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  return (
    <Group
      transform={[
        { translateX: cx }, { translateY: cy },
        { rotate: text.rotation },
        { translateX: -cx }, { translateY: -cy },
      ]}
    >
      <SkiaText x={text.x} y={text.y + text.fontSize * 0.85} text={text.content} font={font} color={text.color} />
    </Group>
  );
}

// 캔버스 좌표(x,y)가 어떤 아이템 위에 있는지(회전 반영) 검사 — 나중에 그려진(위에 있는) 것부터 검사
function hitTestItem(items: CanvasItem[], x: number, y: number): CanvasItem | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    const box = getItemBox(it);
    if (!box) continue;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const dx = x - cx;
    const dy = y - cy;
    const cos = Math.cos(-box.rotation);
    const sin = Math.sin(-box.rotation);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    if (Math.abs(localX) <= box.width / 2 && Math.abs(localY) <= box.height / 2) {
      return it;
    }
  }
  return null;
}

// ── 선택된 아이템의 테두리 + 리사이즈/회전(+텍스트면 수정) 핸들 (Skia 캔버스 위에 얹는 RN 오버레이) ──
// 복사/삭제/z-order는 여기가 아니라 길게 누르기 메뉴(ItemActionMenu)에 있다 —
// 여기 남은 건 전부 "직접 조작" 핸들이고, 수정(연필)만 텍스트 편집기로 들어가는 진입로로 함께 둔다
// box는 논리 좌표, 렌더는 화면 좌표 — view로 환산한다. 핸들 자체는 손가락 크기라 배율과 무관하게 고정 px.
// 제스처의 translation도 화면 px라서 논리 델타로 쓰려면 scale로 나눠야 한다.
function ItemHandles({
  box,
  view,
  onLiveChange,
  onCommit,
  onEdit,
}: {
  box: Box;
  view: ViewTransform;
  onLiveChange: (next: Box) => void;
  onCommit: () => void;
  onEdit?: () => void;
}) {
  // 리사이즈: 중심을 고정하고, 반대쪽 코너까지의 로컬(회전 반영) 거리 비율로 균등 스케일
  const resizeStartRef = useRef<Box | null>(null);
  const resizePan = Gesture.Pan()
    .runOnJS(true)
    .onBegin(() => { resizeStartRef.current = box; })
    .onUpdate((e) => {
      const orig = resizeStartRef.current;
      if (!orig) return;
      const origCx = orig.x + orig.width / 2;
      const origCy = orig.y + orig.height / 2;
      const cornerX = orig.x + orig.width + e.translationX / view.scale;
      const cornerY = orig.y + orig.height + e.translationY / view.scale;
      const dx = cornerX - origCx;
      const dy = cornerY - origCy;
      const cos = Math.cos(-orig.rotation);
      const sin = Math.sin(-orig.rotation);
      const localDist = Math.hypot(dx * cos - dy * sin, dx * sin + dy * cos);
      const origLocalDist = Math.hypot(orig.width / 2, orig.height / 2);
      const scale = Math.min(Math.max(localDist / origLocalDist, 0.25), 6);
      const width = orig.width * scale;
      const height = orig.height * scale;
      onLiveChange({ ...orig, x: origCx - width / 2, y: origCy - height / 2, width, height });
    })
    .onEnd(() => {
      resizeStartRef.current = null;
      onCommit();
    });

  // 회전: 중심 기준, 회전 핸들의 새 위치가 가리키는 각도로 설정
  const rotateStartRef = useRef<Box | null>(null);
  const rotatePan = Gesture.Pan()
    .runOnJS(true)
    .onBegin(() => { rotateStartRef.current = box; })
    .onUpdate((e) => {
      const orig = rotateStartRef.current;
      if (!orig) return;
      const origCx = orig.x + orig.width / 2;
      const origCy = orig.y + orig.height / 2;
      // ROTATE_GAP은 화면 px라 논리 반지름에 더하려면 환산해야 한다
      const r = orig.height / 2 + ROTATE_GAP / view.scale;
      const handleX = origCx + r * Math.sin(orig.rotation) + e.translationX / view.scale;
      const handleY = origCy - r * Math.cos(orig.rotation) + e.translationY / view.scale;
      const rotation = Math.atan2(handleX - origCx, -(handleY - origCy));
      onLiveChange({ ...orig, rotation });
    })
    .onEnd(() => {
      rotateStartRef.current = null;
      onCommit();
    });

  // 논리 → 화면. 회전은 배율과 무관하므로 각도는 그대로 쓴다
  const sx = view.tx + box.x * view.scale;
  const sy = view.ty + box.y * view.scale;
  const sw = box.width * view.scale;
  const sh = box.height * view.scale;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.selectionBox,
        { left: sx, top: sy, width: sw, height: sh, transform: [{ rotate: `${box.rotation}rad` }] },
      ]}
    >
      <GestureDetector gesture={resizePan}>
        <View style={[styles.handle, { left: sw - 11, top: sh - 11 }]} />
      </GestureDetector>
      <GestureDetector gesture={rotatePan}>
        <View style={[styles.handle, styles.rotateHandle, { left: sw / 2 - 11, top: -(ROTATE_GAP + 11) }]}>
          <FontAwesome name="repeat" size={11} color={colors.white} />
        </View>
      </GestureDetector>
      {onEdit && (
        <Pressable onPress={onEdit} style={[styles.handle, styles.rotateHandle, { left: -11, top: -11 }]}>
          <FontAwesome name="pencil" size={11} color={colors.white} />
        </Pressable>
      )}
    </View>
  );
}

// ── 다른 참여자가 선택 중인 요소 표시 (읽기 전용 오버레이) ──────────────
// 내 선택(ItemHandles)은 점선 + 조작 핸들, 남의 선택은 그 사람 색 실선 + 이름표로 구분한다.
// presence는 board_items 행 id로 실려 오므로 tempId가 아니라 itemId로 찾아야 한다.
// 획(stroke)은 getItemBox가 박스를 못 내주므로 빠진다 — 내 선택도 같은 이유로 핸들이 안 붙으니 동작은 일관된다.
function PeerSelectionBoxes({
  items,
  peers,
  view,
}: {
  items: CanvasItem[];
  peers: Map<string, PresencePeer>;
  view: ViewTransform;
}) {
  const boxes: { itemId: string; peer: PresencePeer; box: Box }[] = [];
  for (const [itemId, peer] of peers) {
    // presence가 realtime INSERT보다 먼저 도착했거나 이미 지워진 요소일 수 있다
    const item = items.find((it) => it.itemId === itemId);
    if (!item) continue;
    const box = getItemBox(item);
    if (!box) continue;
    boxes.push({ itemId, peer, box });
  }
  if (boxes.length === 0) return null;

  return (
    <>
      {boxes.map(({ itemId, peer, box }) => {
        // 논리 → 화면. ItemHandles와 같은 환산이라 줌/팬 중에도 요소에 붙어 따라간다
        const sx = view.tx + box.x * view.scale;
        const sy = view.ty + box.y * view.scale;
        const sw = box.width * view.scale;
        const sh = box.height * view.scale;
        return (
          <View
            key={itemId}
            // 남의 선택은 조작 대상이 아니다 — 내 터치를 가로채면 그 요소를 아예 못 집게 된다
            pointerEvents="none"
            style={[
              styles.peerBox,
              {
                left: sx, top: sy, width: sw, height: sh,
                borderColor: peer.color,
                transform: [{ rotate: `${box.rotation}rad` }],
              },
            ]}
          >
            <View style={[styles.peerLabel, { backgroundColor: peer.color }]}>
              <Text style={styles.peerLabelText} numberOfLines={1}>{peer.displayName}</Text>
            </View>
          </View>
        );
      })}
    </>
  );
}

// ── 길게 누르기로 뜨는 액션 메뉴 (복사/삭제/맨 앞으로/맨 뒤로) ──
// 위치는 호출부에서 캔버스 안쪽으로 보정(clamp)한 값을 그대로 받는다
function ItemActionMenu({
  left, top, onAction,
}: {
  left: number;
  top: number;
  onAction: (action: MenuAction) => void;
}) {
  return (
    <View style={[styles.actionMenu, { left, top }]}>
      {MENU_ACTIONS.map((a) => (
        <Pressable
          key={a.key}
          onPress={() => onAction(a.key)}
          style={({ pressed }) => [styles.actionMenuRow, pressed && styles.actionMenuRowPressed]}
        >
          <Text style={[styles.actionMenuText, a.danger && styles.actionMenuTextDanger]}>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// ── 왼쪽 툴바 버튼 ───────────────────────────────────────────
function ToolBtn({
  icon, active, onPress,
}: {
  icon: React.ComponentProps<typeof FontAwesome>['name'];
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable style={[styles.toolBtn, active && styles.toolBtnActive]} onPress={onPress}>
      <FontAwesome name={icon} size={17} color={active ? colors.primary : colors.textSub} />
    </Pressable>
  );
}

// ── 메인 화면 ─────────────────────────────────────────────────
export default function BoardEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  // 'new' 보드는 세션 내에서 고정된 ID를 생성
  const resolvedId = useRef(
    id === 'new' ? `board_${Date.now()}` : (id ?? 'unknown')
  ).current;

  const boardTitle = id === 'new'
    ? `새 보드 · ${todayLabel()}`
    : `보드 · ${resolvedId.slice(-6)}`;

  // ── 드로잉 상태 ───────────────────────────────────────────
  const [items, setItems] = useState<CanvasItem[]>([]);
  const [activePath, setActivePath] = useState<SkPath | null>(null);
  // 현재 획의 좌표를 ref로 수집 (리렌더 불필요)
  const activePointsRef = useRef<{ x: number; y: number }[]>([]);

  // items의 최신 값을 비동기 콜백(사진 업로드 완료 시 등)에서 읽기 위한 ref
  const itemsRef = useRef<CanvasItem[]>([]);
  useEffect(() => { itemsRef.current = items; }, [items]);

  // 선택된 아이템(select 도구일 때만 의미 있음) + 이동 중인 항목의 시작 스냅샷
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const dragRef = useRef<{ tempId: string; itemId: string | null; origItem: CanvasItem } | null>(null);

  // 길게 누르기로 연 액션 메뉴 — x,y는 요소 기준 논리 좌표이고, 표시 위치는 렌더 시 화면 좌표로 바꿔 보정한다
  const [menu, setMenu] = useState<{ tempId: string; x: number; y: number } | null>(null);

  // 캔버스를 그릴 화면 영역의 실측 크기 (오버레이들의 좌표계 = styles.main 기준이라 여기서 잰다)
  const [viewport, setViewport] = useState({ width: 0, height: 0 });

  // 이 보드의 고정 논리 캔버스 크기. 값이 올 때까지는 기본 프리셋(다이어리)으로 그린다 —
  // 08_canvas_size.sql의 컬럼 default와 같은 값이라 잠깐 다른 비율이 보였다가 바뀌는 일이 거의 없다
  const [board, setBoard] = useState<BoardSize>({
    width: DEFAULT_CANVAS_PRESET.width,
    height: DEFAULT_CANVAS_PRESET.height,
  });

  useEffect(() => {
    if (id === 'new') return; // 아직 boards 행이 없는 임시 보드
    supabase
      .from('boards')
      .select('canvas_width, canvas_height')
      .eq('id', resolvedId)
      .single()
      .then(({ data }) => {
        if (data?.canvas_width && data?.canvas_height) {
          setBoard({ width: data.canvas_width, height: data.canvas_height });
        }
      });
  }, [resolvedId]);

  // 이 보드를 뷰포트에 딱 맞춘 상태 — 줌 한계와 더블탭 리셋의 기준점
  const fit = useMemo(() => fitTransform(viewport, board), [viewport, board]);

  // 논리 캔버스를 화면에 얹는 변환. 렌더와 입력이 전부 이 하나를 본다.
  // 기기별 개인 뷰 상태라서 Supabase realtime으로 내보내지 않는다 — 내 배율과 친구 배율은 따로 놀아야 정상
  const [view, setView] = useState<ViewTransform>({ scale: 1, tx: 0, ty: 0 });

  // 뷰포트나 보드 크기가 정해지거나 바뀌면(최초 레이아웃, 보드 로드, 화면 회전) fit 상태로 돌린다
  useEffect(() => { setView(fit); }, [fit]);

  // 제스처 콜백이 "지금" 값을 동기적으로 읽어야 해서 ref로도 들고 있는다
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);

  // 화면 좌표 → 논리 좌표. 브러시·히트테스트·요소 배치·드래그 델타가 전부 이걸 통과해야 한다 —
  // 한 군데라도 빠지면 그림이 엉뚱한 데 찍히거나 탭이 안 먹는 오프셋 버그가 난다
  function toLogical(sx: number, sy: number) {
    return screenToLogical(view, sx, sy);
  }

  // 지우개로 지운 획들. items에서 바로 빼지 않는 이유: removeItem이 itemsRef에서 대상을 찾아 지우므로
  // 미리 빼면 no-op이 된다. 대신 렌더와 히트테스트에서만 제외해 화면에서는 즉시 사라지게 하고,
  // 실제 삭제(=서버 요청)는 손을 뗄 때 모아서 처리한다 — 드래그 중 delete 요청이 폭주하지 않게.
  // hidden: 화면에서 감춘 전부(삭제 요청이 도는 중인 것 포함) / pending: 이번 드래그에서 아직 flush 안 한 것
  const [erasing, setErasing] = useState<Set<string>>(new Set());
  const erasedHiddenRef = useRef<Set<string>>(new Set());
  const erasePendingRef = useRef<string[]>([]);

  // 현재 로그인한 유저 id (board_items.author_id로 씀, realtime INSERT에서 내가 만든 것 걸러내는 데도 씀)
  const authorIdRef = useRef<string | null>(null);
  // presence는 userId를 채널 키로 쓰고 표시 이름도 실어 보내야 해서, ref와 별개로 state로도 들고 있는다
  // (ref만으로는 auth가 풀린 시점에 리렌더가 안 일어나 presence 구독이 시작되지 않는다)
  const [me, setMe] = useState<{ userId: string; displayName: string } | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      authorIdRef.current = user?.id ?? null;
      if (user) setMe({ userId: user.id, displayName: displayNameFromEmail(user.email) });
    });
  }, []);

  // ── 실시간 선택 표시 (presence) ────────────────────────────
  // 로컬 선택은 tempId로 관리하지만, 남의 화면에서 같은 요소를 가리키려면 board_items 행 id여야 한다.
  // 아직 insert 응답을 못 받은 요소(itemId 없음)는 남에게 보이지도 않으므로 방송하지 않는다
  const selectedItemIdForPresence =
    (selectedId ? items.find((it) => it.tempId === selectedId)?.itemId : null) ?? null;

  // 선택이 바뀌는 모든 경로가 setSelectedId 하나를 거치므로, 여기 파생값만 물려두면
  // 선택/교체/해제/삭제가 전부 자동으로 방송된다 (경로마다 track을 부를 필요 없음)
  const otherSelections = useBoardPresence({
    boardId: resolvedId,
    userId: me?.userId ?? null,
    displayName: me?.displayName ?? '',
    selectedItemId: selectedItemIdForPresence,
    enabled: id !== 'new', // 아직 boards 행이 없는 임시 보드는 같이 볼 사람도 없다
  });

  // itemId별로 내가 방금 UPDATE를 보낸 시각 — realtime UPDATE echo(내가 보낸 게 그대로 되돌아온 것) 억제용
  // board_items.author_id는 그 행을 "누가 만들었는지"(고정값)라서 UPDATE는 author_id로 내 것 여부를 못 가른다
  // (다른 사람이 만든 요소를 내가 옮기면 author_id는 원작성자로 그대로 남아있음) — 그래서 시간 기반으로 판단한다
  const lastLocalSendRef = useRef<Map<string, number>>(new Map());
  function markLocalSend(itemId: string) {
    lastLocalSendRef.current.set(itemId, Date.now());
  }

  // ── 브러시 설정 ───────────────────────────────────────────
  const [tool, setTool] = useState<Tool>('brush');
  const [brushColor, setBrushColor] = useState(PALETTE[0]);
  const [brushSize, setBrushSize] = useState(SIZES[1]);
  const [toolsOpen, setToolsOpen] = useState(false);

  // ── 스티커 피커 ────────────────────────────────────────────
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  const [stickerCategory, setStickerCategory] = useState(STICKER_CATEGORIES[0]?.key ?? '');
  const activeCategory = STICKER_CATEGORIES.find((c) => c.key === stickerCategory) ?? STICKER_CATEGORIES[0];

  function openStickerPicker() {
    setTool('sticker');
    setToolsOpen(false);
    setTextEditorOpen(false);
    setStickerPickerOpen(true);
  }

  // ── 텍스트 편집기(새로 추가 / 기존 텍스트 수정 공용) ────────
  const [textEditorOpen, setTextEditorOpen] = useState(false);
  const [textEditTempId, setTextEditTempId] = useState<string | null>(null); // null이면 새로 추가
  const [draftContent, setDraftContent] = useState('');
  const [draftFontKey, setDraftFontKey] = useState<TextFontKey>('default');
  const [draftFontSize, setDraftFontSize] = useState(TEXT_SIZE_DEFAULT);
  const [draftColor, setDraftColor] = useState(PALETTE[0]);

  function openTextEditorCreate() {
    setTool('text');
    setToolsOpen(false);
    setStickerPickerOpen(false);
    setTextEditTempId(null);
    setDraftContent('');
    setDraftFontKey('default');
    setDraftFontSize(TEXT_SIZE_DEFAULT);
    setDraftColor(PALETTE[0]);
    setTextEditorOpen(true);
  }

  function openTextEditorEdit(item: CanvasItem) {
    if (item.type !== 'text') return;
    setTextEditTempId(item.tempId);
    setDraftContent(item.text.content);
    setDraftFontKey(item.text.fontFamily as TextFontKey);
    setDraftFontSize(item.text.fontSize);
    setDraftColor(item.text.color);
    setTextEditorOpen(true);
  }

  const brushIndex = SIZES.indexOf(brushSize);
  const brushPct = (brushIndex / (SIZES.length - 1)) * 100;
  function brushDown() {
    if (brushIndex > 0) setBrushSize(SIZES[brushIndex - 1]);
  }
  function brushUp() {
    if (brushIndex < SIZES.length - 1) setBrushSize(SIZES[brushIndex + 1]);
  }

  // ── 저장 상태 ─────────────────────────────────────────────
  const [saveLabel, setSaveLabel] = useState<'저장' | '저장됨 ✓'>('저장');

  // 획별 bounding box 캐시 — 지우개 드래그 중 프레임마다 다시 계산하지 않으려고 items가 바뀔 때만 만든다
  const strokeBoundsMap = useMemo(() => {
    const map = new Map<string, StrokeBounds>();
    for (const it of items) {
      if (it.type === 'stroke') map.set(it.tempId, strokeBounds(it.stroke));
    }
    return map;
  }, [items]);

  // ── 렌더링용 (stroke만 SkPath로 미리 변환, 나머지는 그대로 전달) ──
  // 지우개로 방금 지운 획은 아직 items에 남아있지만 화면에서는 빼서 즉시 지워진 것처럼 보이게 한다
  const renderedItems = useMemo(
    () => items.filter((it) => !erasing.has(it.tempId)).map((it) => {
      if (it.type === 'stroke') {
        return { key: it.tempId, type: 'stroke' as const, skPath: strokeToSkPath(it.stroke), color: it.stroke.color, size: it.stroke.size };
      }
      if (it.type === 'text') {
        return { key: it.tempId, type: 'text' as const, text: it.text };
      }
      return { key: it.tempId, type: it.type, media: it.media };
    }),
    [items, erasing],
  );

  const gridPath = useMemo(() => buildGridPath(board), [board]);

  // ── 마운트 시 board_items(획+사진+스티커+텍스트)에서 캔버스 항목 불러오기 ──
  useEffect(() => {
    if (id === 'new') return; // 새 보드는 불러올 데이터 없음
    loadBoardItems(resolvedId).then((rows) => {
      if (rows.length === 0) return;
      setItems(rows.map(rowToCanvasItem));
    });
  }, [resolvedId]);

  // ── board_items 실시간 구독 (다른 사람이 그리거나 지운/옮긴 것을 반영) ──
  // 채널이 CHANNEL_ERROR/TIMED_OUT/CLOSED로 끊기면 자동 재구독하고, 재구독 시 서버 최신 상태를
  // 한 번 다시 불러와서 끊긴 동안 놓친 변경분을 반영한다. 앱이 백그라운드→포그라운드로 돌아올 때도 같은 방식으로 확인한다.
  useEffect(() => {
    if (id === 'new') return; // 실제 보드가 아니면 구독할 board_id가 없음

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let hasSubscribedOnce = false;

    // 끊겼다가 다시 붙었을 때 놓친 INSERT/UPDATE/DELETE를 서버 최신 상태로 반영
    // (아직 insert 응답을 못 받은 로컬 전용 항목(itemId 없음)은 덮어쓰지 않고 그대로 유지)
    async function refetchAndMerge() {
      const rows = await loadBoardItems(resolvedId);
      if (cancelled) return;
      const serverItems = rows.map(rowToCanvasItem);
      setItems((prev) => {
        const localOnly = prev.filter((it) => !it.itemId);
        return sortByZ([...serverItems, ...localOnly]);
      });
    }

    function scheduleReconnect() {
      if (cancelled || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (cancelled) return;
        if (channel) supabase.removeChannel(channel);
        connect();
      }, 2000);
    }

    function connect() {
      channel = supabase
        .channel(`board-items-${resolvedId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'board_items', filter: `board_id=eq.${resolvedId}` },
          (payload) => {
            const row = payload.new as { id: string; type: string; author_id: string; data: StrokeData | MediaData | TextData };
            if (row.author_id === authorIdRef.current) return; // 내가 그린/올린 건 이미 로컬에 렌더돼 있음
            if (row.type !== 'stroke' && row.type !== 'photo' && row.type !== 'sticker' && row.type !== 'text') return;
            // 최초 로드/재연결 refetch와 완전히 같은 변환 함수를 써서 itemId 설정이 세 경로에서 절대 어긋나지 않게 한다
            // 재연결 refetch로 이미 들어와 있는 행이면(같은 itemId) 중복 추가하지 않는다
            setItems((prev) =>
              prev.some((it) => it.itemId === row.id)
                ? prev
                : sortByZ([...prev, rowToCanvasItem(row as unknown as BoardItemRow)]),
            );
          },
        )
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'board_items', filter: `board_id=eq.${resolvedId}` },
          (payload) => {
            const row = payload.old as { id: string };
            setItems((prev) => prev.filter((it) => it.itemId !== row.id));
          },
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'board_items', filter: `board_id=eq.${resolvedId}` },
          (payload) => {
            // 이동/리사이즈/회전/텍스트수정 + z-order 변경이 UPDATE로 온다
            // (z-order는 획에도 걸리므로, 획이 UPDATE로 들어오는 경우는 z_index 변경뿐이다)
            const row = payload.new as { id: string; type: string; data: MediaData | TextData; z_index: number };
            // author_id는 원작성자(고정값)라 "누가 지금 옮겼는지"와 무관 — 내가 방금 보낸 전송의 echo인지는
            // 시간 기반(markLocalSend)으로 판단한다. 이래야 다른 사람이 내가 만든 요소를 옮겨도 정상 반영된다.
            const lastSent = lastLocalSendRef.current.get(row.id);
            if (lastSent && Date.now() - lastSent < ECHO_SUPPRESS_MS) return;
            const zIndex = row.z_index ?? 0;
            setItems((prev) =>
              sortByZ(
                prev.map((it) => {
                  if (it.itemId !== row.id) return it;
                  if (it.type === 'photo' || it.type === 'sticker') return { ...it, zIndex, media: row.data as MediaData };
                  if (it.type === 'text') return { ...it, zIndex, text: row.data as TextData };
                  return { ...it, zIndex }; // 획 — 바뀔 수 있는 건 z_index뿐
                }),
              ),
            );
          },
        )
        .subscribe((status) => {
          console.log(`[realtime] board-items-${resolvedId}: ${status}`);
          if (status === 'SUBSCRIBED') {
            if (hasSubscribedOnce) refetchAndMerge(); // 재연결된 경우에만 — 최초 연결은 마운트 로드가 이미 처리함
            hasSubscribedOnce = true;
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            scheduleReconnect();
          }
        });
    }

    connect();

    // 백그라운드에 있다가 앱이 다시 포그라운드로 올 때 채널이 죽어있으면 재연결, 살아있으면 놓친 변경분만 확인
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !channel) return;
      if (channel.state !== 'joined') {
        supabase.removeChannel(channel);
        connect();
      } else {
        refetchAndMerge();
      }
    });

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      appStateSub.remove();
      if (channel) supabase.removeChannel(channel);
    };
  }, [resolvedId]);

  // ── 획 단위 지우개 ──────────────────────────────────────────
  // 터치 지점에 걸린 브러시 획을 찾아 "지워질 예정" 목록에 넣는다 (사진·스티커·텍스트는 대상 아님).
  // 여기서는 화면에서만 감추고, 실제 삭제는 손을 뗄 때 eraseFlush가 한다.
  // 인자는 화면 좌표 — 논리 좌표와 논리 반경으로 환산해서 검사한다
  function eraseAt(screenX: number, screenY: number) {
    const { x, y } = toLogical(screenX, screenY);
    const radius = ERASER_SCREEN_RADIUS / view.scale;
    const hidden = erasedHiddenRef.current;
    const found: string[] = [];
    for (const it of itemsRef.current) {
      if (it.type !== 'stroke') continue;
      if (hidden.has(it.tempId)) continue; // 이미 지운 획 — 다시 검사하지도, 중복 삭제하지도 않는다
      const bounds = strokeBoundsMap.get(it.tempId);
      if (!bounds) continue;
      if (isStrokeHit(it.stroke, bounds, x, y, radius)) {
        hidden.add(it.tempId);
        erasePendingRef.current.push(it.tempId);
        found.push(it.tempId);
      }
    }
    if (found.length > 0) {
      setErasing((prev) => {
        const next = new Set(prev);
        for (const id of found) next.add(id);
        return next;
      });
    }
  }

  // 손을 뗄 때 모아둔 획을 실제로 삭제한다. removeItem을 순차로 await 해서 요청 간격이 자연히 벌어지고
  // (=한 번에 하나), 삭제/롤백/realtime 전파는 기존 로직을 그대로 쓴다.
  // removeItem의 로컬 제거는 filter라 순서를 바꾸지 않으므로 zIndex 정렬 불변식도 그대로 유지된다.
  // 감춤 해제는 각 획이 실제로 처리된 뒤에 하나씩 — 한꺼번에 풀면 아직 안 지워진 획들이 잠깐 되살아나 깜빡인다.
  // (삭제가 실패해 removeItem이 롤백한 경우엔 이 시점에 다시 보이는 게 맞다)
  // 지우기를 확정하지 않고 되돌린다 — 두 번째 손가락이 올라와 이 제스처가 줌/팬에 자리를 내줄 때 쓴다.
  // 감춘 것만 되살리고 삭제 요청은 보내지 않는다 (아직 아무것도 안 보냈으므로 서버 정리도 필요 없다)
  function eraseCancel() {
    const ids = erasePendingRef.current;
    if (ids.length === 0) return;
    erasePendingRef.current = [];
    for (const tempId of ids) erasedHiddenRef.current.delete(tempId);
    setErasing((prev) => {
      const next = new Set(prev);
      for (const tempId of ids) next.delete(tempId);
      return next;
    });
  }

  async function eraseFlush() {
    const ids = erasePendingRef.current;
    if (ids.length === 0) return;
    erasePendingRef.current = [];
    for (const tempId of ids) {
      await removeItem(tempId);
      erasedHiddenRef.current.delete(tempId);
      setErasing((prev) => {
        const next = new Set(prev);
        next.delete(tempId);
        return next;
      });
    }
  }

  // ── Pan 제스처 (기존 드로잉 로직 유지 + select 도구일 때 아이템 이동 추가) ──
  // maxPointers(1): 두 손가락이 올라오면 이 제스처는 빠지고 줌/팬 쪽이 받는다
  const pan = Gesture.Pan()
    .runOnJS(true)
    .maxPointers(1)
    .onBegin((e) => {
      if (tool === 'eraser') {
        eraseAt(e.x, e.y); // 탭만 해도 그 자리의 획이 지워지도록 시작 지점부터 검사
        return;
      }
      if (tool === 'select') {
        const lp = toLogical(e.x, e.y);
        const hit = hitTestItem(itemsRef.current, lp.x, lp.y);
        if (hit) {
          // 원인 추적용: 선택된 아이템의 itemId가 실제로 채워져 있는지 매번 확인
          console.log(`[realtime] 선택됨 — tempId=${hit.tempId} itemId=${hit.itemId} type=${hit.type}`);
          setSelectedId(hit.tempId);
          dragRef.current = { tempId: hit.tempId, itemId: hit.itemId, origItem: hit };
        } else {
          setSelectedId(null);
          dragRef.current = null;
        }
        return;
      }
      if (tool !== 'brush') return;
      // 획은 논리 좌표로 쌓는다 — 저장되는 값이자 다른 기기가 그대로 받아 그리는 값
      const lp = toLogical(e.x, e.y);
      const p = Skia.Path.Make();
      p.moveTo(lp.x, lp.y);
      setActivePath(p);
      activePointsRef.current = [{ x: lp.x, y: lp.y }];
    })
    .onUpdate((e) => {
      if (tool === 'eraser') {
        eraseAt(e.x, e.y); // 손가락이 지나간 자리의 획을 연속으로 지운다
        return;
      }
      if (tool === 'select') {
        const d = dragRef.current;
        if (!d) return;
        const origBox = getItemBox(d.origItem);
        if (!origBox) return;
        // translation은 화면 px — 논리 델타로 환산해야 배율이 달라도 손가락을 그대로 따라온다
        const nx = origBox.x + e.translationX / view.scale;
        const ny = origBox.y + e.translationY / view.scale;
        // 60fps 로컬 렌더 + throttle된 서버 전송은 handleItemLiveChange가 공통으로 처리
        handleItemLiveChange(d.tempId, { ...origBox, x: nx, y: ny });
        return;
      }
      if (tool !== 'brush') return;
      const lp = toLogical(e.x, e.y);
      activePointsRef.current.push({ x: lp.x, y: lp.y });
      setActivePath((prev) => {
        if (!prev) return prev;
        prev.lineTo(lp.x, lp.y);
        return prev.copy();
      });
    })
    .onEnd((e) => {
      if (tool === 'eraser') return; // 삭제 확정은 onFinalize에서 — 탭(=pan 미활성)일 때도 반드시 돌아야 하므로
      if (tool === 'select') {
        const d = dragRef.current;
        dragRef.current = null;
        const moved = Math.abs(e.translationX) > 1 || Math.abs(e.translationY) > 1;
        if (d && moved) {
          if (!d.itemId) {
            console.warn(`[realtime] itemId 없음 — 이동 확정 전송 스킵 (tempId=${d.tempId}, type=${d.origItem.type})`);
          } else {
            // throttle에 밀려있던 오래된 전송은 버리고, 지금 이 최종 위치를 확정 전송한다
            cancelThrottle();
            const origBox = getItemBox(d.origItem);
            if (origBox) {
              const finalItem = withPosition(
                d.origItem,
                origBox.x + e.translationX / view.scale,
                origBox.y + e.translationY / view.scale,
              );
              const data = getPersistData(finalItem);
              if (data) {
                markLocalSend(d.itemId);
                updateBoardItem(d.itemId, data);
              }
            }
          }
        }
        return;
      }
      if (tool !== 'brush') return;
      const pts = activePointsRef.current;
      if (pts.length > 0) {
        const newStroke: StrokeData = {
          points: [...pts],
          color: brushColor,
          size: brushSize,
        };
        const tempId = `${Date.now()}-${Math.random()}`;
        // 새로 만드는 건 맨 위 층에 올린다 — 여기서 정한 값을 그대로 insert에 넘겨 로컬/서버/원격이 같은 층을 본다
        const zIndex = topZIndex(itemsRef.current) + 1;
        setItems((prev) => sortByZ([...prev, { tempId, itemId: null, zIndex, type: 'stroke', stroke: newStroke }]));

        // 획 하나가 끝나는 즉시 board_items에 저장 → 다른 사람 화면엔 realtime 구독으로 반영됨
        if (id !== 'new' && authorIdRef.current) {
          insertStrokeItem(resolvedId, authorIdRef.current, newStroke, zIndex).then((itemId) => {
            if (!itemId) return;
            setItems((prev) =>
              prev.map((it) => (it.tempId === tempId ? { ...it, itemId } : it)),
            );
          });
        }
      }
      activePointsRef.current = [];
      setActivePath(null);
    })
    // 두 번째 손가락이 올라오면 이 제스처는 취소되고 줌/팬이 받는다. onBegin에서 이미 감춘 획이 있으면
    // 삭제하지 않고 되돌린다 — 안 그러면 지우개 모드에서 두 손가락 줌을 할 때마다
    // 첫 손가락이 닿았던 획이 딸려 지워진다
    .onTouchesDown((e) => {
      if (e.numberOfTouches > 1) eraseCancel();
    })
    // onEnd는 pan이 활성화된 경우에만 불린다 — 제자리 탭으로 지웠을 때도 삭제가 확정되도록 여기서 flush한다.
    // 위에서 취소됐으면 모아둔 게 비어 있어 이 호출은 아무것도 하지 않는다
    .onFinalize(() => {
      if (tool === 'eraser') eraseFlush();
      // 그리다가 두 손가락으로 넘어가 취소된 경우 그리던 획이 화면에 남지 않게 정리한다
      if (tool === 'brush') setActivePath(null);
    });

  // ── LongPress 제스처 (요소 위에서 길게 누르면 액션 메뉴) ──
  // maxDistance 덕분에 손가락이 조금이라도 움직이면 long-press가 실패하고 pan(이동)만 남는다 —
  // 거리 추적을 따로 하지 않아도 "움직였으면 메뉴 대신 이동"이 성립한다
  const longPress = Gesture.LongPress()
    .minDuration(LONG_PRESS_MS)
    .maxDistance(LONG_PRESS_MAX_DIST)
    .runOnJS(true)
    .onStart((e) => {
      if (tool !== 'select') return;
      const lp = toLogical(e.x, e.y);
      const hit = hitTestItem(itemsRef.current, lp.x, lp.y);
      if (!hit) return;
      const box = getItemBox(hit);
      if (!box) return; // 획은 선택 대상이 아님
      setSelectedId(hit.tempId);
      // 요소 좌하단을 논리 좌표로 기억해 둔다 — 화면 간격(MENU_GAP)은 렌더할 때 화면 단위로 더한다
      setMenu({ tempId: hit.tempId, x: box.x, y: box.y + box.height });
    });

  // ── 줌/팬 (두 손가락) ───────────────────────────────────────
  // 핀치와 두 손가락 팬은 동시에 인식되므로 각자 setView를 하면 서로 덮어쓴다.
  // 그래서 제스처 시작 시점의 기준(start/focal/anchor)을 한 번만 잡아두고, 각 제스처는
  // 자기 몫(배율 / 이동량)만 ref에 적어 넣은 뒤 applyViewGesture가 둘을 합쳐 한 번에 반영한다.
  const viewGestureRef = useRef<{
    start: ViewTransform;
    focal: { x: number; y: number };
    anchor: { x: number; y: number }; // 초점 아래의 논리 좌표 — 확대/축소해도 이 점이 화면에서 안 움직여야 한다
  } | null>(null);
  const pinchScaleRef = useRef(1);
  const twoPanDeltaRef = useRef({ x: 0, y: 0 });
  const pinchOnRef = useRef(false);
  const twoPanOnRef = useRef(false);

  // 먼저 활성화된 쪽이 기준을 잡는다 (핀치와 팬이 거의 동시에 들어오므로 한쪽만)
  function beginViewGesture(focalX: number, focalY: number) {
    if (viewGestureRef.current) return;
    const start = viewRef.current;
    viewGestureRef.current = {
      start,
      focal: { x: focalX, y: focalY },
      anchor: screenToLogical(start, focalX, focalY),
    };
    pinchScaleRef.current = 1;
    twoPanDeltaRef.current = { x: 0, y: 0 };
  }

  // 두 제스처가 모두 끝나야 기준을 버린다 — 한쪽이 먼저 끝났다고 지우면 남은 쪽 계산이 깨진다
  function releaseViewGesture() {
    if (!pinchOnRef.current && !twoPanOnRef.current) viewGestureRef.current = null;
  }

  function applyViewGesture() {
    const g = viewGestureRef.current;
    if (!g) return;
    const scale = clamp(g.start.scale * pinchScaleRef.current, fit.scale * ZOOM_MIN, fit.scale * ZOOM_MAX);
    const d = twoPanDeltaRef.current;
    // 초점 아래 논리 좌표(anchor)가 화면에서 제자리에 있도록 t를 다시 잡는다.
    // 이걸 안 하면 항상 좌상단 기준으로 확대돼 손가락 사이 지점이 튄다
    setView(clampView({
      scale,
      tx: g.focal.x + d.x - g.anchor.x * scale,
      ty: g.focal.y + d.y - g.anchor.y * scale,
    }, viewport, board));
  }

  // 배율은 활성화 시점 대비로 센다 — onStart의 e.scale이 이미 1이 아닐 수 있다
  const pinchBaseRef = useRef(1);
  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onStart((e) => {
      pinchOnRef.current = true;
      pinchBaseRef.current = e.scale || 1;
      beginViewGesture(e.focalX, e.focalY);
    })
    .onUpdate((e) => {
      pinchScaleRef.current = e.scale / pinchBaseRef.current;
      applyViewGesture();
    })
    .onFinalize(() => { pinchOnRef.current = false; releaseViewGesture(); });

  // 이동량도 활성화 시점 대비로 센다 — translation은 첫 터치부터 누적돼 있어서 그대로 쓰면 튄다
  const twoPanBaseRef = useRef({ x: 0, y: 0 });
  const twoFingerPan = Gesture.Pan()
    .runOnJS(true)
    .minPointers(2)
    .maxPointers(2)
    .onStart((e) => {
      twoPanOnRef.current = true;
      twoPanBaseRef.current = { x: e.translationX, y: e.translationY };
      beginViewGesture(e.x, e.y);
    })
    .onUpdate((e) => {
      twoPanDeltaRef.current = {
        x: e.translationX - twoPanBaseRef.current.x,
        y: e.translationY - twoPanBaseRef.current.y,
      };
      applyViewGesture();
    })
    .onFinalize(() => { twoPanOnRef.current = false; releaseViewGesture(); });

  // 더블탭: 확대돼 있으면 fit으로 리셋, 아니면 탭 지점 기준 한 단계 확대.
  // 지우개 모드에서는 제외한다 — 한 손가락 탭이 곧 삭제라, 두 번 탭하면 지워놓고 줌까지 하게 된다
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .runOnJS(true)
    .onEnd((e) => {
      if (tool === 'eraser') return;
      const cur = viewRef.current;
      if (cur.scale > fit.scale * ZOOMED_IN_EPSILON) {
        setView(fit);
        return;
      }
      const scale = clamp(fit.scale * DOUBLE_TAP_ZOOM, fit.scale * ZOOM_MIN, fit.scale * ZOOM_MAX);
      const a = screenToLogical(cur, e.x, e.y);
      setView(clampView({ scale, tx: e.x - a.x * scale, ty: e.y - a.y * scale }, viewport, board));
    });

  // 한 손가락 묶음은 서로 동시 인식(Exclusive로 묶으면 long-press 판정 전까지 드래그·그리기가 막힌다).
  // 한 손가락과 두 손가락은 Race — 먼저 활성화된 쪽만 산다. 그리는 도중 손가락을 얹어도 줌으로 새지 않고,
  // 반대로 두 손가락으로 시작하면 그리기가 끼어들지 않는다
  const oneFingerGesture = Gesture.Simultaneous(pan, longPress, doubleTap);
  const twoFingerGesture = Gesture.Simultaneous(pinch, twoFingerPan);
  const canvasGesture = Gesture.Race(oneFingerGesture, twoFingerGesture);

  // 도구가 바뀌거나 선택이 풀리면(빈 곳 탭 / 삭제) 메뉴도 같이 닫는다
  useEffect(() => {
    if (tool !== 'select' || !selectedId) setMenu(null);
  }, [tool, selectedId]);

  // 메뉴 항목 실행 — 동작 로직은 기존 함수를 그대로 쓰고 여기선 메뉴를 닫는 것만 담당한다
  function handleMenuAction(action: MenuAction) {
    const tempId = menu?.tempId;
    setMenu(null);
    if (!tempId) return;
    if (action === 'copy') copyItem(tempId);
    else if (action === 'delete') removeItem(tempId);
    else changeZOrder(tempId, action === 'front');
  }

  // 뒤로갈 화면이 없으면(예: 딥링크로 바로 진입) router.back()이 앱 밖으로 나가버리므로 방어
  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }

  // ── 아이템 삭제 (실행취소 / 텍스트 편집기 삭제 / 선택 후 삭제가 전부 여기로 들어옴) ──
  // 로컬에서 먼저 지우고(낙관적) DB 삭제가 실패하면 원래 z-order 자리에 되돌린다.
  // 다른 참여자에게는 realtime DELETE 구독으로 반영됨 (이동과 동일하게 postgres_changes 경유)
  // TODO: 사진은 Storage 파일이 남는다 — board_items 레코드만 삭제하며 파일 정리는 이번 범위 밖
  async function removeItem(tempId: string) {
    const snapshot = itemsRef.current;
    const index = snapshot.findIndex((it) => it.tempId === tempId);
    if (index < 0) return; // 이미 지워진 아이템(중복 삭제) — 조용히 무시
    const target = snapshot[index];

    setItems((prev) => prev.filter((it) => it.tempId !== tempId));
    setSelectedId((cur) => (cur === tempId ? null : cur));

    if (!target.itemId) return; // 아직 insert 응답을 못 받은 로컬 전용 항목 — 서버엔 지울 행이 없음
    if (await deleteBoardItem(target.itemId)) return;

    // 삭제 실패 → 복구. 그 사이 refetch로 이미 돌아와 있으면 중복 추가하지 않는다.
    setItems((prev) =>
      prev.some((it) => it.tempId === tempId)
        ? prev
        : [...prev.slice(0, index), target, ...prev.slice(index)],
    );
  }

  // ── 아이템 복사 (선택된 것 하나를 원본에서 살짝 밀어서 새 행으로 만든다) ──
  // 삭제와 대칭: 로컬에 먼저 넣고(낙관적) DB insert가 실패하면 방금 넣은 것만 빼낸다.
  // 다른 참여자에게는 realtime INSERT 구독으로 반영됨 (삭제와 동일하게 postgres_changes 경유)
  // author_id는 원본 작성자가 아니라 지금 로그인한 나 — INSERT RLS 정책(작성자=본인)과 소유권 일관성 때문.
  // TODO: 사진/스티커는 Storage 파일을 복제하지 않고 원본 파일을 그대로 참조한다 (파일 복제는 이번 범위 밖)
  async function copyItem(tempId: string) {
    const source = itemsRef.current.find((it) => it.tempId === tempId);
    const authorId = authorIdRef.current;
    if (!source || !authorId) return; // 선택 없음 / 세션 아직 못 읽음 — 조용히 무시

    const box = getItemBox(source);
    const data = box && getPersistData(source);
    if (!data) return; // 획은 선택 대상이 아니라 여기까지 오지 않음

    const newTempId = `${Date.now()}-${Math.random()}`;
    // 복사본은 원본과 같은 층(zIndex)에 둔다 — 맨 앞으로 올려둔 요소를 복사했는데 복사본만 뒤로 가면 안 되므로
    const copied = { ...withPosition(source, box.x + COPY_OFFSET, box.y + COPY_OFFSET), tempId: newTempId, itemId: null };
    setItems((prev) => sortByZ([...prev, copied]));
    setSelectedId(newTempId); // 복사 직후엔 새 것이 선택돼 있어야 연달아 옮기거나 또 복사할 수 있음

    const itemId = await insertBoardItem(resolvedId, authorId, source.type, getPersistData(copied), source.zIndex);
    if (!itemId) {
      setItems((prev) => prev.filter((it) => it.tempId !== newTempId));
      setSelectedId((cur) => (cur === newTempId ? null : cur));
      return;
    }
    setItems((prev) => prev.map((it) => (it.tempId === newTempId ? { ...it, itemId } : it)));
  }

  // ── z-order 변경 (맨 앞으로 / 맨 뒤로) ──
  // 복사·삭제와 같은 모양: 로컬 zIndex를 먼저 바꿔 재정렬하고(낙관적) UPDATE가 실패하면 이전 값으로 되돌린다.
  // 다른 참여자에게는 realtime UPDATE 구독으로 반영됨.
  // TODO: max/min을 로컬 items 기준으로 계산하므로 두 사람이 동시에 올리면 잠깐 같은 zIndex가 될 수 있다.
  //       postgres_changes 수신으로 결국 같은 값에 수렴하므로 이번 범위에서는 이걸로 충분 (엄밀한 동시성 제어는 범위 밖)
  async function changeZOrder(tempId: string, toFront: boolean) {
    const target = itemsRef.current.find((it) => it.tempId === tempId);
    if (!target) return; // 선택 없음 — 조용히 무시
    if (!target.itemId) return; // 아직 insert 응답을 못 받은 로컬 전용 항목 — 서버엔 바꿀 행이 없음

    // 이미 맨 앞/맨 뒤여도 계속 +1/-1 된다 (자기 자신이 max/min이면 그냥 한 칸 더 벌어질 뿐)
    const nextZ = toFront ? topZIndex(itemsRef.current) + 1 : bottomZIndex(itemsRef.current) - 1;
    const prevZ = target.zIndex;

    const applyZ = (z: number) => (prev: CanvasItem[]) =>
      sortByZ(prev.map((it) => (it.tempId === tempId ? { ...it, zIndex: z } : it)));

    setItems(applyZ(nextZ));
    markLocalSend(target.itemId); // 내가 보낸 UPDATE가 echo로 되돌아오는 것 억제 (이동 확정과 동일)
    if (await updateBoardItemZIndex(target.itemId, nextZ)) return;
    setItems(applyZ(prevZ));
  }

  // ── 실행취소 (가장 최근 항목 하나 제거 — 종류 구분 없음) ────
  function handleUndo() {
    const last = itemsRef.current[itemsRef.current.length - 1];
    if (last) removeItem(last.tempId);
  }

  // ── 사진 추가: 갤러리에서 선택 → 로컬에 바로 배치 → Storage 업로드 → board_items에 저장 ──
  async function handleAddPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('권한 필요', '사진을 추가하려면 갤러리 접근 권한이 필요해요.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (result.canceled || result.assets.length === 0) return;

    const asset = result.assets[0];

    // 원본 비율을 유지하면서 캔버스에 적당히 들어오는 기본 크기로 배치
    const maxSize = PHOTO_MAX_SIZE;
    const ratio = asset.width && asset.height ? asset.width / asset.height : 1;
    const width = ratio >= 1 ? maxSize : maxSize * ratio;
    const height = ratio >= 1 ? maxSize / ratio : maxSize;

    const tempId = `${Date.now()}-${Math.random()}`;
    // 업로드가 끝나기 전에도 로컬 파일 uri로 바로 캔버스에 그려서(낙관적 렌더) 기존 획 저장 방식과 동일하게 동작
    const localMedia: MediaData = { source: asset.uri, ...centerPlacement(board, width, height), width, height, rotation: 0 };
    // 업로드가 끝난 뒤가 아니라 지금(낙관적 배치 시점)의 맨 위 층으로 고정 — 화면에 보이는 순서와 저장되는 순서가 같아야 함
    const zIndex = topZIndex(itemsRef.current) + 1;
    setItems((prev) => sortByZ([...prev, { tempId, itemId: null, zIndex, type: 'photo', media: localMedia }]));

    if (id === 'new' || !authorIdRef.current) return; // 'new' 보드는 저장 대상 board_id가 없음(기존 획 정책과 동일)

    const remoteUrl = await uploadBoardPhoto(resolvedId, asset.uri, asset.mimeType);
    if (!remoteUrl) return; // 업로드 실패 시 로컬 미리보기만 남고, 새로고침하면 사라짐

    // 업로드 대기 중 사용자가 옮겼을 수 있으니, 저장 직전에 현재 위치를 다시 읽어온다(드래그 결과가 덮이지 않게)
    const current = itemsRef.current.find((it) => it.tempId === tempId);
    const latestMedia = current && current.type === 'photo' ? current.media : localMedia;
    const finalMedia: MediaData = { ...latestMedia, source: remoteUrl };

    const itemId = await insertPhotoItem(resolvedId, authorIdRef.current, finalMedia, zIndex);
    if (!itemId) return;
    setItems((prev) =>
      prev.map((it) =>
        it.tempId === tempId ? { ...it, itemId, media: { ...(it.type === 'photo' ? it.media : finalMedia), source: remoteUrl } } : it,
      ),
    );
  }

  // ── 스티커 추가: 로컬 번들 이미지라 업로드 없이 바로 저장 ──
  async function handleAddSticker(stickerKey: string) {
    // 원본 비율을 유지하면서 배치 (정사각형으로 강제하면 잘려 보임)
    const maxSize = STICKER_MAX_SIZE;
    let width = maxSize;
    let height = maxSize;
    const source = resolveSticker(stickerKey);
    if (source) {
      const resolved = Image.resolveAssetSource(source);
      if (resolved?.width && resolved?.height) {
        const ratio = resolved.width / resolved.height;
        if (ratio >= 1) {
          width = maxSize;
          height = maxSize / ratio;
        } else {
          width = maxSize * ratio;
          height = maxSize;
        }
      }
    }

    const localMedia: MediaData = { source: stickerKey, ...centerPlacement(board, width, height), width, height, rotation: 0 };
    const tempId = `${Date.now()}-${Math.random()}`;
    const zIndex = topZIndex(itemsRef.current) + 1;
    setItems((prev) => sortByZ([...prev, { tempId, itemId: null, zIndex, type: 'sticker', media: localMedia }]));
    setStickerPickerOpen(false);
    setTool('select');

    if (id === 'new' || !authorIdRef.current) return;

    const itemId = await insertStickerItem(resolvedId, authorIdRef.current, localMedia, zIndex);
    if (!itemId) return;
    setItems((prev) => prev.map((it) => (it.tempId === tempId ? { ...it, itemId } : it)));
  }

  // ── 텍스트 편집기에서 '추가'/'저장' 눌렀을 때 ──
  async function handleConfirmText() {
    const content = draftContent.trim();
    if (!content) {
      setTextEditorOpen(false);
      return;
    }

    if (textEditTempId) {
      // 기존 텍스트 수정 — 위치/회전은 그대로, 내용/폰트/크기/색만 바꿈
      const existing = items.find((it) => it.tempId === textEditTempId);
      if (!existing || existing.type !== 'text') {
        setTextEditorOpen(false);
        return;
      }
      const newText: TextData = { ...existing.text, content, fontFamily: draftFontKey, fontSize: draftFontSize, color: draftColor };
      setItems((prev) => prev.map((it) => (it.tempId === textEditTempId ? { ...it, text: newText } : it)));
      setTextEditorOpen(false);
      if (existing.itemId) {
        markLocalSend(existing.itemId);
        updateBoardItem(existing.itemId, newText);
      }
      return;
    }

    // 새 텍스트 추가 — 스티커처럼 업로드 없이 바로 저장.
    // 텍스트는 width/height를 저장하지 않으므로 먼저 x,y 없이 만들어 박스를 추정한 뒤 가운데로 옮긴다
    const draft: TextData = {
      content, fontFamily: draftFontKey, fontSize: draftFontSize, color: draftColor,
      x: 0, y: 0, rotation: 0,
    };
    const draftBox = estimateTextBox(draft);
    const newText: TextData = { ...draft, ...centerPlacement(board, draftBox.width, draftBox.height) };
    const tempId = `${Date.now()}-${Math.random()}`;
    const zIndex = topZIndex(itemsRef.current) + 1;
    setItems((prev) => sortByZ([...prev, { tempId, itemId: null, zIndex, type: 'text', text: newText }]));
    setTextEditorOpen(false);
    setTool('select');

    if (id === 'new' || !authorIdRef.current) return;

    const itemId = await insertTextItem(resolvedId, authorIdRef.current, newText, zIndex);
    if (!itemId) return;
    setItems((prev) => prev.map((it) => (it.tempId === tempId ? { ...it, itemId } : it)));
  }

  function handleDeleteEditingText() {
    if (!textEditTempId) return;
    removeItem(textEditTempId);
    setTextEditorOpen(false);
  }

  // ── 제스처 중 서버 전송 throttle (로컬 렌더는 매 프레임, DB 전송은 최대 REALTIME_SEND_THROTTLE_MS 간격) ──
  // 이동/리사이즈/회전 전부 이 하나의 throttle을 공유 — 한 번에 제스처 하나만 진행되므로 충분함
  const throttleRef = useRef<{
    lastSent: number;
    timer: ReturnType<typeof setTimeout> | null;
    pending: { itemId: string; data: MediaData | TextData } | null;
  }>({ lastSent: 0, timer: null, pending: null });

  function flushThrottle() {
    const t = throttleRef.current;
    if (t.timer) { clearTimeout(t.timer); t.timer = null; }
    if (!t.pending) return;
    const { itemId, data } = t.pending;
    t.pending = null;
    t.lastSent = Date.now();
    markLocalSend(itemId);
    updateBoardItem(itemId, data);
  }
  function throttledSend(itemId: string, data: MediaData | TextData) {
    const t = throttleRef.current;
    t.pending = { itemId, data };
    const elapsed = Date.now() - t.lastSent;
    if (elapsed >= REALTIME_SEND_THROTTLE_MS) {
      flushThrottle();
    } else if (!t.timer) {
      t.timer = setTimeout(flushThrottle, REALTIME_SEND_THROTTLE_MS - elapsed);
    }
  }
  // 제스처가 끝나 확정 전송을 직접 할 때는 그 전에 밀린(오래된) throttle 전송을 취소해야
  // 확정 전송 뒤에 stale 데이터가 늦게 도착해 덮어쓰는 일이 없다
  function cancelThrottle() {
    const t = throttleRef.current;
    if (t.timer) { clearTimeout(t.timer); t.timer = null; }
    t.pending = null;
  }

  // ── 선택된 아이템 이동/리사이즈/회전 (핸들 드래그 중 실시간 반영 + 끝나면 저장) ──
  // 리사이즈는 사진·스티커는 width/height를, 텍스트는 fontSize를 같은 배율로 바꾼다
  // 제스처 진행 중에도(끝나기 전에도) throttle된 속도로 서버에 전송해 다른 참여자가 실시간으로 따라오게 한다
  function handleItemLiveChange(tempId: string, nextBox: Box) {
    const current = itemsRef.current.find((it) => it.tempId === tempId);
    if (!current) return;

    let nextItem: CanvasItem;
    if (current.type === 'text') {
      const oldBox = estimateTextBox(current.text);
      const scale = oldBox.width > 0 ? nextBox.width / oldBox.width : 1;
      const fontSize = Math.min(Math.max(current.text.fontSize * scale, TEXT_SCALE_MIN), TEXT_SCALE_MAX);
      const scaled: TextData = { ...current.text, fontSize, rotation: nextBox.rotation };
      const newBox = estimateTextBox(scaled);
      const cx = nextBox.x + nextBox.width / 2;
      const cy = nextBox.y + nextBox.height / 2;
      nextItem = { ...current, text: { ...scaled, x: cx - newBox.width / 2, y: cy - newBox.height / 2 } };
    } else if (current.type === 'photo' || current.type === 'sticker') {
      nextItem = { ...current, media: { ...current.media, ...nextBox } };
    } else {
      return;
    }

    setItems((prev) => prev.map((it) => (it.tempId === tempId ? nextItem : it)));

    if (current.itemId) {
      const data = getPersistData(nextItem);
      if (data) throttledSend(current.itemId, data);
    } else {
      // itemId가 없으면(아직 insert 응답을 못 받은 로컬 전용 항목) 서버로 보낼 대상이 없어 조용히 스킵됨 — 원인 추적용 로그
      console.warn(`[realtime] itemId 없음 — 실시간 전송 스킵 (tempId=${tempId}, type=${current.type})`);
    }
  }
  function handleItemCommit(tempId: string) {
    cancelThrottle();
    const current = itemsRef.current.find((it) => it.tempId === tempId);
    if (!current) return;
    if (!current.itemId) {
      console.warn(`[realtime] itemId 없음 — 확정 전송 스킵 (tempId=${tempId}, type=${current.type})`);
      return;
    }
    const data = getPersistData(current);
    if (data) {
      markLocalSend(current.itemId);
      updateBoardItem(current.itemId, data);
    }
  }

  const selectedItem = selectedId ? items.find((it) => it.tempId === selectedId) : undefined;
  const selectedBox = selectedItem ? getItemBox(selectedItem) : null;

  // 메뉴 표시 위치 — 요소 기준 논리 좌표를 화면 좌표로 바꾼 뒤 뷰포트 안쪽으로 밀어 넣는다.
  // 메뉴 자체는 화면 크기(배율 무관)라 clamp도 화면 단위로 한다.
  // 메뉴가 떠 있는 사이 다른 참여자가 그 요소를 지웠으면(realtime DELETE) 메뉴도 띄우지 않는다
  const menuPos =
    menu && viewport.width > 0 && items.some((it) => it.tempId === menu.tempId)
      ? {
          left: clamp(view.tx + menu.x * view.scale, MENU_MARGIN, viewport.width - MENU_WIDTH - MENU_MARGIN),
          top: clamp(view.ty + menu.y * view.scale + MENU_GAP, MENU_MARGIN, viewport.height - MENU_HEIGHT - MENU_MARGIN),
        }
      : null;

  // ── 저장 버튼 — 획/사진/스티커/텍스트는 이미 만들 때마다 저장되므로 여기선 확인 피드백만 보여줌
  // board_date는 캘린더 기능에서 "이 보드가 며칠자인지"를 나타내는 고정값이라, 저장할 때마다 오늘 날짜로
  // 덮어쓰면 안 됨(과거 날짜로 만든 보드를 편집하면 캘린더 표시가 오늘로 밀려버림) → 여기서 갱신하지 않음
  function handleSave() {
    setSaveLabel('저장됨 ✓');
    setTimeout(() => setSaveLabel('저장'), 2000);
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaView style={styles.safeArea}>

        {/* ══ 상단 바 ══════════════════════════════════════════ */}
        <View style={styles.topBar}>
          <Pressable style={styles.iconBtn} onPress={handleBack} hitSlop={8}>
            <FontAwesome name="chevron-left" size={16} color={colors.textDark} />
          </Pressable>

          <Text style={styles.topTitle} numberOfLines={1}>{boardTitle}</Text>

          <View style={styles.topRight}>
            <Pressable style={styles.iconBtn} onPress={handleUndo}>
              <FontAwesome name="undo" size={15} color={colors.textDark} />
            </Pressable>
            {/* 저장 버튼 (실제 동작) */}
            <Pressable
              style={[
                styles.saveBtn,
                saveLabel === '저장됨 ✓' && styles.saveBtnDone,
              ]}
              onPress={handleSave}
            >
              <Text style={styles.saveBtnText}>{saveLabel}</Text>
            </Pressable>
          </View>
        </View>

        {/* ══ 메인 (캔버스 + 플로팅 툴 레일 + 도구 시트) ═══════ */}
        <View
          style={styles.main}
          // 같은 크기로 다시 불려도 새 객체를 넣지 않는다 — fit 리셋 useEffect가 도로 돌아 줌이 풀린다
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setViewport((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
          }}
        >

          {/* 드로잉 캔버스 — 뷰포트는 화면 전체, 그 안에 논리 캔버스를 fit 배율로 얹는다 */}
          <GestureDetector gesture={canvasGesture}>
            <Canvas style={styles.canvas}>
              {/* 논리 좌표계 → 화면. 안쪽 요소는 전부 논리 좌표 그대로 그리면 된다.
                  translate 후 scale 순서라 화면좌표 = t + logical * scale 이 되고, 입력 역변환(toLogical)과 짝이 맞는다 */}
              <Group transform={[{ translateX: view.tx }, { translateY: view.ty }, { scale: view.scale }]}>
                {/* 캔버스 경계 — 바깥 배경(styles.main)과 구분되게 흰 지면 + 테두리를 깐다.
                    strokeWidth는 배율이 걸리므로 화면에서 대략 1px이 되도록 나눠준다 */}
                <Rect x={0} y={0} width={board.width} height={board.height} color={colors.white} />
                <Path path={gridPath} color="#E4E9E4" style="stroke" strokeWidth={GRID_LINE_WIDTH} />
                <Rect
                  x={0} y={0} width={board.width} height={board.height}
                  color={colors.textLight} style="stroke" strokeWidth={1 / view.scale}
                />

                {/* 저장된 획+사진+스티커+텍스트를 z-order(zIndex 오름차순, 같으면 생성 순서)대로 렌더 */}
                {renderedItems.map((it) => {
                  if (it.type === 'stroke') {
                    return (
                      <Path
                        key={it.key}
                        path={it.skPath}
                        color={it.color}
                        style="stroke"
                        strokeWidth={it.size}
                        strokeCap="round"
                        strokeJoin="round"
                      />
                    );
                  }
                  if (it.type === 'text') {
                    return <TextLayer key={it.key} text={it.text} />;
                  }
                  return <MediaLayer key={it.key} type={it.type} media={it.media} />;
                })}

                {/* 현재 그리는 중인 획 */}
                {activePath && (
                  <Path
                    path={activePath}
                    color={brushColor}
                    style="stroke"
                    strokeWidth={brushSize}
                    strokeCap="round"
                    strokeJoin="round"
                  />
                )}
              </Group>
            </Canvas>
          </GestureDetector>

          {/* 다른 참여자가 선택 중인 요소 (내 도구와 무관하게 항상 보인다 — 남이 잡고 있다는 사실은
              내가 브러시를 쥐고 있든 아니든 알아야 하는 정보다). 내 핸들보다 먼저 그려 아래에 깔린다 */}
          <PeerSelectionBoxes items={items} peers={otherSelections} view={view} />

          {/* 선택된 아이템의 테두리 + 리사이즈/회전(+텍스트면 수정) 핸들 (select 도구일 때만) */}
          {tool === 'select' && selectedId && selectedBox && (
            <ItemHandles
              box={selectedBox}
              view={view}
              onLiveChange={(next) => handleItemLiveChange(selectedId, next)}
              onCommit={() => handleItemCommit(selectedId)}
              onEdit={selectedItem?.type === 'text' ? () => openTextEditorEdit(selectedItem) : undefined}
            />
          )}

          {/* 캔버스 위에 뜨는 왼쪽 플로팅 툴 레일 (빠른 접근용) */}
          <View style={styles.floatRail} pointerEvents="box-none">
            <ToolBtn icon="mouse-pointer" active={tool === 'select'} onPress={() => setTool('select')} />
            <ToolBtn icon="pencil"        active={tool === 'brush'}  onPress={() => setTool('brush')} />
            <ToolBtn icon="eraser"        active={tool === 'eraser'} onPress={() => setTool('eraser')} />
            <ToolBtn icon="font"          active={tool === 'text'}   onPress={openTextEditorCreate} />
            <ToolBtn icon="smile-o"       active={tool === 'sticker'} onPress={openStickerPicker} />

            <View style={styles.tbDivider} />

            {/* 사진 추가 — 모드가 아니라 즉시 실행되는 동작이라 tool 상태와는 별개 */}
            <ToolBtn icon="image" onPress={handleAddPhoto} />

            <View style={styles.tbDivider} />

            {/* 빠른 색상 선택(검정/기본 그린) — 전체 팔레트는 하단 '도구' 시트에 있음 */}
            <Pressable
              onPress={() => setBrushColor('#222222')}
              style={[styles.colorDot, { backgroundColor: '#222222' }, brushColor === '#222222' && styles.colorDotSelected]}
            />
            <Pressable
              onPress={() => setBrushColor(colors.primary)}
              style={[styles.colorDot, { backgroundColor: colors.primary }, brushColor === colors.primary && styles.colorDotSelected]}
            />
          </View>

          {/* 하단에서 올라오는 '도구' 시트 (전체 팔레트 + 도구 라벨 + 굵기) */}
          {toolsOpen && (
            <View style={styles.sheet}>
              <View style={styles.sheetHandle} />
              <Text style={styles.sheetTitle}>도구</Text>

              <View style={styles.toolGrid}>
                {TOOL_META.map((t) => (
                  <Pressable
                    key={t.key}
                    style={[styles.toolCard, tool === t.key && styles.toolCardActive]}
                    onPress={() => {
                      if (t.key === 'sticker') openStickerPicker();
                      else if (t.key === 'text') openTextEditorCreate();
                      else setTool(t.key);
                    }}
                  >
                    <FontAwesome name={t.icon} size={16} color={tool === t.key ? colors.primaryDark : colors.textSub} />
                    <Text style={[styles.toolCardText, tool === t.key && styles.toolCardTextActive]}>{t.label}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.sheetLabel}>색상</Text>
              <View style={styles.paletteRow}>
                {PALETTE.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setBrushColor(c)}
                    style={[styles.paletteDot, { backgroundColor: c }, brushColor === c && styles.paletteDotSelected]}
                  />
                ))}
              </View>

              <View style={styles.brushRow}>
                <Text style={styles.sheetLabel}>브러시 크기</Text>
                <Text style={styles.brushValue}>{SIZE_LABELS[brushIndex] ?? ''}</Text>
              </View>
              <View style={styles.brushTrack}>
                <View style={[styles.brushFill, { width: `${brushPct}%` }]} />
              </View>
              <View style={styles.brushBtnRow}>
                <Pressable style={styles.brushBtn} onPress={brushDown}>
                  <Text style={styles.brushBtnText}>얇게</Text>
                </Pressable>
                <Pressable style={[styles.brushBtn, styles.brushBtnPrimary]} onPress={brushUp}>
                  <Text style={[styles.brushBtnText, styles.brushBtnTextPrimary]}>굵게</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* 하단에서 올라오는 '스티커' 피커 시트 (카테고리 탭 + 그리드) */}
          {stickerPickerOpen && (
            <View style={styles.sheet}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHeaderRow}>
                <Text style={styles.sheetTitle}>스티커</Text>
                <Pressable onPress={() => setStickerPickerOpen(false)} hitSlop={8} style={styles.sheetCloseBtn}>
                  <FontAwesome name="times" size={16} color={colors.textSub} />
                </Pressable>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryRow}>
                {STICKER_CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat.key}
                    style={[styles.categoryTab, stickerCategory === cat.key && styles.categoryTabActive]}
                    onPress={() => setStickerCategory(cat.key)}
                  >
                    <Text style={[styles.categoryTabText, stickerCategory === cat.key && styles.categoryTabTextActive]}>
                      {cat.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <ScrollView style={styles.stickerGridScroll}>
                <View style={styles.stickerGrid}>
                  {activeCategory?.stickers.map((s) => (
                    <Pressable key={s.key} style={styles.stickerCell} onPress={() => handleAddSticker(s.key)}>
                      <Image source={s.source} style={styles.stickerThumb} resizeMode="contain" />
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>
          )}

          {/* 하단에서 올라오는 '텍스트' 편집기 시트 (새로 추가 / 기존 텍스트 수정 공용) */}
          {textEditorOpen && (
            <View style={styles.sheet}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHeaderRow}>
                <Text style={styles.sheetTitle}>{textEditTempId ? '텍스트 수정' : '텍스트 추가'}</Text>
                <Pressable onPress={() => setTextEditorOpen(false)} hitSlop={8} style={styles.sheetCloseBtn}>
                  <FontAwesome name="times" size={16} color={colors.textSub} />
                </Pressable>
              </View>

              <TextInput
                style={[
                  styles.textDraftInput,
                  {
                    fontFamily: resolveRNFontFamily(draftFontKey),
                    // draftFontSize는 논리 단위 — 입력칸 미리보기는 화면에 보일 대략적인 크기로 환산해 보여준다
                    fontSize: clamp(draftFontSize * 0.36, 14, 32),
                    color: draftColor,
                  },
                ]}
                placeholder="문구를 입력하세요"
                placeholderTextColor={colors.textLight}
                value={draftContent}
                onChangeText={(v) => v.length <= 40 && setDraftContent(v)}
                maxLength={40}
                autoFocus
              />

              <Text style={styles.sheetLabel}>폰트</Text>
              <View style={styles.fontRow}>
                {TEXT_FONTS.map((f) => (
                  <Pressable
                    key={f.key}
                    style={[styles.fontPill, draftFontKey === f.key && styles.fontPillActive]}
                    onPress={() => setDraftFontKey(f.key)}
                  >
                    <Text style={[{ fontFamily: f.rnFontFamily, fontSize: 13 }, draftFontKey === f.key ? styles.fontPillTextActive : styles.fontPillText]}>
                      {f.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.brushRow}>
                <Text style={styles.sheetLabel}>크기</Text>
                <Text style={styles.brushValue}>{Math.round((draftFontSize / TEXT_SIZE_DEFAULT) * 100)}%</Text>
              </View>
              <View style={styles.brushBtnRow}>
                <Pressable style={styles.brushBtn} onPress={() => setDraftFontSize((s) => Math.max(TEXT_SIZE_MIN, s - TEXT_SIZE_STEP))}>
                  <Text style={styles.brushBtnText}>작게</Text>
                </Pressable>
                <Pressable style={[styles.brushBtn, styles.brushBtnPrimary]} onPress={() => setDraftFontSize((s) => Math.min(TEXT_SIZE_MAX, s + TEXT_SIZE_STEP))}>
                  <Text style={[styles.brushBtnText, styles.brushBtnTextPrimary]}>크게</Text>
                </Pressable>
              </View>

              <Text style={[styles.sheetLabel, { marginTop: spacing.md }]}>색상</Text>
              <View style={styles.paletteRow}>
                {PALETTE.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setDraftColor(c)}
                    style={[styles.paletteDot, { backgroundColor: c }, draftColor === c && styles.paletteDotSelected]}
                  />
                ))}
              </View>

              <View style={[styles.brushBtnRow, { marginTop: spacing.lg }]}>
                {textEditTempId && (
                  <Pressable style={styles.deleteTextBtn} onPress={handleDeleteEditingText}>
                    <Text style={styles.deleteTextBtnText}>삭제</Text>
                  </Pressable>
                )}
                <Pressable style={[styles.brushBtn, styles.brushBtnPrimary]} onPress={handleConfirmText}>
                  <Text style={[styles.brushBtnText, styles.brushBtnTextPrimary]}>{textEditTempId ? '저장' : '추가'}</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* 길게 누르기 액션 메뉴 — 바깥을 탭하면 닫히도록 전체를 덮는 백드롭과 함께 맨 위에 얹는다 */}
          {menuPos && (
            <>
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(null)} />
              <ItemActionMenu left={menuPos.left} top={menuPos.top} onAction={handleMenuAction} />
            </>
          )}
        </View>

        {/* ══ 하단 바 ══════════════════════════════════════════ */}
        <View style={styles.bottomBar}>
          <View style={styles.pageNav}>
            <Text style={styles.pageText}>1 / 1</Text>
          </View>
          <Pressable
            style={styles.toolsToggleBtn}
            onPress={() => { setStickerPickerOpen(false); setTextEditorOpen(false); setToolsOpen((v) => !v); }}
          >
            <Text style={styles.toolsToggleText}>{toolsOpen ? '도구 닫기' : '도구'}</Text>
          </Pressable>
        </View>

      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

// ── 스타일 ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.white },

  topBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.sm, paddingVertical: 6,
    backgroundColor: colors.white,
    borderBottomWidth: 1, borderBottomColor: colors.grayLine,
  },
  topTitle: { flex: 1, fontSize: 14.5, fontWeight: '700', color: colors.textDark, marginLeft: spacing.xs },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  iconBtn: { padding: spacing.sm },

  /* 저장 버튼 */
  saveBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: radius.full,
    paddingHorizontal: 14, paddingVertical: 5,
  },
  saveBtnDone: { backgroundColor: '#5BA85F' },
  saveBtnText: { color: colors.white, fontSize: 13, fontWeight: '600' },

  /* 메인 */
  main: { flex: 1 },

  /* 캔버스 위 플로팅 툴 레일 */
  floatRail: {
    position: 'absolute', left: spacing.sm + 2, top: spacing.md,
    width: 48, backgroundColor: colors.white, borderRadius: radius.lg,
    paddingVertical: spacing.sm, paddingHorizontal: 6,
    alignItems: 'center', gap: 2,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08, shadowRadius: 6, elevation: 4,
  },
  toolBtn: { width: 34, height: 34, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  toolBtnActive: { backgroundColor: colors.bgSoft },
  tbDivider: { width: 24, height: 1, backgroundColor: colors.grayLine, marginVertical: 4 },
  colorDot: { width: 20, height: 20, borderRadius: 10, marginVertical: 2 },
  colorDotSelected: { borderWidth: 2.5, borderColor: colors.textDark, transform: [{ scale: 1.15 }] },

  /* 캔버스 */
  // 캔버스 '밖' 영역. 논리 지면은 흰색이라, 이 배경이 회색이어야 보드 경계가 눈에 보인다
  canvas: { flex: 1, backgroundColor: colors.grayLine },

  /* 선택된 아이템 테두리 + 핸들 */
  selectionBox: {
    position: 'absolute',
    borderWidth: 1.5, borderColor: colors.primaryDark, borderStyle: 'dashed',
  },
  // 남의 선택 — 실선으로 내 점선과 구분한다. borderColor는 그 사람 색으로 렌더에서 덮어쓴다
  peerBox: {
    position: 'absolute',
    borderWidth: 1.5,
  },
  // 이름표는 테두리 바깥 위쪽에 붙인다 (박스 안에 넣으면 작은 요소에서 내용물을 가린다)
  peerLabel: {
    position: 'absolute', top: -16, left: -1.5,
    paddingHorizontal: 5, paddingVertical: 1,
    borderRadius: radius.sm,
    maxWidth: 120,
  },
  peerLabelText: { color: colors.white, fontSize: 10, fontWeight: '700' },
  handle: {
    position: 'absolute', width: 22, height: 22, borderRadius: 11,
    backgroundColor: colors.white, borderWidth: 2, borderColor: colors.primaryDark,
  },
  rotateHandle: {
    backgroundColor: colors.primaryDark, alignItems: 'center', justifyContent: 'center',
  },
  /* 길게 누르기 액션 메뉴 — 높이 보정(clamp) 계산과 맞아야 하므로 행 높이/세로 패딩은 상수를 그대로 쓴다 */
  actionMenu: {
    position: 'absolute',
    width: MENU_WIDTH,
    paddingVertical: MENU_PADDING_V,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16, shadowRadius: 10, elevation: 8,
  },
  actionMenuRow: {
    height: MENU_ROW_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  actionMenuRowPressed: { backgroundColor: colors.bgSoft },
  actionMenuText: { fontSize: 15, color: colors.textDark },
  actionMenuTextDanger: { color: colors.danger },

  /* 하단에서 올라오는 시트 (도구 / 스티커 / 텍스트 공용) */
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.lg + 6, borderTopRightRadius: radius.lg + 6,
    paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg,
    maxHeight: '65%',
    shadowColor: '#000', shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12, shadowRadius: 16, elevation: 8,
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.grayLine, alignSelf: 'center', marginBottom: spacing.sm },
  sheetTitle: { fontSize: 15, fontWeight: '800', color: colors.textDark, textAlign: 'center', marginBottom: spacing.md },
  sheetLabel: { fontSize: 13, fontWeight: '700', color: colors.textDark },
  sheetHeaderRow: { position: 'relative' },
  sheetCloseBtn: { position: 'absolute', top: 0, right: 0 },

  toolGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md },
  toolCard: {
    flexBasis: '18%', flexGrow: 1,
    borderRadius: radius.md, borderWidth: 1.4, borderColor: colors.grayLine,
    paddingVertical: spacing.sm + 2, alignItems: 'center', gap: 6,
  },
  toolCardActive: { backgroundColor: colors.bgSoft, borderColor: colors.primary },
  toolCardText: { fontSize: 11, fontWeight: '700', color: colors.textSub },
  toolCardTextActive: { color: colors.primaryDark },

  paletteRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, marginBottom: spacing.md },
  paletteDot: { width: 28, height: 28, borderRadius: 14 },
  paletteDotSelected: { borderWidth: 2.5, borderColor: colors.textDark, transform: [{ scale: 1.12 }] },

  brushRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brushValue: { fontSize: 12.5, fontWeight: '700', color: colors.primaryDark },
  brushTrack: { height: 6, borderRadius: 3, backgroundColor: colors.grayLine, marginTop: spacing.sm, overflow: 'hidden' },
  brushFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  brushBtnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  brushBtn: {
    flex: 1, height: 44, borderRadius: radius.md,
    borderWidth: 1.4, borderColor: colors.grayLine,
    alignItems: 'center', justifyContent: 'center',
  },
  brushBtnPrimary: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  brushBtnText: { fontSize: 14, fontWeight: '700', color: colors.textDark },
  brushBtnTextPrimary: { color: colors.white },

  /* 스티커 피커 */
  categoryRow: { flexGrow: 0, marginBottom: spacing.md },
  categoryTab: {
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2,
    borderRadius: radius.full, backgroundColor: colors.bgSoft, marginRight: spacing.sm,
  },
  categoryTabActive: { backgroundColor: colors.primaryDark },
  categoryTabText: { fontSize: 13, fontWeight: '700', color: colors.textSub },
  categoryTabTextActive: { color: colors.white },

  stickerGridScroll: { maxHeight: 240 },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stickerCell: {
    width: 68, height: 68, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.grayLine,
    alignItems: 'center', justifyContent: 'center',
  },
  stickerThumb: { width: 48, height: 48 },

  /* 텍스트 편집기 */
  textDraftInput: {
    borderWidth: 1.4, borderColor: colors.grayLine, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4,
    marginBottom: spacing.md, backgroundColor: colors.bgSoft,
  },
  fontRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, marginBottom: spacing.md, flexWrap: 'wrap' },
  fontPill: {
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.full, borderWidth: 1.4, borderColor: colors.grayLine,
  },
  fontPillActive: { backgroundColor: colors.bgSoft, borderColor: colors.primary },
  fontPillText: { color: colors.textSub },
  fontPillTextActive: { color: colors.primaryDark, fontWeight: '700' },
  deleteTextBtn: {
    flex: 1, height: 44, borderRadius: radius.md,
    borderWidth: 1.4, borderColor: colors.danger,
    alignItems: 'center', justifyContent: 'center',
  },
  deleteTextBtnText: { fontSize: 14, fontWeight: '700', color: colors.danger },

  /* 하단 바 */
  bottomBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
    backgroundColor: colors.white,
    borderTopWidth: 1, borderTopColor: colors.grayLine,
  },
  pageNav: {
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2,
    borderRadius: radius.full, backgroundColor: colors.white,
    borderWidth: 1, borderColor: colors.grayLine,
  },
  pageText: { fontSize: 12.5, color: colors.textSub, fontWeight: '700' },
  toolsToggleBtn: {
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2,
    borderRadius: radius.full, backgroundColor: colors.primaryDark,
  },
  toolsToggleText: { fontSize: 13.5, fontWeight: '700', color: colors.white },
});
