import { StyleSheet, Text, View } from 'react-native';

import { formatCents } from '@/lib/money';
import { budgetState } from '@/lib/stats';
import { useTheme } from '@/theme/tokens';

export function BudgetBar({ usedCents, budgetCents }: { usedCents: number; budgetCents: number | null }) {
  const theme = useTheme();
  if (budgetCents === null) return null;

  const state = budgetState(usedCents, budgetCents);
  const width = Math.min(1, state.ratio) * 100;

  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }]}>
      <View style={styles.row}>
        <Text style={[styles.label, { color: theme.sub }]}>本月预算 {formatCents(budgetCents)}</Text>
        <Text style={[styles.value, { color: state.isOver ? theme.danger : theme.text }]}>
          {state.isOver
            ? `已超支 ${formatCents(state.overCents)}`
            : `剩余 ${formatCents(state.remainingCents)}`}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.line }]}>
        <View
          style={[
            styles.fill,
            { width: `${width}%`, backgroundColor: state.isOver ? theme.danger : theme.accent },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 12, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  label: { fontSize: 12 },
  value: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
});
