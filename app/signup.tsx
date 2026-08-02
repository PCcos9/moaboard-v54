// 회원가입 화면
import React, { useState } from 'react';
import {
  ActivityIndicator,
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
import { supabase } from '@/lib/supabase';
import { ensureProfile } from '@/lib/profile';

export default function SignupScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleSignup() {
    if (!email.trim() || !password) {
      setErrorMsg('이메일과 비밀번호를 입력해주세요.');
      return;
    }

    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    if (data.user) {
      await ensureProfile(data.user.id);
    }

    if (data.session) {
      router.replace('/(tabs)');
      return;
    }

    // 이메일 확인이 켜져 있으면 signUp 직후에는 session이 없음
    setInfoMsg('가입 확인 이메일을 보냈어요. 이메일 인증 후 로그인해주세요.');
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── 로고 ─────────────────────────────────────────── */}
        <View style={styles.logoArea}>
          <Text style={styles.logoText}>모아보드</Text>
          <Text style={styles.greeting}>반가워요! 👋</Text>
          <Text style={styles.subGreeting}>함께 그리고, 함께 모으는 보드</Text>
        </View>

        {/* ── 입력 폼 ───────────────────────────────────────── */}
        <View style={styles.form}>
          <View style={styles.labeledRow}>
            <Text style={styles.rowLabel}>이메일</Text>
            <TextInput
              style={styles.rowInput}
              placeholder="name@email.com"
              placeholderTextColor={colors.textLight}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>

          <View style={styles.labeledRow}>
            <Text style={styles.rowLabel}>비밀번호</Text>
            <TextInput
              style={styles.rowInput}
              placeholder="8자 이상 입력해주세요"
              placeholderTextColor={colors.textLight}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
            />
            <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
              <Text style={styles.pwToggle}>{showPassword ? '숨김' : '표시'}</Text>
            </Pressable>
          </View>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
          {infoMsg ? <Text style={styles.infoText}>{infoMsg}</Text> : null}

          {/* 가입 버튼 */}
          <Pressable
            style={[styles.signupBtn, loading && styles.signupBtnDisabled]}
            onPress={handleSignup}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.signupBtnText}>회원가입</Text>
            )}
          </Pressable>
        </View>

        {/* ── 링크 ─────────────────────────────────────────── */}
        <View style={styles.links}>
          <Text style={styles.linkText}>이미 계정이 있으신가요?</Text>
          <Pressable onPress={() => router.replace('/login')}>
            <Text style={[styles.linkText, styles.linkHighlight]}>로그인</Text>
          </Pressable>
        </View>

        {/* ── 하단 마스코트 ─────────────────────────────────── */}
        <View style={styles.mascotArea}>
          <View style={styles.mascotBubble}>
            <Text style={{ fontSize: 24 }}>🌿</Text>
          </View>
          <View style={[styles.mascotBubble, styles.mascotBubbleSm, { marginLeft: -8 }]}>
            <Text style={{ fontSize: 14 }}>✨</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ── 스타일 ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: 72,
    paddingBottom: spacing.xl,
  },

  /* 로고 */
  logoArea: {
    alignItems: 'center',
    marginBottom: spacing.xl + spacing.md,
  },
  logoText: {
    fontFamily: 'Jua_400Regular',
    fontSize: 42,
    color: colors.primary,
    marginBottom: spacing.sm,
  },
  greeting: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.textDark,
    marginBottom: spacing.xs,
  },
  subGreeting: {
    fontSize: 14,
    color: colors.textSub,
  },

  /* 입력 폼 */
  form: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  labeledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1.4,
    borderColor: colors.grayLine,
    paddingHorizontal: spacing.md,
    height: 52,
  },
  rowLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textLight,
    width: 56,
  },
  rowInput: {
    flex: 1,
    fontSize: 14,
    color: colors.textDark,
  },
  pwToggle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  signupBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: radius.lg,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    marginTop: spacing.xs,
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  signupBtnDisabled: {
    opacity: 0.6,
  },
  signupBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.white,
    letterSpacing: 0.5,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    marginTop: spacing.xs,
  },
  infoText: {
    color: colors.textSub,
    fontSize: 13,
    marginTop: spacing.xs,
  },

  /* 링크 */
  links: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  linkText: {
    fontSize: 13,
    color: colors.textSub,
  },
  linkHighlight: {
    color: colors.primary,
    fontWeight: '600',
  },

  /* 마스코트 */
  mascotArea: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
    marginTop: spacing.sm,
  },
  mascotBubble: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mascotBubbleSm: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.accentYellow,
    marginBottom: 4,
  },
});
