import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/Card';
import { DonutChart } from '@/components/DonutChart';
import { EmptyState } from '@/components/EmptyState';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionTitle } from '@/components/SectionTitle';
import { SegmentedControl } from '@/components/SegmentedControl';
import { TrendChart } from '@/components/TrendChart';
import { getCategoryTotals, getMonthlyTrend } from '@/db/transactions';
import type { CategoryTotal, TrendPoint, TxType } from '@/db/types';
import { currentMonth, monthRange } from '@/lib/dates';
import { formatCents } from '@/lib/money';
import { isOtherBucket, percent, topCategories } from '@/lib/stats';
import { useData } from '@/state/DataContext';
import { chartColor } from '@/theme/palette';
import { useTheme } from '@/theme/tokens';

export default function StatsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { db, version } = useData();

  const [month, setMonth] = useState(currentMonth());
  const [type, setType] = useState<TxType>('expense');
  const [totals, setTotals] = useState<CategoryTotal[]>([]);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [byCategory, trendPoints] = await Promise.all([
        getCategoryTotals(db, month, type),
        getMonthlyTrend(db, month, 6),
      ]);
      setTotals(byCategory);
      setTrend(trendPoints);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [db, month, type]);

  useEffect(() => {
    void load();
  }, [load, version]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const sum = totals.reduce((acc, t) => acc + t.total_cents, 0);
  const ranked = topCategories(totals, 5);
  const maxRankCents = Math.max(...ranked.map((r) => r.total_cents), 1);
  const range = monthRange(month);
  const hasData = sum > 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: insets.bottom + 90, gap: 12 }}>
      <ScreenHeader title="统计" />
      <MonthSwitcher month={month} onChange={setMonth} />

      <SegmentedControl<TxType>
        options={[
          { value: 'expense', label: '支出' },
          { value: 'income', label: '收入' },
        ]}
        value={type}
        onChange={(t) => {
          setType(t);
          setSelectedId(null);
        }}
      />

      {error ? <Text style={{ color: theme.danger, fontSize: 12 }}>加载失败：{error}</Text> : null}

      {hasData ? (
        <>
          <Card dashed style={styles.donutCard}>
            <DonutChart totals={totals} size={132} selectedId={selectedId} onSelect={setSelectedId} type={type} />
            <View style={styles.legend}>
              {topCategories(totals, 5).map((row) => (
                <Pressable
                  key={row.category_id}
                  onPress={() => {
                    if (isOtherBucket(row.category_id)) return;
                    setSelectedId(selectedId === row.category_id ? null : row.category_id);
                  }}
                  style={styles.legendRow}>
                  <View style={[styles.dot, { backgroundColor: chartColor(row.category_id) }]} />
                  <Text style={[styles.legendName, { color: theme.sub }]} numberOfLines={1}>
                    {row.name}
                  </Text>
                  <Text style={[styles.legendPercent, { color: theme.text }]}>
                    {percent(row.total_cents, sum)}%
                  </Text>
                </Pressable>
              ))}
            </View>
          </Card>

          <SectionTitle right="点分类看明细">分类排行</SectionTitle>
          <Card padding={12}>
            {ranked.map((row) => (
              <Pressable
                key={row.category_id}
                disabled={isOtherBucket(row.category_id)}
                onPress={() =>
                  router.push({
                    pathname: '/search',
                    params: { categoryId: row.category_id, from: range.from, to: range.to },
                  })
                }
                style={styles.rankRow}>
                <Text style={styles.rankEmoji}>{row.icon}</Text>
                <Text style={[styles.rankName, { color: theme.sub }]} numberOfLines={1}>
                  {row.name}
                </Text>
                <View style={[styles.rankTrack, { backgroundColor: theme.line }]}>
                  <View
                    style={[
                      styles.rankFill,
                      { width: `${Math.max(2, Math.min(100, (row.total_cents / maxRankCents) * 100))}%`, backgroundColor: chartColor(row.category_id) },
                    ]}
                  />
                </View>
                <Text style={[styles.rankAmount, { color: theme.text }]}>{formatCents(row.total_cents)}</Text>
              </Pressable>
            ))}
          </Card>
        </>
      ) : (
        <EmptyState title={`这个月还没有${type === 'expense' ? '支出' : '收入'}`} hint="记一笔之后这里会显示分类占比" />
      )}

      <SectionTitle right="支出 · 收入">近 6 个月</SectionTitle>
      <TrendChart points={trend} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  donutCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  legend: { flex: 1, gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 2 },
  legendName: { flex: 1, fontSize: 11 },
  legendPercent: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
  rankEmoji: { fontSize: 13, width: 20 },
  rankName: { fontSize: 12, width: 46 },
  rankTrack: { flex: 1, height: 5, borderRadius: 3, overflow: 'hidden' },
  rankFill: { height: '100%', borderRadius: 3 },
  rankAmount: { fontSize: 12, fontWeight: '600', width: 68, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
