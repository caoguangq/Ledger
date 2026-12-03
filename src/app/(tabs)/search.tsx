import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { TransactionRow } from '@/components/TransactionRow';
import { listAllCategories } from '@/db/categories';
import { listTransactions } from '@/db/transactions';
import type { Category, TransactionWithCategory, TxType } from '@/db/types';
import { formatCents, parseAmountToCents } from '@/lib/money';
import { useData } from '@/state/DataContext';
import { useTheme } from '@/theme/tokens';

type PickerTarget = 'from' | 'to' | null;

export default function SearchScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { db, version } = useData();
  const params = useLocalSearchParams<{ categoryId?: string; from?: string; to?: string }>();

  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [from, setFrom] = useState<string | null>(params.from ?? null);
  const [to, setTo] = useState<string | null>(params.to ?? null);
  const [categoryIds, setCategoryIds] = useState<string[]>(
    typeof params.categoryId === 'string' ? [params.categoryId] : [],
  );

  // 搜索页在 Tabs 内不会因切页而卸载：路由参数变化时必须同步回筛选状态，
  // 否则第二次从统计页跳转仍显示上一次的分类/日期。
  const paramsKey = `${params.categoryId ?? ''}|${params.from ?? ''}|${params.to ?? ''}`;
  const appliedParamsRef = useRef<string | null>(null);
  useEffect(() => {
    if (appliedParamsRef.current === paramsKey) return;
    appliedParamsRef.current = paramsKey;
    const hasParams = Boolean(params.categoryId || params.from || params.to);
    if (!hasParams) return;
    setCategoryIds(typeof params.categoryId === 'string' ? [params.categoryId] : []);
    setFrom(params.from ?? null);
    setTo(params.to ?? null);
  }, [paramsKey, params.categoryId, params.from, params.to]);
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [results, setResults] = useState<TransactionWithCategory[]>([]);
  const [picker, setPicker] = useState<PickerTarget>(null);
  const [error, setError] = useState<string | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedKeyword(keyword.trim()), 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [keyword]);

  useEffect(() => {
    listAllCategories(db)
      .then(setCategories)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [db]);

  const minCents = useMemo(() => parseAmountToCents(minText) ?? undefined, [minText]);
  const maxCents = useMemo(() => parseAmountToCents(maxText) ?? undefined, [maxText]);

  // 非法金额（"1.234"、"0"、"1.2.3"）不能被静默忽略：清掉文本，避免输入框显示的条件与实际筛选不符。
  useEffect(() => {
    if (minText.trim() !== '' && parseAmountToCents(minText) === null) setMinText('');
  }, [minText]);
  useEffect(() => {
    if (maxText.trim() !== '' && parseAmountToCents(maxText) === null) setMaxText('');
  }, [maxText]);

  const load = useCallback(async () => {
    try {
      setError(null);
      const rows = await listTransactions(db, {
        keyword: debouncedKeyword || undefined,
        from: from ?? undefined,
        to: to ?? undefined,
        categoryIds: categoryIds.length > 0 ? categoryIds : undefined,
        minCents,
        maxCents,
      });
      setResults(rows);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [db, debouncedKeyword, from, to, categoryIds, minCents, maxCents]);

  useEffect(() => {
    void load();
  }, [load, version]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const totals = useMemo(() => {
    let expense = 0;
    let income = 0;
    for (const row of results) {
      if (row.type === 'expense') expense += row.amount_cents;
      else income += row.amount_cents;
    }
    return { expense, income };
  }, [results]);

  const toggleCategory = (id: string) =>
    setCategoryIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const toDate = (value: string | null) => (value ? new Date(`${value}T12:00:00`) : new Date());

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 90,
          gap: 10,
        }}>
        <TextInput
          value={keyword}
          onChangeText={setKeyword}
          placeholder="搜索备注或分类"
          placeholderTextColor={theme.sub}
          style={[styles.search, { backgroundColor: theme.card, borderColor: theme.line, color: theme.text }]}
          returnKeyType="search"
        />

        <View style={styles.filterRow}>
          <Pressable
            onPress={() => setPicker('from')}
            style={[styles.filterBtn, { backgroundColor: theme.card, borderColor: theme.line }]}>
            <Text style={[styles.filterText, { color: from ? theme.text : theme.sub }]}>{from ?? '开始日期'}</Text>
          </Pressable>
          <Text style={{ color: theme.sub, fontSize: 12 }}>至</Text>
          <Pressable
            onPress={() => setPicker('to')}
            style={[styles.filterBtn, { backgroundColor: theme.card, borderColor: theme.line }]}>
            <Text style={[styles.filterText, { color: to ? theme.text : theme.sub }]}>{to ?? '结束日期'}</Text>
          </Pressable>
          {from || to ? (
            <Pressable
              onPress={() => {
                setFrom(null);
                setTo(null);
              }}>
              <Text style={{ color: theme.accent, fontSize: 12 }}>清除</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          <TextInput
            value={minText}
            onChangeText={setMinText}
            placeholder="最低金额"
            placeholderTextColor={theme.sub}
            keyboardType="decimal-pad"
            style={[styles.amountInput, { backgroundColor: theme.card, borderColor: theme.line, color: theme.text }]}
          />
          <Text style={{ color: theme.sub, fontSize: 12 }}>–</Text>
          <TextInput
            value={maxText}
            onChangeText={setMaxText}
            placeholder="最高金额"
            placeholderTextColor={theme.sub}
            keyboardType="decimal-pad"
            style={[styles.amountInput, { backgroundColor: theme.card, borderColor: theme.line, color: theme.text }]}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {categories.map((c) => {
            const active = categoryIds.includes(c.id);
            return (
              <Pressable
                key={c.id}
                onPress={() => toggleCategory(c.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.accentSoft : theme.card,
                    borderColor: active ? theme.accent : theme.line,
                  },
                ]}>
                <Text style={{ fontSize: 11, color: active ? theme.accent : theme.sub }}>
                  {c.icon} {c.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[styles.summary, { backgroundColor: theme.card, borderColor: theme.line }]}>
          <Text style={[styles.summaryText, { color: theme.text }]}>
            共 {results.length} 笔 · 支出 <Text style={{ color: theme.text }}>¥{formatCents(totals.expense)}</Text>
            {' · '}收入 <Text style={{ color: theme.income }}>¥{formatCents(totals.income)}</Text>
          </Text>
        </View>

        {error ? <Text style={{ color: theme.danger, fontSize: 12 }}>查询失败：{error}</Text> : null}

        {results.length === 0 ? (
          <EmptyState title="没有符合条件的记录" hint="试试放宽日期或金额范围" />
        ) : (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }]}>
            {results.map((tx) => (
              <View key={tx.id}>
                <Text style={[styles.dateHint, { color: theme.sub }]}>{tx.occurred_at}</Text>
                <TransactionRow tx={tx} onPress={() => undefined} />
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {picker ? (
        <DateTimePicker
          value={toDate(picker === 'from' ? from : to)}
          mode="date"
          onChange={(event, date) => {
            setPicker(Platform.OS === 'ios' ? picker : null);
            if (event.type === 'set' && date) {
              const y = date.getFullYear();
              const m = String(date.getMonth() + 1).padStart(2, '0');
              const d = String(date.getDate()).padStart(2, '0');
              const value = `${y}-${m}-${d}`;
              if (picker === 'from') setFrom(value);
              else setTo(value);
            }
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  search: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterBtn: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  filterText: { fontSize: 12, fontVariant: ['tabular-nums'] },
  amountInput: { flex: 1, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
  chip: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  summary: { borderRadius: 12, borderWidth: 1, padding: 10 },
  summaryText: { fontSize: 12, fontVariant: ['tabular-nums'] },
  card: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 10 },
  dateHint: { fontSize: 10, paddingTop: 8 },
});
