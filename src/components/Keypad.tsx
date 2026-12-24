import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/tokens';

interface KeypadProps {
  onDigit: (digit: string) => void;
  onDot: () => void;
  onBackspace: () => void;
  onClear: () => void;
  onToday: () => void;
  onDone: () => void;
  doneEnabled: boolean;
}

export function Keypad({
  onDigit,
  onDot,
  onBackspace,
  onClear,
  onToday,
  onDone,
  doneEnabled,
}: KeypadProps) {
  const theme = useTheme();

  const keyStyle = (variant: 'digit' | 'fn' | 'done') => [
    styles.key,
    variant === 'digit' && { backgroundColor: theme.card, borderColor: theme.line },
    variant === 'fn' && { backgroundColor: theme.accentSoft, borderColor: theme.line },
    variant === 'done' && {
      backgroundColor: doneEnabled ? theme.accent : theme.line,
      borderColor: 'transparent',
    },
  ];

  return (
    <View style={styles.grid}>
      {['1', '2', '3'].map((d) => (
        <Pressable key={d} onPress={() => onDigit(d)} style={keyStyle('digit')}>
          <Text style={[styles.digit, { color: theme.text }]}>{d}</Text>
        </Pressable>
      ))}
      <Pressable onPress={onBackspace} style={keyStyle('fn')}>
        <Text style={[styles.fn, { color: theme.sub }]}>⌫</Text>
      </Pressable>

      {['4', '5', '6'].map((d) => (
        <Pressable key={d} onPress={() => onDigit(d)} style={keyStyle('digit')}>
          <Text style={[styles.digit, { color: theme.text }]}>{d}</Text>
        </Pressable>
      ))}
      <Pressable onPress={onToday} style={keyStyle('fn')}>
        <Text style={[styles.fn, { color: theme.sub }]}>今天</Text>
      </Pressable>

      {['7', '8', '9'].map((d) => (
        <Pressable key={d} onPress={() => onDigit(d)} style={keyStyle('digit')}>
          <Text style={[styles.digit, { color: theme.text }]}>{d}</Text>
        </Pressable>
      ))}
      <Pressable onPress={onClear} style={keyStyle('fn')}>
        <Text style={[styles.fn, { color: theme.sub }]}>清空</Text>
      </Pressable>

      <Pressable onPress={onDot} style={keyStyle('digit')}>
        <Text style={[styles.digit, { color: theme.text }]}>.</Text>
      </Pressable>
      <Pressable onPress={() => onDigit('0')} style={keyStyle('digit')}>
        <Text style={[styles.digit, { color: theme.text }]}>0</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="保存"
        disabled={!doneEnabled}
        onPress={onDone}
        style={[keyStyle('done'), styles.done]}>
        <Text style={[styles.doneText, { color: doneEnabled ? '#FFFFFF' : theme.sub }]}>完成</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  key: {
    width: '23.5%',
    paddingVertical: 13,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
  },
  digit: { fontSize: 19, fontWeight: '500', fontVariant: ['tabular-nums'] },
  fn: { fontSize: 14 },
  done: { width: '48.5%' },
  doneText: { fontSize: 15, fontWeight: '600' },
});
