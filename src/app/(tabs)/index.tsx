import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/Card';
import { CategoryBars } from '@/components/CategoryBars';
import { EmptyState } from '@/components/EmptyState';
import { HeroBalanceCard } from '@/components/HeroBalanceCard';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { SectionTitle } from '@/components/SectionTitle';
import { TransactionRow } from '@/components/TransactionRow';
import { countPendingCaptures } from '@/db/autoCaptures';
import { getMonthlyBudgetCents } from '@/db/settings';
import { getCategoryTotals, getMonthTotals, listTransactions } from '@/db/transactions';
import type { CategoryTotal, MonthTotals, TransactionWithCategory } from '@/db/types';
import { currentMonth, monthRange, todayString } from '@/lib/dates';
import { formatCents } from '@/lib/money';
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
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [totals, setTotals] = useState<MonthTotals>({ expense_cents: 0, income_cents: 0 });
  const [budgetCents, setBudgetCents] = useState<number | null>(null);
  const [categoryTotals, setCategoryTotals] = useState<CategoryTotal[]>([]);
  const [groups, setGroups] = useState<DayGroup[]>([]);
  const [pendingCount, setPendingCount] = useState(0);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [monthTotals, budget, byCategory, rows, pending] = await Promise.all([
        getMonthTotals(db, month),
        getMonthlyBudgetCents(db),
        getCategoryTotals(db, month, 'expense'),
        listTransactions(db, monthRange(month)),
        countPendingCaptures(db),
      ]);
      setTotals(monthTotals);
      setBudgetCents(budget);
      setCategoryTotals(byCategory);
      setGroups(groupByDay(rows, todayString()));
      setPendingCount(pending);
      setLoaded(true);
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

  const handleMonthChange = useCallback(
    (next: string) => {
      if (next === month) return;
      setLoaded(false);
      setMonth(next);
    },
    [month],
  );

  const netCents = totals.income_cents - totals.expense_cents;
  const ready = loaded && !error;
  const sections = ready ? groups.map((g) => ({ ...g, data: [g] })) : [];

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={{ paddingTop: insets.top + 8 }}>
        <MonthSwitcher month={month} onChange={handleMonthChange} />
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.date}
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 90 }}
        ListHeaderComponent={
          <View style={styles.header}>
            <HeroBalanceCard
              totals={totals}
              budgetCents={budgetCents}
              loading={!loaded && !error}
              error={error}
              onRetry={load}
              onOpenBudgetSettings={() => router.push('/settings')}
            />

            {ready && pendingCount > 0 ? (
              <Pressable onPress={() => router.push('/pending')}>
                <Card dashed style={styles.pendingCard}>
                  <Text style={[styles.pendingText, { color: theme.accent }]}>
                    有 {pendingCount} 笔待确认
                  </Text>
                  <Text style={[styles.pendingLink, { color: theme.sub }]}>查看 ›</Text>
                </Card>
              </Pressable>
            ) : null}

            {ready ? (
              <View style={styles.statsRow}>
                <Card style={styles.statCard}>
                  <Text style={[styles.statLabel, { color: theme.sub }]}>本月收入</Text>
                  <Text style={[styles.statValue, { color: theme.text }]}>
                    ¥{formatCents(totals.income_cents)}
                  </Text>
                </Card>
                <Card style={styles.statCard}>
                  <Text style={[styles.statLabel, { color: theme.sub }]}>本月结余</Text>
                  <Text style={[styles.statValue, { color: theme.text }]}>
                    {netCents < 0 ? '-' : ''}¥{formatCents(Math.abs(netCents))}
                  </Text>
                </Card>
              </View>
            ) : null}

            {ready && totals.expense_cents > 0 ? (
              <>
                <SectionTitle right="TOP 5">钱花在哪了</SectionTitle>
                <CategoryBars totals={categoryTotals} />
              </>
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
          ready ? <EmptyState title="这个月还没有记账" hint="点下面的 + 记第一笔" /> : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { gap: 12, paddingTop: 8, paddingBottom: 4 },
  pendingCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pendingText: { fontSize: 13, fontWeight: '600' },
  pendingLink: { fontSize: 12 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statCard: { flex: 1, gap: 4 },
  statLabel: { fontSize: 11 },
  statValue: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingTop: 18,
    paddingBottom: 6,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600' },
  sectionSum: { fontSize: 11, fontVariant: ['tabular-nums'] },
  card: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 10, marginBottom: 4 },
});
