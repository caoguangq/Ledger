import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { planReminder } from './reminderPlan';

const REMINDER_TITLE = '该记账啦';
const REMINDER_BODY = '今天花了多少？花 3 秒记一笔。';

export async function getReminderPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  const settings = await Notifications.getPermissionsAsync();
  if (settings.granted) return 'granted';
  return settings.canAskAgain ? 'undetermined' : 'denied';
}

/** 调度每天固定时间的本地提醒；未授权返回 false。 */
export async function setDailyReminder(hour: number, minute: number): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminder', {
      name: '记账提醒',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const permission = await getReminderPermission();
  if (permission !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    if (!requested.granted) return false;
  }

  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.scheduleNotificationAsync({
    content: { title: REMINDER_TITLE, body: REMINDER_BODY },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: 'reminder',
    },
  });
  return true;
}

export async function cancelDailyReminder(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** 按设置同步系统通知：恢复备份、改时间、开关切换后都必须调用一次。 */
export async function syncReminderFromSettings(settings: Record<string, string>): Promise<'scheduled' | 'cancelled' | 'denied'> {
  const plan = planReminder(settings);
  if (plan.action === 'cancel') {
    await cancelDailyReminder();
    return 'cancelled';
  }
  const ok = await setDailyReminder(plan.hour, plan.minute);
  return ok ? 'scheduled' : 'denied';
}
