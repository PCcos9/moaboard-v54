// 홈 화면 — 그룹 스위처 + 현재 그룹의 보드 목록 (Supabase)
import React, { useCallback, useState } from 'react';
import {
  Modal,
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
type GroupOption = { id: string; name: string };

// group_members로 내가 속한 group_id들을 찾고, groups에서 이름을 가져온다
async function loadMyGroups(): Promise<GroupOption[]> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) return [];

  const { data: memberships } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', userId);

  const groupIds = (memberships ?? []).map((m) => m.group_id as string);
  if (groupIds.length === 0) return [];

  const { data, error } = await supabase.from('groups').select('id, name').in('id', groupIds);
  if (error || !data) return [];
  return data as GroupOption[];
}

// 현재 선택된 그룹의 boards만 불러온다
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
      <Text style={styles.emptySubtitle}>새 보드를 만들어 팀원들과{'\n'}아이디어를 함께 모아보세요</Text>
      <Pressable style={styles.addBtn} onPress={onAdd}>
        <FontAwesome name="plus" size={14} color={colors.white} />
        <Text style={styles.addBtnText}>새 보드 만들기</Text>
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
        <FontAwesome name="sign-in" size={14} color={colors.primary} />
        <Text style={styles.secondaryBtnText}>초대 코드로 참여</Text>
      </Pressable>
    </View>
  );
}

// ── 메인 화면 ──────────────────────────────────────────────────
export default function HomeScreen() {
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [currentGroupId, setCurrentGroupId] = useState<string | null>(null);
  const [boards, setBoards] = useState<BoardMeta[]>([]);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  // 화면에 포커스될 때마다 내 그룹 목록 새로 로드 (그룹 생성/참여 후 돌아와도 반영)
  useFocusEffect(
    useCallback(() => {
      loadMyGroups().then((myGroups) => {
        setGroups(myGroups);
        setCurrentGroupId((prev) => {
          if (prev && myGroups.some((g) => g.id === prev)) return prev;
          return myGroups[0]?.id ?? null;
        });
      });
    }, []),
  );

  // 선택된 그룹이 바뀔 때마다 그 그룹의 보드 목록 로드
  useFocusEffect(
    useCallback(() => {
      if (!currentGroupId) {
        setBoards([]);
        return;
      }
      loadGroupBoards(currentGroupId).then(setBoards);
    }, [currentGroupId]),
  );

  const currentGroup = groups.find((g) => g.id === currentGroupId) ?? null;

  function goNewBoard() {
    if (!currentGroupId) {
      router.push('/create-group');
      return;
    }
    router.push({ pathname: '/create-board', params: { groupId: currentGroupId } });
  }

  function selectGroup(id: string) {
    setCurrentGroupId(id);
    setSwitcherOpen(false);
  }

  function goCreateGroup() {
    setSwitcherOpen(false);
    router.push('/create-group');
  }

  function goJoinGroup() {
    setSwitcherOpen(false);
    router.push('/join-group');
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* ── 상단 헤더 (그룹 스위처) ───────────────────────── */}
      <View style={styles.header}>
        <Pressable style={styles.groupSwitcher} onPress={() => setSwitcherOpen(true)}>
          <Text style={styles.logo} numberOfLines={1}>
            {currentGroup ? currentGroup.name : '모아보드'}
          </Text>
          <FontAwesome name="chevron-down" size={13} color={colors.textSub} style={styles.switcherChevron} />
        </Pressable>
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
      {groups.length === 0 ? (
        <NoGroupState onCreate={goCreateGroup} onJoin={goJoinGroup} />
      ) : boards.length === 0 ? (
        <EmptyBoardState onAdd={goNewBoard} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>내 보드</Text>
            <Pressable>
              <Text style={styles.sectionMore}>전체 보기 &gt;</Text>
            </Pressable>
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

      {/* ── 그룹 스위처 모달 ─────────────────────────────── */}
      <Modal
        visible={switcherOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSwitcherOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSwitcherOpen(false)} />
        <SafeAreaView style={styles.modalSheetWrap} pointerEvents="box-none">
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>내 그룹</Text>
            <ScrollView style={styles.modalGroupList}>
              {groups.map((g) => (
                <Pressable key={g.id} style={styles.groupRow} onPress={() => selectGroup(g.id)}>
                  <Text style={styles.groupRowText} numberOfLines={1}>{g.name}</Text>
                  {g.id === currentGroupId && (
                    <FontAwesome name="check" size={14} color={colors.primary} />
                  )}
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.modalActions}>
              <Pressable style={styles.modalActionBtn} onPress={goCreateGroup}>
                <FontAwesome name="plus" size={13} color={colors.primary} />
                <Text style={styles.modalActionText}>그룹 만들기</Text>
              </Pressable>
              <Pressable style={styles.modalActionBtn} onPress={goJoinGroup}>
                <FontAwesome name="sign-in" size={13} color={colors.primary} />
                <Text style={styles.modalActionText}>초대 코드로 참여</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ── 스타일 ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bgSoft },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    backgroundColor: colors.bgSoft,
  },
  groupSwitcher: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, paddingVertical: spacing.xs },
  logo: { fontFamily: 'Jua_400Regular', fontSize: 26, color: colors.primary, letterSpacing: 0, flexShrink: 1 },
  switcherChevron: { marginLeft: spacing.xs },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerIconBtn: { padding: spacing.xs + 2 },
  avatarBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 13, fontWeight: '700', color: colors.primary },

  scrollContent: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },

  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.textDark },
  sectionMore: { fontSize: 13, color: colors.textSub },

  card: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.white, borderRadius: radius.lg,
    padding: spacing.md, borderWidth: 1, borderColor: colors.grayLine, gap: spacing.md,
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
    gap: spacing.sm, backgroundColor: colors.primary,
    borderRadius: radius.full, paddingVertical: spacing.md + 2, marginTop: spacing.xs,
  },
  addBtnText: { fontSize: 15, fontWeight: '600', color: colors.white },

  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, backgroundColor: 'transparent',
    borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.primary,
    paddingVertical: spacing.md + 2, paddingHorizontal: spacing.xl,
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '600', color: colors.primary },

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

  /* 그룹 스위처 모달 */
  modalBackdrop: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  modalSheetWrap: { flex: 1, justifyContent: 'flex-start' },
  modalSheet: {
    marginTop: 72,
    marginHorizontal: spacing.lg,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
  },
  modalTitle: { fontSize: 15, fontWeight: '700', color: colors.textDark, marginBottom: spacing.xs },
  modalGroupList: { maxHeight: 240 },
  groupRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1, borderBottomColor: colors.grayLine,
  },
  groupRowText: { fontSize: 15, color: colors.textDark, flexShrink: 1, marginRight: spacing.sm },
  modalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  modalActionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.xs, paddingVertical: spacing.sm + 2,
    borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.primary,
  },
  modalActionText: { fontSize: 13, fontWeight: '600', color: colors.primary },
});
