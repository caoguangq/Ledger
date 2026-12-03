import type { DB } from './types';

export const SETTING_KEYS = {
  monthlyBudget: 'monthly_budget_cents',
  reminderEnabled: 'reminder_enabled',
  reminderTime: 'reminder_time',
} as const;

export async function getSetting(db: DB, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row?.value ?? null;
}

export async function setSetting(db: DB, key: string, value: string): Promise<void> {
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, value]);
}

export async function deleteSetting(db: DB, key: string): Promise<void> {
  await db.runAsync('DELETE FROM settings WHERE key = ?', [key]);
}

export async function getAllSettings(db: DB): Promise<Record<string, string>> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  return rows.reduce<Record<string, string>>((acc, r) => {
    acc[r.key] = r.value;
    return acc;
  }, {});
}

export async function getMonthlyBudgetCents(db: DB): Promise<number | null> {
  const raw = await getSetting(db, SETTING_KEYS.monthlyBudget);
  if (raw === null) return null;
  const cents = Number(raw);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export async function setMonthlyBudgetCents(db: DB, cents: number | null): Promise<void> {
  if (cents === null || !Number.isSafeInteger(cents) || cents <= 0) {
    await deleteSetting(db, SETTING_KEYS.monthlyBudget);
    return;
  }
  await setSetting(db, SETTING_KEYS.monthlyBudget, String(cents));
}
