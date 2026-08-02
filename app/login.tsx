// 로그인 화면 — 시안 1번 기반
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

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleLogin() {
    if (!email.trim() || !password) {
      setErrorMsg('이메일과 비밀번호를 입력해주세요.');
      return;
    }

    setErrorMsg(null);
    setLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    await ensureProfile(data.user.id);
    router.replace('/(tabs)');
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
          <Text style={styles.greeting}>반가워요</Text>
          <Text style={styles.subGreeting}>계정에 로그인해 주세요</Text>
        </View>

        {/* ── 입력 폼 ───────────────────────────────────────── */}
        <View style={styles.form}>
          <View style={styles.inputWrapper}>
            <FontAwesome name="envelope-o" size={16} color={colors.textLight} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="이메일"
              placeholderTextColor={colors.textLight}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>

          <View style={styles.inputWrapper}>
            <FontAwesome name="lock" size={17} color={colors.textLight} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="비밀번호"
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

          {/* 로그인 버튼 */}
          <Pressable
            style={[styles.loginBtn, loading && styles.loginBtnDisabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.loginBtnText}>로그인</Text>
            )}
          </Pressable>
        </View>

        {/* ── 링크 ─────────────────────────────────────────── */}
        <View style={styles.links}>
          <Pressable>
            <Text style={styles.linkText}>비밀번호 찾기</Text>
          </Pressable>
          <Text style={styles.linkDivider}>|</Text>
          <Pressable onPress={() => router.push('/signup')}>
            <Text style={[styles.linkText, styles.linkHighlight]}>회원가입</Text>
          </Pressable>
        </View>

        {/* ── 소셜 로그인 구분선 ────────────────────────────── */}
        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerLabel}>또는</Text>
          <View style={styles.dividerLine} />
        </View>

        {/* ── 소셜 로그인 버튼 3개 ──────────────────────────── */}
        <View style={styles.socialRow}>
          <SocialBtn icon="google" label="Google" color="#EA4335" />
          <SocialBtn icon="github" label="GitHub" color="#222222" />
          <SocialBtn icon="apple" label="Apple" color="#000000" />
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

// ── 소셜 버튼 컴포넌트 ─────────────────────────────────────────
function SocialBtn({
  icon,
  label,
  color,
}: {
  icon: React.ComponentProps<typeof FontAwesome>['name'];
  label: string;
  color: string;
}) {
  return (
    <Pressable style={styles.socialBtn}>
      <FontAwesome name={icon} size={20} color={color} />
      <Text style={styles.socialBtnText}>{label}</Text>
    </Pressable>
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
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1.4,
    borderColor: colors.grayLine,
    paddingHorizontal: spacing.md,
  },
  inputIcon: {
    marginRight: spacing.sm,
  },
  input: {
    flex: 1,
    paddingVertical: spacing.md,
    fontSize: 15,
    color: colors.textDark,
  },
  pwToggle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  loginBtn: {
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
  loginBtnDisabled: {
    opacity: 0.6,
  },
  loginBtnText: {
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
  linkDivider: {
    color: colors.grayLine,
    fontSize: 13,
  },

  /* 구분선 */
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.grayLine,
  },
  dividerLabel: {
    fontSize: 13,
    color: colors.textLight,
  },

  /* 소셜 로그인 */
  socialRow: {
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  socialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  socialBtnText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.textDark,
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
