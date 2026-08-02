// 캘린더 화면 — 보드가 있는 날에 점 표시, 날짜 탭하면 그 날의 보드 목록 / 없으면 "이 날 꾸미기"
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Calendar, type DateData } from 'react-native-calendars';
import { router } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { colors, radius, spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';
import { formatDateLabel, todayISODate } from '@/utils/storage';

type GroupOption = { id: string; name: string };
type DateBoard = { id: string; title: string; group_id: string };

async function loadMyGroupIds(): Promise<string[]> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) return [];
  const { data } = await supabase.from('group_members').select('group_id').eq('user_id', userId);
  return (data ?? []).map((m) => m.group_id as string);
}

async function loadGroupOptions(groupIds: string[]): Promise<GroupOption[]> {
  if (groupIds.length === 0) return [];
  const { data } = await supabase.from('groups').select('id, name').in('id', groupIds);
  return (data ?? []) as GroupOption[];
}

// 해당 월(year, month 1~12)에 보드가 있는 날짜들만 조회 — 달력 점 표시용
async function loadMonthMarks(groupIds: string[], year: number, month: number): Promise<Set<string>> {
  if (groupIds.length === 0) return new Set();
  const mm = String(month).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const end = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;

  const { data } = await supabase
    .from('boards')
    .select('board_date')
    .in('group_id', groupIds)
    .gte('board_date', start)
    .lte('board_date', end);

  return new Set((data ?? []).map((b) => b.board_date as string).filter((d): d is string => !!d));
}

async function loadBoardsForDate(groupIds: string[], dateISO: string): Promise<DateBoard[]> {
  if (groupIds.length === 0) return [];
  const { data } = await supabase
    .from('boards')
    .select('id, title, group_id')
    .in('group_id', groupIds)
    .eq('board_date', dateISO);
  return (data ?? []) as DateBoard[];
}

export default function CalendarTabScreen() {
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [groupOptions, setGroupOptions] = useState<GroupOption[]>([]);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });
  const [marks, setMarks] = useState<Set<string>>(new Set());

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dateBoards, setDateBoards] = useState<DateBoard[]>([]);
  const [pickingGroup, setPickingGroup] = useState(false);

  // 화면에 포커스될 때마다 내가 속한 그룹 새로 로드
  useFocusEffect(
    useCallback(() => {
      loadMyGroupIds().then((ids) => {
        setGroupIds(ids);
        loadGroupOptions(ids).then(setGroupOptions);
      });
    }, []),
  );

  // 보이는 달이 바뀌거나 그룹 목록이 바뀔 때마다 그 달의 점 표시 다시 로드
  useEffect(() => {
    loadMonthMarks(groupIds, visibleMonth.year, visibleMonth.month).then(setMarks);
  }, [groupIds, visibleMonth.year, visibleMonth.month]);

  const groupNameById = useMemo(() => new Map(groupOptions.map((g) => [g.id, g.name])), [groupOptions]);

  const markedDates = useMemo(() => {
    const result: Record<string, { marked?: boolean; dotColor?: string; selected?: boolean; selectedColor?: string }> = {};
    marks.forEach((d) => {
      result[d] = { marked: true, dotColor: colors.primary };
    });
    if (selectedDate) {
      result[selectedDate] = { ...result[selectedDate], selected: true, selectedColor: colors.primaryDark };
    }
    return result;
  }, [marks, selectedDate]);

  function openDate(dateISO: string) {
    setSelectedDate(dateISO);
    setPickingGroup(false);
    loadBoardsForDate(groupIds, dateISO).then(setDateBoards);
  }

  function closeSheet() {
    setSelectedDate(null);
    setPickingGroup(false);
  }

  function handleDecorate() {
    if (!selectedDate) return;
    if (groupOptions.length === 0) {
      closeSheet();
      router.push('/create-group');
      return;
    }
    if (groupOptions.length === 1) {
      const groupId = groupOptions[0].id;
      closeSheet();
      router.push({ pathname: '/create-board', params: { groupId, date: selectedDate } });
      return;
    }
    setPickingGroup(true);
  }

  function pickGroupAndCreate(groupId: string) {
    if (!selectedDate) return;
    const date = selectedDate;
    closeSheet();
    router.push({ pathname: '/create-board', params: { groupId, date } });
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>캘린더</Text>
      </View>

      <Calendar
        current={todayISODate()}
        markedDates={markedDates}
        onDayPress={(day: DateData) => openDate(day.dateString)}
        onMonthChange={(m: DateData) => setVisibleMonth({ year: m.year, month: m.month })}
        theme={{
          backgroundColor: colors.white,
          calendarBackground: colors.white,
          textSectionTitleColor: colors.textLight,
          selectedDayBackgroundColor: colors.primaryDark,
          selectedDayTextColor: colors.white,
          todayTextColor: colors.primaryDark,
          dayTextColor: colors.textDark,
          textDisabledColor: colors.textLight,
          dotColor: colors.primary,
          selectedDotColor: colors.white,
          arrowColor: colors.primaryDark,
          monthTextColor: colors.textDark,
          textDayFontWeight: '500',
          textMonthFontWeight: '800',
          textDayHeaderFontWeight: '700',
          textDayFontSize: 15,
          textMonthFontSize: 17,
        }}
      />

      {/* 날짜를 탭하면 뜨는 하단 시트: 그 날의 보드 목록 / 이 날 꾸미기 */}
      <Modal visible={!!selectedDate} transparent animationType="slide" onRequestClose={closeSheet}>
        <Pressable style={styles.backdrop} onPress={closeSheet} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />

          {pickingGroup ? (
            <>
              <Text style={styles.sheetTitle}>어느 그룹에 만들까요?</Text>
              {groupOptions.map((g) => (
                <Pressable key={g.id} style={styles.pickRow} onPress={() => pickGroupAndCreate(g.id)}>
                  <Text style={styles.pickRowText}>{g.name}</Text>
                  <FontAwesome name="chevron-right" size={13} color={colors.textLight} />
                </Pressable>
              ))}
            </>
          ) : (
            <>
              <Text style={styles.sheetTitle}>{selectedDate ? formatDateLabel(selectedDate) : ''}</Text>

              {dateBoards.length === 0 ? (
                <View style={styles.emptyDate}>
                  <Text style={styles.emptyDateText}>이 날엔 아직 보드가 없어요</Text>
                  <Pressable style={styles.decorateBtn} onPress={handleDecorate}>
                    <FontAwesome name="plus" size={13} color={colors.white} />
                    <Text style={styles.decorateBtnText}>이 날 꾸미기</Text>
                  </Pressable>
                </View>
              ) : (
                <ScrollView style={styles.dateBoardList}>
                  {dateBoards.map((b) => (
                    <Pressable
                      key={b.id}
                      style={styles.boardRow}
                      onPress={() => {
                        closeSheet();
                        router.push(`/board/${b.id}`);
                      }}
                    >
                      <View style={styles.boardRowIcon}>
                        <FontAwesome name="pencil" size={16} color={colors.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.boardRowTitle} numberOfLines={1}>{b.title}</Text>
                        <Text style={styles.boardRowMeta}>{groupNameById.get(b.group_id) ?? ''}</Text>
                      </View>
                      <FontAwesome name="chevron-right" size={13} color={colors.textLight} />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.white },

  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.grayLine,
  },
  headerTitle: { fontSize: 20, fontWeight: '700', color: colors.textDark },

  backdrop: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.lg + 6, borderTopRightRadius: radius.lg + 6,
    paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl,
    maxHeight: '70%',
    shadowColor: '#000', shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12, shadowRadius: 16, elevation: 8,
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.grayLine, alignSelf: 'center', marginBottom: spacing.sm },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: colors.textDark, marginBottom: spacing.md },

  emptyDate: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.md },
  emptyDateText: { fontSize: 14, color: colors.textLight },
  decorateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.primaryDark, borderRadius: radius.full,
    paddingHorizontal: spacing.xl, paddingVertical: spacing.sm + 4,
  },
  decorateBtnText: { fontSize: 14.5, fontWeight: '700', color: colors.white },

  dateBoardList: { maxHeight: 320 },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  boardRowIcon: {
    width: 40, height: 40, borderRadius: radius.md,
    backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center',
  },
  boardRowTitle: { fontSize: 15, fontWeight: '600', color: colors.textDark },
  boardRowMeta: { fontSize: 12, color: colors.textLight, marginTop: 2 },

  pickRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1, borderBottomColor: colors.grayLine,
  },
  pickRowText: { fontSize: 15, color: colors.textDark },
});
