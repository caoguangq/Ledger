import DateTimePicker from '@react-native-community/datetimepicker';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CategoryGrid } from '@/components/CategoryGrid';
import { Keypad } from '@/components/Keypad';
import { listCategories } from '@/db/categories';
import {
  deleteTransaction,
  getTransaction,
  insertTransaction,
  updateTransaction,
} from '@/db/transactions';
import type { Category, TxType } from '@/db/types';
import { todayString } from '@/lib/dates';
import { appendAmountChar, backspaceAmount, formatCentsInput, parseAmountToCents } from '@/lib/money';
import { newId } from '@/lib/id';
import { useData } from '@/state/DataContext';
import { useTheme } from '@/theme/tokens';

function formatDateLabel(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${month}月${day}日`;
}

export default function AddScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { db, refresh } = useData();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const isEditing = typeof id === 'string' && id.length > 0;

  const [type, setType] = useState<TxType>('expense');
  const [amountText, setAmountText] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [occurredAt, setOccurredAt] = useState(todayString());
  const [categories, setCategories] = useState<Category[]>([]);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (isEditing) {
          const tx = await getTransaction(db, id);
          if (!tx) {
            setError('这笔记录不存在，可能已被删除');
            return;
          }
          if (cancelled) return;
          setType(tx.type);
          setAmountText(formatCentsInput(tx.amount_cents));
          setCategoryId(tx.category_id);
          setNote(tx.note);
          setOccurredAt(tx.occurred_at);
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, id, isEditing]);

  useEffect(() => {
    let cancelled = false;
    listCategories(db, type)
      .then((list) => {
        if (!cancelled) setCategories(list);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [db, type]);

  const cents = parseAmountToCents(amountText);
  const canSave = cents !== null && categoryId !== null && !saving;

  const changeType = useCallback((next: TxType) => {
    setType(next);
    setCategoryId(null);
  }, []);

  const handleSave = useCallback(async () => {
    if (cents === null || categoryId === null) return;
    setSaving(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const payload = { type, amount_cents: cents, category_id: categoryId, note, occurred_at: occurredAt, now };
      if (isEditing) {
        await updateTransaction(db, id, payload);
      } else {
        await insertTransaction(db, { id: newId(), ...payload });
      }
      refresh();
      router.back();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }, [cents, categoryId, type, note, occurredAt, isEditing, db, id, refresh]);

  const handleDelete = useCallback(() => {
    if (!isEditing) return;
    Alert.alert('删除这笔记录', '删除后无法恢复，确定删除吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTransaction(db, id);
            refresh();
            router.back();
          } catch (e: unknown) {
            setError(e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);
  }, [db, id, isEditing, refresh]);

  const amountDisplay = useMemo(() => (amountText === '' ? '0' : amountText), [amountText]);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={[styles.cancel, { color: theme.sub }]}>取消</Text>
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>{isEditing ? '编辑' : '记一笔'}</Text>
        <Pressable
          disabled={!canSave}
          onPress={handleSave}
          style={[styles.save, { backgroundColor: canSave ? theme.accent : theme.line }]}>
          <Text style={[styles.saveText, { color: canSave ? '#FFFFFF' : theme.sub }]}>保存</Text>
        </Pressable>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 16, gap: 10 }}
        style={{ flex: 1 }}>
        <View style={[styles.segment, { backgroundColor: theme.line }]}>
          {(['expense', 'income'] as TxType[]).map((t) => (
            <Pressable
              key={t}
              onPress={() => changeType(t)}
              style={[
                styles.segmentItem,
                type === t && { backgroundColor: theme.card },
              ]}>
              <Text
                style={[
                  styles.segmentText,
                  { color: type === t ? theme.text : theme.sub, fontWeight: type === t ? '600' : '400' },
                ]}>
                {t === 'expense' ? '支出' : '收入'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.amountBox}>
          <Text style={[styles.amountLabel, { color: theme.sub }]}>
            {type === 'expense' ? '支出金额' : '收入金额'}
          </Text>
          <Text style={[styles.amount, { color: theme.text }]}>
            ¥{amountDisplay}
            <Text style={[styles.caret, { color: theme.accent }]}>|</Text>
          </Text>
        </View>

        <CategoryGrid categories={categories} selectedId={categoryId} onSelect={setCategoryId} />

        <View style={[styles.lines, { backgroundColor: theme.card, borderColor: theme.line }]}>
          <Pressable
            onPress={() => setShowDatePicker(true)}
            style={[styles.line, { borderBottomColor: theme.line }]}>
            <Text style={[styles.lineLabel, { color: theme.sub }]}>日期</Text>
            <Text style={[styles.lineValue, { color: theme.text }]}>
              {occurredAt === todayString() ? `今天 · ${formatDateLabel(occurredAt)}` : formatDateLabel(occurredAt)}
            </Text>
          </Pressable>
          <View style={[styles.line, { borderBottomWidth: 0 }]}>
            <Text style={[styles.lineLabel, { color: theme.sub }]}>备注</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="选填"
              placeholderTextColor={theme.sub}
              maxLength={100}
              style={[styles.noteInput, { color: theme.text }]}
              returnKeyType="done"
            />
          </View>
        </View>

        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

        <Keypad
          onDigit={(d) => setAmountText((s) => appendAmountChar(s, d))}
          onDot={() => setAmountText((s) => appendAmountChar(s, '.'))}
          onBackspace={() => setAmountText((s) => backspaceAmount(s))}
          onClear={() => setAmountText('')}
          onToday={() => setOccurredAt(todayString())}
          onDone={handleSave}
          doneEnabled={canSave}
        />

        {isEditing ? (
          <Pressable onPress={handleDelete} style={styles.deleteRow}>
            <Text style={[styles.deleteText, { color: theme.danger }]}>删除这笔记录</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {showDatePicker ? (
        <DateTimePicker
          value={new Date(`${occurredAt}T12:00:00`)}
          mode="date"
          onChange={(event, date) => {
            setShowDatePicker(Platform.OS === 'ios');
            if (event.type === 'set' && date) {
              const y = date.getFullYear();
              const m = String(date.getMonth() + 1).padStart(2, '0');
              const d = String(date.getDate()).padStart(2, '0');
              setOccurredAt(`${y}-${m}-${d}`);
            }
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  cancel: { fontSize: 14 },
  title: { fontSize: 15, fontWeight: '600' },
  save: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 16 },
  saveText: { fontSize: 13, fontWeight: '600' },
  segment: { flexDirection: 'row', borderRadius: 10, padding: 2 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: 8 },
  segmentText: { fontSize: 13 },
  amountBox: { alignItems: 'center', paddingVertical: 8, gap: 2 },
  amountLabel: { fontSize: 11 },
  amount: { fontSize: 36, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  caret: { fontSize: 30 },
  lines: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lineLabel: { fontSize: 13 },
  lineValue: { fontSize: 13, fontVariant: ['tabular-nums'] },
  noteInput: { flex: 1, fontSize: 13, textAlign: 'right' },
  error: { fontSize: 12 },
  deleteRow: { alignItems: 'center', paddingVertical: 14 },
  deleteText: { fontSize: 13 },
});
