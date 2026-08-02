// 홈 화면 — 최근 작업한 보드(모든 그룹) + 그룹 목록 진입 배너 (Supabase)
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
import { type BoardMeta, formatDateLabel } from '@/utils/storage';

type BoardRow = { id: string; title: string; board_date: string | null; created_at: string };

// group_members로 내가 속한 group_id들을 찾고, 그 그룹들의 boards를 최신순으로 불러온다
async function loadHomeData(): Promise<{ boards: BoardMeta[]; groupIds: string[] }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) return { boards: [], groupIds: [] };

  const { data: memberships } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', userId);

  const groupIds = (memberships ?? []).map((m) => m.group_id as string);
  if (groupIds.length === 0) return { boards: [], groupIds: [] };

  const { data, error } = await supabase
    .from('boards')
    .select('id, title, board_date, created_at')
    .in('group_id', groupIds);

  const boards: BoardMeta[] =
    error || !data
      ? []
      : (data as BoardRow[])
          .sort((a, b) => (b.board_date ?? b.created_at).localeCompare(a.board_date ?? a.created_at))
          .map((b) => ({
            id: b.id,
            title: b.title,
            updatedAt: formatDateLabel(b.board_date ?? b.created_at),
          }));

  return { boards, groupIds };
}

// ── 카드 표시용 스타일 프리셋 (저장 보드에 순환 적용) ────────
const CARD_STYLES = [
  { icon: 'pencil'     as const, iconBg: '#E8F8E1', iconColor: colors.primary },
  { icon: 'briefcase'  as const, iconBg: '#E8EEFF', iconColor: '#4B7BFF' },
  { icon: 'paint-brush'as const, iconBg: '#FFF0E3', iconColor: '#FF8A00' },
  { icon: 'star'       as const, iconBg: '#FFF8E1', iconColor: '#FFD600' },
  { icon: 'heart'      as const, iconBg: '#FFE8EE', iconColor: '#FF4B55' },
  { icon: 'music'      as const, iconBg: '#F0E8FF', iconColor: '#B45FE8' },
];

const MEMBER_COLORS_POOL = [
  ['#FF4B55', '#4B7BFF', '#FFD600'],
  ['#7ED957', '#B45FE8', '#FF8A00'],
  ['#FF4B55', '#4B7BFF', '#FFD600', '#7ED957'],
  ['#FF8A00', '#4B7BFF'],
];

// ── 참여자 점 컴포넌트 ─────────────────────────────────────────
function MemberDots({ colors: memberColors }: { colors: string[] }) {
  return (
    <View style={styles.memberDots}>
      {memberColors.slice(0, 4).map((c, i) => (
        <View
          key={i}
          style={[
            styles.memberDot,
            { backgroundColor: c, marginLeft: i > 0 ? -7 : 0, zIndex: memberColors.length - i },
          ]}
        />
      ))}
    </View>
  );
}

// ── 보드 카드 ──────────────────────────────────────────────────
function BoardCard({
  meta,
  index,
  onPress,
}: {
  meta: BoardMeta;
  index: number;
  onPress: () => void;
}) {
  const style = CARD_STYLES[index % CARD_STYLES.length];
  const memberColors = MEMBER_COLORS_POOL[index % MEMBER_COLORS_POOL.length];

  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={[styles.cardIconBox, { backgroundColor: style.iconBg }]}>
        <FontAwesome name={style.icon} size={22} color={style.iconColor} />
      </View>
      <View style={styles.cardInfo}>
        <Text style={styles.cardTitle} numberOfLines={1}>{meta.title}</Text>
        <Text style={styles.cardDate}>{meta.updatedAt}</Text>
      </View>
      <View style={styles.cardRight}>
        <MemberDots colors={memberColors} />
        <FontAwesome
          name="chevron-right"
          size={12}
          color={colors.textLight}
          style={{ marginLeft: spacing.sm }}
        />
      </View>
    </Pressable>
  );
}

// ── 그룹 진입 배너 ("내 그룹 n개에서 함께 그리는 중") ───────────
function GroupBanner({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Pressable style={styles.groupBanner} onPress={onPress}>
      <View style={styles.groupBannerIcon}>
        <Text style={{ fontSize: 17 }}>🌱</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.groupBannerTitle}>내 그룹 {count}개에서 함께 그리는 중</Text>
        <Text style={styles.groupBannerSubtitle}>그룹을 골라 보드 목록으로 들어가요</Text>
      </View>
      <FontAwesome name="chevron-right" size={13} color={colors.primaryDark} />
    </Pressable>
  );
}

// ── 보드 없음(그룹은 있음) ───────────────────────────────────────
function EmptyBoardState({ onAdd }: { onAdd: () => void }) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.mascotOuter}>
        <View style={styles.mascotInner}>
          <Text style={styles.mascotEmoji}>📋</Text>
        </View>
        <View style={[styles.decoCircle, { top: 8, right: 8, backgroundColor: colors.accentYellow }]} />
        <View style={[styles.decoCircle, { bottom: 16, left: 4, backgroundColor: '#FFD6E0', width: 10, height: 10, borderRadius: 5 }]} />
        <View style={[styles.decoCircle, { top: 20, left: 0, backgroundColor: colors.primaryLight, width: 8, height: 8, borderRadius: 4 }]} />
      </View>
      <Text style={styles.emptyTitle}>아직 보드가 없어요</Text>
      <Text style={styles.emptySubtitle}>새로운 아이디어를{'\n'}보드로 시작해 보세요!</Text>
      <Pressable style={styles.addBtn} onPress={onAdd}>
        <FontAwesome name="plus" size={14} color={colors.white} />
        <Text style={styles.addBtnText}>새 보드 추가</Text>
      </Pressable>
    </View>
  );
}

// ── 그룹 없음 ─────────────────────────────────────────────────
function NoGroupState({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.mascotOuter}>
        <View style={styles.mascotInner}>
          <Text style={styles.mascotEmoji}>👋</Text>
        </View>
      </View>
      <Text style={styles.emptyTitle}>아직 속한 그룹이 없어요</Text>
      <Text style={styles.emptySubtitle}>그룹을 만들거나{'\n'}초대 코드로 참여해보세요</Text>
      <Pressable style={styles.addBtn} onPress={onCreate}>
        <FontAwesome name="plus" size={14} color={colors.white} />
        <Text style={styles.addBtnText}>그룹 만들기</Text>
      </Pressable>
      <Pressable style={styles.secondaryBtn} onPress={onJoin}>
        <FontAwesome name="sign-in" size={14} color={colors.primaryDark} />
        <Text style={styles.secondaryBtnText}>초대 코드로 참여</Text>
      </Pressable>
    </View>
  );
}

// ── 메인 화면 ──────────────────────────────────────────────────
export default function HomeScreen() {
  const [boards, setBoards] = useState<BoardMeta[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);

  // 화면에 포커스될 때마다 목록 새로 로드 (그룹/보드 생성 후 돌아와도 반영)
  useFocusEffect(
    useCallback(() => {
      loadHomeData().then(({ boards, groupIds }) => {
        setBoards(boards);
        setGroupIds(groupIds);
      });
    }, []),
  );

  function goGroups() {
    router.push('/groups');
  }

  function goNewBoard() {
    if (groupIds.length === 0) {
      router.push('/create-group');
    } else if (groupIds.length === 1) {
      router.push({ pathname: '/create-board', params: { groupId: groupIds[0] } });
    } else {
      // 그룹이 여러 개면 어느 그룹에 만들지 먼저 골라야 함
      goGroups();
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* ── 상단 헤더 ─────────────────────────────────────── */}
      <View style={styles.header}>
        <Text style={styles.logo}>모아보드</Text>
        <View style={styles.headerRight}>
          <Pressable style={styles.headerIconBtn}>
            <FontAwesome name="bell-o" size={20} color={colors.textDark} />
          </Pressable>
          <Pressable style={styles.avatarBtn}>
            <Text style={styles.avatarText}>나</Text>
          </Pressable>
        </View>
      </View>

      {/* ── 콘텐츠 ───────────────────────────────────────── */}
      {groupIds.length === 0 ? (
        <NoGroupState onCreate={() => router.push('/create-group')} onJoin={() => router.push('/join-group')} />
      ) : boards.length === 0 ? (
        <>
          <View style={styles.bannerWrap}>
            <GroupBanner count={groupIds.length} onPress={goGroups} />
          </View>
          <EmptyBoardState onAdd={goNewBoard} />
        </>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <GroupBanner count={groupIds.length} onPress={goGroups} />

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>최근 작업한 보드</Text>
            <Text style={styles.sectionCount}>{boards.length}개</Text>
          </View>

          {boards.map((meta, i) => (
            <BoardCard
              key={meta.id}
              meta={meta}
              index={i}
              onPress={() => router.push(`/board/${meta.id}`)}
            />
          ))}

          <Pressable style={styles.addBtn} onPress={goNewBoard}>
            <FontAwesome name="plus" size={14} color={colors.white} />
            <Text style={styles.addBtnText}>새 보드 추가</Text>
          </Pressable>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

// ── 스타일 ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.white },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    backgroundColor: colors.white,
  },
  logo: { fontFamily: 'Jua_400Regular', fontSize: 26, color: colors.primary, letterSpacing: 0 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerIconBtn: { padding: spacing.xs + 2 },
  avatarBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 13, fontWeight: '700', color: colors.primary },

  bannerWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },

  groupBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.primaryLight, borderRadius: radius.lg,
    padding: spacing.md,
  },
  groupBannerIcon: {
    width: 38, height: 38, borderRadius: radius.md,
    backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center',
  },
  groupBannerTitle: { fontSize: 14, fontWeight: '800', color: colors.primaryDark },
  groupBannerSubtitle: { fontSize: 12, color: colors.textSub, marginTop: 3 },

  scrollContent: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },

  sectionHeader: {
    flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between',
    marginTop: spacing.xs, marginBottom: spacing.xs,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.textDark },
  sectionCount: { fontSize: 12.5, color: colors.textLight },

  card: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: spacing.sm, gap: spacing.md,
  },
  cardIconBox: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  cardInfo: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: colors.textDark, marginBottom: 3 },
  cardDate: { fontSize: 12, color: colors.textLight },
  cardRight: { flexDirection: 'row', alignItems: 'center' },
  memberDots: { flexDirection: 'row', alignItems: 'center' },
  memberDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.white },

  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, backgroundColor: colors.primaryDark,
    borderRadius: radius.full, paddingVertical: spacing.md + 2, marginTop: spacing.xs,
  },
  addBtnText: { fontSize: 15, fontWeight: '600', color: colors.white },

  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, backgroundColor: 'transparent',
    borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.primaryDark,
    paddingVertical: spacing.md + 2, paddingHorizontal: spacing.xl,
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '600', color: colors.primaryDark },

  emptyWrap: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: spacing.xl, gap: spacing.md,
  },
  mascotOuter: { position: 'relative', width: 140, height: 140, marginBottom: spacing.md, alignItems: 'center', justifyContent: 'center' },
  mascotInner: { width: 120, height: 120, borderRadius: 60, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  mascotEmoji: { fontSize: 54 },
  decoCircle: { position: 'absolute', width: 14, height: 14, borderRadius: 7 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.textDark, textAlign: 'center' },
  emptySubtitle: { fontSize: 14, color: colors.textSub, textAlign: 'center', lineHeight: 20, marginBottom: spacing.sm },
});
