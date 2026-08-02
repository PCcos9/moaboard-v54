// 내 그룹 목록 화면 — 그룹을 고르면 그 그룹의 보드 목록으로 이동
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { colors, radius, spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

type GroupCard = { id: string; name: string; boardCount: number; memberCount: number };

const TINTS = [
  { bg: '#E8F8E1', icon: '🌱' },
  { bg: '#E8EEFF', icon: '💼' },
  { bg: '#FFF0E3', icon: '🎨' },
  { bg: '#FFF8E1', icon: '⭐' },
  { bg: '#FFE8EE', icon: '💗' },
  { bg: '#F0E8FF', icon: '🎵' },
];

// group_members로 내 group_id들을 찾고, 각 그룹의 이름/보드 수/멤버 수를 모아 온다
async function loadGroupCards(): Promise<GroupCard[]> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) return [];

  const { data: memberships } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', userId);

  const groupIds = (memberships ?? []).map((m) => m.group_id as string);
  if (groupIds.length === 0) return [];

  const [{ data: groupsData }, { data: boardsData }, { data: membersData }] = await Promise.all([
    supabase.from('groups').select('id, name').in('id', groupIds),
    supabase.from('boards').select('id, group_id').in('group_id', groupIds),
    supabase.from('group_members').select('group_id').in('group_id', groupIds),
  ]);

  const boardCountMap = new Map<string, number>();
  (boardsData ?? []).forEach((b) => boardCountMap.set(b.group_id, (boardCountMap.get(b.group_id) ?? 0) + 1));

  const memberCountMap = new Map<string, number>();
  (membersData ?? []).forEach((m) => memberCountMap.set(m.group_id, (memberCountMap.get(m.group_id) ?? 0) + 1));

  return (groupsData ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    boardCount: boardCountMap.get(g.id) ?? 0,
    memberCount: memberCountMap.get(g.id) ?? 0,
  }));
}

function GroupListCard({
  group,
  index,
  onPress,
}: {
  group: GroupCard;
  index: number;
  onPress: () => void;
}) {
  const tint = TINTS[index % TINTS.length];
  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={[styles.cardIconBox, { backgroundColor: tint.bg }]}>
        <Text style={{ fontSize: 20 }}>{tint.icon}</Text>
      </View>
      <View style={styles.cardInfo}>
        <Text style={styles.cardTitle} numberOfLines={1}>{group.name}</Text>
        <Text style={styles.cardMeta}>보드 {group.boardCount}개 · 멤버 {group.memberCount}명</Text>
      </View>
      <FontAwesome name="chevron-right" size={13} color={colors.textLight} />
    </Pressable>
  );
}

export default function GroupsScreen() {
  const [groups, setGroups] = useState<GroupCard[]>([]);

  useFocusEffect(
    useCallback(() => {
      loadGroupCards().then(setGroups);
    }, []),
  );

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={handleBack} hitSlop={8}>
          <FontAwesome name="chevron-left" size={18} color={colors.textDark} />
        </Pressable>
        <Text style={styles.headerTitle}>내 그룹</Text>
        <Pressable style={styles.createChip} onPress={() => router.push('/create-group')}>
          <Text style={styles.createChipText}>+ 그룹 만들기</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.hint}>그룹을 선택하면 그룹의 보드 목록이 열려요</Text>

        {groups.map((g, i) => (
          <GroupListCard
            key={g.id}
            group={g}
            index={i}
            onPress={() => router.push(`/group/${g.id}`)}
          />
        ))}

        <Pressable style={styles.joinBtn} onPress={() => router.push('/join-group')}>
          <Text style={styles.joinBtnText}>초대 코드로 그룹 참여</Text>
        </Pressable>
      </ScrollView>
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
  headerTitle: { fontSize: 16, fontWeight: '700', color: colors.textDark },
  createChip: {
    paddingHorizontal: spacing.sm + 2, paddingVertical: spacing.xs + 2,
    borderRadius: radius.full, backgroundColor: colors.primaryLight,
  },
  createChipText: { fontSize: 12.5, fontWeight: '700', color: colors.primaryDark },

  scroll: { padding: spacing.lg, gap: spacing.sm + 3, paddingBottom: spacing.xl },
  hint: { fontSize: 12.5, color: colors.textLight, marginBottom: spacing.xs },

  card: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  cardIconBox: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  cardInfo: { flex: 1 },
  cardTitle: { fontSize: 15.5, fontWeight: '700', color: colors.textDark, marginBottom: 3 },
  cardMeta: { fontSize: 12, color: colors.textLight },

  joinBtn: {
    height: 52, borderRadius: radius.lg,
    borderWidth: 1.5, borderColor: colors.grayLine, borderStyle: 'dashed',
    backgroundColor: colors.white,
    alignItems: 'center', justifyContent: 'center',
    marginTop: spacing.xs,
  },
  joinBtnText: { fontSize: 14.5, fontWeight: '700', color: colors.textSub },
});
