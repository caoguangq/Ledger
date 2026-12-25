import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { autoBookkeepingNative, UNAVAILABLE_STATUS } from '@/autoBookkeeping/native';
import { summarizeAutoStatus } from '@/autoBookkeeping/status';
import { clearNativeAutoCaptures } from '@/autoBookkeeping/sync';
import { Card } from '@/components/Card';
import { ScreenHeader } from '@/components/ScreenHeader';
import { countPendingCaptures } from '@/db/autoCaptures';
import { clearTransactions, factoryReset, restoreBackup } from '@/db/restore';
import { SCHEMA_VERSION } from '@/db/schema';
import {
  SETTING_KEYS,
  getMonthlyBudgetCents,
  getSetting,
  setMonthlyBudgetCents,
  setSetting,
} from '@/db/settings';
import { pickBackupFile, shareBackup, shareCsv } from '@/export/files';
import { parseBackup } from '@/lib/backup';
import { parseAmountToCents, formatCentsPlain } from '@/lib/money';
import { formatReminderTime as formatTime, parseReminderTime } from '@/notifications/reminderPlan';
import {
  cancelDailyReminder,
  getReminderPermission,
  setDailyReminder,
  syncReminderFromSettings,
} from '@/notifications/reminders';
import { useData } from '@/state/DataContext';
import { SERIF_FONT, useTheme } from '@/theme/tokens';



function RowLabel({ icon, label, danger }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; danger?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.rowLeft}>
      <View style={[styles.iconTile, { backgroundColor: theme.accentSoft }]}>
        <Ionicons name={icon} size={15} color={theme.accent} />
      </View>
      <Text style={[styles.rowLabel, { color: danger ? theme.danger : theme.text }]}>{label}</Text>
    </View>
  );
}

export default function SettingsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { db, refresh, version: dataVersion } = useData();

  const [budgetCents, setBudgetCents] = useState<number | null>(null);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminder, setReminder] = useState(() => parseReminderTime(null));
  const [autoSummary, setAutoSummary] = useState('不支持');
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [budget, enabled, time, autoStatus, pending] = await Promise.all([
      getMonthlyBudgetCents(db),
      getSetting(db, SETTING_KEYS.reminderEnabled),
      getSetting(db, SETTING_KEYS.reminderTime),
      autoBookkeepingNative.getStatus().catch(() => UNAVAILABLE_STATUS),
      countPendingCaptures(db),
    ]);
    setBudgetCents(budget);
    setReminderEnabled(enabled === '1');
    setReminder(parseReminderTime(time));
    setAutoSummary(summarizeAutoStatus(autoStatus, pending));
  }, [db]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const guarded = useCallback(async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e: unknown) {
      Alert.alert(label, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const saveBudget = useCallback(() => {
    const cents = parseAmountToCents(budgetDraft);
    if (cents === null) return;
    void guarded('保存预算失败', async () => {
      await setMonthlyBudgetCents(db, cents);
      setBudgetCents(cents);
      setShowBudgetModal(false);
      refresh();
    });
  }, [budgetDraft, db, guarded, refresh]);

  const clearBudget = useCallback(() => {
    void guarded('清除预算失败', async () => {
      await setMonthlyBudgetCents(db, null);
      setBudgetCents(null);
      setShowBudgetModal(false);
      refresh();
    });
  }, [db, guarded, refresh]);

  const applyReminder = useCallback(
    async (enabled: boolean, hour: number, minute: number) => {
      if (enabled) {
        const ok = await setDailyReminder(hour, minute);
        if (!ok) {
          const permission = await getReminderPermission();
          Alert.alert(
            '无法开启提醒',
            permission === 'denied'
              ? '通知权限已被关闭，请到系统设置里允许「记账本」发送通知。'
              : '需要通知权限才能每天提醒你记账。',
          );
          setReminderEnabled(false);
          await setSetting(db, SETTING_KEYS.reminderEnabled, '0');
          return;
        }
        await setSetting(db, SETTING_KEYS.reminderTime, formatTime(hour, minute));
      } else {
        await cancelDailyReminder();
      }
      setReminderEnabled(enabled);
      await setSetting(db, SETTING_KEYS.reminderEnabled, enabled ? '1' : '0');
    },
    [db],
  );

  const toggleReminder = useCallback(
    (next: boolean) => {
      void guarded('设置提醒失败', () => applyReminder(next, reminder.hour, reminder.minute));
    },
    [applyReminder, guarded, reminder],
  );

  const changeReminderTime = useCallback(
    (hour: number, minute: number) => {
      setReminder({ hour, minute });
      void guarded('更新提醒时间失败', async () => {
        // 提醒关闭时也要记住时间，否则重开 App 后静默回退到旧值
        await setSetting(db, SETTING_KEYS.reminderTime, formatTime(hour, minute));
        if (reminderEnabled) await applyReminder(true, hour, minute);
      });
    },
    [applyReminder, db, guarded, reminderEnabled],
  );

  const handleRestore = useCallback(() => {
    void guarded('恢复失败', async () => {
      const picked = await pickBackupFile();
      if (!picked) return;

      const parsed = parseBackup(picked.text, SCHEMA_VERSION);
      if (!parsed.ok) {
        Alert.alert('无法恢复', parsed.error);
        return;
      }

      const { transactions } = parsed.data;
      const dates = transactions.map((t) => t.occurred_at).sort();
      const range =
        dates.length > 0 ? `${dates[0]} ~ ${dates[dates.length - 1]}` : '无流水';

      Alert.alert(
        '确认恢复',
        `将用「${picked.fileName}」覆盖当前全部数据：${transactions.length} 笔流水（${range}）。\n\n此操作不可撤销。`,
        [
          { text: '取消', style: 'cancel' },
          {
            text: '覆盖恢复',
            style: 'destructive',
            onPress: () => {
              void guarded('恢复失败', async () => {
                // 先清原生队列（且排在在途同步之后）；失败则中止，原数据与新备份都不动。
                await clearNativeAutoCaptures(autoBookkeepingNative);
                await restoreBackup(db, parsed.data);
                // 备份里的提醒设置会覆盖本机设置：必须让系统通知与之一致，
                // 否则界面显示「已开启」但永远不提醒，或显示关闭却照旧弹通知。
                const reminderResult = await syncReminderFromSettings(parsed.data.settings);
                refresh();
                await load();
                const deniedSuffix =
                  reminderResult === 'denied' ? '提醒需通知权限，请到系统设置中开启。' : '';
                Alert.alert('恢复完成', `已导入 ${transactions.length} 笔流水。${deniedSuffix}`);
              });
            },
          },
        ],
      );
    });
  }, [db, guarded, load, refresh]);

  const handleClearTransactions = useCallback(() => {
    Alert.alert('清空全部流水', '将删除所有记账记录，分类与预算设置保留。此操作不可撤销。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: () => {
          void guarded('清空失败', async () => {
            await clearNativeAutoCaptures(autoBookkeepingNative);
            await clearTransactions(db);
            refresh();
            Alert.alert('已清空', '全部流水已删除。');
          });
        },
      },
    ]);
  }, [db, guarded, refresh]);

  const handleFactoryReset = useCallback(() => {
    Alert.alert('恢复出厂设置', '将删除全部流水、设置，并恢复默认分类。此操作不可撤销。', [
      { text: '取消', style: 'cancel' },
      {
        text: '恢复出厂',
        style: 'destructive',
        onPress: () => {
          void guarded('重置失败', async () => {
            await clearNativeAutoCaptures(autoBookkeepingNative, { resetPreferences: true });
            await cancelDailyReminder();
            await factoryReset(db);
            refresh();
            await load();
            Alert.alert('已恢复出厂', '数据已清空。');
          });
        },
      },
    ]);
  }, [db, guarded, load, refresh]);

  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 90,
          gap: 10,
        }}>
        <ScreenHeader title="设置" />

        <Text style={[styles.groupLabel, { color: theme.sub }]}>记账</Text>
        <Card padding={0}>
          <Pressable
            onPress={() => {
              setBudgetDraft(budgetCents ? formatCentsPlain(budgetCents) : '');
              setShowBudgetModal(true);
            }}
            style={[styles.row, { borderBottomColor: theme.line }]}>
            <RowLabel icon="wallet-outline" label="每月预算" />
            <Text style={[styles.rowValue, { color: theme.sub }]}>
              {budgetCents === null ? '未设置' : `¥${formatCentsPlain(budgetCents)}`} ›
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setShowTimePicker(true)}
            style={[styles.row, { borderBottomColor: theme.line }]}>
            <RowLabel icon="time-outline" label="提醒时间" />
            <Text style={[styles.rowValue, { color: theme.sub }]}>
              {reminderEnabled ? `每天 ${formatTime(reminder.hour, reminder.minute)}` : `未开启 · ${formatTime(reminder.hour, reminder.minute)}`} ›
            </Text>
          </Pressable>

          <View style={[styles.row, { borderBottomColor: theme.line }]}>
            <RowLabel icon="notifications-outline" label="记账提醒" />
            <Switch
              value={reminderEnabled}
              onValueChange={toggleReminder}
              trackColor={{ true: theme.accent, false: theme.line }}
              thumbColor="#FFFFFF"
            />
          </View>

          <Pressable
            onPress={() => router.push('/auto-bookkeeping')}
            style={[styles.row, { borderBottomWidth: 0 }]}>
            <RowLabel icon="scan-outline" label="自动记账" />
            <Text style={[styles.rowValue, { color: theme.sub }]}>{autoSummary} ›</Text>
          </Pressable>
        </Card>

        <Text style={[styles.groupLabel, { color: theme.sub }]}>数据</Text>
        <Card padding={0}>
          <Pressable
            onPress={() => void guarded('导出失败', () => shareCsv(db))}
            style={[styles.row, { borderBottomColor: theme.line }]}>
            <RowLabel icon="document-text-outline" label="导出 CSV" />
            <Text style={[styles.rowValue, { color: theme.sub }]}>›</Text>
          </Pressable>
          <Pressable
            onPress={() => void guarded('导出失败', () => shareBackup(db))}
            style={[styles.row, { borderBottomColor: theme.line }]}>
            <RowLabel icon="archive-outline" label="导出 JSON 备份" />
            <Text style={[styles.rowValue, { color: theme.sub }]}>›</Text>
          </Pressable>
          <Pressable onPress={handleRestore} style={[styles.row, { borderBottomWidth: 0 }]}>
            <RowLabel icon="cloud-download-outline" label="从 JSON 恢复" />
            <Text style={[styles.rowValue, { color: theme.sub }]}>›</Text>
          </Pressable>
        </Card>

        <Text style={[styles.groupLabel, { color: theme.sub }]}>其他</Text>
        <Card padding={0}>
          <Pressable onPress={handleClearTransactions} style={[styles.row, { borderBottomColor: theme.line }]}>
            <RowLabel icon="trash-outline" label="清空全部流水" danger />
            <Text style={[styles.rowValue, { color: theme.sub }]}>›</Text>
          </Pressable>
          <Pressable onPress={handleFactoryReset} style={[styles.row, { borderBottomColor: theme.line }]}>
            <RowLabel icon="refresh-outline" label="恢复出厂设置" danger />
            <Text style={[styles.rowValue, { color: theme.sub }]}>›</Text>
          </Pressable>
          <View style={[styles.row, { borderBottomWidth: 0 }]}>
            <RowLabel icon="information-circle-outline" label="关于" />
            <Text style={[styles.rowValue, { color: theme.sub }]}>v{version}</Text>
          </View>
        </Card>

        <Text style={[styles.footer, { color: theme.sub }]}>数据只保存在本机 · 建议定期导出备份</Text>
      </ScrollView>

      <Modal visible={showBudgetModal} transparent animationType="fade" onRequestClose={() => setShowBudgetModal(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setShowBudgetModal(false)}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, borderColor: theme.line }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>每月预算</Text>
            <Text style={[styles.modalHint, { color: theme.sub }]}>
              对所有月份生效，超出时会红色提示。
            </Text>
            <TextInput
              value={budgetDraft}
              onChangeText={setBudgetDraft}
              keyboardType="decimal-pad"
              placeholder="例如 4000"
              placeholderTextColor={theme.sub}
              style={[styles.modalInput, { backgroundColor: theme.bg, borderColor: theme.line, color: theme.text }]}
            />
            <View style={styles.modalActions}>
              {budgetCents !== null ? (
                <Pressable onPress={clearBudget} style={styles.modalTextBtn}>
                  <Text style={{ color: theme.danger, fontSize: 13 }}>清除预算</Text>
                </Pressable>
              ) : (
                <View />
              )}
              <Pressable
                disabled={parseAmountToCents(budgetDraft) === null}
                onPress={saveBudget}
                style={[styles.modalBtn, { backgroundColor: parseAmountToCents(budgetDraft) === null ? theme.line : theme.accent }]}>
                <Text style={{ color: parseAmountToCents(budgetDraft) === null ? theme.sub : '#FFFFFF', fontSize: 13, fontWeight: '600' }}>
                  保存
                </Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>

      {showTimePicker ? (
        <DateTimePicker
          value={new Date(2000, 0, 1, reminder.hour, reminder.minute)}
          mode="time"
          onChange={(event, date) => {
            setShowTimePicker(Platform.OS === 'ios');
            if (event.type === 'set' && date) {
              changeReminderTime(date.getHours(), date.getMinutes());
            }
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  groupLabel: { fontFamily: SERIF_FONT, fontSize: 12, marginTop: 6, marginLeft: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dotted',
    gap: 8,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  iconTile: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 14 },
  rowValue: { fontSize: 13, fontVariant: ['tabular-nums'] },
  footer: { fontSize: 10, textAlign: 'center', paddingVertical: 16 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 28 },
  modalCard: { borderRadius: 16, borderWidth: 1, padding: 18, gap: 10 },
  modalTitle: { fontSize: 16, fontWeight: '700' },
  modalHint: { fontSize: 11 },
  modalInput: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  modalActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  modalTextBtn: { paddingVertical: 8 },
  modalBtn: { borderRadius: 10, paddingHorizontal: 20, paddingVertical: 9 },
});
