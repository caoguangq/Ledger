import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatMonthLabel, shiftMonth } from '@/lib/dates';
import { SERIF_FONT, useTheme } from '@/theme/tokens';

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="上个月"
        hitSlop={10}
        onPress={() => onChange(shiftMonth(month, -1))}
        style={styles.arrow}>
        <Ionicons name="chevron-back" size={18} color={theme.sub} />
      </Pressable>
      <Text style={[styles.label, { color: theme.text }]}>{formatMonthLabel(month)}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="下个月"
        hitSlop={10}
        onPress={() => onChange(shiftMonth(month, 1))}
        style={styles.arrow}>
        <Ionicons name="chevron-forward" size={18} color={theme.sub} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  arrow: { padding: 6 },
  label: { fontFamily: SERIF_FONT, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
