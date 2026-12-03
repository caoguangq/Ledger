import { StyleSheet, Text, View } from 'react-native';

import type { TrendPoint } from '@/db/types';
import { formatCents } from '@/lib/money';
import { useTheme } from '@/theme/tokens';

const MAX_BAR_HEIGHT = 64;

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const theme = useTheme();
  if (points.length === 0) return null;

  const max = Math.max(...points.flatMap((p) => [p.expense_cents, p.income_cents]), 1);

  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }]}>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.accent }]} />
          <Text style={[styles.legendText, { color: theme.sub }]}>支出</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.income }]} />
          <Text style={[styles.legendText, { color: theme.sub }]}>收入</Text>
        </View>
      </View>

      <View style={styles.chart}>
        {points.map((p) => {
          const expenseH = Math.round((p.expense_cents / max) * MAX_BAR_HEIGHT);
          const incomeH = Math.round((p.income_cents / max) * MAX_BAR_HEIGHT);
          return (
            <View key={p.month} style={styles.column}>
              <Text style={[styles.amountHint, { color: theme.sub }]} numberOfLines={1}>
                {p.expense_cents > 0 ? formatCents(p.expense_cents) : ''}
              </Text>
              <View style={styles.bars}>
                <View
                  style={[
                    styles.bar,
                    { height: Math.max(expenseH, p.expense_cents > 0 ? 2 : 0), backgroundColor: theme.accent },
                  ]}
                />
                <View
                  style={[
                    styles.bar,
                    { height: Math.max(incomeH, p.income_cents > 0 ? 2 : 0), backgroundColor: theme.income },
                  ]}
                />
              </View>
              <Text style={[styles.monthLabel, { color: theme.sub }]}>
                {Number(p.month.slice(5))}月
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 12, gap: 10 },
  legendRow: { flexDirection: 'row', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 2 },
  legendText: { fontSize: 11 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: MAX_BAR_HEIGHT + 34 },
  column: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  amountHint: { fontSize: 8, fontVariant: ['tabular-nums'], maxWidth: 44 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: MAX_BAR_HEIGHT },
  bar: { width: 7, borderRadius: 3 },
  monthLabel: { fontSize: 9, marginTop: 4 },
});
