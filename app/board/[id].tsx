// 보드 에디터 화면 — 저장/불러오기 포함
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import type { SkPath } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { colors, radius, spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';
import { insertStrokeItem, deleteBoardItem, loadStrokeItems } from '@/lib/boardItems';
import { type StrokeData, todayLabel, todayISODate } from '@/utils/storage';

// ── 색상 팔레트 ───────────────────────────────────────────────
const PALETTE = [
  '#222222', '#FF4B55', '#FF8A00',
  '#FFD600', colors.primary, '#4B7BFF', '#B45FE8',
];

// ── 브러시 굵기 프리셋 ────────────────────────────────────────
const SIZES = [3, 6, 11];

// ── 모눈 격자 경로 ────────────────────────────────────────────
function buildGridPath(): SkPath {
  const p = Skia.Path.Make();
  const STEP = 24;
  for (let x = 0; x <= 2000; x += STEP) { p.moveTo(x, 0); p.lineTo(x, 4000); }
  for (let y = 0; y <= 4000; y += STEP) { p.moveTo(0, y); p.lineTo(2000, y); }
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

type Tool = 'select' | 'brush' | 'eraser' | 'text' | 'sticker' | 'shape';

// 화면에 그려진 획 하나 + 그 획의 board_items 행 id (아직 insert 중이면 null)
type StrokeEntry = { tempId: string; stroke: StrokeData; itemId: string | null };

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
  const [strokeEntries, setStrokeEntries] = useState<StrokeEntry[]>([]);
  const [activePath, setActivePath] = useState<SkPath | null>(null);
  // 현재 획의 좌표를 ref로 수집 (리렌더 불필요)
  const activePointsRef = useRef<{ x: number; y: number }[]>([]);

  // 현재 로그인한 유저 id (board_items.author_id로 씀, realtime에서 내 것 걸러내는 데도 씀)
  const authorIdRef = useRef<string | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      authorIdRef.current = data.session?.user.id ?? null;
    });
  }, []);

  // ── 브러시 설정 ───────────────────────────────────────────
  const [tool, setTool] = useState<Tool>('brush');
  const [brushColor, setBrushColor] = useState(PALETTE[0]);
  const [brushSize, setBrushSize] = useState(SIZES[1]);

  // ── 저장 상태 ─────────────────────────────────────────────
  const [saveLabel, setSaveLabel] = useState<'저장' | '저장 중...' | '저장됨 ✓'>('저장');

  // ── 렌더링용 SkPath (strokeEntries가 바뀔 때만 재계산) ──────
  const renderedStrokes = useMemo(
    () => strokeEntries.map((e) => ({
      skPath: strokeToSkPath(e.stroke),
      color: e.stroke.color,
      size: e.stroke.size,
    })),
    [strokeEntries],
  );

  const gridPath = useMemo(() => buildGridPath(), []);

  // ── 마운트 시 board_items(type='stroke')에서 획 불러오기 ────
  useEffect(() => {
    if (id === 'new') return; // 새 보드는 불러올 데이터 없음
    loadStrokeItems(resolvedId).then((items) => {
      if (items.length > 0) {
        setStrokeEntries(items.map((it) => ({ tempId: it.id, stroke: it.data, itemId: it.id })));
      }
    });
  }, [resolvedId]);

  // ── board_items 실시간 구독 (다른 사람이 그리거나 지운 것을 반영) ──
  useEffect(() => {
    if (id === 'new') return; // 실제 보드가 아니면 구독할 board_id가 없음

    const channel = supabase
      .channel(`board-items-${resolvedId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'board_items',
          filter: `board_id=eq.${resolvedId}`,
        },
        (payload) => {
          const row = payload.new as { id: string; type: string; author_id: string; data: StrokeData };
          if (row.type !== 'stroke') return;
          if (row.author_id === authorIdRef.current) return; // 내가 그린 건 이미 로컬에 렌더돼 있음
          setStrokeEntries((prev) => [...prev, { tempId: row.id, stroke: row.data, itemId: row.id }]);
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'board_items',
          filter: `board_id=eq.${resolvedId}`,
        },
        (payload) => {
          const row = payload.old as { id: string };
          setStrokeEntries((prev) => prev.filter((e) => e.itemId !== row.id));
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [resolvedId]);

  // ── Pan 제스처 (기존 드로잉 로직 유지 + 좌표 수집 추가) ────
  const pan = Gesture.Pan()
    .runOnJS(true)
    .onBegin((e) => {
      if (tool !== 'brush') return;
      const p = Skia.Path.Make();
      p.moveTo(e.x, e.y);
      setActivePath(p);
      activePointsRef.current = [{ x: e.x, y: e.y }];
    })
    .onUpdate((e) => {
      if (tool !== 'brush') return;
      activePointsRef.current.push({ x: e.x, y: e.y });
      setActivePath((prev) => {
        if (!prev) return prev;
        prev.lineTo(e.x, e.y);
        return prev.copy();
      });
    })
    .onEnd(() => {
      if (tool !== 'brush') return;
      const pts = activePointsRef.current;
      if (pts.length > 0) {
        const newStroke: StrokeData = {
          points: [...pts],
          color: brushColor,
          size: brushSize,
        };
        const tempId = `${Date.now()}-${Math.random()}`;
        setStrokeEntries((prev) => [...prev, { tempId, stroke: newStroke, itemId: null }]);

        // 획 하나가 끝나는 즉시 board_items에 저장 → 다른 사람 화면엔 realtime 구독으로 반영됨
        if (id !== 'new' && authorIdRef.current) {
          insertStrokeItem(resolvedId, authorIdRef.current, newStroke).then((itemId) => {
            if (!itemId) return;
            setStrokeEntries((prev) =>
              prev.map((e) => (e.tempId === tempId ? { ...e, itemId } : e)),
            );
          });
        }
      }
      activePointsRef.current = [];
      setActivePath(null);
    });

  // 뒤로갈 화면이 없으면(예: 딥링크로 바로 진입) router.back()이 앱 밖으로 나가버리므로 방어
  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }

  // ── 실행취소 ──────────────────────────────────────────────
  function handleUndo() {
    setStrokeEntries((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (last.itemId) deleteBoardItem(last.itemId);
      return prev.slice(0, -1);
    });
  }

  // ── 저장 (획은 이미 그릴 때마다 저장됨 — 여기서는 보드의 마지막 수정일만 갱신) ──
  async function handleSave() {
    setSaveLabel('저장 중...');
    try {
      if (id !== 'new') {
        await supabase.from('boards').update({ board_date: todayISODate() }).eq('id', resolvedId);
      }
      setSaveLabel('저장됨 ✓');
      setTimeout(() => setSaveLabel('저장'), 2000);
    } catch {
      setSaveLabel('저장');
    }
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaView style={styles.safeArea}>

        {/* ══ 상단 바 ══════════════════════════════════════════ */}
        <View style={styles.topBar}>
          <Pressable style={styles.iconBtn} onPress={handleBack} hitSlop={8}>
            <FontAwesome name="chevron-left" size={16} color={colors.textDark} />
          </Pressable>

          <View style={styles.topUndoRedo}>
            <Pressable style={styles.iconBtn} onPress={handleUndo}>
              <FontAwesome name="undo" size={15} color={colors.textDark} />
            </Pressable>
            <Pressable style={styles.iconBtn}>
              <FontAwesome name="repeat" size={15} color={colors.textDark} />
            </Pressable>
          </View>

          <View style={styles.topRight}>
            {/* 저장 버튼 (실제 동작) */}
            <Pressable
              style={[
                styles.saveBtn,
                saveLabel === '저장됨 ✓' && styles.saveBtnDone,
              ]}
              onPress={handleSave}
              disabled={saveLabel === '저장 중...'}
            >
              <Text style={styles.saveBtnText}>{saveLabel}</Text>
            </Pressable>
            <Pressable style={styles.iconBtn}>
              <FontAwesome name="ellipsis-v" size={16} color={colors.textDark} />
            </Pressable>
          </View>
        </View>

        {/* ══ 메인 (왼쪽 툴바 + 캔버스) ═══════════════════════ */}
        <View style={styles.main}>

          {/* 왼쪽 세로 툴바 */}
          <View style={styles.leftBar}>
            <View style={styles.leftBarCard}>
              <ToolBtn icon="mouse-pointer" active={tool === 'select'} onPress={() => setTool('select')} />
              <ToolBtn icon="pencil"        active={tool === 'brush'}  onPress={() => setTool('brush')} />
              <ToolBtn icon="eraser"        active={tool === 'eraser'} onPress={() => setTool('eraser')} />
              <ToolBtn icon="font"          active={tool === 'text'}   onPress={() => setTool('text')} />
              <ToolBtn icon="smile-o"       active={tool === 'sticker'} onPress={() => setTool('sticker')} />
              <ToolBtn icon="square-o"      active={tool === 'shape'}  onPress={() => setTool('shape')} />

              <View style={styles.tbDivider} />

              {/* 색상 팔레트 */}
              {PALETTE.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setBrushColor(c)}
                  style={[
                    styles.colorDot,
                    { backgroundColor: c },
                    brushColor === c && styles.colorDotSelected,
                  ]}
                />
              ))}

              <View style={styles.tbDivider} />

              {/* 굵기 프리셋 */}
              {SIZES.map((s) => (
                <Pressable
                  key={s}
                  style={[styles.sizeBtn, brushSize === s && styles.sizeBtnActive]}
                  onPress={() => setBrushSize(s)}
                >
                  <View style={[
                    styles.sizeDot,
                    {
                      width: s + 4, height: s + 4, borderRadius: (s + 4) / 2,
                      backgroundColor: brushSize === s ? brushColor : colors.textSub,
                    },
                  ]} />
                </Pressable>
              ))}
            </View>
          </View>

          {/* 드로잉 캔버스 */}
          <GestureDetector gesture={pan}>
            <Canvas style={styles.canvas}>
              {/* 모눈 격자 배경 */}
              <Path path={gridPath} color="#E4E9E4" style="stroke" strokeWidth={0.6} />

              {/* 저장된 획 (StrokeData → SkPath 변환 후 렌더) */}
              {renderedStrokes.map((s, i) => (
                <Path
                  key={i}
                  path={s.skPath}
                  color={s.color}
                  style="stroke"
                  strokeWidth={s.size}
                  strokeCap="round"
                  strokeJoin="round"
                />
              ))}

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
            </Canvas>
          </GestureDetector>
        </View>

        {/* ══ 하단 바 ══════════════════════════════════════════ */}
        <View style={styles.bottomBar}>
          <View style={styles.pageNav}>
            <Pressable style={styles.iconBtn}>
              <FontAwesome name="chevron-left" size={13} color={colors.textSub} />
            </Pressable>
            <Text style={styles.pageText}>1 / 1</Text>
            <Pressable style={styles.iconBtn}>
              <FontAwesome name="chevron-right" size={13} color={colors.textSub} />
            </Pressable>
          </View>
          <Pressable style={styles.addPageBtn}>
            <FontAwesome name="plus" size={13} color={colors.white} />
          </Pressable>
        </View>

      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

// ── 스타일 ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F5F5F0' },

  topBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.sm, paddingVertical: 6,
    backgroundColor: colors.white,
    borderBottomWidth: 1, borderBottomColor: colors.grayLine,
  },
  topUndoRedo: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  iconBtn: { padding: spacing.sm },

  /* 저장 버튼 */
  saveBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 14, paddingVertical: 5,
  },
  saveBtnDone: { backgroundColor: '#5BA85F' },
  saveBtnText: { color: colors.white, fontSize: 13, fontWeight: '600' },

  /* 메인 */
  main: { flex: 1, flexDirection: 'row' },

  /* 왼쪽 툴바 */
  leftBar: { width: 56, paddingVertical: spacing.md, paddingLeft: spacing.sm },
  leftBarCard: {
    backgroundColor: colors.white, borderRadius: radius.lg,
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
  sizeBtn: { width: 34, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  sizeBtnActive: { backgroundColor: colors.bgSoft },
  sizeDot: {},

  /* 캔버스 */
  canvas: { flex: 1, backgroundColor: '#FAFAF8' },

  /* 하단 바 */
  bottomBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
    backgroundColor: colors.white,
    borderTopWidth: 1, borderTopColor: colors.grayLine,
  },
  pageNav: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pageText: { fontSize: 13, color: colors.textSub, fontWeight: '500', minWidth: 32, textAlign: 'center' },
  addPageBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
