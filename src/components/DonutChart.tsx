
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import type { CategoryTotal, TxType } from '@/db/types';
import { donutSegments } from '@/lib/arc';
import { formatCents } from '@/lib/money';
import { percent } from '@/lib/stats';
import { chartColor } from '@/theme/palette';
import { SERIF_FONT, useTheme } from '@/theme/tokens';

export function DonutChart({
  totals,
  size,
  selectedId,
  onSelect,
  type = 'expense',
}: {
  totals: CategoryTotal[];
  size: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** 决定中心文案：支出 / 收入。 */
  type: TxType;
}) {
  const theme = useTheme();
  const segments = donutSegments(totals);
  const total = totals.reduce((acc, t) => acc + t.total_cents, 0);

  if (segments.length === 0) {
    return (
      <View style={[styles.empty, { height: size }]}>
        <Text style={{ color: theme.sub, fontSize: 12 }}>{type === 'expense' ? '暂无支出数据' : '暂无收入数据'}</Text>
      </View>
    );
  }

  const strokeWidth = Math.round(size * 0.13);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const selected = segments.find((s) => s.id === selectedId) ?? null;

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        {segments.map((segment) => {
          const isSelected = segment.id === selectedId;
          const length = Math.max(0, segment.endFraction - segment.startFraction);
          return (
            <Circle
              key={segment.id}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={chartColor(segment.id)}
              strokeWidth={isSelected ? strokeWidth + 4 : strokeWidth}
              strokeDasharray={`${length * circumference} ${circumference}`}
              strokeDashoffset={-segment.startFraction * circumference}
              // 起点转到 12 点方向
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              opacity={selectedId === null || isSelected ? 1 : 0.45}
              onPress={() => onSelect(isSelected ? null : segment.id)}
            />
          );
        })}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        {selected ? (
          <>
            <Text style={[styles.centerLabel, { color: theme.sub }]}>{selected.label}</Text>
            <Text style={[styles.centerValue, { color: theme.text }]}>
              ¥{formatCents(selected.total_cents)}
            </Text>
            <Text style={[styles.centerSub, { color: theme.sub }]}>
              {percent(selected.total_cents, total)}%
            </Text>
          </>
        ) : (
          <>
            <Text style={[styles.centerLabel, { color: theme.sub }]}>{type === 'expense' ? '总支出' : '总收入'}</Text>
            <Text style={[styles.centerValue, { color: theme.text }]}>¥{formatCents(total)}</Text>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', justifyContent: 'center' },
  center: { position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: 2 },
  centerLabel: { fontFamily: SERIF_FONT, fontSize: 11 },
  centerValue: { fontFamily: SERIF_FONT, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  centerSub: { fontSize: 11, fontVariant: ['tabular-nums'] },
});
