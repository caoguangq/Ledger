import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Category } from '@/db/types';
import { useTheme } from '@/theme/tokens';

export function CategoryGrid({
  categories,
  selectedId,
  onSelect,
}: {
  categories: Category[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const theme = useTheme();

  return (
    <View style={styles.grid}>
      {categories.map((c) => {
        const selected = c.id === selectedId;
        return (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={c.name}
            accessibilityState={{ selected }}
            onPress={() => onSelect(c.id)}
            style={[
              styles.tile,
              {
                backgroundColor: selected ? theme.accentSoft : theme.card,
                borderColor: selected ? theme.accent : theme.line,
              },
            ]}>
            <Text style={styles.emoji}>{c.icon}</Text>
            <Text
              style={[styles.name, { color: selected ? theme.accent : theme.sub }]}
              numberOfLines={1}>
              {c.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: {
    width: '23.5%',
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 7,
    alignItems: 'center',
    gap: 2,
  },
  emoji: { fontSize: 17 },
  name: { fontSize: 10 },
});
