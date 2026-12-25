import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { AutoBookkeepingBridge, AutoStatus, NativeAutoModule } from './types';

export const UNAVAILABLE_STATUS: AutoStatus = {
  available: false,
  accessibilityEnabled: false,
  notificationListenerEnabled: false,
  smsPermissionGranted: false,
  channelPrefs: { accessibility: false, notification: false, sms: false },
};

function unavailableStatus(): AutoStatus {
  return {
    ...UNAVAILABLE_STATUS,
    channelPrefs: { ...UNAVAILABLE_STATUS.channelPrefs },
  };
}

export function createNativeBridge(mod: NativeAutoModule | null): AutoBookkeepingBridge {
  if (!mod) {
    return {
      isAvailable: () => false,
      getStatus: async () => unavailableStatus(),
      setChannel: async () => {},
      requestSmsPermission: async () => false,
      openSystemSettings: async () => {},
      getCaptures: async () => [],
      clearCaptures: async () => {},
      resetPreferences: async () => {},
      onCapture: () => () => {},
    };
  }

  return {
    isAvailable: () => true,
    getStatus: () => mod.getStatus(),
    setChannel: (channel, enabled) => mod.setChannel(channel, enabled),
    requestSmsPermission: () => mod.requestSmsPermission(),
    openSystemSettings: (target) => mod.openSystemSettings(target),
    getCaptures: () => mod.getCaptures(),
    clearCaptures: () => mod.clearCaptures(),
    resetPreferences: () => mod.resetPreferences(),
    onCapture: (listener) => {
      const subscription = mod.addListener('onCapture', listener);
      return () => subscription.remove();
    },
  };
}

const mod =
  Platform.OS === 'android' ? requireOptionalNativeModule<NativeAutoModule>('AutoBookkeeping') : null;

export const autoBookkeepingNative = createNativeBridge(mod ?? null);
