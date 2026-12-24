import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/tokens';

export function Card({
  children,
  style,
  padding = 14,
  dashed = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  dashed?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.card,
          borderColor: dashed ? theme.paperDash : theme.line,
          borderStyle: dashed ? 'dashed' : 'solid',
          padding,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, borderWidth: 1 },
});
