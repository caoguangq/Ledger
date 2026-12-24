import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/Card';

import type { CategoryTotal } from '@/db/types';
import { formatCents } from '@/lib/money';
import { percent, topCategories } from '@/lib/stats';
import { chartColor } from '@/theme/palette';
import { useTheme } from '@/theme/tokens';

export function CategoryBars({ totals }: { totals: CategoryTotal[] }) {
  const theme = useTheme();
  const rows = topCategories(totals, 5);
  if (rows.length === 0) return null;

  const max = Math.max(...rows.map((r) => r.total_cents), 1);
  const sum = rows.reduce((acc, r) => acc + r.total_cents, 0);

  return (
    <Card dashed style={styles.card}>
      {rows.map((row) => (
        <View key={row.category_id} style={styles.row}>
          <View style={[styles.icon, { backgroundColor: theme.accentSoft }]}>
            <Text style={styles.emoji}>{row.icon}</Text>
          </View>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {row.name}
          </Text>
          <Text style={[styles.percent, { color: theme.sub }]}>{percent(row.total_cents, sum)}%</Text>
          <View style={[styles.track, { backgroundColor: theme.line }]}>
            <View
              style={[styles.fill, { width: `${(row.total_cents / max) * 100}%`, backgroundColor: chartColor(row.category_id) }]}
            />
          </View>
          <Text style={[styles.amount, { color: theme.text }]}>{formatCents(row.total_cents)}</Text>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 11 },
  name: { fontSize: 13, width: 52 },
  percent: { fontSize: 11, width: 42, textAlign: 'right', fontVariant: ['tabular-nums'] },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  amount: { fontSize: 13, fontWeight: '600', width: 74, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
