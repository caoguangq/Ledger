export const DEFAULT_REMINDER = { hour: 21, minute: 0 };

export function parseReminderTime(raw: string | null | undefined): { hour: number; minute: number } {
  if (!raw) return DEFAULT_REMINDER;
  const [h, m] = raw.split(':').map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return DEFAULT_REMINDER;
  }
  return { hour: h, minute: m };
}

export function formatReminderTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export type ReminderPlan =
  | { action: 'schedule'; hour: number; minute: number }
  | { action: 'cancel' };

/**
 * 依据设置决定系统里应该有什么提醒。
 * 恢复备份、改时间、开关切换都走这里，保证 UI 状态与已调度通知始终一致。
 */
export function planReminder(settings: Record<string, string>): ReminderPlan {
  if (settings.reminder_enabled !== '1') return { action: 'cancel' };
  const { hour, minute } = parseReminderTime(settings.reminder_time);
  return { action: 'schedule', hour, minute };
}
