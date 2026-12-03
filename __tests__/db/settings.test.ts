import { migrate } from '../../src/db/schema';
import { getSetting, setSetting, getAllSettings, getMonthlyBudgetCents, setMonthlyBudgetCents } from '../../src/db/settings';
import { makeTestDb } from '../helpers/sqlite';

test('设置读写与预算', async () => {
  const db = makeTestDb();
  await migrate(db);
  expect(await getSetting(db, 'x')).toBeNull();
  await setSetting(db, 'x', '1');
  expect(await getSetting(db, 'x')).toBe('1');
  await setSetting(db, 'x', '2');
  expect(await getSetting(db, 'x')).toBe('2');
  expect(await getAllSettings(db)).toEqual({ x: '2' });

  expect(await getMonthlyBudgetCents(db)).toBeNull();
  await setMonthlyBudgetCents(db, 400000);
  expect(await getMonthlyBudgetCents(db)).toBe(400000);
  await setMonthlyBudgetCents(db, null);
  expect(await getMonthlyBudgetCents(db)).toBeNull();
  db.close();
});
