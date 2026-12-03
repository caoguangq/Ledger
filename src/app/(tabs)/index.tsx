import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BudgetBar } from '@/components/BudgetBar';
import { CategoryBars } from '@/components/CategoryBars';
import { EmptyState } from '@/components/EmptyState';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { TransactionRow } from '@/components/TransactionRow';
import { getCategoryTotals, getMonthTotals, listTransactions } from '@/db/transactions';
import type { CategoryTotal, MonthTotals, TransactionWithCategory } from '@/db/types';
import { currentMonth, monthRange, todayString } from '@/lib/dates';
import { formatCents } from '@/lib/money';
import { getMonthlyBudgetCents } from '@/db/settings';
import { groupByDay } from '@/lib/stats';
import type { DayGroup } from '@/lib/stats';
import { useData } from '@/state/DataContext';
import { useTheme } from '@/theme/tokens';

export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { db, version } = useData();

  const [month, setMonth] = useState(currentMonth());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totals, setTotals] = useState<MonthTotals>({ expense_cents: 0, income_cents: 0 });
  const [budgetCents, setBudgetCents] = useState<number | null>(null);
  const [categoryTotals, setCategoryTotals] = useState<CategoryTotal[]>([]);
  const [groups, setGroups] = useState<DayGroup[]>([]);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [monthTotals, budget, byCategory, rows] = await Promise.all([
        getMonthTotals(db, month),
        getMonthlyBudgetCents(db),
        getCategoryTotals(db, month, 'expense'),
        listTransactions(db, monthRange(month)),
      ]);
      setTotals(monthTotals);
      setBudgetCents(budget);
      setCategoryTotals(byCategory);
      setGroups(groupByDay(rows, todayString()));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [db, month]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load, version]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const isEmpty = groups.length === 0;
  const netCents = totals.income_cents - totals.expense_cents;

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={{ paddingTop: insets.top + 8 }}>
        <MonthSwitcher month={month} onChange={setMonth} />
      </View>

      <SectionList
        sections={groups.map((g) => ({ ...g, data: [g] }))}
        keyExtractor={(item) => item.date}
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 90 }}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.summary}>
              <Text style={[styles.summaryLabel, { color: theme.sub }]}>本月支出</Text>
              <Text style={[styles.bigAmount, { color: theme.text }]}>
                ¥{formatCents(totals.expense_cents)}
              </Text>
              <View style={styles.dualRow}>
                <Text style={[styles.dual, { color: theme.sub }]}>
                  收入 <Text style={{ color: theme.income, fontWeight: '600' }}>¥{formatCents(totals.income_cents)}</Text>
                </Text>
                <Text style={[styles.dual, { color: theme.sub }]}>
                  结余{' '}
                  <Text style={{ color: theme.text, fontWeight: '600' }}>
                    {netCents < 0 ? '-' : ''}¥{formatCents(Math.abs(netCents))}
                  </Text>
                </Text>
              </View>
            </View>

            <BudgetBar usedCents={totals.expense_cents} budgetCents={budgetCents} />
            {totals.expense_cents > 0 ? <CategoryBars totals={categoryTotals} /> : null}

            {error ? (
              <Text style={[styles.error, { color: theme.danger }]}>加载失败：{error}</Text>
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: theme.bg }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>{section.label}</Text>
            <Text style={[styles.sectionSum, { color: theme.sub }]}>
              {section.expense_cents > 0 ? `支出 ¥${formatCents(section.expense_cents)}` : ''}
              {section.expense_cents > 0 && section.income_cents > 0 ? ' · ' : ''}
              {section.income_cents > 0 ? `收入 ¥${formatCents(section.income_cents)}` : ''}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }]}>
            {item.items.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx as TransactionWithCategory}
                onPress={() => router.push({ pathname: '/add', params: { id: tx.id } })}
              />
            ))}
          </View>
        )}
        ListEmptyComponent={
          <EmptyState title="这个月还没有记账" hint="点下面的 + 记第一笔" />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { gap: 12, paddingTop: 8, paddingBottom: 4 },
  summary: { gap: 4 },
  summaryLabel: { fontSize: 12 },
  bigAmount: { fontSize: 30, fontWeight: '700', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  dualRow: { flexDirection: 'row', gap: 14 },
  dual: { fontSize: 12, fontVariant: ['tabular-nums'] },
  error: { fontSize: 12 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingTop: 18,
    paddingBottom: 6,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600' },
  sectionSum: { fontSize: 11, fontVariant: ['tabular-nums'] },
  card: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 10, marginBottom: 4 },
});
