// 설정 화면 (스켈레톤)
import React from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, radius, spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

export default function SettingsTabScreen() {
  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.title}>설정</Text>
      </View>
      <View style={styles.empty}>
        <Text style={styles.emptyText}>설정 화면</Text>
        <Pressable style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutBtnText}>로그아웃</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bgSoft },
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.grayLine,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.textDark },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  emptyText: { fontSize: 15, color: colors.textLight },
  logoutBtn: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.grayLine,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  logoutBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.danger,
  },
});
