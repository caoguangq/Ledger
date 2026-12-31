import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { autoBookkeepingNative, UNAVAILABLE_STATUS } from '@/autoBookkeeping/native';
import { isChannelEffective } from '@/autoBookkeeping/status';
import type { AutoStatus } from '@/autoBookkeeping/types';
import { Card } from '@/components/Card';
import { SubpageHeader } from '@/components/SubpageHeader';
import { countPendingCaptures, listAutoCaptures } from '@/db/autoCaptures';
import type { AutoCapture, CaptureStatus } from '@/db/types';
import { displayMerchant, formatCaptureTime, sourceLabel } from '@/lib/autoCapture';
import { formatCents } from '@/lib/money';
import { useData } from '@/state/DataContext';
import { SERIF_FONT, useTheme } from '@/theme/tokens';

const STATUS_LABELS: Record<CaptureStatus, string> = {
  pending: '待确认',
  imported: '已入账',
  confirmed: '已确认',
  dismissed: '已忽略',
  duplicate: '疑似重复',
};

function ChannelRow({
  title,
  subtitle,
  effective,
  granted,
  grantedText,
  ungrantedText,
  onToggle,
  onPermissionPress,
  last,
  disabled,
}: {
  title: string;
  subtitle: string;
  effective: boolean;
  granted: boolean;
  grantedText: string;
  ungrantedText: string;
  onToggle: (next: boolean) => void;
  onPermissionPress: () => void;
  last?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.channelRow,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderStyle: 'dotted', borderBottomColor: theme.line },
      ]}>
      <View style={styles.channelTop}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.channelTitle, { color: theme.text }]}>{title}</Text>
          <Text style={[styles.channelSub, { color: theme.sub }]}>{subtitle}</Text>
        </View>
        <Switch
          value={effective}
          onValueChange={onToggle}
          disabled={disabled}
          trackColor={{ true: theme.accent, false: theme.line }}
          thumbColor="#FFFFFF"
        />
      </View>
      <Pressable onPress={onPermissionPress} hitSlop={6} style={styles.permRow}>
        <Text style={[styles.permText, { color: granted ? theme.sub : theme.danger }]}>
          {granted ? grantedText : ungrantedText}
        </Text>
        {!granted ? <Text style={[styles.permLink, { color: theme.accent }]}> ›</Text> : null}
      </Pressable>
    </View>
  );
}

export default function AutoBookkeepingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { db, version } = useData();

  const [status, setStatus] = useState<AutoStatus>(UNAVAILABLE_STATUS);
  const [pendingCount, setPendingCount] = useState(0);
  const [recent, setRecent] = useState<AutoCapture[]>([]);
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const next = await autoBookkeepingNative.getStatus();
      setStatus(next);
    } catch {
      setStatus(UNAVAILABLE_STATUS);
    }
  }, []);

  const load = useCallback(async () => {
    await loadStatus();
    try {
      const [count, rows] = await Promise.all([
        countPendingCaptures(db),
        listAutoCaptures(db, 10),
      ]);
      setPendingCount(count);
      setRecent(rows);
    } catch {
      // 数据读取失败不阻塞权限状态展示
    }
  }, [db, loadStatus]);

  useEffect(() => {
    void load();
  }, [load, version]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const runAction = useCallback(
    async (fn: () => Promise<void>) => {
      if (busy) return;
      setBusy(true);
      try {
        await fn();
      } catch (e: unknown) {
        Alert.alert('操作失败', e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  const toggleAccessibility = useCallback(
    (next: boolean) => {
      void runAction(async () => {
        if (!next) {
          await autoBookkeepingNative.setChannel('accessibility', false);
          await loadStatus();
          return;
        }
        await autoBookkeepingNative.setChannel('accessibility', true);
        const updated = await autoBookkeepingNative.getStatus();
        setStatus(updated);
        if (!updated.accessibilityEnabled) {
          Alert.alert('需要无障碍权限', '请在系统设置中开启「记账本 · 自动记账」无障碍服务。');
          await autoBookkeepingNative.openSystemSettings('accessibility');
        }
      });
    },
    [loadStatus, runAction],
  );

  const toggleNotification = useCallback(
    (next: boolean) => {
      void runAction(async () => {
        if (!next) {
          await autoBookkeepingNative.setChannel('notification', false);
          await loadStatus();
          return;
        }
        await autoBookkeepingNative.setChannel('notification', true);
        const updated = await autoBookkeepingNative.getStatus();
        setStatus(updated);
        if (!updated.notificationListenerEnabled) {
          Alert.alert('需要通知使用权', '请在系统设置中开启「记账本 · 通知监听」通知使用权。');
          await autoBookkeepingNative.openSystemSettings('notification');
        }
      });
    },
    [loadStatus, runAction],
  );

  const toggleSms = useCallback(
    (next: boolean) => {
      void runAction(async () => {
        if (!next) {
          await autoBookkeepingNative.setChannel('sms', false);
          await loadStatus();
          return;
        }
        const granted = await autoBookkeepingNative.requestSmsPermission();
        if (!granted) {
          Alert.alert('需要短信权限', '未授权则无法读取银行消费短信。');
          await autoBookkeepingNative.setChannel('sms', false);
          await loadStatus();
          return;
        }
        await autoBookkeepingNative.setChannel('sms', true);
        await loadStatus();
      });
    },
    [loadStatus, runAction],
  );

  const permissionRow = useCallback(
    (target: 'accessibility' | 'notification' | 'appDetails') => {
      void runAction(() => autoBookkeepingNative.openSystemSettings(target));
    },
    [runAction],
  );

  const openSettings = useCallback(() => {
    if (!status.available) return;
    Alert.alert(
      '保持自动记账后台运行',
      '红米 / 小米等机型清理后台、内存不足或重启后，可能会关闭无障碍服务并阻止服务自启动。请依次设置：\n1. 应用信息 → 自启动：允许\n2. 应用信息 → 省电策略：无限制\n3. 最近任务里锁定记账本\n4. 允许忽略电池优化\n否则退出记账本后可能漏记账。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '应用详情',
          onPress: () => {
            void autoBookkeepingNative.openSystemSettings('appDetails').catch(() => {});
          },
        },
        {
          text: '忽略电池优化',
          onPress: () => {
            void autoBookkeepingNative.openSystemSettings('battery').catch(() => {});
          },
        },
      ],
    );
  }, [status.available]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <SubpageHeader title="自动记账" />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 32,
          gap: 10,
        }}>
        <Card dashed>
          <Text style={{ color: theme.sub, fontSize: 12, lineHeight: 19 }}>
            只在本机识别微信 / 支付宝的支付与收款页面、支付通知，不会上传数据。需要你在系统设置里授权无障碍和通知使用权。
          </Text>
        </Card>

        {!status.available ? (
          <Card>
            <Text style={{ color: theme.text, fontSize: 13, lineHeight: 20 }}>
              当前安装包不支持自动记账，请安装最新 APK。
            </Text>
          </Card>
        ) : (
          <>
            <Text style={[styles.groupLabel, { color: theme.sub }]}>识别渠道</Text>
            <Card padding={0}>
              <ChannelRow
                title="无障碍识别"
                subtitle="读取支付成功页，直接入账"
                effective={isChannelEffective(status, 'accessibility')}
                granted={status.accessibilityEnabled}
                grantedText="系统权限已授权"
                ungrantedText="系统权限未授权 · 去设置"
                onToggle={toggleAccessibility}
                onPermissionPress={() => permissionRow('accessibility')}
                disabled={busy}
              />
              <ChannelRow
                title="通知监听"
                subtitle="读取支付通知，进入待确认"
                effective={isChannelEffective(status, 'notification')}
                granted={status.notificationListenerEnabled}
                grantedText="系统权限已授权"
                ungrantedText="系统权限未授权 · 去设置"
                onToggle={toggleNotification}
                onPermissionPress={() => permissionRow('notification')}
                disabled={busy}
              />
              <ChannelRow
                title="短信识别"
                subtitle="读取银行消费短信，进入待确认"
                effective={isChannelEffective(status, 'sms')}
                granted={status.smsPermissionGranted}
                grantedText="短信权限已授权"
                ungrantedText="短信权限未授权 · 去开启"
                onToggle={toggleSms}
                onPermissionPress={() => toggleSms(true)}
                last
                disabled={busy}
              />
            </Card>
          </>
        )}

        {pendingCount > 0 ? (
          <Pressable onPress={() => router.push('/pending')}>
            <Card style={styles.pendingRow}>
              <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}>
                有 {pendingCount} 笔待确认
              </Text>
              <Text style={{ color: theme.sub, fontSize: 12 }}>查看 ›</Text>
            </Card>
          </Pressable>
        ) : null}

        <Text style={[styles.groupLabel, { color: theme.sub }]}>其他</Text>
        <Card padding={0}>
          <Pressable
            onPress={() => (status.available ? openSettings() : undefined)}
            style={[styles.otherRow, { borderBottomColor: theme.line, borderStyle: 'dotted' }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.text, fontSize: 14 }}>后台运行提示</Text>
              <Text style={{ color: theme.sub, fontSize: 11 }}>
                部分机型会清理后台，建议允许自启动 / 不限制耗电
              </Text>
            </View>
            <Text style={{ color: theme.sub, fontSize: 13 }}>›</Text>
          </Pressable>

          <View style={styles.recentBox}>
            <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600' }}>最近识别</Text>
            {recent.length === 0 ? (
              <Text style={{ color: theme.sub, fontSize: 12, paddingVertical: 6 }}>还没有自动识别记录</Text>
            ) : (
              recent.map((capture, index) => (
                <View
                  key={capture.id}
                  style={[
                    styles.recentRow,
                    index < recent.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderStyle: 'dotted',
                      borderBottomColor: theme.line,
                    },
                  ]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: theme.text, fontSize: 13 }} numberOfLines={1}>
                      {displayMerchant(capture.merchant, capture.provider)}
                    </Text>
                    <Text style={{ color: theme.sub, fontSize: 11 }}>
                      {capture.direction === 'income' ? '收入' : '支出'} · {sourceLabel(capture.source)} ·{' '}
                      {formatCaptureTime(capture.occurred_at_ms)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <Text
                      style={{
                        color: capture.direction === 'income' ? theme.income : theme.text,
                        fontSize: 13,
                        fontFamily: SERIF_FONT,
                        fontVariant: ['tabular-nums'],
                      }}>
                      {capture.direction === 'income' ? '+' : ''}¥{formatCents(capture.amount_cents)}
                    </Text>
                    <Text style={{ color: capture.status === 'pending' ? theme.accent : theme.sub, fontSize: 11 }}>
                      {STATUS_LABELS[capture.status]}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </Card>

        <Text style={{ color: theme.sub, fontSize: 10, textAlign: 'center', paddingVertical: 10 }}>
          自动记账仅支持 Android · 权限与开关只保存在本机
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  groupLabel: { fontFamily: SERIF_FONT, fontSize: 12, marginTop: 6, marginLeft: 4 },
  channelRow: { paddingHorizontal: 12, paddingVertical: 12, gap: 6 },
  channelTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  channelTitle: { fontSize: 14 },
  channelSub: { fontSize: 11 },
  permRow: { flexDirection: 'row', alignItems: 'center' },
  permText: { fontSize: 11 },
  permLink: { fontSize: 11 },
  pendingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  otherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  recentBox: { paddingHorizontal: 12, paddingVertical: 12, gap: 4 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
});
