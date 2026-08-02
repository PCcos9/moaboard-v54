// 새 보드 만들기 화면 — 시안 2번 기반
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { colors, radius, spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';
import { formatDateLabel, todayISODate } from '@/utils/storage';

type Privacy = 'public' | 'private';

// ── 공개 설정 옵션 컴포넌트 ───────────────────────────────────
function PrivacyOption({
  selected,
  onSelect,
  icon,
  title,
  desc,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: React.ComponentProps<typeof FontAwesome>['name'];
  title: string;
  desc: string;
}) {
  return (
    <Pressable
      style={[styles.privacyCard, selected && styles.privacyCardSelected]}
      onPress={onSelect}
    >
      {/* 왼쪽 아이콘 */}
      <View style={[styles.privacyIcon, selected && styles.privacyIconSelected]}>
        <FontAwesome name={icon} size={16} color={selected ? colors.white : colors.textSub} />
      </View>
      {/* 텍스트 */}
      <View style={{ flex: 1 }}>
        <Text style={[styles.privacyTitle, selected && styles.privacyTitleSelected]}>
          {title}
        </Text>
        <Text style={styles.privacyDesc}>{desc}</Text>
      </View>
      {/* 라디오 버튼 */}
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected && <View style={styles.radioDot} />}
      </View>
    </Pressable>
  );
}

// ── 메인 화면 ─────────────────────────────────────────────────
export default function CreateBoardScreen() {
  const { groupId, date } = useLocalSearchParams<{ groupId?: string; date?: string }>();
  const [boardName, setBoardName] = useState('');
  const [desc, setDesc] = useState('');
  const [privacy, setPrivacy] = useState<Privacy>('public');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canCreate = boardName.trim().length > 0 && !!groupId;

  // 뒤로갈 화면이 없으면(예: 딥링크로 바로 진입) router.back()이 앱 밖으로 나가버리므로 방어
  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }

  async function handleCreate() {
    if (!canCreate || creating || !groupId) return;
    setErrorMsg(null);
    setCreating(true);

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) {
      setErrorMsg('로그인 정보를 확인할 수 없어요. 다시 로그인해주세요.');
      setCreating(false);
      return;
    }

    const { data: board, error } = await supabase
      .from('boards')
      .insert({
        title: boardName.trim(),
        group_id: groupId,
        created_by: userId,
        board_date: date ?? todayISODate(),
      })
      .select()
      .single();

    if (error || !board) {
      setErrorMsg(error?.message ?? '보드를 만들지 못했어요.');
      setCreating(false);
      return;
    }

    // 편집 화면으로 이동 (실제 보드 id로) — 보드 접근 권한은 이제 group_members로 관리됨
    router.replace(`/board/${board.id}`);
  }

  return (
    <SafeAreaView style={styles.container}>
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* ── 상단 헤더 ──────────────────────────────────────── */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={handleBack} hitSlop={8}>
          <FontAwesome name="chevron-left" size={18} color={colors.textDark} />
        </Pressable>
        <Text style={styles.headerTitle}>새 보드 만들기</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 캘린더에서 특정 날짜를 골라 들어온 경우, 어떤 날짜로 저장될지 안내 */}
        {date ? (
          <View style={styles.dateHint}>
            <FontAwesome name="calendar" size={12} color={colors.primaryDark} />
            <Text style={styles.dateHintText}>{formatDateLabel(date)}로 저장돼요</Text>
          </View>
        ) : null}

        {/* ── 보드 표지 영역 ─────────────────────────────── */}
        <Pressable style={styles.coverArea}>
          <View style={styles.coverIconWrap}>
            <FontAwesome name="image" size={28} color={colors.textLight} />
          </View>
          <Text style={styles.coverLabel}>보드 표지 추가</Text>
          <Text style={styles.coverSub}>(선택)</Text>
        </Pressable>

        {/* ── 보드 이름 ──────────────────────────────────── */}
        <View style={styles.fieldBlock}>
          <Text style={styles.fieldLabel}>보드 이름</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.textInput}
              placeholder="보드 이름을 입력해주세요"
              placeholderTextColor={colors.textLight}
              value={boardName}
              onChangeText={(v) => v.length <= 30 && setBoardName(v)}
              maxLength={30}
            />
            <Text style={styles.counter}>{boardName.length}/30</Text>
          </View>
        </View>

        {/* ── 한 줄 소개 ─────────────────────────────────── */}
        <View style={styles.fieldBlock}>
          <Text style={styles.fieldLabel}>한 줄 소개 <Text style={styles.optional}>(선택)</Text></Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={[styles.textInput, { minHeight: 56 }]}
              placeholder="보드에 대해 간단히 소개해 주세요"
              placeholderTextColor={colors.textLight}
              value={desc}
              onChangeText={(v) => v.length <= 50 && setDesc(v)}
              maxLength={50}
              multiline
              textAlignVertical="top"
            />
            <Text style={styles.counter}>{desc.length}/50</Text>
          </View>
        </View>

        {/* ── 공개 설정 ──────────────────────────────────── */}
        <View style={styles.fieldBlock}>
          <Text style={styles.fieldLabel}>공개 설정</Text>
          <View style={styles.privacyList}>
            <PrivacyOption
              selected={privacy === 'public'}
              onSelect={() => setPrivacy('public')}
              icon="globe"
              title="전체 공개"
              desc="링크를 가진 누구나 참여 가능"
            />
            <PrivacyOption
              selected={privacy === 'private'}
              onSelect={() => setPrivacy('private')}
              icon="lock"
              title="초대 전용"
              desc="초대받은 사람만 참여 가능"
            />
          </View>
        </View>

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        {/* ── 보드 만들기 버튼 ─────────────────────────────── */}
        <Pressable
          style={[styles.createBtn, !canCreate && styles.createBtnDisabled]}
          onPress={handleCreate}
          disabled={!canCreate || creating}
        >
          <Text style={[styles.createBtnText, !canCreate && styles.createBtnTextDisabled]}>
            {creating ? '만드는 중...' : '보드 만들기'}
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ── 스타일 ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  flex: { flex: 1 },

  /* 헤더 */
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

  /* 스크롤 */
  scroll: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xl + spacing.lg,
  },

  dateHint: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    alignSelf: 'flex-start',
    backgroundColor: colors.bgSoft, borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2, paddingVertical: spacing.xs + 2,
  },
  dateHintText: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },

  /* 표지 영역 */
  coverArea: {
    height: 120,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.grayLine,
    borderStyle: 'dashed',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  coverIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.grayBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  coverLabel: { fontSize: 14, fontWeight: '600', color: colors.textSub },
  coverSub: { fontSize: 12, color: colors.textLight },

  /* 공통 필드 */
  fieldBlock: { gap: spacing.sm },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: colors.textDark },
  optional: { fontWeight: '400', color: colors.textLight },

  /* 텍스트 입력 */
  inputWrap: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1.4,
    borderColor: colors.grayLine,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  textInput: {
    fontSize: 15,
    color: colors.textDark,
    paddingVertical: 0,
  },
  counter: {
    fontSize: 11,
    color: colors.textLight,
    textAlign: 'right',
    marginTop: 4,
  },

  /* 공개 설정 */
  privacyList: { gap: spacing.sm },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.grayLine,
    padding: spacing.md,
  },
  privacyCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.bgSoft,
  },
  privacyIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.grayBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyIconSelected: { backgroundColor: colors.primary },
  privacyTitle: { fontSize: 14, fontWeight: '600', color: colors.textDark, marginBottom: 2 },
  privacyTitleSelected: { color: colors.primary },
  privacyDesc: { fontSize: 12, color: colors.textSub },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.grayLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.primary },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },

  /* 보드 만들기 버튼 */
  createBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: radius.full,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  createBtnDisabled: {
    backgroundColor: colors.grayLine,
    shadowOpacity: 0,
    elevation: 0,
  },
  createBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.white,
  },
  createBtnTextDisabled: {
    color: colors.textLight,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
});
