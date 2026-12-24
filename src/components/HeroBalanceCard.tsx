import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Card } from '@/components/Card';
import type { MonthTotals } from '@/db/types';
import { heroBalance } from '@/lib/balance';
import { formatCents } from '@/lib/money';
import { useTheme } from '@/theme/tokens';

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
      <Card style={styles.errorCard}>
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
  const from = isOver ? theme.heroDangerFrom : theme.heroFrom;
  const to = isOver ? theme.heroDangerTo : theme.heroTo;

  return (
    <View style={styles.wrap}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="heroGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={from} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" rx={22} fill="url(#heroGrad)" />
        </Svg>
      </View>

      <View style={styles.content}>
        {!balance ? (
          <>
            <Text style={[styles.label, { color: theme.heroText }]}>本月预算</Text>
            <Text style={[styles.amount, { color: theme.heroText }]}>¥—</Text>
            <Text style={[styles.sub, { color: theme.heroSub }]}>正在加载…</Text>
          </>
        ) : (
          <>
            <View style={styles.topRow}>
              <Text style={[styles.label, { color: theme.heroText }]}>{balance.label}</Text>
              {balance.mode !== 'noBudget' ? (
                <View style={[styles.pill, { backgroundColor: theme.heroPill }]}>
                  <Text style={[styles.pillText, { color: theme.heroText }]}>
                    已用 {balance.percentUsed}%
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={[styles.amount, { color: theme.heroText }]}>
              {balance.isNegative ? '-' : ''}¥{formatCents(balance.amountCents)}
            </Text>

            {balance.mode === 'noBudget' ? (
              <View style={styles.hintRow}>
                <Text style={[styles.sub, { color: theme.heroSub, flex: 1 }]}>
                  设个月预算，看每月还剩多少
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpenBudgetSettings}
                  style={[styles.pill, { backgroundColor: theme.heroPill }]}>
                  <Text style={[styles.pillText, { color: theme.heroText }]}>去设置 ›</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={[styles.track, { backgroundColor: theme.heroTrack }]}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${Math.min(balance.percentUsed, 100)}%`,
                        backgroundColor: theme.heroFill,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.sub, { color: theme.heroSub }]}>
                  预算 ¥{formatCents(balance.budgetCents ?? 0)} · 已花 ¥{formatCents(balance.usedCents)}
                </Text>
              </>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 22, overflow: 'hidden', minHeight: 150 },
  content: { padding: 18, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 15, fontWeight: '600' },
  amount: {
    fontSize: 38,
    fontWeight: '700',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  sub: { fontSize: 12 },
  pill: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: '600' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 2 },
  fill: { height: '100%', borderRadius: 3 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorCard: { gap: 8 },
  errorTitle: { fontSize: 14, fontWeight: '600' },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  retryBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 7 },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
});
