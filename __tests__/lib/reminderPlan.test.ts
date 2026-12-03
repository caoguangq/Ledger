import { planReminder, parseReminderTime, formatReminderTime } from '../../src/notifications/reminderPlan';

test('时间解析稳健', () => {
  expect(parseReminderTime('09:30')).toEqual({ hour: 9, minute: 30 });
  expect(parseReminderTime(null)).toEqual({ hour: 21, minute: 0 });
  expect(parseReminderTime('99:99')).toEqual({ hour: 21, minute: 0 });
  expect(parseReminderTime('bad')).toEqual({ hour: 21, minute: 0 });
});

test('格式化补零', () => {
  expect(formatReminderTime(9, 5)).toBe('09:05');
  expect(formatReminderTime(21, 0)).toBe('21:00');
});

test('恢复备份后按备份里的设置决定是否调度', () => {
  // 备份开着提醒 → 必须重新调度
  expect(planReminder({ reminder_enabled: '1', reminder_time: '08:15' }))
    .toEqual({ action: 'schedule', hour: 8, minute: 15 });
  // 备份关着提醒 → 必须取消已调度的通知
  expect(planReminder({ reminder_enabled: '0' })).toEqual({ action: 'cancel' });
  // 缺字段按关闭处理
  expect(planReminder({})).toEqual({ action: 'cancel' });
});
