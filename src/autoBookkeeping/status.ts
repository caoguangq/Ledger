import type { AutoChannel, AutoStatus } from './types';

export function isChannelEffective(status: AutoStatus, channel: AutoChannel): boolean {
  if (!status.available) return false;
  if (!status.channelPrefs[channel]) return false;
  if (channel === 'accessibility') return status.accessibilityEnabled;
  if (channel === 'notification') return status.notificationListenerEnabled;
  return status.smsPermissionGranted;
}

export function summarizeAutoStatus(status: AutoStatus, pendingCount: number): string {
  if (!status.available) return '不支持';
  const anyEffective =
    isChannelEffective(status, 'accessibility') ||
    isChannelEffective(status, 'notification') ||
    isChannelEffective(status, 'sms');
  const base = anyEffective ? '已开启' : '未开启';
  return pendingCount > 0 ? `${base} · 待确认 ${pendingCount} 笔` : base;
}
