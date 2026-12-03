# 记账本 App 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个个人自用、可安装到 Android 手机的记账 App：3 秒记一笔、按月看分类占比与趋势、预算提醒、本地 SQLite 存储、CSV/JSON 导出与 JSON 恢复。

**Architecture:** Expo (React Native + TypeScript) + expo-router 文件式路由。数据全部存在本机 SQLite（expo-sqlite），通过一个 5 方法的 `DB` 接口与业务代码解耦，测试时用 Node 内置 `node:sqlite` 适配同一接口。纯逻辑（金额、日期、聚合、CSV、备份校验）放在 `src/lib`，先测试后实现；UI 按已确认的 A·薄荷白 设计实现。

**Tech Stack:** Expo SDK 58、React Native、TypeScript、expo-router、expo-sqlite、react-native-svg、expo-notifications、expo-file-system、expo-sharing、expo-document-picker、expo-crypto、@react-native-community/datetimepicker、Jest (jest-expo)。

**Spec:** `docs/superpowers/specs/2026-12-03-jizhang-app-design.md`

## Global Constraints

- 应用显示名 `记账本`，Android 包名 `com.jizhangben.app`，slug `jizhangben`，版本 `1.0.0`。
- 金额一律以「分」为单位存 INTEGER，任何地方不得用浮点数存储或计算金额。
- 日期字符串统一 `YYYY-MM-DD`（本地日期），月份键 `YYYY-MM`。
- 只支持 Android；数据仅存本机，无网络请求、无账号。
- 预置分类：支出 12 个（餐饮、交通、购物、日用、居住、娱乐、医疗、教育、人情、旅行、通讯、其他），收入 5 个（工资、奖金、理财、红包、其他收入）。
- 分类固定，第一版不支持用户增删改。
- 首页分类榜展示 Top 5，其余合并为 `其他`（id `__other__`）。
- 预算为「每月默认值」，对所有月份生效，不按月覆盖。
- 提醒默认 21:00，每天固定触发，不做「已记账则跳过」。
- CSV 列顺序：`日期,类型,分类,金额,备注`，UTF-8 **带 BOM**，类型写 `支出`/`收入`。
- 视觉色值（浅色）：背景 `#F4F6F8`、卡片 `#FFFFFF`、主色 `#10B981`、主文字 `#0F172A`、次要文字 `#7C8595`、分隔线 `#EAEDF1`、主色浅底 `#E6F8F1`、危险 `#DC2626`；深色：背景 `#0F1216`、卡片 `#181C22`、主色 `#34D399`、主文字 `#F2F4F8`。
- 数字一律使用 tabular-nums；深色模式跟随系统。
- npm 命令若因代理失败，临时加 `HTTP_PROXY= HTTPS_PROXY= ALL_PROXY=` 前缀，**不要修改用户的 npm 配置**。

## Review Focus

1. 金额输入 `1.2.3`、`1.234`、空串、`0`、超长数字 → 必须被拒绝，不可崩溃或静默截断。
2. 跨年/闰月：`2026-01` 往前切到 `2025-12`，`2024-02` 区间末日是 `2024-02-29` → 查询与展示必须正确。
3. 损坏、版本过高、引用不存在分类的 JSON → 恢复整体失败，**原数据一条都不能变**。
4. 备注含逗号、双引号、换行 → CSV 转义正确，Excel 打开不串列。
5. 无预算 / 无流水 / 合计为 0 → 不显示预算条、不显示空图表，不出现除零、NaN。

---

### Task 1: 项目脚手架、依赖与主题基础

**Files:**
- Create: 整个 Expo 项目（`package.json`、`app.json`、`tsconfig.json`、`babel.config.js` 等）
- Create: `src/theme/tokens.ts`
- Create: `app/_layout.tsx`
- Create: `app/(tabs)/_layout.tsx`
- Create: `app/(tabs)/index.tsx`、`stats.tsx`、`search.tsx`、`settings.tsx`（占位）
- Create: `jest.config.js`
- Create: `__tests__/theme.test.ts`

**Interfaces:**
- Produces:
  - `src/theme/tokens.ts`:
    ```ts
    export interface Theme {
      bg: string; card: string; text: string; sub: string; line: string;
      accent: string; accentSoft: string; danger: string; income: string;
    }
    export const lightTheme: Theme;
    export const darkTheme: Theme;
    export function useTheme(): Theme;
    ```
  - 路由路径：`/`、`/stats`、`/search`、`/settings`、`/add`

- [ ] **Step 1: 在临时目录生成 Expo 项目并搬进当前目录**

当前目录已有 `docs/`、`.git/`，先脚手架到子目录再合并（保留 `.git` 与 `docs`）：

```bash
cd "D:/orca/记账本"
npx create-expo-app@latest .expo-tmp --template default --yes
shopt -s dotglob
mv .expo-tmp/* .
rm -rf .expo-tmp
```

- [ ] **Step 2: 安装运行期依赖**

```bash
npm install
npx expo install expo-sqlite react-native-svg expo-notifications expo-file-system expo-sharing expo-document-picker expo-crypto @react-native-community/datetimepicker
```

- [ ] **Step 3: 安装测试依赖并配置 Jest**

```bash
npx expo install --dev jest-expo jest @types/jest @types/node
```

`jest.config.js`：

```js
module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '/.expo/', '/android/', '/ios/'],
};
```

`package.json` 的 `scripts` 增加：

```json
{
  "test": "jest",
  "typecheck": "tsc --noEmit"
}
```

- [ ] **Step 4: 配置 app.json**

`expo.name` 改为 `记账本`，`expo.slug` 改为 `jizhangben`，`expo.version` 为 `1.0.0`，`expo.android.package` 为 `com.jizhangben.app`，`expo.userInterfaceStyle` 为 `automatic`，并保留模板的 `expo-router` 插件。

- [ ] **Step 5: 写主题 token 与失败测试**

`src/theme/tokens.ts` 先只导出 `Theme` 类型与 `lightTheme`/`darkTheme` 常量；`useTheme` 用 `useColorScheme()` 选择主题。

`__tests__/theme.test.ts`：

```ts
import { lightTheme, darkTheme } from '../src/theme/tokens';

test('浅色主题主色与背景符合设计稿', () => {
  expect(lightTheme.bg).toBe('#F4F6F8');
  expect(lightTheme.accent).toBe('#10B981');
});
test('深色主题主色符合设计稿', () => {
  expect(darkTheme.accent).toBe('#34D399');
  expect(darkTheme.bg).toBe('#0F1216');
});
```

- [ ] **Step 6: 实现主题并跑测试**

```bash
npm test -- --runInBand
```

Expected: 2 passed。

- [ ] **Step 7: 搭根布局与 4 个 Tab 占位页**

`app/_layout.tsx`：`<Stack>`，`<Stack.Screen name="(tabs)" options={{ headerShown: false }} />`，`<Stack.Screen name="add" options={{ presentation: 'modal', headerShown: false }} />`，外层包 `SafeAreaProvider`。

`app/(tabs)/_layout.tsx`：`<Tabs>` 四项（首页/统计/搜索/设置），图标用 `@expo/vector-icons` 的 Ionicons；Tab 栏上方用绝对定位放 44px 绿色渐变圆形 `＋` 按钮，`onPress={() => router.push('/add')}`，位置用 `useSafeAreaInsets().bottom + 28`。四个占位页各渲染标题文字。

- [ ] **Step 8: 类型检查与启动验证**

```bash
npm run typecheck
npx expo start
```

Expected: 类型检查无错；Metro 启动无红屏。手机上用 Expo Go 扫码看到 4 个 Tab 与中间 `＋`（用户协助验证）。

- [ ] **Step 9: 提交**

```bash
git add -A
git commit -m "chore: scaffold Expo app with tabs, theme and jest"
```

---

### Task 2: 金额与日期工具（TDD）

**Files:**
- Create: `src/lib/money.ts`
- Create: `src/lib/dates.ts`
- Test: `__tests__/lib/money.test.ts`
- Test: `__tests__/lib/dates.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/lib/money.ts
  export function parseAmountToCents(input: string): number | null;
  export function formatCents(cents: number): string;       // '1,280.00'
  export function formatCentsPlain(cents: number): string;  // '1280.00'（CSV 用）
  export function formatCentsInput(cents: number): string;  // '28.50'（编辑回填用）

  // src/lib/dates.ts
  export function toLocalDateString(date: Date): string;
  export function todayString(): string;
  export function currentMonth(): string;
  export function shiftMonth(month: string, delta: number): string;
  export function monthRange(month: string): { from: string; to: string };
  export function formatMonthLabel(month: string): string;  // '2026年12月'
  export function lastNMonths(endMonth: string, n: number): string[];
  export function formatDayHeader(date: string, today: string): string; // 今天 / 昨天 / 12月3日
  ```

- [ ] **Step 1: 写失败测试**

`__tests__/lib/money.test.ts`：

```ts
import { parseAmountToCents, formatCents, formatCentsPlain, formatCentsInput } from '../../src/lib/money';

describe('parseAmountToCents', () => {
  it.each<[string, number]>([
    ['28', 2800], ['28.5', 2850], ['28.50', 2850], ['.5', 50], ['0.05', 5], ['1000000', 100000000],
  ])('%s -> %i', (input, expected) => {
    expect(parseAmountToCents(input)).toBe(expected);
  });

  it.each(['', '0', '0.00', 'abc', '1.2.3', '1.234', '-5', '1,000', '12345678', ' 28 '])(
    '拒绝非法输入 %s',
    (input) => expect(parseAmountToCents(input)).toBeNull(),
  );
});

describe('格式化', () => {
  test('formatCents 带千分位', () => {
    expect(formatCents(0)).toBe('0.00');
    expect(formatCents(5)).toBe('0.05');
    expect(formatCents(128000)).toBe('1,280.00');
    expect(formatCents(100000000)).toBe('1,000,000.00');
  });
  test('CSV 与编辑用不带千分位', () => {
    expect(formatCentsPlain(128050)).toBe('1280.50');
    expect(formatCentsInput(2850)).toBe('28.50');
  });
});
```

`__tests__/lib/dates.test.ts`：

```ts
import { toLocalDateString, monthRange, shiftMonth, formatMonthLabel, lastNMonths, formatDayHeader } from '../../src/lib/dates';

test('本地日期不受 UTC 跨日影响', () => {
  expect(toLocalDateString(new Date(2024, 1, 29, 23, 59))).toBe('2024-02-29');
});

test('闰月区间末日', () => {
  expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
});

test('跨年切换月份', () => {
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
});

test('月份标签与近 N 月', () => {
  expect(formatMonthLabel('2026-12')).toBe('2026年12月');
  expect(lastNMonths('2026-02', 6)).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02']);
});

test('日期分组标题', () => {
  expect(formatDayHeader('2026-12-03', '2026-12-03')).toBe('今天');
  expect(formatDayHeader('2026-12-02', '2026-12-03')).toBe('昨天');
  expect(formatDayHeader('2026-11-30', '2026-12-03')).toBe('11月30日');
});
```

注意 `' 28 '` 必须返回 `null`：实现里先 `trim()` 再校验。

- [ ] **Step 2: 跑测试确认失败**

```bash
npm test -- --runInBand __tests__/lib
```

Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现**

- `parseAmountToCents`：先 `trim` 后要求 `/^(\d{0,7})(\.\d{0,2})?$/` 且至少有一个数字、结果 > 0；用字符串拼接到「分」（整数部分补 2 位小数），**不要用 `parseFloat * 100`**。
- `formatCents`：整数部分千分位 + 两位小数。
- `toLocalDateString`：用 `getFullYear/getMonth/getDate` 手工补零，禁止 `toISOString().slice(0,10)`。
- `monthRange`：`new Date(y, m, 0).getDate()` 取该月天数。
- `shiftMonth`：`new Date(y, m - 1 + delta, 1)`。
- `formatDayHeader`：与 today 比较；同年显示 `M月D日`，跨年显示 `YYYY年M月D日`。

- [ ] **Step 4: 跑测试确认通过**

```bash
npm test -- --runInBand __tests__/lib
```

Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib __tests__/lib
git commit -m "feat: add money and date utilities"
```

---

### Task 3: 数据库接口、Schema 迁移、分类与设置

**Files:**
- Create: `src/db/types.ts`
- Create: `src/db/schema.ts`
- Create: `src/db/database.ts`
- Create: `src/db/categories.ts`
- Create: `src/db/settings.ts`
- Create: `__tests__/helpers/sqlite.ts`
- Test: `__tests__/db/schema.test.ts`
- Test: `__tests__/db/settings.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/db/types.ts
  export type TxType = 'expense' | 'income';
  export interface Category { id: string; name: string; icon: string; color: string; type: TxType; sort_order: number; is_builtin: number }
  export interface Transaction { id: string; type: TxType; amount_cents: number; category_id: string; note: string; occurred_at: string; created_at: string; updated_at: string }
  export interface TransactionWithCategory extends Transaction { category_name: string; category_icon: string; category_color: string }
  export interface DB {
    execAsync(sql: string): Promise<void>;
    runAsync(sql: string, params?: unknown[]): Promise<{ changes: number; lastInsertRowId: number }>;
    getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
    getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
    withTransactionAsync(fn: () => Promise<void>): Promise<void>;
  }
  export interface MonthTotals { expense_cents: number; income_cents: number }
  export interface CategoryTotal { category_id: string; name: string; icon: string; color: string; total_cents: number }
  export interface TrendPoint { month: string; expense_cents: number; income_cents: number }

  // src/db/schema.ts
  export const SCHEMA_VERSION = 1;
  export const EXPENSE_CATEGORIES: Category[];
  export const INCOME_CATEGORIES: Category[];
  export async function migrate(db: DB): Promise<void>;

  // src/db/database.ts
  export async function openDatabase(): Promise<DB>;

  // src/db/categories.ts
  export async function listCategories(db: DB, type: TxType): Promise<Category[]>;
  export async function getCategory(db: DB, id: string): Promise<Category | null>;

  // src/db/settings.ts
  export const SETTING_KEYS: { monthlyBudget: 'monthly_budget_cents'; reminderEnabled: 'reminder_enabled'; reminderTime: 'reminder_time' };
  export async function getSetting(db: DB, key: string): Promise<string | null>;
  export async function setSetting(db: DB, key: string, value: string): Promise<void>;
  export async function getAllSettings(db: DB): Promise<Record<string, string>>;
  export async function getMonthlyBudgetCents(db: DB): Promise<number | null>;
  export async function setMonthlyBudgetCents(db: DB, cents: number | null): Promise<void>;

  // __tests__/helpers/sqlite.ts
  export function makeTestDb(): DB & { close(): void };
  ```

- [ ] **Step 1: 写测试数据库适配器**

`__tests__/helpers/sqlite.ts` 用 Node 内置 `node:sqlite`（本机 Node 22.23.2 已验证可用）实现 `DB`，供后续所有 DAO 测试复用：

```ts
const { DatabaseSync } = require('node:sqlite');
import type { DB } from '../../src/db/types';

export function makeTestDb(): DB & { close(): void } {
  const raw = new DatabaseSync(':memory:');
  const db: DB = {
    async execAsync(sql) { raw.exec(sql); },
    async runAsync(sql, params = []) {
      const r = raw.prepare(sql).run(...(params as never[]));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getAllAsync(sql, params = []) { return raw.prepare(sql).all(...(params as never[])) as any[]; },
    async getFirstAsync(sql, params = []) { return (raw.prepare(sql).get(...(params as never[])) as any) ?? null; },
    async withTransactionAsync(fn) {
      raw.exec('BEGIN');
      try { await fn(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  return Object.assign(db, { close: () => raw.close() });
}
```

- [ ] **Step 2: 写失败测试**

`__tests__/db/schema.test.ts`：

```ts
import { migrate, SCHEMA_VERSION } from '../../src/db/schema';
import { makeTestDb } from '../helpers/sqlite';

test('迁移建表、种子分类并写版本号', async () => {
  const db = makeTestDb();
  await migrate(db);
  const tables = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'");
  const names = tables.map((t) => t.name);
  expect(names).toEqual(expect.arrayContaining(['categories', 'transactions', 'settings']));

  const cats = await db.getAllAsync<{ type: string }>('SELECT type FROM categories');
  expect(cats.filter((c) => c.type === 'expense')).toHaveLength(12);
  expect(cats.filter((c) => c.type === 'income')).toHaveLength(5);

  const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  expect(v?.user_version).toBe(SCHEMA_VERSION);
  db.close();
});

test('重复迁移幂等', async () => {
  const db = makeTestDb();
  await migrate(db);
  await migrate(db);
  const cats = await db.getAllAsync('SELECT id FROM categories');
  expect(cats).toHaveLength(17);
  db.close();
});
```

`__tests__/db/settings.test.ts`：

```ts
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
```

- [ ] **Step 3: 跑测试确认失败**

```bash
npm test -- --runInBand __tests__/db
```

Expected: FAIL，模块不存在。

- [ ] **Step 4: 实现**

- `schema.ts`：`SCHEMA_VERSION = 1`；DDL 与设计文档 5.2 完全一致（含两个索引）；种子分类 id/名称/颜色/排序如下：

  | type | id | name | icon | color | sort_order |
  |---|---|---|---|---|---|
  | expense | exp-food | 餐饮 | 🍜 | #10B981 | 1 |
  | expense | exp-transport | 交通 | 🚇 | #3B82F6 | 2 |
  | expense | exp-shopping | 购物 | 🛍 | #F59E0B | 3 |
  | expense | exp-daily | 日用 | 🧴 | #8B5CF6 | 4 |
  | expense | exp-housing | 居住 | 🏠 | #0EA5E9 | 5 |
  | expense | exp-fun | 娱乐 | 🎮 | #EC4899 | 6 |
  | expense | exp-medical | 医疗 | 💊 | #EF4444 | 7 |
  | expense | exp-education | 教育 | 📚 | #6366F1 | 8 |
  | expense | exp-gift | 人情 | 🎁 | #F97316 | 9 |
  | expense | exp-travel | 旅行 | ✈️ | #14B8A6 | 10 |
  | expense | exp-phone | 通讯 | 📱 | #64748B | 11 |
  | expense | exp-other | 其他 | ⋯ | #94A3B8 | 12 |
  | income | inc-salary | 工资 | 💰 | #059669 | 1 |
  | income | inc-bonus | 奖金 | 🏆 | #D97706 | 2 |
  | income | inc-invest | 理财 | 📈 | #0D9488 | 3 |
  | income | inc-redpacket | 红包 | 🧧 | #DC2626 | 4 |
  | income | inc-other | 其他收入 | ➕ | #64748B | 5 |

- `migrate`：先 `PRAGMA foreign_keys = ON`；读 `PRAGMA user_version`；`< 1` 时在 `withTransactionAsync` 内建表、插入 17 条分类、`PRAGMA user_version = 1`。重复调用不得重复插入。
- `database.ts`：`SQLite.openDatabaseAsync('jizhang.db')`，执行 `PRAGMA journal_mode = WAL` 与 `PRAGMA foreign_keys = ON`，`await migrate(raw)`，返回 `raw`（其方法签名兼容 `DB`）。
- `settings.ts`：键值读写；`monthly_budget_cents` 存字符串整数，空值删除该行；非法数字按 `null` 处理。

- [ ] **Step 5: 跑测试确认通过**

```bash
npm test -- --runInBand __tests__/db
```

Expected: 全部 PASS。

- [ ] **Step 6: 提交**

```bash
git add src/db __tests__/db __tests__/helpers
git commit -m "feat: add sqlite schema, migrations, categories and settings"
```

---

### Task 4: 流水数据访问层

**Files:**
- Create: `src/db/transactions.ts`
- Test: `__tests__/db/transactions.test.ts`

**Interfaces:**
- Consumes: `DB`、`migrate`、分类种子（Task 3）
- Produces:
  ```ts
  export interface NewTransaction { id: string; type: TxType; amount_cents: number; category_id: string; note: string; occurred_at: string; now: string }
  export interface TxFilter { keyword?: string; from?: string; to?: string; categoryIds?: string[]; minCents?: number; maxCents?: number }
  export async function insertTransaction(db: DB, input: NewTransaction): Promise<void>;
  export async function updateTransaction(db: DB, id: string, patch: Omit<NewTransaction, 'id'>): Promise<void>;
  export async function deleteTransaction(db: DB, id: string): Promise<void>;
  export async function getTransaction(db: DB, id: string): Promise<TransactionWithCategory | null>;
  export async function listTransactions(db: DB, filter: TxFilter): Promise<TransactionWithCategory[]>;
  export async function getMonthTotals(db: DB, month: string): Promise<MonthTotals>;
  export async function getCategoryTotals(db: DB, month: string, type: TxType): Promise<CategoryTotal[]>;
  export async function getMonthlyTrend(db: DB, endMonth: string, months: number): Promise<TrendPoint[]>;
  ```

- [ ] **Step 1: 写失败测试**

覆盖：插入后可按 id 取回（带分类名）；月度列表只含当月；合计正确；分类合计按金额倒序；近 N 月趋势补齐空月；筛选关键词/分类/金额区间/日期区间；更新与删除。

```ts
import { migrate } from '../../src/db/schema';
import { insertTransaction, listTransactions, getMonthTotals, getCategoryTotals, getMonthlyTrend, updateTransaction, deleteTransaction, getTransaction } from '../../src/db/transactions';
import { makeTestDb } from '../helpers/sqlite';
import type { DB } from '../../src/db/types';

async function seed(db: DB) {
  await migrate(db);
  await insertTransaction(db, { id: 't1', type: 'expense', amount_cents: 2800, category_id: 'exp-food', note: '午饭', occurred_at: '2026-12-03', now: '2026-12-03T12:30:00Z' });
  await insertTransaction(db, { id: 't2', type: 'expense', amount_cents: 400, category_id: 'exp-transport', note: '地铁', occurred_at: '2026-12-03', now: '2026-12-03T08:15:00Z' });
  await insertTransaction(db, { id: 't3', type: 'income', amount_cents: 800000, category_id: 'inc-salary', note: '12月工资', occurred_at: '2026-12-01', now: '2026-12-01T09:00:00Z' });
  await insertTransaction(db, { id: 't4', type: 'expense', amount_cents: 128000, category_id: 'exp-food', note: '聚餐', occurred_at: '2026-11-20', now: '2026-11-20T19:00:00Z' });
}

test('按月合计只统计当月', async () => {
  const db = makeTestDb(); await seed(db);
  expect(await getMonthTotals(db, '2026-12')).toEqual({ expense_cents: 3200, income_cents: 800000 });
  expect(await getMonthTotals(db, '2026-10')).toEqual({ expense_cents: 0, income_cents: 0 });
  db.close();
});

test('分类合计倒序并带分类信息', async () => {
  const db = makeTestDb(); await seed(db);
  const rows = await getCategoryTotals(db, '2026-12', 'expense');
  expect(rows.map((r) => r.category_id)).toEqual(['exp-food', 'exp-transport']);
  expect(rows[0]).toMatchObject({ name: '餐饮', total_cents: 2800 });
  db.close();
});

test('趋势补齐没有流水的月份', async () => {
  const db = makeTestDb(); await seed(db);
  const points = await getMonthlyTrend(db, '2026-12', 3);
  expect(points.map((p) => p.month)).toEqual(['2026-10', '2026-11', '2026-12']);
  expect(points[0]).toEqual({ month: '2026-10', expense_cents: 0, income_cents: 0 });
  db.close();
});

test('筛选：关键词、分类、金额区间、日期区间', async () => {
  const db = makeTestDb(); await seed(db);
  expect((await listTransactions(db, { keyword: '聚餐' })).map((t) => t.id)).toEqual(['t4']);
  expect((await listTransactions(db, { categoryIds: ['exp-food'] })).map((t) => t.id)).toEqual(['t1', 't4']);
  expect((await listTransactions(db, { minCents: 1000, maxCents: 5000 })).map((t) => t.id)).toEqual(['t1']);
  expect((await listTransactions(db, { from: '2026-12-01', to: '2026-12-31' })).map((t) => t.id)).toEqual(['t1', 't2', 't3']);
  db.close();
});

test('更新、删除与详情', async () => {
  const db = makeTestDb(); await seed(db);
  await updateTransaction(db, 't1', { type: 'expense', amount_cents: 3000, category_id: 'exp-food', note: '午饭+饮料', occurred_at: '2026-12-03', now: '2026-12-03T13:00:00Z' });
  expect((await getTransaction(db, 't1'))?.amount_cents).toBe(3000);
  await deleteTransaction(db, 't1');
  expect(await getTransaction(db, 't1')).toBeNull();
  db.close();
});
```

- [ ] **Step 2: 跑测试确认失败**

```bash
npm test -- --runInBand __tests__/db/transactions.test.ts
```

Expected: FAIL。

- [ ] **Step 3: 实现**

- 所有查询 JOIN `categories` 取 `category_name/category_icon/category_color`；流水排序 `occurred_at DESC, created_at DESC`。
- 月份用 `occurred_at LIKE ?`（`'2026-12%'`）。
- `listTransactions` 动态拼 WHERE：keyword 匹配 `note LIKE ? OR categories.name LIKE ?`；日期用 `>=`/`<=`；`categoryIds` 用 `IN (?,?,...)` 且空数组不加条件；金额区间同理。
- `getMonthlyTrend`：用 `substr(occurred_at,1,7)` 分组查询区间内数据，再在 JS 里按 `lastNMonths` 补齐为 0。
- 列表字段用 SQL `AS` 显式命名，保证返回对象的键名与 `TransactionWithCategory` 一致。
- 所有写操作直接执行，不加 try/catch（由调用方统一处理）。

- [ ] **Step 4: 跑测试确认通过**

```bash
npm test -- --runInBand __tests__/db/transactions.test.ts
```

Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add src/db/transactions.ts __tests__/db/transactions.test.ts
git commit -m "feat: add transaction repository with filters and aggregates"
```

---

### Task 5: 统计与展示用纯函数

**Files:**
- Create: `src/lib/stats.ts`
- Test: `__tests__/lib/stats.test.ts`

**Interfaces:**
- Consumes: `TransactionWithCategory`、`CategoryTotal`、`TxType`（Task 3）
- Produces:
  ```ts
  export interface DayGroup { date: string; label: string; expense_cents: number; income_cents: number; items: TransactionWithCategory[] }
  export interface BudgetState { hasBudget: boolean; usedCents: number; remainingCents: number; ratio: number; isOver: boolean; overCents: number }
  export function aggregateByCategory(rows: TransactionWithCategory[], type: TxType): CategoryTotal[];
  export function topCategories(totals: CategoryTotal[], limit: number): CategoryTotal[];
  export function groupByDay(rows: TransactionWithCategory[], today: string): DayGroup[];
  export function budgetState(expenseCents: number, budgetCents: number | null): BudgetState;
  export function percent(part: number, total: number): number; // 0..100，保留 1 位小数
  ```

- [ ] **Step 1: 写失败测试**

```ts
import { aggregateByCategory, topCategories, groupByDay, budgetState, percent } from '../../src/lib/stats';
import type { TransactionWithCategory, TxType } from '../../src/db/types';

const row = (id: string, amount_cents: number, category_id: string, occurred_at: string, type: TxType = 'expense'): TransactionWithCategory => ({
  id, type, amount_cents, category_id, note: '', occurred_at,
  created_at: occurred_at, updated_at: occurred_at,
  category_name: category_id, category_icon: 'x', category_color: '#000',
});

test('无预算时 hasBudget=false 且 ratio=0', () => {
  expect(budgetState(1000, null)).toMatchObject({ hasBudget: false, ratio: 0, isOver: false });
});

test('超支计算', () => {
  expect(budgetState(5000, 4000)).toMatchObject({ isOver: true, overCents: 1000, remainingCents: -1000 });
  expect(budgetState(2000, 4000)).toMatchObject({ isOver: false, overCents: 0, remainingCents: 2000 });
});

test('合计为 0 时不除零', () => {
  expect(percent(5, 0)).toBe(0);
  expect(percent(1, 3)).toBe(33.3);
});

test('分类聚合只取指定类型并倒序', () => {
  const rows = [row('1', 100, 'a', '2026-12-01'), row('2', 300, 'a', '2026-12-02'), row('3', 500, 'b', '2026-12-02'), row('4', 999, 'c', '2026-12-02', 'income')];
  expect(aggregateByCategory(rows, 'expense').map((t) => [t.category_id, t.total_cents])).toEqual([['b', 500], ['a', 400]]);
});

test('Top N 之外的合并为其他', () => {
  const totals = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({ category_id: id, name: id, icon: '', color: '', total_cents: 100 - i }));
  const top = topCategories(totals, 5);
  expect(top).toHaveLength(6);
  expect(top[5]).toMatchObject({ category_id: '__other__', total_cents: 95 });
});

test('按天分组倒序并计算每日合计', () => {
  const groups = groupByDay([row('1', 100, 'a', '2026-12-03'), row('2', 200, 'a', '2026-12-03'), row('3', 300, 'a', '2026-12-02')], '2026-12-03');
  expect(groups.map((g) => g.date)).toEqual(['2026-12-03', '2026-12-02']);
  expect(groups[0]).toMatchObject({ label: '今天', expense_cents: 300, income_cents: 0 });
});
```

- [ ] **Step 2: 跑测试确认失败**

```bash
npm test -- --runInBand __tests__/lib/stats.test.ts
```

Expected: FAIL。

- [ ] **Step 3: 实现**

- `aggregateByCategory`：Map 累加，按 `total_cents` 倒序，同额按分类名稳定排序。
- `topCategories`：前 `limit` 个原样，其余累加为一个 `{ category_id:'__other__', name:'其他', icon:'⋯', color:'#94A3B8', total_cents }`；总数不超 limit 时原样返回。
- `groupByDay`：按日期降序；`label` 用 `formatDayHeader`；每日分别累计支出与收入。
- `budgetState`：`remaining = budget - used`（可为负）；`ratio = used / budget`；`overCents = max(0, used - budget)`。
- `percent`：`total <= 0` 返回 0，否则 `Math.round(part / total * 1000) / 10`。

- [ ] **Step 4: 跑测试确认通过**

```bash
npm test -- --runInBand __tests__/lib/stats.test.ts
```

Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib/stats.ts __tests__/lib/stats.test.ts
git commit -m "feat: add stats aggregation helpers"
```

---

### Task 6: CSV 导出、JSON 备份校验与事务恢复

**Files:**
- Create: `src/lib/csv.ts`
- Create: `src/lib/backup.ts`
- Create: `src/db/restore.ts`
- Test: `__tests__/lib/csv.test.ts`
- Test: `__tests__/lib/backup.test.ts`
- Test: `__tests__/db/restore.test.ts`

**Interfaces:**
- Consumes: `DB`、`Category`、`Transaction`、`SCHEMA_VERSION`（Task 3）
- Produces:
  ```ts
  // src/lib/csv.ts
  export interface CsvRow { date: string; type: TxType; category: string; amount_cents: number; note: string }
  export function csvEscape(value: string): string;
  export function buildCsv(rows: CsvRow[]): string;

  // src/lib/backup.ts
  export interface BackupData { schema_version: number; exported_at: string; categories: Category[]; transactions: Transaction[]; settings: Record<string, string> }
  export type ParseResult = { ok: true; data: BackupData } | { ok: false; error: string };
  export function buildBackup(input: { categories: Category[]; transactions: Transaction[]; settings: Record<string, string>; exportedAt: string }): BackupData;
  export function parseBackup(text: string, currentSchemaVersion: number): ParseResult;

  // src/db/restore.ts
  export async function restoreBackup(db: DB, data: BackupData): Promise<void>;
  export async function clearTransactions(db: DB): Promise<void>;
  export async function factoryReset(db: DB): Promise<void>;  // 清空流水/分类/设置并重新写入 17 个种子分类
  ```

- [ ] **Step 1: 写失败测试**

`__tests__/lib/csv.test.ts`：

```ts
import { buildCsv, csvEscape } from '../../src/lib/csv';

test('转义逗号、引号、换行', () => {
  expect(csvEscape('他说"好",然后走了')).toBe('"他说""好"",然后走了"');
  expect(csvEscape('换行\n内容')).toBe('"换行\n内容"');
  expect(csvEscape('普通备注')).toBe('普通备注');
});

test('CSV 带 BOM 与表头，金额两位小数', () => {
  const csv = buildCsv([{ date: '2026-12-03', type: 'expense', category: '餐饮', amount_cents: 2850, note: '午饭,加饮料' }]);
  expect(csv.startsWith('\uFEFF日期,类型,分类,金额,备注\n')).toBe(true);
  expect(csv).toContain('2026-12-03,支出,餐饮,28.50,"午饭,加饮料"');
});
```

`__tests__/lib/backup.test.ts`：

```ts
import { buildBackup, parseBackup } from '../../src/lib/backup';

const category = { id: 'exp-food', name: '餐饮', icon: '🍜', color: '#10B981', type: 'expense' as const, sort_order: 1, is_builtin: 1 };
const tx = { id: 't1', type: 'expense' as const, amount_cents: 2800, category_id: 'exp-food', note: '', occurred_at: '2026-12-03', created_at: '2026-12-03T12:00:00Z', updated_at: '2026-12-03T12:00:00Z' };

test('构建与解析往返一致', () => {
  const data = buildBackup({ categories: [category], transactions: [tx], settings: { monthly_budget_cents: '400000' }, exportedAt: '2026-12-03T00:00:00Z' });
  const parsed = parseBackup(JSON.stringify(data), 1);
  expect(parsed.ok).toBe(true);
  if (parsed.ok) expect(parsed.data.transactions).toHaveLength(1);
});

test.each<[string, string, string]>([
  ['不是 JSON', 'not json', '无法解析'],
  ['版本过高', JSON.stringify({ schema_version: 99, categories: [], transactions: [], settings: {} }), '版本'],
  ['缺少流水数组', JSON.stringify({ schema_version: 1, categories: [], settings: {} }), 'transactions'],
  ['金额非法', JSON.stringify({ schema_version: 1, categories: [category], transactions: [{ ...tx, amount_cents: 12.5 }], settings: {} }), '金额'],
  ['分类不存在', JSON.stringify({ schema_version: 1, categories: [category], transactions: [{ ...tx, category_id: 'nope' }], settings: {} }), '分类'],
])('拒绝 %s', (_name, text, hint) => {
  const result = parseBackup(text, 1);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toContain(hint);
});
```

`__tests__/db/restore.test.ts`：

```ts
import { migrate } from '../../src/db/schema';
import { insertTransaction, listTransactions } from '../../src/db/transactions';
import { restoreBackup, clearTransactions, factoryReset } from '../../src/db/restore';
import { getMonthlyBudgetCents, setMonthlyBudgetCents } from '../../src/db/settings';
import { makeTestDb } from '../helpers/sqlite';

test('恢复后旧数据被整体替换', async () => {
  const db = makeTestDb(); await migrate(db);
  await insertTransaction(db, { id: 'old', type: 'expense', amount_cents: 100, category_id: 'exp-food', note: '旧', occurred_at: '2026-01-01', now: '2026-01-01T00:00:00Z' });
  await restoreBackup(db, {
    schema_version: 1, exported_at: '2026-12-03T00:00:00Z',
    categories: [{ id: 'custom-a', name: '新分类', icon: '🆕', color: '#123456', type: 'expense', sort_order: 1, is_builtin: 0 }],
    transactions: [{ id: 'new', type: 'expense', amount_cents: 200, category_id: 'custom-a', note: '新', occurred_at: '2026-02-02', created_at: 'x', updated_at: 'x' }],
    settings: { monthly_budget_cents: '100000' },
  });
  expect((await listTransactions(db, {})).map((t) => t.id)).toEqual(['new']);
  const cats = await db.getAllAsync<{ id: string }>('SELECT id FROM categories');
  expect(cats.map((c) => c.id)).toEqual(['custom-a']);
  db.close();
});

test('写入中途失败时原数据保持不变', async () => {
  const db = makeTestDb(); await migrate(db);
  await insertTransaction(db, { id: 'old', type: 'expense', amount_cents: 100, category_id: 'exp-food', note: '旧', occurred_at: '2026-01-01', now: '2026-01-01T00:00:00Z' });
  await expect(restoreBackup(db, {
    schema_version: 1, exported_at: 'x',
    categories: [{ id: 'c1', name: 'c', icon: 'i', color: '#000', type: 'expense', sort_order: 1, is_builtin: 0 }],
    transactions: [
      { id: 'new', type: 'expense', amount_cents: 200, category_id: 'missing', note: '', occurred_at: '2026-02-02', created_at: 'x', updated_at: 'x' },
    ],
    settings: {},
  })).rejects.toThrow();
  expect((await listTransactions(db, {})).map((t) => t.id)).toEqual(['old']);
  db.close();
});

test('清空流水保留分类；恢复出厂重新种子分类并清空设置', async () => {
  const db = makeTestDb(); await migrate(db);
  await insertTransaction(db, { id: 'old', type: 'expense', amount_cents: 100, category_id: 'exp-food', note: '旧', occurred_at: '2026-01-01', now: '2026-01-01T00:00:00Z' });
  await clearTransactions(db);
  expect(await listTransactions(db, {})).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM categories')).toHaveLength(17);

  await setMonthlyBudgetCents(db, 400000);
  await factoryReset(db);
  expect(await listTransactions(db, {})).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM categories')).toHaveLength(17);
  expect(await getMonthlyBudgetCents(db)).toBeNull();
  db.close();
});
```

- [ ] **Step 2: 跑测试确认失败**

```bash
npm test -- --runInBand __tests__/lib/csv.test.ts __tests__/lib/backup.test.ts __tests__/db/restore.test.ts
```

Expected: FAIL。

- [ ] **Step 3: 实现**

- `csvEscape`：值含 `,`、`"`、`\n`、`\r` 时用双引号包裹，内部 `"` 双写。
- `buildCsv`：首行 `\uFEFF日期,类型,分类,金额,备注`，类型映射 `支出/收入`，金额用 `formatCentsPlain`。
- `buildBackup`：返回 `{ schema_version: SCHEMA_VERSION, exported_at, categories, transactions, settings }`。
- `parseBackup`：逐层校验并返回中文错误；校验项：JSON 可解析、`schema_version` 为正整数且 `<= currentSchemaVersion`、三个字段类型正确、每条流水字段类型与格式（`amount_cents` 正整数、`occurred_at` 匹配 `^\d{4}-\d{2}-\d{2}$`、`type` 为 expense/income、`category_id` 在 categories 集合中）、分类 id 不重复、settings 值均为字符串。错误信息必须包含具体提示词（`无法解析`、`版本`、`transactions`、`金额`、`分类`）。
- `restoreBackup`：`withTransactionAsync` 内依次 `DELETE FROM transactions`、`DELETE FROM categories`、`DELETE FROM settings`，再按外键安全顺序插入 categories → transactions → settings；任何异常由事务回滚。
- `clearTransactions`：`withTransactionAsync` 内 `DELETE FROM transactions`，分类与设置不动。
- `factoryReset`：`withTransactionAsync` 内清空三张表，再重新插入 17 个种子分类（复用 `EXPENSE_CATEGORIES`/`INCOME_CATEGORIES`）。

- [ ] **Step 4: 跑测试确认通过**

```bash
npm test -- --runInBand
```

Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib/csv.ts src/lib/backup.ts src/db/restore.ts __tests__/lib __tests__/db/restore.test.ts
git commit -m "feat: add csv export, backup validation and transactional restore"
```

---

### Task 7: 数据上下文与通用 UI 组件

**Files:**
- Create: `src/state/DataContext.tsx`
- Create: `src/components/MonthSwitcher.tsx`
- Create: `src/components/BudgetBar.tsx`
- Create: `src/components/CategoryBars.tsx`
- Create: `src/components/TransactionRow.tsx`
- Create: `src/components/EmptyState.tsx`
- Modify: `app/_layout.tsx`（包 DataProvider）

**Interfaces:**
- Consumes: `openDatabase`、`budgetState`、`topCategories`、`formatCents`、`formatMonthLabel`、`shiftMonth`、`Theme`
- Produces:
  ```tsx
  export function DataProvider({ children }: { children: React.ReactNode }): JSX.Element;
  export function useData(): { db: DB; version: number; refresh: () => void };
  export function MonthSwitcher(props: { month: string; onChange: (month: string) => void }): JSX.Element;
  export function BudgetBar(props: { usedCents: number; budgetCents: number | null }): JSX.Element | null;
  export function CategoryBars(props: { totals: CategoryTotal[] }): JSX.Element;
  export function TransactionRow(props: { tx: TransactionWithCategory; onPress: () => void }): JSX.Element;
  export function EmptyState(props: { title: string; hint?: string }): JSX.Element;
  ```

- [ ] **Step 1: 实现 DataProvider**

打开数据库一次；成功前渲染全屏 `ActivityIndicator`；失败渲染错误文案与「重试」按钮；`refresh()` 让 `version` 加 1。

- [ ] **Step 2: 实现组件（严格按 A·薄荷白 稿）**

- `MonthSwitcher`：`‹  2026年12月  ›`，两侧箭头分别 `shiftMonth(month, ±1)`。
- `BudgetBar`：`budgetCents === null` 返回 `null`；否则显示「本月预算 ¥4,000.00 / 剩余 ¥x」与进度条；超支时进度条与文字用 `danger`，文案「已超支 ¥x」。
- `CategoryBars`：内部调用 `topCategories(totals, 5)`；每行 emoji 方块、名称、金额、按最大值等比宽度的条。
- `TransactionRow`：左侧分类 emoji 与备注（备注为空时显示分类名），右侧金额；支出显示 `-`，收入显示 `+` 且用 `income` 色。
- 说明：设计稿里的行首时间（12:30）不落地——数据模型只存日期不存时刻。列表按日期分组，行内不显示时间；若用户后续要求，再加 `occurred_time` 字段。
- `EmptyState`：居中图标 + 标题 + 提示。

- [ ] **Step 3: 接入根布局并验证**

`app/_layout.tsx` 用 `<DataProvider>` 包住 `<Stack>`。

```bash
npm run typecheck
npx expo start
```

Expected: 类型无错；Expo Go 打开 App 进入 Tab，控制台无数据库错误（用户协助）。

- [ ] **Step 4: 提交**

```bash
git add src/state src/components app/_layout.tsx
git commit -m "feat: add data context and shared UI components"
```

---

### Task 8: 首页

**Files:**
- Create: `app/(tabs)/index.tsx`
- Modify: `app/(tabs)/_layout.tsx`（悬浮按钮保持）

**Interfaces:**
- Consumes: `useData`、`listTransactions`、`getMonthTotals`、`getCategoryTotals`、`getMonthlyBudgetCents`、`groupByDay`、`BudgetBar`、`CategoryBars`、`MonthSwitcher`、`TransactionRow`、`EmptyState`、`formatCents`、`router.push`

- [ ] **Step 1: 实现首页**

- 顶部 `MonthSwitcher`；本月支出大字（27px，tabular-nums），下方收入与结余。
- 预算条（无预算时不渲染）。
- 分类占比榜（无支出时不渲染）。
- 流水按天分组，`SectionList`：组头显示「今天 · 支出 ¥32.00」，组内 `TransactionRow`。
- 空状态：当月无流水显示「这个月还没有记账」＋「点下面的 + 记第一笔」。
- 数据加载：`useEffect(() => { load(); }, [month, version])`，另外 `useFocusEffect` 重新加载，保证从编辑页返回后刷新。
- 点击流水 → `router.push('/add?id=' + tx.id)`。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npm test -- --runInBand
npx expo start
```

Expected: 手机上首页可切换月份、显示空状态；用 Expo Go 验证（用户协助）。

- [ ] **Step 3: 提交**

```bash
git add "app/(tabs)/index.tsx"
git commit -m "feat: build home screen with month overview and grouped list"
```

---

### Task 9: 记一笔（新增 / 编辑 / 删除）

**Files:**
- Create: `app/add.tsx`
- Create: `src/components/Keypad.tsx`
- Create: `src/components/CategoryGrid.tsx`
- Create: `src/lib/id.ts`

**Interfaces:**
- Consumes: `useData`、`listCategories`、`getTransaction`、`insertTransaction`、`updateTransaction`、`deleteTransaction`、`parseAmountToCents`、`formatCentsInput`、`todayString`
- Produces:
  ```ts
  export function newId(): string; // expo-crypto randomUUID
  export function Keypad(props: { onDigit: (d: string) => void; onDot: () => void; onBackspace: () => void; onClear: () => void; onToday: () => void; onDone: () => void; doneEnabled: boolean }): JSX.Element;
  export function CategoryGrid(props: { categories: Category[]; selectedId: string | null; onSelect: (id: string) => void }): JSX.Element;
  ```

- [ ] **Step 1: 实现 Keypad 与 CategoryGrid**

按稿：4 列；`1-9`、`.`、`0`、`⌫`、`今天`、`清空`、`完成`（跨两列、主色底，`doneEnabled=false` 时置灰禁用）。分类网格 4 列，选中态为主色浅底 + 主色文字。

- [ ] **Step 2: 实现 add 页**

- 读 `useLocalSearchParams<{ id?: string }>()`；有 id 时加载并回填（金额用 `formatCentsInput`）。
- 状态：`type`（默认 expense）、`amountText`、`categoryId`、`note`、`occurredAt`（默认 `todayString()`）。
- 数字输入：只允许最多 7 位整数 + 1 个小数点 + 2 位小数；切换支出/收入时清空 `categoryId`。
- 日期行点击打开 `DateTimePicker`（mode date），确认后写回 `occurredAt`；已选日期显示 `M月D日`。
- 「完成」：`parseAmountToCents(amountText)` 与 `categoryId` 任一无效则禁用；成功后 `refresh()` 并 `router.back()`。
- 编辑态在底部显示「删除这笔」，`Alert.alert` 二次确认后删除、`refresh()`、返回。
- 备注输入用系统键盘，外层 `KeyboardAvoidingView` 防止遮挡。

- [ ] **Step 3: 验证**

```bash
npm run typecheck
npm test -- --runInBand
npx expo start
```

Expected: 手机上能在 3 秒内完成一笔；新增后首页立即出现；编辑与删除生效（用户协助）。

- [ ] **Step 4: 提交**

```bash
git add app/add.tsx src/components/Keypad.tsx src/components/CategoryGrid.tsx src/lib/id.ts
git commit -m "feat: add transaction entry screen with keypad and category grid"
```

---

### Task 10: 统计页与图表

**Files:**
- Create: `app/(tabs)/stats.tsx`
- Create: `src/components/DonutChart.tsx`
- Create: `src/components/TrendChart.tsx`

**Interfaces:**
- Consumes: `getMonthTotals`、`getCategoryTotals`、`getMonthlyTrend`、`percent`、`formatCents`、`monthRange`、`router.push`
- Produces:
  ```tsx
  export function DonutChart(props: { totals: CategoryTotal[]; size: number; selectedId: string | null; onSelect: (id: string | null) => void }): JSX.Element;
  export function TrendChart(props: { points: TrendPoint[] }): JSX.Element;
  ```

- [ ] **Step 1: 实现 DonutChart**

用 `react-native-svg` 的 `Circle` 叠加 `strokeDasharray`/`strokeDashoffset` 绘制扇区，点击扇区切换选中；选中扇区加粗，中心显示总额或选中分类名称与金额；总额为 0 时渲染空状态，不画空环。

- [ ] **Step 2: 实现 TrendChart**

近 6 个月分组柱状图：每月两根柱（支出主色、收入蓝色 `#3B82F6`），底部月份标签；无数据月份为 0 高度，仍显示标签。

- [ ] **Step 3: 实现统计页**

- `MonthSwitcher` + 支出/收入分段控件。
- 环形图 + 图例（名称、百分比）。
- 分类排行榜：点击 → `router.push('/search?categoryId=' + id + '&from=' + from + '&to=' + to)`。
- 近 6 个月趋势。
- 当月无数据时显示 `EmptyState`，不渲染空图表。

- [ ] **Step 4: 验证**

```bash
npm run typecheck
npx expo start
```

Expected: 手机上有数据时图表比例正确、点击扇区高亮、排行榜跳转搜索（用户协助）。

- [ ] **Step 5: 提交**

```bash
git add "app/(tabs)/stats.tsx" src/components/DonutChart.tsx src/components/TrendChart.tsx
git commit -m "feat: add stats screen with donut and trend charts"
```

---

### Task 11: 搜索与筛选

**Files:**
- Create: `app/(tabs)/search.tsx`

**Interfaces:**
- Consumes: `useData`、`listTransactions`、`listCategories`、`parseAmountToCents`、`formatCents`、`getCategoryTotals`（不直接用）、`TransactionRow`、`EmptyState`、`useLocalSearchParams`

- [ ] **Step 1: 实现搜索页**

- 顶部关键词输入（备注/分类名，300ms 防抖）。
- 日期区间两个按钮（`DateTimePicker`），可清除。
- 分类多选 chips（支出/收入全部 17 个，可横向滚动）。
- 金额区间两个数字输入，失焦时用 `parseAmountToCents` 转换，非法输入清空且不报错。
- 结果按日期倒序，顶部显示「共 N 笔 · 支出 ¥x · 收入 ¥y」。
- 读取路由参数 `categoryId`、`from`、`to` 作为初始筛选（来自统计页跳转）。
- 无结果时显示 `EmptyState`。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npm test -- --runInBand
npx expo start
```

Expected: 手机上组合筛选结果正确、合计与列表一致（用户协助）。

- [ ] **Step 3: 提交**

```bash
git add "app/(tabs)/search.tsx"
git commit -m "feat: add search screen with date, category and amount filters"
```

---

### Task 12: 设置页、提醒与导入导出

**Files:**
- Create: `app/(tabs)/settings.tsx`
- Create: `src/notifications/reminders.ts`
- Create: `src/export/files.ts`
- Create: `src/lib/exportData.ts`（组装导出行）
- Test: `__tests__/lib/exportData.test.ts`

**Interfaces:**
- Consumes: `useData`、`getAllSettings`、`setSetting`、`getMonthlyBudgetCents`、`setMonthlyBudgetCents`、`listTransactions`、`listCategories`、`buildCsv`、`buildBackup`、`parseBackup`、`restoreBackup`
- Produces:
  ```ts
  // src/lib/exportData.ts
  export function toCsvRows(txs: TransactionWithCategory[]): CsvRow[];

  // src/notifications/reminders.ts
  export async function getReminderPermission(): Promise<'granted' | 'denied' | 'undetermined'>;
  export async function setDailyReminder(hour: number, minute: number): Promise<boolean>;
  export async function cancelDailyReminder(): Promise<void>;

  // src/export/files.ts
  export async function shareCsv(db: DB): Promise<void>;
  export async function shareBackup(db: DB): Promise<void>;
  export async function pickBackupFile(): Promise<{ fileName: string; text: string } | null>;
  ```

- [ ] **Step 1: 写 exportData 失败测试**

```ts
import { toCsvRows } from '../../src/lib/exportData';

test('把流水转成 CSV 行', () => {
  const rows = toCsvRows([{ id: '1', type: 'expense', amount_cents: 2850, category_id: 'exp-food', note: '午饭', occurred_at: '2026-12-03', created_at: 'x', updated_at: 'x', category_name: '餐饮', category_icon: '🍜', category_color: '#10B981' }]);
  expect(rows[0]).toEqual({ date: '2026-12-03', type: 'expense', category: '餐饮', amount_cents: 2850, note: '午饭' });
});
```

- [ ] **Step 2: 跑测试确认失败，然后实现**

```bash
npm test -- --runInBand __tests__/lib/exportData.test.ts
```

- [ ] **Step 3: 实现提醒**

- `setDailyReminder`：`Notifications.setNotificationChannelAsync('reminder', {...})` → `requestPermissionsAsync()` → 未授权返回 false → `scheduleNotificationAsync({ content: { title: '该记账啦', body: '今天花了多少？花 3 秒记一笔。' }, trigger: { type: SchedulableTriggerInputTypes.DAILY, hour, minute } })` 返回 true。
- `cancelDailyReminder`：`cancelAllScheduledNotificationsAsync()`。
- 设置页开关开启时先取消旧通知再按设定时间调度；关闭时取消并写 `reminder_enabled=0`；时间变更时若开启则重新调度。权限被拒时 `Alert` 提示去系统设置，开关回到关闭。

- [ ] **Step 4: 实现文件导出与导入**

- `shareCsv`：取全部流水 JOIN 分类 → `toCsvRows` → `buildCsv` → 写入 `new File(Paths.cache, '记账-全部.csv')` → `Sharing.shareAsync(uri, { mimeType: 'text/csv' })`。**使用 expo-file-system 新 API（File/Paths），不要用已弃用的 `writeAsStringAsync`。**
- `shareBackup`：取分类、流水、设置 → `buildBackup` → 写 `记账备份-YYYY-MM-DD.json` → 分享，`mimeType: 'application/json'`。
- `pickBackupFile`：`DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true })`；取消返回 null；用 `new File(asset.uri).text()` 读取。

- [ ] **Step 5: 实现设置页**

- 每月预算行：点击弹 `Modal`，数字输入，保存时用 `parseAmountToCents`，非法禁用保存；支持「清除预算」。
- 提醒行：`Switch` + 时间行（DateTimePicker mode time）。
- 导出 CSV / 导出 JSON：调用对应函数，异常 `Alert.alert('导出失败', message)`。
- 从 JSON 恢复：`pickBackupFile` → `parseBackup(text, SCHEMA_VERSION)`；失败提示错误；成功后 `Alert.alert('确认恢复', '将用备份覆盖当前全部数据：N 笔流水（from ~ to）。此操作不可撤销。', [取消, 覆盖恢复])`；确认后 `restoreBackup` → `refresh()` → 成功提示。
- 清空数据：两行「清空全部流水」（调用 `clearTransactions`）「恢复出厂设置（含分类与设置）」（调用 `factoryReset`），均二次确认，成功后 `refresh()`。
- 关于：显示 `Constants.expoConfig?.version`。

- [ ] **Step 6: 验证**

```bash
npm run typecheck
npm test -- --runInBand
npx expo start
```

Expected: 手机上导出 CSV 能被 Excel 正常打开；导出 JSON 后可恢复；提醒在设定时间触发（若 Expo Go 限制通知，记录并留待 APK 验证）。

- [ ] **Step 7: 提交**

```bash
git add "app/(tabs)/settings.tsx" src/notifications src/export src/lib/exportData.ts __tests__/lib/exportData.test.ts
git commit -m "feat: add settings, reminders, export and restore"
```

---

### Task 13: EAS 配置与 APK 构建

**Files:**
- Create: `eas.json`
- Modify: `app.json`（`extra.eas.projectId`、通知插件）
- Create: `docs/build-apk.md`

**Interfaces:**
- Consumes: 完整可运行的 App

- [ ] **Step 1: 配置 EAS**

`eas.json`：

```json
{
  "cli": { "version": ">= 5.0.0" },
  "build": {
    "preview": { "distribution": "internal", "android": { "buildType": "apk" } },
    "production": {}
  }
}
```

`app.json` 的 `expo.plugins` 加入 `"expo-notifications"`。

- [ ] **Step 2: 登录并初始化（需要用户操作）**

```bash
npx eas-cli@latest login
npx eas-cli@latest init
```

说明：`login` 与浏览器授权需要用户本人完成；在终端可用 `! npx eas-cli@latest login` 直接执行。

- [ ] **Step 3: 云构建 APK**

```bash
npx eas-cli@latest build -p android --profile preview
```

Expected: 构建完成后输出 APK 下载链接；首次构建可能排队 10–30 分钟。

- [ ] **Step 4: 安装并验证**

下载 APK 到手机安装，验证：新建流水、编辑、删除、月份切换、统计图、预算、提醒、导出、恢复。恢复验证前先导出一次，避免测试数据丢失。

- [ ] **Step 5: 写构建说明并提交**

`docs/build-apk.md` 记录：依赖安装、`eas login/init/build` 命令、APK 下载与安装方式、通知与真机限制。

```bash
git add eas.json app.json docs/build-apk.md
git commit -m "chore: configure EAS android apk build"
```

---

## Self-Review

- **Spec coverage:** 目标逐项对应：极速记账（Task 9）、首页概览（Task 8）、统计（Task 10）、预算（Task 5/8/12）、提醒（Task 12）、筛选（Task 11）、导出与恢复（Task 6/12）、APK（Task 13）。非目标未实现。
- **Review Focus 对应测试:** 1 → Task 2 money；2 → Task 2 dates；3 → Task 6 backup/restore；4 → Task 6 csv；5 → Task 5 stats + Task 8/10 空状态。
- **类型一致性:** `DB`、`Category`、`Transaction`、`TransactionWithCategory`、`CategoryTotal`、`TrendPoint`、`BudgetState` 在 Task 3/4/5/7 中名称与字段一致。
- **未决项:** 无。Expo SDK 以 create-expo-app 实际生成版本为准。
