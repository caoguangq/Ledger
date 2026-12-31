import type {
  CaptureConfidence,
  CaptureDirection,
  CapturePolicy,
  CaptureProvider,
  CaptureSource,
} from '../db/types';

export type AutoChannel = CaptureSource;

export interface NativeCapture {
  id: string;
  source: CaptureSource;
  channels: string;
  provider: CaptureProvider;
  confidence: CaptureConfidence;
  policy: CapturePolicy;
  direction: CaptureDirection;
  amountCents: number;
  merchant: string;
  occurredAtMs: number;
  externalId: string;
  rawText: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AutoStatus {
  available: boolean;
  accessibilityEnabled: boolean;
  notificationListenerEnabled: boolean;
  smsPermissionGranted: boolean;
  channelPrefs: Record<AutoChannel, boolean>;
}

export type SettingsTarget = 'accessibility' | 'notification' | 'appDetails' | 'battery';

export interface NativeAutoModule {
  addListener(eventName: 'onCapture', listener: () => void): { remove(): void };
  getStatus(): Promise<AutoStatus>;
  setChannel(channel: AutoChannel, enabled: boolean): Promise<void>;
  requestSmsPermission(): Promise<boolean>;
  openSystemSettings(target: SettingsTarget): Promise<void>;
  getCaptures(): Promise<NativeCapture[]>;
  clearCaptures(): Promise<void>;
  resetPreferences(): Promise<void>;
}

export interface AutoBookkeepingBridge {
  isAvailable(): boolean;
  getStatus(): Promise<AutoStatus>;
  setChannel(channel: AutoChannel, enabled: boolean): Promise<void>;
  requestSmsPermission(): Promise<boolean>;
  openSystemSettings(target: SettingsTarget): Promise<void>;
  getCaptures(): Promise<NativeCapture[]>;
  clearCaptures(): Promise<void>;
  resetPreferences(): Promise<void>;
  onCapture(listener: () => void): () => void;
}
