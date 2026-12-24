import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/Card';
import type { MonthTotals } from '@/db/types';
import { heroBalance } from '@/lib/balance';
import { formatCents } from '@/lib/money';
import { SERIF_FONT, useTheme } from '@/theme/tokens';

export function HeroBalanceCard({
  totals,
  budgetCents,
  loading,
  error,
  onRetry,
  onOpenBudgetSettings,
}: {
  totals: MonthTotals;
  budgetCents: number | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenBudgetSettings: () => void;
}) {
  const theme = useTheme();

  if (error) {
    return (
      <Card dashed style={[styles.hero, { borderColor: theme.danger }]}>
        <Text style={[styles.errorTitle, { color: theme.danger }]}>加载失败</Text>
        <View style={styles.errorRow}>
          <Text style={{ color: theme.sub, fontSize: 12, flex: 1 }} numberOfLines={2}>
            {error}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={[styles.retryBtn, { backgroundColor: theme.accent }]}>
            <Text style={styles.retryText}>重试</Text>
          </Pressable>
        </View>
      </Card>
    );
  }

  const balance = loading ? null : heroBalance(totals, budgetCents);
  const isOver = balance?.mode === 'over';

  return (
    <Card dashed style={[styles.hero, isOver && { borderColor: theme.danger }]}>
      {!balance ? (
        <>
          <Text style={[styles.label, { color: theme.sub }]}>本月预算</Text>
          <Text style={[styles.amount, { color: theme.text }]}>¥—</Text>
          <Text style={[styles.sub, { color: theme.sub }]}>正在加载…</Text>
        </>
      ) : (
        <>
          <View style={styles.topRow}>
            <Text style={[styles.label, { color: isOver ? theme.danger : theme.accent }]}>
              {balance.label}
            </Text>
            {balance.mode !== 'noBudget' ? (
              <View
                style={[
                  styles.pill,
                  { backgroundColor: isOver ? theme.dangerSoft : theme.accentSoft },
                ]}>
                <Text
                  style={[styles.pillText, { color: isOver ? theme.danger : theme.accent }]}>
                  已用 {balance.percentUsed}%
                </Text>
              </View>
            ) : null}
          </View>

          <Text style={[styles.amount, { color: isOver ? theme.danger : theme.text }]}>
            {balance.isNegative ? '-' : ''}¥{formatCents(balance.amountCents)}
          </Text>

          {balance.mode === 'noBudget' ? (
            <View style={styles.hintRow}>
              <Text style={[styles.sub, { color: theme.sub, flex: 1 }]}>
                设个月预算，看每月还剩多少
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={onOpenBudgetSettings}
                style={[styles.pill, { backgroundColor: theme.accentSoft }]}>
                <Text style={[styles.pillText, { color: theme.accent }]}>去设置 ›</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={[styles.track, { backgroundColor: theme.accentSoft }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${Math.min(balance.percentUsed, 100)}%`,
                      backgroundColor: isOver ? theme.danger : theme.accent,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.sub, { color: theme.sub }]}>
                预算 ¥{formatCents(balance.budgetCents ?? 0)} · 已花 ¥{formatCents(balance.usedCents)}
              </Text>
            </>
          )}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 14, gap: 8, padding: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontFamily: SERIF_FONT, fontSize: 13, fontWeight: '600' },
  amount: {
    fontFamily: SERIF_FONT,
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  sub: { fontSize: 12 },
  pill: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 10, fontWeight: '600' },
  track: { height: 5, borderRadius: 3, overflow: 'hidden', marginTop: 2 },
  fill: { height: '100%', borderRadius: 3 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorTitle: { fontSize: 14, fontWeight: '600' },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  retryBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 7 },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
});
