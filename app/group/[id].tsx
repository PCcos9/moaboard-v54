// 그룹별 보드 목록 화면
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { colors, radius, spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';
import { type BoardMeta, formatDateLabel } from '@/utils/storage';

type BoardRow = { id: string; title: string; board_date: string | null; created_at: string };
type GroupInfo = { id: string; name: string; inviteCode: string; memberCount: number };

const CARD_STYLES = [
  { icon: 'pencil'     as const, iconBg: '#E8F8E1', iconColor: colors.primary },
  { icon: 'briefcase'  as const, iconBg: '#E8EEFF', iconColor: '#4B7BFF' },
  { icon: 'paint-brush'as const, iconBg: '#FFF0E3', iconColor: '#FF8A00' },
  { icon: 'star'       as const, iconBg: '#FFF8E1', iconColor: '#FFD600' },
];

async function loadGroupInfo(groupId: string): Promise<GroupInfo | null> {
  const [{ data: group, error }, { data: members }] = await Promise.all([
    supabase.from('groups').select('id, name, invite_code').eq('id', groupId).maybeSingle(),
    supabase.from('group_members').select('user_id').eq('group_id', groupId),
  ]);

  if (error || !group) return null;
  return {
    id: group.id,
    name: group.name,
    inviteCode: group.invite_code,
    memberCount: members?.length ?? 0,
  };
}

async function loadGroupBoards(groupId: string): Promise<BoardMeta[]> {
  const { data, error } = await supabase
    .from('boards')
    .select('id, title, board_date, created_at')
    .eq('group_id', groupId);

  if (error || !data) return [];

  return (data as BoardRow[])
    .sort((a, b) => (b.board_date ?? b.created_at).localeCompare(a.board_date ?? a.created_at))
    .map((b) => ({
      id: b.id,
      title: b.title,
      updatedAt: formatDateLabel(b.board_date ?? b.created_at),
    }));
}

function BoardGridCard({
  meta,
  index,
  onPress,
}: {
  meta: BoardMeta;
  index: number;
  onPress: () => void;
}) {
  const style = CARD_STYLES[index % CARD_STYLES.length];
  return (
    <Pressable style={styles.gridCard} onPress={onPress}>
      <View style={[styles.gridThumb, { backgroundColor: style.iconBg }]}>
        <FontAwesome name={style.icon} size={24} color={style.iconColor} />
      </View>
      <View style={styles.gridCardBody}>
        <Text style={styles.gridCardTitle} numberOfLines={1}>{meta.title}</Text>
        <Text style={styles.gridCardMeta}>{meta.updatedAt}</Text>
      </View>
    </Pressable>
  );
}

export default function GroupBoardListScreen() {
  const { id: groupId } = useLocalSearchParams<{ id: string }>();
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [boards, setBoards] = useState<BoardMeta[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!groupId) return;
      loadGroupInfo(groupId).then(setGroup);
      loadGroupBoards(groupId).then(setBoards);
    }, [groupId]),
  );

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }

  function handleInvite() {
    if (!group) return;
    Alert.alert('초대 코드', `${group.inviteCode}\n\n이 코드를 팀원에게 공유해주세요.`);
  }

  function goNewBoard() {
    if (!groupId) return;
    router.push({ pathname: '/create-board', params: { groupId } });
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={handleBack} hitSlop={8}>
          <FontAwesome name="chevron-left" size={18} color={colors.textDark} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>{group?.name ?? '보드 목록'}</Text>
        <Pressable style={styles.inviteChip} onPress={handleInvite}>
          <Text style={styles.inviteChipText}>초대</Text>
        </Pressable>
      </View>

      {group ? (
        <Text style={styles.memberLine}>멤버 {group.memberCount}명</Text>
      ) : null}

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.grid}>
          {boards.map((b, i) => (
            <BoardGridCard
              key={b.id}
              meta={b}
              index={i}
              onPress={() => router.push(`/board/${b.id}`)}
            />
          ))}

          <Pressable style={styles.newBoardTile} onPress={goNewBoard}>
            <View style={styles.newBoardIcon}>
              <FontAwesome name="plus" size={17} color={colors.primaryDark} />
            </View>
            <Text style={styles.newBoardText}>새 보드</Text>
          </Pressable>
        </View>
      </ScrollView>

      <Pressable style={styles.fab} onPress={goNewBoard}>
        <FontAwesome name="plus" size={16} color={colors.white} />
        <Text style={styles.fabText}>새 보드 그리기</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.grayLine,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.textDark, marginHorizontal: spacing.xs },
  inviteChip: {
    paddingHorizontal: spacing.sm + 2, paddingVertical: spacing.xs + 2,
    borderRadius: radius.full, backgroundColor: colors.primaryLight,
  },
  inviteChipText: { fontSize: 12.5, fontWeight: '700', color: colors.primaryDark },
  memberLine: {
    fontSize: 12, color: colors.textLight,
    paddingHorizontal: spacing.lg, paddingTop: spacing.sm,
  },

  scroll: { padding: spacing.lg, paddingBottom: 100 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + 4 },

  gridCard: {
    width: '47%',
  },
  gridThumb: { height: 88, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  gridCardBody: { paddingTop: spacing.sm, paddingHorizontal: 2 },
  gridCardTitle: { fontSize: 14, fontWeight: '700', color: colors.textDark },
  gridCardMeta: { fontSize: 11.5, color: colors.textLight, marginTop: 4 },

  newBoardTile: {
    width: '47%',
    minHeight: 150,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.grayLine,
    borderStyle: 'dashed',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  newBoardIcon: {
    width: 38, height: 38, borderRadius: radius.md,
    backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center',
  },
  newBoardText: { fontSize: 13, fontWeight: '700', color: colors.textSub },

  fab: {
    position: 'absolute', right: spacing.lg, bottom: spacing.lg,
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    backgroundColor: colors.primaryDark,
    borderRadius: radius.full,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 4,
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  fabText: { fontSize: 14, fontWeight: '700', color: colors.white },
});
