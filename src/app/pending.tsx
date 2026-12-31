import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/Card';
import { CategoryGrid } from '@/components/CategoryGrid';
import { EmptyState } from '@/components/EmptyState';
import { SubpageHeader } from '@/components/SubpageHeader';
import {
  confirmPendingCapture,
  dismissPendingCapture,
  listPendingCaptures,
} from '@/db/autoCaptures';
import { listCategories } from '@/db/categories';
import type { AutoCapture, CaptureDirection, Category } from '@/db/types';
import {
  displayMerchant,
  formatCaptureTime,
  sourceLabel,
  suggestCategoryId,
} from '@/lib/autoCapture';
import { formatCents } from '@/lib/money';
import { useData } from '@/state/DataContext';
import { SERIF_FONT, useTheme } from '@/theme/tokens';

function pickDefaultCategory(categories: Category[], capture: AutoCapture): string {
  const suggested = suggestCategoryId(capture.merchant, capture.raw_text, capture.direction);
  if (categories.some((c) => c.id === suggested)) return suggested;
  const fallback = capture.direction === 'income' ? 'inc-other' : 'exp-other';
  if (categories.some((c) => c.id === fallback)) return fallback;
  return categories[0]?.id ?? '';
}

export default function PendingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { db, version, refresh } = useData();

  const [pending, setPending] = useState<AutoCapture[]>([]);
  const [categories, setCategories] = useState<Record<CaptureDirection, Category[]>>({
    expense: [],
    income: [],
  });
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<{
    captureId: string;
    direction: CaptureDirection;
    selectedId: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [rows, expenseCategories, incomeCategories] = await Promise.all([
        listPendingCaptures(db),
        listCategories(db, 'expense'),
        listCategories(db, 'income'),
      ]);
      const lists: Record<CaptureDirection, Category[]> = {
        expense: expenseCategories,
        income: incomeCategories,
      };
      setPending(rows);
      setCategories(lists);
      setChoices((prev) => {
        const next = { ...prev };
        for (const row of rows) {
          const list = lists[row.direction];
          const current = next[row.id];
          if (!current || !list.some((c) => c.id === current)) {
            next[row.id] = pickDefaultCategory(list, row);
          }
        }
        return next;
      });
    } catch (e: unknown) {
      Alert.alert('加载失败', e instanceof Error ? e.message : String(e));
    }
  }, [db]);

  useEffect(() => {
    void load();
  }, [load, version]);

  const handleConfirm = useCallback(
    async (capture: AutoCapture) => {
      const list = categories[capture.direction];
      const categoryId = choices[capture.id] || pickDefaultCategory(list, capture);
      if (!categoryId) {
        Alert.alert('无法确认', `还没有可用的${capture.direction === 'income' ? '收入' : '支出'}分类。`);
        return;
      }
      setBusyId(capture.id);
      try {
        await confirmPendingCapture(db, capture.id, categoryId, new Date().toISOString());
        refresh();
        await load();
      } catch (e: unknown) {
        Alert.alert('操作失败', e instanceof Error ? e.message : String(e));
      } finally {
        setBusyId(null);
      }
    },
    [categories, choices, db, load, refresh],
  );

  const handleDismiss = useCallback(
    async (capture: AutoCapture) => {
      setBusyId(capture.id);
      try {
        await dismissPendingCapture(db, capture.id);
        refresh();
        await load();
      } catch (e: unknown) {
        Alert.alert('操作失败', e instanceof Error ? e.message : String(e));
      } finally {
        setBusyId(null);
      }
    },
    [db, load, refresh],
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <SubpageHeader title="待确认" />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 32,
          gap: 10,
        }}>
        {pending.length === 0 ? (
          <EmptyState title="没有待确认的记录" hint="通知或短信识别到的记录会出现在这里" />
        ) : (
          pending.map((capture) => {
            const category = categories[capture.direction].find((c) => c.id === choices[capture.id]);
            const disabled = busyId !== null;
            return (
              <Card key={capture.id} style={styles.card}>
                <View style={styles.topRow}>
                  <View style={[styles.badge, { backgroundColor: theme.accentSoft, borderColor: theme.line }]}>
                    <Text style={[styles.badgeText, { color: theme.accent }]}>{sourceLabel(capture.source)}</Text>
                  </View>
                  {capture.direction === 'income' ? (
                    <View style={[styles.badge, { backgroundColor: theme.card, borderColor: theme.income }]}>
                      <Text style={[styles.badgeText, { color: theme.income }]}>收入</Text>
                    </View>
                  ) : null}
                  <Text style={[styles.merchant, { color: theme.text }]} numberOfLines={1}>
                    {displayMerchant(capture.merchant, capture.provider)}
                  </Text>
                  <Text style={[styles.amount, { color: theme.text }]}>
                    ¥{formatCents(capture.amount_cents)}
                  </Text>
                </View>

                <View style={styles.metaRow}>
                  <Text style={[styles.meta, { color: theme.sub }]}>
                    {formatCaptureTime(capture.occurred_at_ms)}
                  </Text>
                  <Pressable
                    onPress={() =>
                      setEditing({
                        captureId: capture.id,
                        direction: capture.direction,
                        selectedId: choices[capture.id] ?? '',
                      })
                    }
                    style={[styles.categoryBtn, { backgroundColor: theme.accentSoft, borderColor: theme.line }]}>
                    <Text style={{ color: theme.accent, fontSize: 12 }}>
                      {category ? `${category.icon} ${category.name}` : '选择分类'}
                    </Text>
                    <Text style={{ color: theme.sub, fontSize: 11 }}> ›</Text>
                  </Pressable>
                </View>

                <View style={styles.actionRow}>
                  <Pressable
                    disabled={disabled}
                    onPress={() => void handleDismiss(capture)}
                    style={({ pressed }) => [styles.dismissBtn, { opacity: pressed || disabled ? 0.6 : 1 }]}>
                    <Text style={{ color: theme.sub, fontSize: 13 }}>忽略</Text>
                  </Pressable>
                  <Pressable
                    disabled={disabled}
                    onPress={() => void handleConfirm(capture)}
                    style={({ pressed }) => [
                      styles.confirmBtn,
                      { backgroundColor: theme.accent, opacity: pressed || disabled ? 0.7 : 1 },
                    ]}>
                    <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600' }}>
                      {busyId === capture.id ? '处理中…' : '确认'}
                    </Text>
                  </Pressable>
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={editing !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setEditing(null)}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, borderColor: theme.line }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>选择分类</Text>
            {editing ? (
              <CategoryGrid
                categories={categories[editing.direction]}
                selectedId={editing.selectedId}
                onSelect={(id) => {
                  const captureId = editing.captureId;
                  setChoices((prev) => ({ ...prev, [captureId]: id }));
                  setEditing(null);
                }}
              />
            ) : null}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { borderWidth: 1, borderRadius: 7, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '600' },
  merchant: { flex: 1, fontSize: 14, fontWeight: '600' },
  amount: { fontSize: 18, fontWeight: '700', fontFamily: SERIF_FONT, fontVariant: ['tabular-nums'] },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 11, fontVariant: ['tabular-nums'] },
  categoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  actionRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10 },
  dismissBtn: { paddingHorizontal: 12, paddingVertical: 7 },
  confirmBtn: { paddingHorizontal: 20, paddingVertical: 7, borderRadius: 10 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 28 },
  modalCard: { borderRadius: 16, borderWidth: 1, padding: 18, gap: 12 },
  modalTitle: { fontSize: 16, fontWeight: '700', fontFamily: SERIF_FONT },
});
