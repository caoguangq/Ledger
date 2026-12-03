import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/tokens';

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.container}>
      <Ionicons name="receipt-outline" size={34} color={theme.sub} />
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      {hint ? <Text style={[styles.hint, { color: theme.sub }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 8 },
  title: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 12 },
});
