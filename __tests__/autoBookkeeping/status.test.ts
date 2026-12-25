import { isChannelEffective, summarizeAutoStatus } from '../../src/autoBookkeeping/status';
import type { AutoStatus } from '../../src/autoBookkeeping/types';

const base: AutoStatus = {
  available: true,
  accessibilityEnabled: false,
  notificationListenerEnabled: false,
  smsPermissionGranted: false,
  channelPrefs: { accessibility: true, notification: true, sms: false },
};

test('有效状态 = 偏好 && 系统权限', () => {
  expect(isChannelEffective(base, 'accessibility')).toBe(false);
  expect(isChannelEffective({ ...base, accessibilityEnabled: true }, 'accessibility')).toBe(true);
  expect(
    isChannelEffective(
      { ...base, accessibilityEnabled: true, channelPrefs: { ...base.channelPrefs, accessibility: false } },
      'accessibility',
    ),
  ).toBe(false);
  expect(
    isChannelEffective(
      { ...base, smsPermissionGranted: true, channelPrefs: { ...base.channelPrefs, sms: true } },
      'sms',
    ),
  ).toBe(true);
  expect(isChannelEffective({ ...base, available: false, accessibilityEnabled: true }, 'accessibility')).toBe(false);
});

test('摘要', () => {
  expect(summarizeAutoStatus({ ...base, available: false }, 0)).toBe('不支持');
  expect(summarizeAutoStatus(base, 2)).toBe('未开启 · 待确认 2 笔');
  expect(summarizeAutoStatus({ ...base, accessibilityEnabled: true }, 2)).toBe('已开启 · 待确认 2 笔');
  expect(summarizeAutoStatus({ ...base, accessibilityEnabled: true }, 0)).toBe('已开启');
});
