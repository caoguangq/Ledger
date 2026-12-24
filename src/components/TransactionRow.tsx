import { Pressable, StyleSheet, Text } from 'react-native';

import type { TransactionWithCategory } from '@/db/types';
import { formatCents } from '@/lib/money';
import { useTheme } from '@/theme/tokens';

export function TransactionRow({
  tx,
  onPress,
}: {
  tx: TransactionWithCategory;
  onPress: () => void;
}) {
  const theme = useTheme();
  const isExpense = tx.type === 'expense';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: theme.line, backgroundColor: pressed ? theme.accentSoft : 'transparent' },
      ]}>
      <Text style={styles.emoji}>{tx.category_icon}</Text>
      <Text style={[styles.note, { color: theme.text }]} numberOfLines={1}>
        {tx.note.trim() === '' ? tx.category_name : tx.note}
      </Text>
      <Text style={[styles.amount, { color: isExpense ? theme.text : theme.income }]}>
        {isExpense ? '-' : '+'}
        {formatCents(tx.amount_cents)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderStyle: 'dotted',
  },
  emoji: { fontSize: 15 },
  note: { flex: 1, fontSize: 14 },
  amount: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
