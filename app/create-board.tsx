// 새 보드 만들기 화면 — 시안 2번 기반
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { colors, radius, spacing } from '@/constants/theme';
import { upsertBoardMeta, todayLabel } from '@/utils/storage';

// ── 6자리 랜덤 초대 코드 생성 ─────────────────────────────────
function generateCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 혼동 문자 제외
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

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
  const [boardName, setBoardName] = useState('');
  const [desc, setDesc] = useState('');
  const [privacy, setPrivacy] = useState<Privacy>('public');
  const [inviteCode] = useState(() => generateCode());
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);

  const canCreate = boardName.trim().length > 0;

  function handleCopy() {
    // 실제 클립보드 접근 없이 시각적 피드백만 제공
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleCreate() {
    if (!canCreate || creating) return;
    setCreating(true);
    const newId = `board_${Date.now()}`;
    try {
      await upsertBoardMeta({
        id: newId,
        title: boardName.trim(),
        updatedAt: todayLabel(),
      });
      // 편집 화면으로 이동 (새 보드 ID로, /board/new 아님)
      router.replace(`/board/${newId}`);
    } catch {
      setCreating(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* ── 상단 헤더 ──────────────────────────────────────── */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <FontAwesome name="chevron-left" size={16} color={colors.textDark} />
        </Pressable>
        <Text style={styles.headerTitle}>새 보드 만들기</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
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

        {/* ── 초대 코드 ──────────────────────────────────── */}
        <View style={styles.fieldBlock}>
          <Text style={styles.fieldLabel}>초대 코드</Text>
          <Text style={styles.codeDesc}>이 코드를 공유해 팀원을 초대하세요</Text>
          <View style={styles.codeRow}>
            {/* 코드 표시 */}
            <View style={styles.codeBox}>
              {inviteCode.split('').map((ch, i) => (
                <View key={i} style={styles.codeChar}>
                  <Text style={styles.codeCharText}>{ch}</Text>
                </View>
              ))}
            </View>
            {/* 복사 버튼 */}
            <Pressable
              style={[styles.copyBtn, copied && styles.copyBtnDone]}
              onPress={handleCopy}
            >
              <FontAwesome
                name={copied ? 'check' : 'copy'}
                size={13}
                color={copied ? colors.white : colors.primary}
              />
              <Text style={[styles.copyBtnText, copied && { color: colors.white }]}>
                {copied ? '복사됨' : '복사'}
              </Text>
            </Pressable>
          </View>
        </View>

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
  );
}

// ── 스타일 ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgSoft },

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
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: colors.textDark },

  /* 스크롤 */
  scroll: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xl + spacing.lg,
  },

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
    borderWidth: 1,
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
    backgroundColor: '#F5FBF0',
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

  /* 초대 코드 */
  codeDesc: { fontSize: 12, color: colors.textSub, marginTop: -4 },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  codeBox: {
    flexDirection: 'row',
    gap: spacing.xs,
    flex: 1,
  },
  codeChar: {
    flex: 1,
    aspectRatio: 1,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeCharText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: 0,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.white,
  },
  copyBtnDone: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  copyBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },

  /* 보드 만들기 버튼 */
  createBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    shadowColor: colors.primary,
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
});
