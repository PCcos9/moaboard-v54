// 새 그룹 만들기 화면 — 그룹 생성 + 만든 사람을 group_members에 자동 추가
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
import { router } from 'expo-router';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { colors, radius, spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

// ── 6자리 랜덤 초대 코드 생성 ─────────────────────────────────
function generateCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 혼동 문자 제외
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export default function CreateGroupScreen() {
  const [groupName, setGroupName] = useState('');
  const [inviteCode] = useState(() => generateCode());
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canCreate = groupName.trim().length > 0;

  // 뒤로갈 화면이 없으면(예: 딥링크로 바로 진입) router.back()이 앱 밖으로 나가버리므로 방어
  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }

  function handleCopy() {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleCreate() {
    if (!canCreate || creating) return;
    setErrorMsg(null);
    setCreating(true);

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) {
      setErrorMsg('로그인 정보를 확인할 수 없어요. 다시 로그인해주세요.');
      setCreating(false);
      return;
    }

    const { data: group, error } = await supabase
      .from('groups')
      .insert({
        name: groupName.trim(),
        invite_code: inviteCode,
        created_by: userId,
      })
      .select()
      .single();

    if (error || !group) {
      setErrorMsg(error?.message ?? '그룹을 만들지 못했어요.');
      setCreating(false);
      return;
    }

    const { error: memberError } = await supabase.from('group_members').insert({
      group_id: group.id,
      user_id: userId,
    });

    if (memberError) {
      setErrorMsg(memberError.message);
      setCreating(false);
      return;
    }

    router.replace('/(tabs)');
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
        <Text style={styles.headerTitle}>새 그룹 만들기</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── 그룹 이름 ──────────────────────────────────── */}
        <View style={styles.fieldBlock}>
          <Text style={styles.fieldLabel}>그룹 이름</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.textInput}
              placeholder="그룹 이름을 입력해주세요"
              placeholderTextColor={colors.textLight}
              value={groupName}
              onChangeText={(v) => v.length <= 30 && setGroupName(v)}
              maxLength={30}
            />
            <Text style={styles.counter}>{groupName.length}/30</Text>
          </View>
        </View>

        {/* ── 초대 코드 ──────────────────────────────────── */}
        <View style={styles.fieldBlock}>
          <Text style={styles.fieldLabel}>초대 코드</Text>
          <Text style={styles.codeDesc}>이 코드를 공유해 팀원을 초대하세요</Text>
          <View style={styles.codeRow}>
            <View style={styles.codeBox}>
              {inviteCode.split('').map((ch, i) => (
                <View key={i} style={styles.codeChar}>
                  <Text style={styles.codeCharText}>{ch}</Text>
                </View>
              ))}
            </View>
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

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        {/* ── 그룹 만들기 버튼 ─────────────────────────────── */}
        <Pressable
          style={[styles.createBtn, !canCreate && styles.createBtnDisabled]}
          onPress={handleCreate}
          disabled={!canCreate || creating}
        >
          <Text style={[styles.createBtnText, !canCreate && styles.createBtnTextDisabled]}>
            {creating ? '만드는 중...' : '그룹 만들기'}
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

  scroll: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xl + spacing.lg,
  },

  fieldBlock: { gap: spacing.sm },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: colors.textDark },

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
