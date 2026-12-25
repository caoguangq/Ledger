jest.mock('expo', () => ({
  requireOptionalNativeModule: jest.fn(() => null),
}));

import { createNativeBridge, UNAVAILABLE_STATUS } from '../../src/autoBookkeeping/native';
import type { AutoStatus, NativeAutoModule } from '../../src/autoBookkeeping/types';

test('无原生模块时安全降级', async () => {
  const bridge = createNativeBridge(null);
  expect(bridge.isAvailable()).toBe(false);
  expect(await bridge.getStatus()).toEqual(UNAVAILABLE_STATUS);
  expect(await bridge.getCaptures()).toEqual([]);
  expect(await bridge.requestSmsPermission()).toBe(false);
  await expect(bridge.setChannel('sms', true)).resolves.toBeUndefined();
  await expect(bridge.clearCaptures()).resolves.toBeUndefined();
  await expect(bridge.resetPreferences()).resolves.toBeUndefined();
  await expect(bridge.openSystemSettings('appDetails')).resolves.toBeUndefined();
  const off = bridge.onCapture(() => {});
  expect(() => off()).not.toThrow();
});

test('有模块时透传方法并订阅事件', async () => {
  const status: AutoStatus = {
    available: true,
    accessibilityEnabled: true,
    notificationListenerEnabled: false,
    smsPermissionGranted: false,
    channelPrefs: { accessibility: true, notification: true, sms: false },
  };
  const remove = jest.fn();
  const mod: NativeAutoModule = {
    addListener: jest.fn(() => ({ remove })),
    getStatus: jest.fn(async () => status),
    setChannel: jest.fn(async () => {}),
    requestSmsPermission: jest.fn(async () => true),
    openSystemSettings: jest.fn(async () => {}),
    getCaptures: jest.fn(async () => []),
    clearCaptures: jest.fn(async () => {}),
    resetPreferences: jest.fn(async () => {}),
  };
  const bridge = createNativeBridge(mod);
  expect(bridge.isAvailable()).toBe(true);
  await expect(bridge.getStatus()).resolves.toEqual(status);
  await bridge.setChannel('notification', false);
  expect(mod.setChannel).toHaveBeenCalledWith('notification', false);
  await expect(bridge.requestSmsPermission()).resolves.toBe(true);
  await bridge.openSystemSettings('accessibility');
  expect(mod.openSystemSettings).toHaveBeenCalledWith('accessibility');
  await bridge.clearCaptures();
  expect(mod.clearCaptures).toHaveBeenCalled();
  await bridge.resetPreferences();
  expect(mod.resetPreferences).toHaveBeenCalled();

  const listener = jest.fn();
  const off = bridge.onCapture(listener);
  expect(mod.addListener).toHaveBeenCalledWith('onCapture', listener);
  off();
  expect(remove).toHaveBeenCalled();
});
