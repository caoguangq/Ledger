import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/tokens';

export default function AddScreen() {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.back()}
      style={[styles.container, { backgroundColor: theme.bg }]}>
      <Text style={[styles.title, { color: theme.text }]}>记一笔</Text>
      <Text style={{ color: theme.sub }}>占位页面，点任意处返回</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { fontSize: 22, fontWeight: '700' },
});
