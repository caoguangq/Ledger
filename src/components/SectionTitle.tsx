import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SERIF_FONT, useTheme } from '@/theme/tokens';

export function SectionTitle({ children, right }: { children: ReactNode; right?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.title, { color: theme.sub }]}>{children}</Text>
      {right ? <Text style={[styles.right, { color: theme.sub }]}>{right}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  title: { fontFamily: SERIF_FONT, fontSize: 12 },
  right: { fontSize: 10 },
});
