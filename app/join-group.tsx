// 초대 코드로 그룹 참여 화면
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

// group_members 복합 PK(group_id, user_id) 중복 삽입 시 Postgres가 던지는 unique violation 코드
const UNIQUE_VIOLATION = '23505';

export default function JoinGroupScreen() {
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canJoin = code.trim().length > 0;

  // 뒤로갈 화면이 없으면(예: 딥링크로 바로 진입) router.back()이 앱 밖으로 나가버리므로 방어
  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }

  async function handleJoin() {
    if (!canJoin || joining) return;
    setErrorMsg(null);
    setJoining(true);

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) {
      setErrorMsg('로그인 정보를 확인할 수 없어요. 다시 로그인해주세요.');
      setJoining(false);
      return;
    }

    // groups에 RLS를 켜면 "멤버만 조회" 정책 때문에 아직 멤버가 아닌 사람은
    // invite_code로 직접 조회할 수 없다(정책은 행 단위라 "코드를 아는 사람만"을 표현 못 함).
    // → SECURITY DEFINER 함수가 코드를 검증하고 group_id만 돌려준다.
    //   대소문자/공백 정규화(upper/trim)는 함수 안에서 처리하므로 코드를 그대로 넘긴다.
    const { data: groupId, error: findError } = await supabase
      .rpc('find_group_by_invite_code', { p_code: code });

    if (findError || !groupId) {
      setErrorMsg('초대 코드를 다시 확인해주세요.');
      setJoining(false);
      return;
    }

    const { error: joinError } = await supabase.from('group_members').insert({
      group_id: groupId as string,
      user_id: userId,
    });

    if (joinError) {
      setErrorMsg(joinError.code === UNIQUE_VIOLATION ? '이미 참여 중인 그룹이에요.' : joinError.message);
      setJoining(false);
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
        <Text style={styles.headerTitle}>초대 코드로 참여</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.fieldBlock}>
          <Text style={styles.fieldLabel}>초대 코드</Text>
          <Text style={styles.codeDesc}>그룹장에게 받은 6자리 코드를 입력해주세요</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={[styles.textInput, styles.codeInput]}
              placeholder="예: XVX9PT"
              placeholderTextColor={colors.textLight}
              value={code}
              onChangeText={(v) => v.length <= 6 && setCode(v.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={6}
            />
          </View>
        </View>

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        <Pressable
          style={[styles.joinBtn, !canJoin && styles.joinBtnDisabled]}
          onPress={handleJoin}
          disabled={!canJoin || joining}
        >
          <Text style={[styles.joinBtnText, !canJoin && styles.joinBtnTextDisabled]}>
            {joining ? '참여하는 중...' : '참여하기'}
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
  codeDesc: { fontSize: 12, color: colors.textSub, marginTop: -4 },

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
  codeInput: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 4,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },

  joinBtn: {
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
  joinBtnDisabled: {
    backgroundColor: colors.grayLine,
    shadowOpacity: 0,
    elevation: 0,
  },
  joinBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.white,
  },
  joinBtnTextDisabled: {
    color: colors.textLight,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
});
