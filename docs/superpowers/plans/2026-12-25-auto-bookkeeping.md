# 实时自动记账实现计划（无障碍 + 通知/短信）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有记账本 App 中加入 Android 实时自动记账：无障碍读取微信/支付宝支付成功页（高置信直接入账），通知监听和可选银行短信生成待确认记录，两条渠道去重合并，全部数据只在本机。

**Architecture:** 新增本地 Expo 原生模块 `modules/auto-bookkeeping/`：Kotlin 服务负责采集、解析、合并和写入原生 SQLite 队列；JS 侧把队列幂等同步进 `jizhang.db` 的 `auto_captures` 镜像表，按策略写入 `transactions` 或 `pending` 列表。Kotlin 纯规则独立成可本机运行的 JVM 测试子工程；现有 JS 测试保持 node:sqlite 方式。

**Tech Stack:** Expo SDK 58 / React Native 0.88 / TypeScript / expo-router / expo-sqlite / Jest；Android Kotlin（AccessibilityService、NotificationListenerService、BroadcastReceiver、SQLiteOpenHelper、SharedPreferences）；JVM Gradle 8.7 + Kotlin 1.9.24 + JUnit 4.13.2 用于纯规则测试；EAS cloud build 产出 APK。

**Spec:** `docs/superpowers/specs/2026-12-25-auto-bookkeeping-design.md`

## Global Constraints

- 金额一律以“分”为单位存整数；解析金额禁止用浮点乘法。
- 交易日 `occurred_at` 使用本地 `YYYY-MM-DD`（`toLocalDateString`），禁止 `toISOString` 取日期。
- 自动记账仅 Android；不新增 Expo Go 可用的假实现，模块缺失 / 非 Android 必须安全降级。
- 首版只记录支出；不写 Root/Xposed、OCR、截图、AI 分类、iOS/Web 自动记账。
- 原生不写 `jizhang.db`；JS 只在 `auto_captures` 镜像与 `transactions` 上操作；原生队列 `auto_capture.db` 保留 30 天 / 最多 500 条。
- 渠道偏好默认 `accessibility=true`、`notification=true`、`sms=false`；Switch 显示“有效状态 = 偏好 && 权限”；摘要：至少一个渠道有效 → `已开启`，否则 `未开启`，有待确认追加 `· 待确认 N 笔`。
- 无障碍/通知/短信/支付页规则必须先写失败测试再实现；`isSamePayment` 的 Kotlin 与 JS 规则必须逐条对齐。
- 规则代码放 `modules/auto-bookkeeping/rules/src/main/kotlin/...`，**不得 import `android.*`**；必须同时能在 Kotlin 1.9.24（JVM 测试）与 Expo Android 模块的 Kotlin（2.0.21）编译。
- 不修改 `android/`、`ios/` 目录；不手写生成目录。原生构建走 EAS preview。
- 不引入新的第三方运行时依赖；Gradle 测试工具链只用于开发验证，不打包进 APK。
- 所有 commit message 末尾附 `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`。
- 备份 JSON、导出 CSV 不包含 `auto_captures`、原生队列、原生渠道偏好；恢复/清空/恢复出厂时清理它们。
- 文案与视觉沿用奶油纸本（`Card`、`ScreenHeader`、`theme`、`SERIF_FONT`），深浅色都要适配。

## Review Focus

- **同额两笔真实支付**：同渠道、同金额、120 秒内，但外部订单号不同或具体商户不同 → 原生与 JS 兜底都不能合并或标 duplicate 丢掉一笔；两种渠道都要保留。
- **通用通知标题**：微信/支付宝通知标题为“微信支付 / 支付宝 / 服务通知”等通用词时 `merchant` 留空（不得与页面商户“美团”冲突），仍能与无障碍记录合并成 high。
- **恢复备份后的分类缺失**：恢复出的分类里没有建议分类（甚至没有支出分类）时，自动入账不能因外键失败丢失记录；应回退到已有支出分类，或转为待确认。
- **App 被杀 / 权限被收回 / 原生模块不存在**：同步幂等、不重复入账、不崩溃；设置页状态反映“有效状态”；Expo Go / 非 Android 下相关入口显示不支持。
- **清空与删除**：清空流水、恢复备份、恢复出厂必须同时清镜像与原生队列，旧队列不能复活；删除自动入账的 transaction 要把关联 capture 置 dismissed，不能再次导入。

---

### Task 1: 数据库 v2：`auto_captures` 表与类型

**Files:**
- Modify: `src/db/schema.ts`
- Modify: `src/db/types.ts`
- Modify: `__tests__/db/schema.test.ts`

**Interfaces:**
- Consumes: 现有 `DB` 接口、`migrate(db)`。
- Produces: `SCHEMA_VERSION = 2`；表 `auto_captures`；类型 `CaptureSource/CaptureProvider/CaptureConfidence/CapturePolicy/CaptureStatus/AutoCapture`（后续任务使用）。

- [ ] **Step 1: 写失败测试**

在 `__tests__/db/schema.test.ts` 增加：
```ts
test('v1 数据库升级到 v2 创建 auto_captures 且保留旧数据', async () => {
  const db = makeTestDb();
  // 用 v1 的 DDL 建 categories / transactions / settings，写入 category=exp-food、一条流水、settings 一项，PRAGMA user_version = 1
  // (DDL 与当前 schema.ts 中旧表一致；可在测试里内联一段 SQL)
  await db.execAsync(...); // v1 DDL + 种子分类 + INSERT transactions('old') + INSERT settings('k','v') + PRAGMA user_version = 1

  await migrate(db);

  const names = (await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'")).map((t) => t.name);
  expect(names).toEqual(expect.arrayContaining(['categories', 'transactions', 'settings', 'auto_captures']));
  expect((await db.getAllAsync<{ id: string }>('SELECT id FROM transactions')).map((r) => r.id)).toEqual(['old']);
  expect(await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key='k'")).toEqual({ value: 'v' });
  const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  expect(v?.user_version).toBe(2);
  db.close();
});
```
另外把现有“迁移建表”测试的 `tables` 断言补充 `auto_captures`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx jest __tests__/db/schema.test.ts --runInBand`
Expected: FAIL（`auto_captures` 未创建 / `user_version` 不是 2）。

- [ ] **Step 3: 修改 `src/db/types.ts`**

增加：
```ts
export type CaptureSource = 'accessibility' | 'notification' | 'sms';
export type CaptureProvider = 'wechat' | 'alipay' | 'unionpay' | 'bank' | 'other';
export type CaptureConfidence = 'high' | 'low';
export type CapturePolicy = 'auto' | 'confirm';
export type CaptureStatus = 'pending' | 'imported' | 'confirmed' | 'dismissed' | 'duplicate';

export interface AutoCapture {
  id: string;
  source: CaptureSource;
  channels: string;
  provider: CaptureProvider;
  confidence: CaptureConfidence;
  policy: CapturePolicy;
  status: CaptureStatus;
  amount_cents: number;
  merchant: string;
  occurred_at_ms: number;
  external_id: string;
  raw_text: string;
  transaction_ref: string | null;
  created_at_ms: number;
  updated_at_ms: number;
}
```

- [ ] **Step 4: 修改 `src/db/schema.ts`**

- `SCHEMA_VERSION = 2`。
- 新增 `CREATE_AUTO_CAPTURES` SQL（字段与设计 6.7 完全一致，含 `CHECK` 约束与 `idx_auto_captures_status`、`idx_auto_captures_time`）。
- `migrate` 中保持 `if (version >= SCHEMA_VERSION) return;`，在同一个 `withTransactionAsync` 内：
  - `if (version < 1) { CREATE_TABLES; seedCategories; }`
  - `if (version < 2) { CREATE_AUTO_CAPTURES 的建表与索引; }`
  - 最后执行 `PRAGMA user_version = ${SCHEMA_VERSION}`。

- [ ] **Step 5: 运行测试确认通过**

Run: `npx jest __tests__/db --runInBand`
Expected: PASS（包括旧迁移/恢复/设置测试）。

- [ ] **Step 6: Commit**

`git add src/db/schema.ts src/db/types.ts __tests__/db/schema.test.ts`
`git commit -m "feat: add auto capture schema v2"`（附 attribution）。

---

### Task 2: 纯 JS 规则：标签、分类建议、`isSamePayment`

**Files:**
- Create: `src/lib/autoCapture.ts`
- Create: `__tests__/lib/autoCapture.test.ts`

**Interfaces:**
- Consumes: `src/db/types.ts` 的 `CaptureProvider`、`CaptureSource`。
- Produces:
  - `PROVIDER_LABELS: Record<CaptureProvider, string>`
  - `SOURCE_LABELS: Record<CaptureSource, string>`
  - `normalizeMerchant(value: string): string`
  - `isGenericMerchant(value: string): boolean`
  - `displayMerchant(merchant: string, provider: CaptureProvider): string`
  - `captureNote(merchant: string, provider: CaptureProvider): string`
  - `sourceLabel(source: CaptureSource): string`
  - `formatCaptureTime(ms: number): string`
  - `PaymentIdentity` + `isSamePayment(a, b): boolean`
  - `suggestCategoryId(merchant: string, rawText?: string): string`

- [ ] **Step 1: 写失败测试**

创建 `__tests__/lib/autoCapture.test.ts`，覆盖以下断言：
```ts
import {
  PROVIDER_LABELS, displayMerchant, captureNote, isGenericMerchant, normalizeMerchant,
  isSamePayment, suggestCategoryId, sourceLabel, formatCaptureTime,
} from '../../src/lib/autoCapture';

test('渠道与商户展示', () => {
  expect(PROVIDER_LABELS.wechat).toBe('微信支付');
  expect(PROVIDER_LABELS.alipay).toBe('支付宝');
  expect(PROVIDER_LABELS.bank).toBe('短信消费');
  expect(displayMerchant('', 'wechat')).toBe('微信支付');
  expect(displayMerchant('美团', 'wechat')).toBe('美团');
  expect(captureNote(' 美团 ', 'wechat')).toBe('美团');
  expect(captureNote('', 'alipay')).toBe('支付宝');
  expect(captureNote('微信支付', 'wechat')).toBe('微信支付');
  expect(sourceLabel('accessibility')).toBe('无障碍');
  expect(sourceLabel('notification')).toBe('通知');
  expect(sourceLabel('sms')).toBe('短信');
  expect(formatCaptureTime(new Date(2026, 11, 25, 14, 20).getTime())).toBe('12月25日 14:20');
});

test('通用商户与归一化', () => {
  expect(isGenericMerchant('')).toBe(true);
  expect(isGenericMerchant('微信支付')).toBe(true);
  expect(isGenericMerchant('支付宝')).toBe(true);
  expect(isGenericMerchant('服务通知')).toBe(true);
  expect(isGenericMerchant('美团')).toBe(false);
  expect(normalizeMerchant(' 美团 · 外卖 ')).toBe('美团外卖');
});

test('isSamePayment 规则', () => {
  const base = { provider: 'wechat' as const, amountCents: 2850, occurredAtMs: 1_000_000, externalId: '', merchant: '美团' };
  expect(isSamePayment(base, { ...base, occurredAtMs: base.occurredAtMs + 30_000, merchant: '' })).toBe(true);
  expect(isSamePayment(base, { ...base, occurredAtMs: base.occurredAtMs + 121_000 })).toBe(false);
  expect(isSamePayment(base, { ...base, amountCents: 2851 })).toBe(false);
  expect(isSamePayment(base, { ...base, provider: 'alipay' })).toBe(false);
  expect(isSamePayment(base, { ...base, merchant: '饿了么' })).toBe(false);
  expect(isSamePayment(base, { ...base, merchant: '微信支付' })).toBe(true);
  expect(isSamePayment({ ...base, externalId: 'A' }, { ...base, externalId: 'B' })).toBe(false);
  expect(isSamePayment({ ...base, externalId: 'A' }, { ...base, externalId: 'A' })).toBe(true);
  expect(isSamePayment({ ...base, externalId: 'A' }, { ...base, externalId: '' })).toBe(true);
});

test('suggestCategoryId', () => {
  expect(suggestCategoryId('美团')).toBe('exp-food');
  expect(suggestCategoryId('滴滴出行')).toBe('exp-transport');
  expect(suggestCategoryId('淘宝')).toBe('exp-shopping');
  expect(suggestCategoryId('某个不认识的小店')).toBe('exp-other');
  expect(suggestCategoryId('', '在美团外卖下单')).toBe('exp-food');
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx jest __tests__/lib/autoCapture.test.ts --runInBand`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 `src/lib/autoCapture.ts`**

- `PROVIDER_LABELS = { wechat:'微信支付', alipay:'支付宝', unionpay:'云闪付', bank:'短信消费', other:'自动记账' }`
- `SOURCE_LABELS = { accessibility:'无障碍', notification:'通知', sms:'短信' }`
- 通用商户集合：`微信 / 微信支付 / 微信收款助手 / 支付宝 / 云闪付 / 服务通知 / 自动记账`。
- `normalizeMerchant`：`trim().toLowerCase()` 后移除空白与 `·•:：()（）`。
- `isSamePayment`：同 provider、同 amount；`|occurredAtMs 差| <= 120_000`；两边 externalId 非空且不同 → false；两边都是具体商户（非空且非通用）且归一化不同 → false；否则 true。
- `captureNote`：`trim()`，若空或通用则返回 `PROVIDER_LABELS[provider]`；截断 40 字符。
- `formatCaptureTime`：用本地 `Date` 取月、日、时、分补零为 `M月D日 HH:mm`（不用 UTC）。
- `suggestCategoryId`：按关键词表（美团/饿了么/外卖/餐饮/肯德基/麦当劳/星巴克/瑞幸/奶茶 → `exp-food`；滴滴/打车/地铁/公交/铁路/12306/加油/停车 → `exp-transport`；淘宝/天猫/京东/拼多多/超市/便利店 → `exp-shopping`；药店/医院/诊所 → `exp-medical`；房租/物业/水电/燃气 → `exp-housing`；电影/游戏/会员 → `exp-fun`；书店/课程/培训 → `exp-education`；话费/流量/宽带 → `exp-phone`；携程/机票/酒店/旅行 → `exp-travel`；红包/份子/礼金 → `exp-gift`；日用/洗护 → `exp-daily`），先查 merchant 再查 rawText；无命中返回 `exp-other`。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx jest __tests__/lib/autoCapture.test.ts --runInBand`
Expected: PASS。

- [ ] **Step 5: Commit**

`git add src/lib/autoCapture.ts __tests__/lib/autoCapture.test.ts`
`git commit -m "feat: add auto capture matching rules"`。

---

### Task 3: `auto_captures` DAO、删除联动、重置清理

**Files:**
- Create: `src/db/autoCaptures.ts`
- Modify: `src/db/transactions.ts`（`deleteTransaction`）
- Modify: `src/db/restore.ts`
- Create: `__tests__/db/autoCaptures.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `AutoCapture` 类型与表；`insertTransaction`、`getCategory`/`listCategories`、`toLocalDateString`、`newId`、`captureNote`。
- Produces:
  - `insertAutoCapture(db, input: AutoCapture): Promise<void>`
  - `AutoCaptureSourcePatch` + `updateAutoCaptureSource(db, id, patch): Promise<void>`
  - `setAutoCaptureStatus(db, id, status: CaptureStatus, transactionRef?: string | null): Promise<void>`
  - `getAutoCapture`, `listAutoCaptures(db, limit?)`, `listPendingCaptures`, `countPendingCaptures`
  - `confirmPendingCapture(db, id, categoryId, now): Promise<string>`
  - `dismissPendingCapture(db, id): Promise<void>`
  - `clearAutoCaptures(db): Promise<void>`

- [ ] **Step 1: 写失败测试**

`__tests__/db/autoCaptures.test.ts` 使用 `migrate(makeTestDb())`，覆盖：
```ts
test('确认待确认记录：写 transaction、改状态、二次确认不重复', async () => {
  // 插入 pending auto_capture: amount 2850, merchant 美团, occurred_at_ms 本地 2026-12-25 14:20
  await confirmPendingCapture(db, 'cap-1', 'exp-food', '2026-12-25T10:00:00Z');
  const tx = await db.getAllAsync<{ id: string; type: string; amount_cents: number; category_id: string; note: string; occurred_at: string }>('SELECT * FROM transactions');
  expect(tx).toHaveLength(1);
  expect(tx[0]).toMatchObject({ type: 'expense', amount_cents: 2850, category_id: 'exp-food', note: '美团', occurred_at: '2026-12-25' });
  expect(await getAutoCapture(db, 'cap-1')).toMatchObject({ status: 'confirmed', transaction_ref: tx[0].id });
  await expect(confirmPendingCapture(db, 'cap-1', 'exp-food', '2026-12-25T10:00:01Z')).rejects.toThrow('已处理');
  expect(await db.getAllAsync('SELECT id FROM transactions')).toHaveLength(1);
});

test('忽略后不能再确认', async () => { /* pending → dismissPendingCapture → status dismissed → confirm rejects/不改 */ });

test('删除自动入账的 transaction 会把关联 capture 置 dismissed 并清空 ref', async () => {
  // 插入 status=imported, transaction_ref='tx-1' 的 capture 与 transaction 'tx-1'
  await deleteTransaction(db, 'tx-1');
  expect(await getAutoCapture(db, 'cap-1')).toMatchObject({ status: 'dismissed', transaction_ref: null });
  // 普通 transaction 删除时不影响其他 capture
});

test('restoreBackup / clearTransactions / factoryReset 清空 auto_captures', async () => { /* 三种操作后镜像表为空，原有行为不变 */ });

test('pending 列表按时间倒序并可计数', async () => { /* count 与 list 顺序 */ });
```

- [ ] **Step 2: 运行确认失败**

Run: `npx jest __tests__/db/autoCaptures.test.ts --runInBand`
Expected: FAIL。

- [ ] **Step 3: 实现 `src/db/autoCaptures.ts`**

- 镜像读写函数按接口实现；`updateAutoCaptureSource` 只更新来源字段（`source/channels/provider/confidence/policy/amount_cents/merchant/occurred_at_ms/external_id/raw_text/updated_at_ms`），不碰 `status/transaction_ref`。
- `confirmPendingCapture`：在 `db.withTransactionAsync` 内读取记录；不存在抛 `'记录不存在'`；`status !== 'pending'` 抛 `'这笔记录已处理'`；用 `newId()`、`toLocalDateString(new Date(row.occurred_at_ms))`、`captureNote(row.merchant, row.provider)`、`insertTransaction`；更新 `status='confirmed', transaction_ref=? WHERE id=? AND status='pending'`；返回新 transaction id。
- `dismissPendingCapture`：pending → dismissed；非 pending 或不存在不改动（幂等）。
- `clearAutoCaptures`：`DELETE FROM auto_captures`。

- [ ] **Step 4: 修改 `src/db/transactions.ts` 的 `deleteTransaction`**

改为事务：先把 `auto_captures` 中 `transaction_ref = id` 的记录置 `status='dismissed', transaction_ref=NULL`，再删除 transaction。

- [ ] **Step 5: 修改 `src/db/restore.ts`**

- `restoreBackup` 事务内最先 `DELETE FROM auto_captures`；
- `clearTransactions` 事务内同时 `DELETE FROM auto_captures`；
- `factoryReset` 事务内同时 `DELETE FROM auto_captures`。
- 不改变其余表处理顺序。

- [ ] **Step 6: 运行测试确认通过**

Run: `npx jest __tests__/db/autoCaptures.test.ts __tests__/db/transactions.test.ts __tests__/db/restore.test.ts --runInBand`
Expected: PASS。

- [ ] **Step 7: Commit**

`git add src/db/autoCaptures.ts src/db/transactions.ts src/db/restore.ts __tests__/db/autoCaptures.test.ts`
`git commit -m "feat: add auto capture mirror dao"`。

---

### Task 4: 原生桥接、同步引擎与 DataProvider 接线

**Files:**
- Create: `src/autoBookkeeping/types.ts`
- Create: `src/autoBookkeeping/native.ts`
- Create: `src/autoBookkeeping/sync.ts`
- Modify: `src/state/DataContext.tsx`
- Create: `__tests__/autoBookkeeping/sync.test.ts`
- Create: `__tests__/autoBookkeeping/native.test.ts`

**Interfaces:**
- Consumes: Task 2 的 `isSamePayment/captureNote/suggestCategoryId`；Task 3 DAO；`listCategories`、`insertTransaction`、`toLocalDateString`、`newId`。
- Produces:
  - `AutoChannel`、`NativeCapture`、`AutoStatus`、`SettingsTarget`、`NativeAutoModule`、`AutoBookkeepingBridge`
  - `createNativeBridge(mod: NativeAutoModule | null): AutoBookkeepingBridge`
  - `autoBookkeepingNative: AutoBookkeepingBridge`
  - `SyncResult { insertedTransactions: number; changed: boolean }`
  - `syncCaptures(db, bridge?, now?): Promise<SyncResult>`
  - `clearDeviceAutoCaptures(db, bridge?, options?: { resetPreferences?: boolean }): Promise<void>`

- [ ] **Step 1: 写 `src/autoBookkeeping/types.ts`**

```ts
import type { CaptureConfidence, CapturePolicy, CaptureProvider, CaptureSource } from '@/db/types';

export type AutoChannel = CaptureSource; // 'accessibility' | 'notification' | 'sms'

export interface NativeCapture {
  id: string;
  source: CaptureSource;
  channels: string; // comma separated source wire values
  provider: CaptureProvider;
  confidence: CaptureConfidence;
  policy: CapturePolicy;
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

export type SettingsTarget = 'accessibility' | 'notification' | 'appDetails';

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
```

- [ ] **Step 2: 写 `src/autoBookkeeping/native.ts` 与失败测试**

`native.ts`：
```ts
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

export function createNativeBridge(mod: NativeAutoModule | null): AutoBookkeepingBridge { /* 实现见下 */ }

const mod = Platform.OS === 'android' ? requireOptionalNativeModule<NativeAutoModule>('AutoBookkeeping') : null;
export const autoBookkeepingNative = createNativeBridge(mod ?? null);
```
`createNativeBridge(null)` 的测试 `__tests__/autoBookkeeping/native.test.ts` 断言：`isAvailable() === false`；`getStatus()` 等于 `UNAVAILABLE_STATUS`；`getCaptures()` 为 `[]`；`requestSmsPermission()` 为 `false`；`onCapture(() => {})()` 返回可用取消函数且不抛错；`setChannel/clearCaptures/resetPreferences/openSystemSettings` 均 resolve 不抛错。用 mock `NativeAutoModule` 断言 `onCapture` 调用 `mod.addListener('onCapture', listener)`、`isAvailable()` 为 true、方法透传。

- [ ] **Step 3: 写 `sync.ts` 的失败测试**

`__tests__/autoBookkeeping/sync.test.ts` 提供 `makeBridge(captures: NativeCapture[])`（`getCaptures` 返回当前 captures；记录 clear/reset 调用）。测试（每次用 `migrate(makeTestDb())`）：

1. **high 自动入账**：wechat / high / 2850 / 美团 / occurredAtMs = `new Date(2026, 11, 25, 14, 20).getTime()` → `syncCaptures(db, bridge, '2026-12-25T10:00:00Z')` 返回 `{ insertedTransactions: 1, changed: true }`；transaction 为 expense、2850、category `exp-food`、note `美团`、occurred_at `2026-12-25`；mirror status `imported`、`transaction_ref` 存在。
2. **幂等**：同一 captures 再同步 → `insertedTransactions: 0`、`changed: false`，transaction 仍 1 条。
3. **low 待确认**：notification low → mirror `pending`，无 transaction，`countPendingCaptures` = 1。
4. **pending 升级 high**：先同步 low 同 id，再把该 capture 改为 high（channels `"notification,accessibility"`、merchant `美团`）同步 → 插入 1 条 transaction、capture `imported`、pending 0。
5. **duplicate 兜底**：两个不同 id 的 high capture，同 provider/金额/时间、无冲突订单号/商户 → 第二条 mirror 为 `duplicate`，只有 1 条 transaction。
6. **不误判重复**：同金额/时间，但 `externalId` 分别 `'A'`/`'B'` → 两条都入账；或具体商户分别为 `美团`/`饿了么` → 两条都入账。
7. **分类回退**：删除 `exp-food` 与 `exp-other` 后，美团 high capture 仍成功入账并回退到现有支出分类（如 `exp-transport`）；删除全部支出分类后，high capture 不崩溃且 mirror 为 `pending`、无 transaction。
8. **已确认/忽略不重复**：pending 经 `confirmPendingCapture` 后再次同步同 id（仍 high/low）→ 不再插入 transaction；`dismissed` 同样不复活。
9. **清空设备捕获**：插入 mirror 后调用 `clearDeviceAutoCaptures(db, bridge, { resetPreferences: true })` → mirror 清空、`bridge.clearCaptures` 与 `resetPreferences` 各被调用一次（不传 option 则不调用 resetPreferences）。
10. **原生不可用**：`syncCaptures(db, createNativeBridge(null))` 返回 `{ insertedTransactions: 0, changed: false }` 且不抛错。

- [ ] **Step 4: 运行确认失败**

Run: `npx jest __tests__/autoBookkeeping --runInBand`
Expected: FAIL。

- [ ] **Step 5: 实现 `native.ts` 与 `sync.ts`**

`native.ts` 的 bridge 方法全部在 `mod === null` 时安全降级（`getStatus` 返回 `UNAVAILABLE_STATUS` 副本；`onCapture` 返回 noop；其它 no-op / false / []）。

`sync.ts`：
- 串行化并发调用：模块级 promise 链，确保 `syncCaptures` 不会两个同时执行。
- 逐个捕获按 `createdAtMs` 升序处理（视作幂等事件）；每条在自己的 `withTransactionAsync` 中完成状态判定与写入（或调用已事务化的 DAO，避免嵌套事务）。
- 新记录：
  - 先查重：`listAutoCaptures(db, 500)` 过滤 `status in ('imported','confirmed')` 且 `id !== n.id`、`provider` 与 `amount_cents` 相同、`|occurred_at_ms - n.occurredAtMs| <= 120_000`，再对每条（`external_id/merchant` 等映射为 `PaymentIdentity`）与 `n` 调用 `isSamePayment`；命中 → 插入 mirror `status='duplicate'`，不写 transaction，返回 changed=true。
  - `policy === 'auto'`：读取 `listCategories(db, 'expense')`；`suggest = suggestCategoryId(n.merchant, n.rawText)`；`pickCategory`：若存在 `suggest` 用它；否则若存在 `exp-other` 用它；否则用第一个支出分类；若列表为空 → mirror `status='pending'`（保留 `policy='auto'`），不写 transaction。
  - 能入账时：`insertTransaction`（`type:'expense'`, `amount_cents`, `category_id`, `note: captureNote(n.merchant, n.provider)`, `occurred_at: toLocalDateString(new Date(n.occurredAtMs))`, `now`）+ 插入 mirror `status='imported', transaction_ref=txId`，同一事务内完成。
  - `policy === 'confirm'`：插入 mirror `status='pending'`。
- 已有记录：
  - 比较来源字段（`source/channels/provider/confidence/policy/amount_cents/merchant/occurred_at_ms/external_id/raw_text/updated_at_ms`），有变化则 `updateAutoCaptureSource`，changed=true；
  - 若 `status === 'pending'` 且新 `policy === 'auto'`：运行同样的查重与分类回退；能入账则事务内 `insertTransaction` + 把 mirror 置 `imported`/`transaction_ref`；查重命中则置 `duplicate`；无支出分类则保持 pending；changed=true；
  - 其他状态只更新来源字段，不重复入账。
- `changed` 只在实际插入/更新/状态迁移时返回 true；重复同步相同数据返回 false。
- `clearDeviceAutoCaptures`: `await clearAutoCaptures(db); await bridge.clearCaptures(); if (options.resetPreferences) await bridge.resetPreferences();`（bridge 缺失时默认 no-op；异常向上抛由调用方处理）。

- [ ] **Step 6: 运行测试确认通过**

Run: `npx jest __tests__/autoBookkeeping --runInBand`
Expected: PASS。

- [ ] **Step 7: 接入 `src/state/DataContext.tsx`**

数据库就绪后加一个 effect（依赖 `[db, refresh]`）：
- 立即 `syncCaptures(db)`，若 `changed` 调 `refresh()`；失败静默不影响开屏（`catch {}`）。
- 订阅 `autoBookkeepingNative.onCapture(() => run())`，卸载时取消。
- 加 `AppState.addEventListener('change', s => { if (s === 'active') run(); })`，卸载时 remove。

- [ ] **Step 8: 类型检查与回归**

Run: `npx tsc --noEmit`；`npx jest --runInBand`
Expected: 无类型错误，全部测试通过。

- [ ] **Step 9: Commit**

`git add src/autoBookkeeping src/state/DataContext.tsx __tests__/autoBookkeeping`
`git commit -m "feat: sync native auto captures into app db"`。

---

### Task 5: Kotlin 纯规则工程 + 金额解析 / 渠道映射 / 签名缓存

**Files:**
- Create: `tools/auto-bookkeeping-rules-test/settings.gradle.kts`
- Create: `tools/auto-bookkeeping-rules-test/build.gradle.kts`
- Create: wrapper + `gradlew` / `gradlew.bat` / `gradle/wrapper/*`（Gradle 8.7）
- Create: `modules/auto-bookkeeping/rules/src/main/kotlin/com/jizhangben/autobookkeeping/rules/CaptureModels.kt`
- Create: `.../PackageProviders.kt`
- Create: `.../AmountParser.kt`
- Create: `.../RecentSignatureCache.kt`
- Create: `modules/auto-bookkeeping/rules/src/test/kotlin/com/jizhangben/autobookkeeping/rules/AmountParserTest.kt`
- Create: `.../PackageProvidersTest.kt`
- Create: `.../RecentSignatureCacheTest.kt`

**Interfaces:**
- Produces: `CaptureSource/CaptureProvider/Confidence/Policy` 枚举（带 `wire: String` 小写值）、`CaptureDraft`、`StoredCapture`（含计算属性 `policy`）、`PackageProviders`、`AmountParser.extractAmountCents(...)`、`RecentSignatureCache.shouldProcess(...)`。

- [ ] **Step 1: 建 Gradle 测试子工程并生成 wrapper**

`tools/auto-bookkeeping-rules-test/settings.gradle.kts`：
```kotlin
rootProject.name = "auto-bookkeeping-rules-test"
```
`build.gradle.kts`：
```kotlin
plugins {
  kotlin("jvm") version "1.9.24"
}
repositories { mavenCentral() }
dependencies {
  testImplementation("junit:junit:4.13.2")
}
kotlin {
  jvmToolchain(21)
  sourceSets {
    main { kotlin.srcDir("../../modules/auto-bookkeeping/rules/src/main/kotlin") }
    test { kotlin.srcDir("../../modules/auto-bookkeeping/rules/src/test/kotlin") }
  }
}
tasks.test { useJUnit() }
```
用本机缓存 Gradle 8.7 生成 wrapper（路径模式 `~/.gradle/wrapper/dists/gradle-8.7-bin/*/gradle-8.7/bin/gradle`，Windows 下 `gradle.bat`），执行：
`gradle wrapper --gradle-version 8.7 --distribution-type bin`
然后后续都用 `./gradlew test`（不依赖 Android SDK）。

- [ ] **Step 2: 写失败测试**

`AmountParserTest.kt`（JUnit4 `org.junit.Assert.*`，不用 kotlin-test）：
```kotlin
@Test fun `extracts yuan amount and ignores promotion amount`() {
    assertEquals(2850L, AmountParser.extractAmountCents(listOf("支付成功", "¥28.50")))
    assertEquals(123450L, AmountParser.extractAmountCents(listOf("合计 1,234.50元")))
    assertEquals(12800L, AmountParser.extractAmountCents(listOf("付款成功", "¥128.00", "优惠 ¥10.00")))
    assertEquals(100L, AmountParser.extractAmountCents(listOf("支付 ¥0.10")))
}
@Test fun `ambiguous amounts return null unless preferred label picks one`() {
    assertNull(AmountParser.extractAmountCents(listOf("支付成功", "¥28.50", "¥30.00")))
    assertEquals(2850L, AmountParser.extractAmountCents(listOf("¥30.00", "¥28.50", "实付金额")))
    assertEquals(2850L, AmountParser.extractAmountCents(listOf("实付金额", "¥28.50", "¥30.00")))
}
```
说明：`preferredLabels` 默认空，`excludedLabels` 默认 = `["优惠","立减","抵扣","红包","积分","返现","代金券","原价"]`；上一行 / 下一行 / 同一行含 preferred label 的金额优先。多金额无法消歧返回 null。`PackageProvidersTest` 断言 `forPackage("com.tencent.mm")==WECHAT`、支付宝、云闪付、未知包为 null；`accessibilityPackages` 只含微信/支付宝；`notificationPackages` 含微信/支付宝/云闪付。`RecentSignatureCacheTest` 断言首次 true、10 秒内重复 false、超过 10 秒再次 true、不同 key 互不影响。

- [ ] **Step 3: 运行确认失败**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: FAIL（编译失败：类不存在）。

- [ ] **Step 4: 实现基础规则**

`CaptureModels.kt`：
```kotlin
enum class CaptureSource(val wire: String) { ACCESSIBILITY("accessibility"), NOTIFICATION("notification"), SMS("sms") }
enum class CaptureProvider(val wire: String) { WECHAT("wechat"), ALIPAY("alipay"), UNIONPAY("unionpay"), BANK("bank"), OTHER("other") }
enum class Confidence(val wire: String) { HIGH("high"), LOW("low") }
enum class Policy(val wire: String) { AUTO("auto"), CONFIRM("confirm") }

data class CaptureDraft(
    val source: CaptureSource,
    val provider: CaptureProvider,
    val confidence: Confidence,
    val amountCents: Long,
    val merchant: String = "",
    val occurredAtMs: Long,
    val externalId: String = "",
    val rawText: String = "",
) { val policy: Policy get() = if (confidence == Confidence.HIGH) Policy.AUTO else Policy.CONFIRM }

data class StoredCapture(
    val id: String,
    val source: CaptureSource,
    val channels: Set<CaptureSource>,
    val provider: CaptureProvider,
    val confidence: Confidence,
    val amountCents: Long,
    val merchant: String,
    val occurredAtMs: Long,
    val externalId: String,
    val rawText: String,
    val createdAtMs: Long,
    val updatedAtMs: Long,
) { val policy: Policy get() = if (confidence == Confidence.HIGH) Policy.AUTO else Policy.CONFIRM }
```
`PackageProviders.kt`：常量包名 + `accessibilityPackages`（wechat/alipay）、`notificationPackages`（wechat/alipay/unionpay）、`forPackage(packageName): CaptureProvider?`。
`RecentSignatureCache(windowMs = 10_000L)`：`shouldProcess(key: String, nowMs: Long): Boolean`（保存 key→lastAccepted；窗口内 false；条目超过 50 清理旧项）。
`AmountParser.extractAmountCents(texts: List<String>, preferredLabels: List<String> = emptyList(), excludedLabels: List<String> = DEFAULT_EXCLUDED): Long?`：
- 正则 `SYMBOL = Regex("[¥￥]\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)")`、`YUAN = Regex("([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*元")`；
- 逐行跳过含 excluded 标签的行；收集金额（去逗号，按字符串拆整数/小数转分，必须 >0 且 Long 安全）；
- 记录每个金额所在行 index；若某金额所在行或其相邻行含 preferred 标签则标为 preferred；
- 去重后唯一值直接返回；多个不同值且仅有一个 preferred 值返回；否则 null。

- [ ] **Step 5: 运行测试确认通过**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: PASS。

- [ ] **Step 6: Commit**

`git add tools/auto-bookkeeping-rules-test modules/auto-bookkeeping/rules`
`git commit -m "feat: add kotlin capture rules foundation"`。

---

### Task 6: Kotlin `PaymentPageDetector`

**Files:**
- Create: `modules/auto-bookkeeping/rules/src/main/kotlin/com/jizhangben/autobookkeeping/rules/PaymentPageDetector.kt`
- Create: `modules/auto-bookkeeping/rules/src/test/kotlin/com/jizhangben/autobookkeeping/rules/PaymentPageDetectorTest.kt`

**Interfaces:**
- Consumes: `CaptureDraft`、`Confidence`、`CaptureSource`、`PackageProviders`、`AmountParser`。
- Produces: `object PaymentPageDetector { fun detect(packageName: String, texts: List<String>, hasEditableNode: Boolean, nowMs: Long): CaptureDraft? }`。

- [ ] **Step 1: 写失败测试**

覆盖断言（每个用例给 `packageName="com.tencent.mm"`、`hasEditableNode=false`、`nowMs=1_000_000` 除非另写）：
```kotlin
@Test fun `wechat success page extracts amount merchant and id`() {
    val d = PaymentPageDetector.detect("com.tencent.mm",
        listOf("支付成功", "¥28.50", "收款方", "美团", "交易单号 2026122522001400001234567890"), false, 1_000_000)!!
    assertEquals(CaptureSource.ACCESSIBILITY, d.source)
    assertEquals(CaptureProvider.WECHAT, d.provider)
    assertEquals(Confidence.HIGH, d.confidence)
    assertEquals(2850L, d.amountCents)
    assertEquals("美团", d.merchant)
    assertEquals("2026122522001400001234567890", d.externalId)
    assertEquals(1_000_000L, d.occurredAtMs)
}
@Test fun `alipay success page ignores promotion amount`() {
    val d = PaymentPageDetector.detect("com.eg.android.AlipayGphone",
        listOf("付款成功", "¥128.00", "优惠 ¥10.00", "收款方 天猫超市"), false, 5)!!
    assertEquals(CaptureProvider.ALIPAY, d.provider); assertEquals(12800L, d.amountCents); assertEquals("天猫超市", d.merchant)
}
@Test fun `rejects password confirm failed pending refund income editable`() {
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("确认支付", "¥28.50"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("输入密码", "¥28.50"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付失败", "¥28.50"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("待支付", "¥28.50"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "已退款", "¥28.50"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("收款成功", "¥28.50"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50"), true, 1))
    assertNull(PaymentPageDetector.detect("com.other.app", listOf("支付成功", "¥28.50"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50", "¥30.00"), false, 1))
}
```

- [ ] **Step 2: 运行确认失败**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: FAIL（编译失败）。

- [ ] **Step 3: 实现 `PaymentPageDetector`**

- provider 必须是 `WECHAT` 或 `ALIPAY`，`hasEditableNode` 直接 null。
- 成功词：`支付成功`、`付款成功`、`交易成功`、`转账成功` 至少一个。
- 排除词（任意出现即 null）：`请输入支付密码`、`输入密码`、`确认支付`、`确认付款`、`支付失败`、`付款失败`、`转账失败`、`交易失败`、`交易关闭`、`待支付`、`等待付款`、`已退款`、`退款中`、`退款成功`、`收款成功`、`收款到账`、`已收款`、`到账`、`入账`、`红包`。
- 金额：`AmountParser.extractAmountCents(texts, preferredLabels = listOf("实付","支付金额","付款金额","转账金额","交易金额"))`。
- 商户：标签 `商户/收款方/收款商户/商品说明/交易对象/对方账户/付款给/转账给`；同一行取标签后的文案（去掉引导冒号/空格），为空则取下一行；候选需长度 1..40、非通用商户、非纯金额/成功状态词；优先返回第一个有效候选；取不到为 `""`。
- 订单号：标签 `交易单号/转账单号/订单号/订单编号/支付宝交易号/交易号`；同标签行或下一行匹配 `[0-9A-Za-z]{16,64}`；取不到为 `""`。
- 返回 `CaptureDraft(ACCESSIBILITY, provider, HIGH, amount, merchant, nowMs, externalId, rawText = texts.joinToString("\n").take(500))`。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: PASS。

- [ ] **Step 5: Commit**

`git add modules/auto-bookkeeping/rules`
`git commit -m "feat: add payment page detector"`。

---

### Task 7: Kotlin `NotificationParser` 与 `SmsParser`

**Files:**
- Create: `modules/auto-bookkeeping/rules/src/main/kotlin/com/jizhangben/autobookkeeping/rules/NotificationParser.kt`
- Create: `.../SmsParser.kt`
- Create: `modules/auto-bookkeeping/rules/src/test/kotlin/com/jizhangben/autobookkeeping/rules/NotificationParserTest.kt`
- Create: `.../SmsParserTest.kt`

**Interfaces:**
- Consumes: `CaptureDraft`、`Confidence`、`CaptureSource`、`PackageProviders`、`AmountParser`。
- Produces:
  - `object NotificationParser { fun detect(packageName: String, title: String, text: String, nowMs: Long): CaptureDraft? }`
  - `object SmsParser { fun detect(sender: String, body: String, nowMs: Long): CaptureDraft? }`

- [ ] **Step 1: 写失败测试**

`NotificationParserTest`：
```kotlin
@Test fun `generic wechat pay title keeps merchant empty`() {
    val d = NotificationParser.detect("com.tencent.mm", "微信支付", "您已成功付款 28.50 元", 100)!!
    assertEquals(CaptureSource.NOTIFICATION, d.source); assertEquals(CaptureProvider.WECHAT, d.provider)
    assertEquals(Confidence.LOW, d.confidence); assertEquals(2850L, d.amountCents); assertEquals("", d.merchant)
}
@Test fun `specific title becomes merchant`() {
    val d = NotificationParser.detect("com.eg.android.AlipayGphone", "美团", "你已支付 28.50 元", 100)!!
    assertEquals(CaptureProvider.ALIPAY, d.provider); assertEquals("美团", d.merchant); assertEquals(2850L, d.amountCents)
}
@Test fun `rejects income marketing otp unknown package`() {
    assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "收款到账 28.50 元", 1))
    assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "支付立减 优惠券 5 元", 1))
    assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "验证码 1234", 1))
    assertNull(NotificationParser.detect("com.unknown.app", "美团", "你已支付 28.50 元", 1))
}
@Test fun `unionpay is accepted`() {
    val d = NotificationParser.detect("com.unionpay", "云闪付", "支付 100元", 1)!!
    assertEquals(CaptureProvider.UNIONPAY, d.provider); assertEquals("", d.merchant)
}
```

`SmsParserTest`：
```kotlin
@Test fun `bank expense sms`() {
    val d = SmsParser.detect("95555", "您尾号1234的储蓄卡消费人民币28.50元", 100)!!
    assertEquals(CaptureSource.SMS, d.source); assertEquals(CaptureProvider.BANK, d.provider)
    assertEquals(Confidence.LOW, d.confidence); assertEquals(2850L, d.amountCents); assertEquals("", d.merchant)
}
@Test fun `rejects otp income refund marketing`() {
    assertNull(SmsParser.detect("95555", "验证码 123456，切勿泄露", 1))
    assertNull(SmsParser.detect("95555", "您尾号1234卡收入100元", 1))
    assertNull(SmsParser.detect("95555", "退款 28.50元", 1))
    assertNull(SmsParser.detect("95555", "消费满100元减10元活动", 1))
}
```

- [ ] **Step 2: 运行确认失败**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: FAIL。

- [ ] **Step 3: 实现解析器**

`NotificationParser`：
- provider 必须来自 `PackageProviders.notificationPackages`；否则 null。
- `combined = (title.trim() + " " + text.trim()).trim()`；
- 支出词：`支付/付款/消费/扣款/支出/已支付/付款成功` 至少一个；
- 排除词：`收款/到账/入账/收到/红包/退款/优惠/立减/代金券/领取/验证码` 任一出现 → null；
- 金额：`AmountParser.extractAmountCents(listOf(combined), preferredLabels = listOf("支付","付款","消费","扣款"), excludedLabels = listOf("优惠","立减","红包","代金券","积分","返现"))`；
- merchant：title 非空且不在通用标题集合（`微信/微信支付/微信收款助手/支付宝/云闪付/服务通知`）时用 title.trim()，否则 `""`；
- `CaptureDraft(NOTIFICATION, provider, LOW, amount, merchant, nowMs, "", combined.take(500))`。

`SmsParser`：
- 支出词：`消费/支出/扣款/转出/支付` 至少一个；排除词：`收入/入账/存入/转入/到账/退款/验证码/优惠/活动/退订/额度/申请` 任一出现 → null；
- 金额：`AmountParser.extractAmountCents(listOf(body))`；
- `CaptureDraft(SMS, BANK, LOW, amount, "", nowMs, "", "$sender $body".trim().take(500))`。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: PASS。

- [ ] **Step 5: Commit**

`git add modules/auto-bookkeeping/rules`
`git commit -m "feat: add notification and sms parsers"`。

---

### Task 8: Kotlin `PaymentMatcher` 与 `CaptureEngine`

**Files:**
- Create: `modules/auto-bookkeeping/rules/src/main/kotlin/com/jizhangben/autobookkeeping/rules/PaymentMatcher.kt`
- Create: `.../CaptureEngine.kt`
- Create: `modules/auto-bookkeeping/rules/src/test/kotlin/com/jizhangben/autobookkeeping/rules/PaymentMatcherTest.kt`
- Create: `.../CaptureEngineTest.kt`

**Interfaces:**
- Consumes: `StoredCapture`、`CaptureDraft`、`Provider`、`Confidence`、`CaptureSource`。
- Produces:
  - `PaymentMatcher.isGenericMerchant`, `normalizeMerchant`, `isSamePayment(existing: StoredCapture, incoming: CaptureDraft): Boolean`, `merge(existing, incoming, nowMs): StoredCapture`
  - `interface CaptureRepository { fun findCandidates(provider: Provider, amountCents: Long, minUpdatedAtMs: Long): List<StoredCapture>; fun upsert(capture: StoredCapture) }`
  - `class CaptureEngine(repo: CaptureRepository, idGenerator: () -> String = { UUID.randomUUID().toString() }, windowMs: Long = 120_000L) { fun ingest(draft: CaptureDraft, nowMs: Long = draft.occurredAtMs): StoredCapture }`

- [ ] **Step 1: 写失败测试**

`PaymentMatcherTest`：与 Task 2 JS 测试同一组 `isSamePayment` 断言（Kotlin 版），另加：
```kotlin
@Test fun `merge prefers high confidence and specific merchant`() {
    val low = StoredCapture("id1", CaptureSource.NOTIFICATION, setOf(CaptureSource.NOTIFICATION), CaptureProvider.WECHAT,
        Confidence.LOW, 2850, "", 1_000_000, "", "n", 1_000_000, 1_000_000)
    val high = CaptureDraft(CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 2850, "美团", 1_020_000, "T1", "a")
    val m = PaymentMatcher.merge(low, high, 1_030_000)
    assertEquals("id1", m.id); assertEquals(Confidence.HIGH, m.confidence); assertEquals(Policy.AUTO, m.policy)
    assertEquals(setOf(CaptureSource.NOTIFICATION, CaptureSource.ACCESSIBILITY), m.channels)
    assertEquals("美团", m.merchant); assertEquals("T1", m.externalId); assertEquals(1_000_000, m.occurredAtMs); assertEquals(1_030_000, m.updatedAtMs)
}
```
`CaptureEngineTest` 用内存 `FakeRepo`（实现 `findCandidates` 按 provider/amount/minUpdatedAt 过滤并按 updatedAt 倒序）：
- 首次 ingest 用固定 idGenerator 返回 `"c1"` → 新建记录，repo 1 条，channels 仅来源，confidence 传入值。
- 再 ingest 同 provider/金额、10 秒后、无障碍 high 同商户/订单号 → repo 仍 1 条、id `"c1"`、confidence HIGH、channels 两条。
- 订单号不同 / 具体商户不同 / 超过 200 秒 → repo 新增记录。
- 通过 `nowMs` 参数测试 timestamp 使用 `nowMs` 而非 draft（更新 updatedAtMs=nowMs）。

- [ ] **Step 2: 运行确认失败**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: FAIL。

- [ ] **Step 3: 实现**

- `PaymentMatcher` 规则与 JS `isSamePayment` 完全相同：同 provider/amount；`abs(existing.occurredAtMs - incoming.occurredAtMs) <= 120_000`；两边 externalId 非空且不同 → false；两边具体商户且归一化不同 → false；否则 true。通用商户集合与 JS 一致。
- `merge`：id 不变；`channels = existing.channels + incoming.source`；`confidence = if (任一 HIGH) HIGH else LOW`；`source` 在 incoming 为 HIGH 时取 incoming.source，否则保留 existing.source；`merchant` 取具体非空商户（优先 ACCESSIBILITY 来源；否则 existing 非空具体；再 incoming 具体；否则空）；`externalId` existing 非空否则 incoming；`occurredAtMs = min(existing, incoming)`；`rawText = (existing.rawText + "\n" + incoming.rawText).trim().take(500)`；`createdAtMs` 保留 existing；`updatedAtMs = nowMs`。
- `CaptureEngine.ingest`：`repo.findCandidates(draft.provider, draft.amountCents, nowMs - windowMs)`，按 `updatedAtMs` 倒序找第一个 `isSamePayment`；命中则 merge + upsert；否则用 `idGenerator()` 新建 `StoredCapture`（`rawText.take(500)`，createdAtMs/updatedAtMs=nowMs）并 upsert；返回结果。

- [ ] **Step 4: 运行全部 Kotlin 测试**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: PASS（Task 5-8 全部测试）。

- [ ] **Step 5: Commit**

`git add modules/auto-bookkeeping/rules`
`git commit -m "feat: add capture merge engine"`。

---

### Task 9: Android 本地 Expo 模块与三个采集服务

**Files:**
- Create: `modules/auto-bookkeeping/package.json`
- Create: `modules/auto-bookkeeping/expo-module.config.json`
- Create: `modules/auto-bookkeeping/index.ts`
- Create: `modules/auto-bookkeeping/android/build.gradle`
- Create: `modules/auto-bookkeeping/android/src/main/AndroidManifest.xml`
- Create: `modules/auto-bookkeeping/android/src/main/res/xml/auto_accessibility_service.xml`
- Create: `modules/auto-bookkeeping/android/src/main/res/values/strings.xml`
- Create: `modules/auto-bookkeeping/android/src/main/java/com/jizhangben/autobookkeeping/AutoBookkeepingPreferences.kt`
- Create: `.../CaptureStore.kt`
- Create: `.../AutoCaptureRuntime.kt`
- Create: `.../AutoBookkeepingModule.kt`
- Create: `.../AutoNotificationListenerService.kt`
- Create: `.../AutoSmsReceiver.kt`
- Create: `.../com/google/android/accessibility/selecttospeak/SelectToSpeakService.kt`
- Modify: `app.json`

**Interfaces:**
- Consumes: Task 5-8 的纯规则类与接口。
- Produces: 原生模块 `AutoBookkeeping`（方法名/字段严格按 Task 4 `NativeAutoModule` / `NativeCapture`）；系统服务：无障碍、通知监听、短信广播；原生队列 `auto_capture.db` 与偏好 `auto_bookkeeping`。

- [ ] **Step 1: 创建模块脚手架**

`package.json`：`{ "name": "auto-bookkeeping", "version": "1.0.0", "main": "index.ts" }`。`index.ts`：`export {};`。
`expo-module.config.json`：
```json
{ "platforms": ["android"], "android": { "modules": ["com.jizhangben.autobookkeeping.AutoBookkeepingModule"] } }
```
`android/build.gradle`：
```groovy
plugins { id 'com.android.library'; id 'expo-module-gradle-plugin' }
group = 'com.jizhangben.autobookkeeping'
version = '1.0.0'
android {
  namespace 'com.jizhangben.autobookkeeping'
  defaultConfig { versionCode 1; versionName '1.0.0' }
  sourceSets { main { java.srcDirs += ['../rules/src/main/kotlin'] } }
}
dependencies { implementation 'com.facebook.react:react-android' }
```
（若 `java.srcDirs` 未编译 `.kt`，改用 Kotlin sourceSet 的等价配置；最终以 EAS 编译通过为准。）

- [ ] **Step 2: 实现偏好、队列与运行时**

`AutoBookkeepingPreferences(context)`：prefs 名 `auto_bookkeeping`；`isEnabled(source)` / `setEnabled(source, enabled)`；key `channel_accessibility=true`、`channel_notification=true`、`channel_sms=false`；`reset()` 恢复默认。
`CaptureStore(context)`：`SQLiteOpenHelper(ctx, "auto_capture.db", null, 1)`，表 `captures`（设计 6.2 字段：id/source/channels/provider/confidence/amount_cents/merchant/occurred_at_ms/external_id/raw_text/created_at_ms/updated_at_ms，枚举存 `wire` 值，channels 逗号分隔），实现 `CaptureRepository`：
- `findCandidates(provider, amountCents, minUpdatedAtMs)`：`provider=? AND amount_cents=? AND updated_at_ms>=?`，按 `updated_at_ms DESC`；
- `upsert(capture)`：`insertWithOnConflict(CONFLICT_REPLACE)` 后清理旧数据（`created_at_ms < now-30天` 删除；只保留最新 500 条）；
- `recent(nowMs)`：`created_at_ms >= nowMs - 30d ORDER BY created_at_ms DESC LIMIT 500`；
- `clear()`。
`AutoCaptureRuntime`：`setListener(listener: (() -> Unit)?)`；`ingest(context, draft)` 用 `CaptureEngine(CaptureStore(context.applicationContext)).ingest(draft)` 写入后调用 listener（异常吞掉不影响服务）；仅用于被服务调用。

- [ ] **Step 3: 实现 `AutoBookkeepingModule`（Expo classic Module API）**

```kotlin
class AutoBookkeepingModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AutoBookkeeping")
    Events("onCapture")
    OnCreate { AutoCaptureRuntime.setListener { sendEvent("onCapture") } }
    OnDestroy { AutoCaptureRuntime.setListener(null) }
    AsyncFunction("getStatus") { ... }
    AsyncFunction("setChannel") { channel: String, enabled: Boolean -> ... }
    AsyncFunction("requestSmsPermission") { promise: Promise -> ... } // 用 appContext.permissions 请求 RECEIVE_SMS，再 hasGrantedPermissions 返回 Boolean
    AsyncFunction("openSystemSettings") { target: String -> ... }
    AsyncFunction("getCaptures") { ... }
    AsyncFunction("clearCaptures") { ... }
    AsyncFunction("resetPreferences") { ... }
  }
}
```
- `getStatus` 返回 Map：`available=true`、`accessibilityEnabled`（`Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES` 含 `ComponentName(ctx, SelectToSpeakService::class.java)`）、`notificationListenerEnabled`（`Settings.Secure "enabled_notification_listeners"` 含 `ComponentName(ctx, AutoNotificationListenerService::class.java)`）、`smsPermissionGranted`、`channelPrefs` Map（accessibility/notification/sms）。
- `setChannel` 校验 channel 属于三个值；`getCaptures` 返回 Map 列表（key 与 `NativeCapture` 一致，枚举用 `wire`，`policy` 由 confidence 推导，时间用 ms Long/Double 均可）。
- `openSystemSettings`：`accessibility` → `Settings.ACTION_ACCESSIBILITY_SETTINGS`；`notification` → `android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS`；`appDetails` → `Settings.ACTION_APPLICATION_DETAILS_SETTINGS` + `package:` uri；用 `appContext.reactContext ?: appContext.applicationContext` 加 `FLAG_ACTIVITY_NEW_TASK` 启动。

- [ ] **Step 4: 实现三个采集服务与 Manifest**

`SelectToSpeakService`（`package com.google.android.accessibility.selecttospeak`）：
- `onAccessibilityEvent`：渠道偏好 `ACCESSIBILITY` 关闭 → 忽略；`event.packageName` 不在 `PackageProviders.accessibilityPackages` → 忽略；300ms `Handler.postDelayed` 防抖，取消前一个待处理。
- 处理：`rootInActiveWindow` 非空且包名合法 → 递归收集节点 `text`/`contentDescription`（最多 150 个节点、深度 30），记录 `isEditable`；用 `RecentSignatureCache("${pkg}|${texts.joinToString("\u0001")}")`，`shouldProcess` false 则跳过；调用 `PaymentPageDetector.detect(pkg, texts, hasEditable, System.currentTimeMillis())`，非 null 则 `AutoCaptureRuntime.ingest(this, draft)`。
- `AutoNotificationListenerService`：`onNotificationPosted` 检查偏好、`sbn.packageName in notificationPackages`、`isOngoing`、`Notification.FLAG_GROUP_SUMMARY`；取 `EXTRA_TITLE` 与 `EXTRA_BIG_TEXT/EXTRA_TEXT/EXTRA_TEXT_LINES`；签名缓存；`NotificationParser.detect` 非 null → ingest。`onListenerDisconnected` 且偏好开启 → `requestRebind(ComponentName(this, AutoNotificationListenerService::class.java))`。
- `AutoSmsReceiver`：`onReceive` 检查 action == `Telephony.Sms.Intents.SMS_RECEIVED_ACTION`、偏好 `SMS`、`checkSelfPermission(RECEIVE_SMS)`；读 PDU 得 sender/body；签名缓存；`SmsParser.detect` 非 null → ingest。
- `AndroidManifest.xml`：
  - `<uses-permission android:name="android.permission.RECEIVE_SMS"/>`
  - 无障碍 service 全限定名 `com.google.android.accessibility.selecttospeak.SelectToSpeakService`，`android:label="记账本 · 自动记账"`，`android:exported="true"`，`android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE"`，`intent-filter` action `android.accessibilityservice.AccessibilityService`，`meta-data android:name="android.accessibilityservice" android:resource="@xml/auto_accessibility_service"`。
  - 通知监听 service `com.jizhangben.autobookkeeping.AutoNotificationListenerService`，`android:label="记账本 · 通知监听"`，`android:exported="true"`，`android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"`，intent-filter action `android.service.notification.NotificationListenerService`。
  - 短信 receiver `com.jizhangben.autobookkeeping.AutoSmsReceiver`，`android:exported="true"`，`android:permission="android.permission.BROADCAST_SMS"`，intent-filter action `android.provider.Telephony.SMS_RECEIVED`。
- `auto_accessibility_service.xml`：description `@string/auto_accessibility_service_description`；`accessibilityEventTypes="typeWindowStateChanged|typeWindowContentChanged|typeWindowsChanged"`；`accessibilityFeedbackType="feedbackGeneric"`；`accessibilityFlags="flagDefault|flagIncludeNotImportantViews"`；`canRetrieveWindowContent="true"`；`notificationTimeout="300"`；`packageNames="com.tencent.mm,com.eg.android.AlipayGphone"`。
- `strings.xml` 描述文案：`读取微信和支付宝的支付成功页，识别后自动记账。数据只保存在本机。`

- [ ] **Step 5: 验证模块被发现**

Run: `npx expo-modules-autolinking resolve --platform android | grep -i auto-bookkeeping`（若命令输出格式不同，确认包含 `com.jizhangben.autobookkeeping.AutoBookkeepingModule`）。
Expected: 能解析到本地模块。

- [ ] **Step 6: 更新 `app.json`**

- `version`: `"1.1.0"`
- `android.permissions`: 追加 `"RECEIVE_SMS"`（保留已有 `POST_NOTIFICATIONS`、`VIBRATE`）。

- [ ] **Step 7: Commit**

`git add modules/auto-bookkeeping app.json`
`git commit -m "feat: add android auto bookkeeping native module"`。

---

### Task 10: 待确认页面、首页入口与路由

**Files:**
- Create: `src/components/SubpageHeader.tsx`
- Create: `src/app/pending.tsx`
- Modify: `src/app/(tabs)/index.tsx`
- Modify: `src/app/_layout.tsx`

**Interfaces:**
- Consumes: Task 2 的 `displayMerchant/sourceLabel/formatCaptureTime`；Task 3 的 `listPendingCaptures/countPendingCaptures/confirmPendingCapture/dismissPendingCapture`；`CategoryGrid`、`listCategories`、`Card`、`formatCents`、`useData`。
- Produces: `/pending` 页面；首页待确认入口；`SubpageHeader` 组件（Task 11 复用）。

- [ ] **Step 1: 创建 `SubpageHeader`**

奶油纸本风格：左侧 `Pressable`（`Ionicons chevron-back`，`router.back()`）+ 居中/靠左标题（`SERIF_FONT`, 15, 600），支持 `right?: ReactNode`；顶部 `paddingTop: insets.top + 8` 由页面容器处理或组件接收 `topInset`。保持与 `add.tsx` topBar 风格一致。

- [ ] **Step 2: 创建 `src/app/pending.tsx`**

- `useData()` 取 `db/version/refresh`；`useEffect` 在 `version` 变化时加载 `listPendingCaptures(db)` 与 `listCategories(db, 'expense')`；`pending` / `categories` / `categoryChoices: Record<string, string>`（初始用 `suggestCategoryId(c.merchant, c.raw_text)`，若分类不存在则用 `exp-other` 或第一个支出分类）状态；`loading` / `error`。
- 渲染：`View flex:1 bg` + `SubpageHeader title="待确认"` + `ScrollView`：
  - 为空：复用 `EmptyState`（标题“没有待确认的记录”，hint“通知或短信识别到的记录会出现在这里”）。
  - 每条：`Card`；第一行来源徽标（`sourceLabel`）、商户（`displayMerchant`）、右侧金额 `¥{formatCents(amount_cents)}`（serif 数字）；第二行时间 `formatCaptureTime(occurred_at_ms)` + 分类按钮（显示当前选择分类图标+名称，点击打开分类选择 Modal）；第三行按钮 `忽略`（文本按钮）与 `确认`（accent 按钮）。
  - 分类 Modal 复用 `CategoryGrid`；选分类即更新 choices 并关闭；`确认` 调 `confirmPendingCapture(db, id, chosenCategoryId, new Date().toISOString())`，成功后 `refresh()` 并本地 `load()`；`忽略` 调 `dismissPendingCapture`，同样刷新；错误 `Alert.alert('操作失败', msg)`。
  - `Modal` 样式复用奶油纸本（card 背景、圆角 16、边框 theme.line）。

- [ ] **Step 3: 修改首页**

- `load` 中 `Promise.all` 增加 `countPendingCaptures(db)`，新增 `pendingCount` 状态。
- 在 `ListHeaderComponent` 中，`<HeroBalanceCard ... />` 之后、`statsRow` 之前，若 `ready && pendingCount > 0`：
  ```tsx
  <Pressable onPress={() => router.push('/pending')}>
    <Card dashed style={styles.pendingCard}>
      <Text style={[styles.pendingText, { color: theme.accent }]}>有 {pendingCount} 笔待确认</Text>
      <Text style={[styles.pendingLink, { color: theme.sub }]}>查看 ›</Text>
    </Card>
  </Pressable>
  ```
  （颜色/字号按奶油纸本 token；`pendingCard` 行布局 space-between）。

- [ ] **Step 4: 修改 `src/app/_layout.tsx`**

在 `Stack` 中新增：
```tsx
<Stack.Screen name="pending" options={{ headerShown: false }} />
<Stack.Screen name="auto-bookkeeping" options={{ headerShown: false }} />
```
（Task 11 创建 `auto-bookkeeping.tsx`；若先运行 Task 10 单独，可先只加 `pending`，Task 11 再加另一条。）

- [ ] **Step 5: 验证**

Run: `npx tsc --noEmit`
Expected: 通过（Task 11 的页面尚未创建时，不要在 Task 10 注册它）。

- [ ] **Step 6: Commit**

`git add src/components/SubpageHeader.tsx src/app/pending.tsx 'src/app/(tabs)/index.tsx' src/app/_layout.tsx`
`git commit -m "feat: add pending captures screen and home entry"`。

---

### Task 11: 自动记账设置页、设置入口与原生清理接线

**Files:**
- Create: `src/autoBookkeeping/status.ts`
- Create: `__tests__/autoBookkeeping/status.test.ts`
- Create: `src/app/auto-bookkeeping.tsx`
- Modify: `src/app/(tabs)/settings.tsx`
- Modify: `src/app/_layout.tsx`（注册 `auto-bookkeeping`）

**Interfaces:**
- Consumes: Task 4 `autoBookkeepingNative`、`clearDeviceAutoCaptures`、`AutoStatus`；Task 10 `SubpageHeader`；Task 2 展示函数；Task 3 `listAutoCaptures/countPendingCaptures`。
- Produces: `isChannelEffective(status, channel): boolean`、`summarizeAutoStatus(status, pendingCount): string`；`/auto-bookkeeping` 页面；设置页摘要行；恢复/清空/恢复出厂调用原生清理。

- [ ] **Step 1: 写状态语义测试**

`__tests__/autoBookkeeping/status.test.ts`：
```ts
import { isChannelEffective, summarizeAutoStatus } from '../../src/autoBookkeeping/status';
import type { AutoStatus } from '../../src/autoBookkeeping/types';

const base: AutoStatus = { available: true, accessibilityEnabled: false, notificationListenerEnabled: false,
  smsPermissionGranted: false, channelPrefs: { accessibility: true, notification: true, sms: false } };

test('有效状态 = 偏好 && 系统权限', () => {
  expect(isChannelEffective(base, 'accessibility')).toBe(false);
  expect(isChannelEffective({ ...base, accessibilityEnabled: true }, 'accessibility')).toBe(true);
  expect(isChannelEffective({ ...base, accessibilityEnabled: true, channelPrefs: { ...base.channelPrefs, accessibility: false } }, 'accessibility')).toBe(false);
  expect(isChannelEffective({ ...base, smsPermissionGranted: true, channelPrefs: { ...base.channelPrefs, sms: true } }, 'sms')).toBe(true);
  expect(isChannelEffective({ ...base, available: false, accessibilityEnabled: true }, 'accessibility')).toBe(false);
});
test('摘要', () => {
  expect(summarizeAutoStatus({ ...base, available: false }, 0)).toBe('不支持');
  expect(summarizeAutoStatus(base, 2)).toBe('未开启');
  expect(summarizeAutoStatus({ ...base, accessibilityEnabled: true }, 2)).toBe('已开启 · 待确认 2 笔');
  expect(summarizeAutoStatus({ ...base, accessibilityEnabled: true }, 0)).toBe('已开启');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx jest __tests__/autoBookkeeping/status.test.ts --runInBand`
Expected: FAIL。

- [ ] **Step 3: 实现 `src/autoBookkeeping/status.ts`**

- `isChannelEffective`：`status.available && status.channelPrefs[channel] && 对应权限布尔`（accessibility→accessibilityEnabled；notification→notificationListenerEnabled；sms→smsPermissionGranted）。
- `summarizeAutoStatus`：`!available` → `'不支持'`；任一渠道有效 → `'已开启'` 否则 `'未开启'`；`pendingCount > 0` 且 available 时追加 ` · 待确认 ${pendingCount} 笔`。

Run test → PASS。

- [ ] **Step 4: 创建 `src/app/auto-bookkeeping.tsx`**

- `useData()`；状态 `status: AutoStatus`（初始 `UNAVAILABLE_STATUS`）、`pendingCount`、`recent: AutoCapture[]`、`loading`、`busy`。
- `load`：`autoBookkeepingNative.getStatus()`（catch 回退 UNAVAILABLE_STATUS）、`countPendingCaptures(db)`、`listAutoCaptures(db, 10)`；`useFocusEffect` 每次进入页面调用 `load`，`version` 变化也调用。
- 顶部 `SubpageHeader title="自动记账"` + `ScrollView`：
  - 虚线 `Card` 说明文案（设计 6.9）。
  - 若 `!status.available`：Card 文案“当前安装包不支持自动记账，请安装最新 APK。”下面不显示渠道行。
  - “识别渠道” Card：
    - 行 `无障碍识别` / 副标题“读取支付成功页，直接入账”；`Switch value={isChannelEffective(status, 'accessibility')}`；状态行 `系统权限已授权` 或 `系统权限未授权 · 去设置`（Pressable 调 `autoBookkeepingNative.openSystemSettings('accessibility')`）。
      - Switch on：先 `await autoBookkeepingNative.setChannel('accessibility', true)`；再查 `getStatus()`；若 `!accessibilityEnabled` → `Alert.alert('需要无障碍权限', '请在系统设置中开启「记账本 · 自动记账」无障碍服务。')` 并 `openSystemSettings('accessibility')`；刷新 status。
      - Switch off：`setChannel('accessibility', false)` 后刷新。
    - 行 `通知监听`：结构同上；权限字段 `notificationListenerEnabled`；打开设置 `'notification'`；提示文案对应“通知使用权 / 记账本 · 通知监听”。
    - 行 `短信识别`：副标题“读取银行消费短信，进入待确认”；Switch 有效状态为 `isChannelEffective(status,'sms')`；打开时 `const ok = await autoBookkeepingNative.requestSmsPermission(); if (ok) await setChannel('sms', true) else Alert.alert('需要短信权限', '未授权则无法读取银行消费短信。')`；关闭 `setChannel('sms', false)`；刷新。
    - 每行用 dotted 分隔；区块内可滚动。
  - `pendingCount > 0` 时一行 `有 N 笔待确认 ›` → `router.push('/pending')`。
  - “其他” Card：
    - `后台运行提示` 行（副标题“部分机型会清理后台，建议允许自启动 / 不限制耗电”）→ `openSystemSettings('appDetails')`。
    - `最近识别`：展示最近 10 条 `recent`：时间 `formatCaptureTime(occurred_at_ms)`、渠道 `sourceLabel`、金额、商户 `displayMerchant`、状态中文（pending→`待确认`、imported→`已入账`、confirmed→`已确认`、dismissed→`已忽略`、duplicate→`疑似重复`）。空态“还没有自动识别记录”。
  - 所有操作用 `busy` 防止重复触发；错误 `Alert.alert('操作失败', msg)`。
- 视觉：`Card`、`theme`、`SERIF_FONT`、衬线金额、dotted 行分隔，支持深色模式。

- [ ] **Step 5: 修改设置页入口与清理接线**

- 引入 `useFocusEffect`（`expo-router`）、`autoBookkeepingNative`、`summarizeAutoStatus`、`countPendingCaptures`、`clearDeviceAutoCaptures`。
- 设置页 `load` 增加：`autoBookkeepingNative.getStatus().catch(() => UNAVAILABLE_STATUS)` 和 `countPendingCaptures(db)`；state `autoSummary`。`useEffect` 依赖 `[load, version]` 并在 `useFocusEffect` 刷新。
- “记账” Card 中新增一行（放在“记账提醒”之后，把“记账提醒”行的 `borderBottomWidth: 0` 去掉，新增行设为最后一行 `borderBottomWidth: 0`）：`RowLabel icon="scan-outline" label="自动记账"`，右侧 `Text` 显示 `autoSummary` + `›`，点击 `router.push('/auto-bookkeeping')`。
- `handleRestore`：`restoreBackup(...)` + `syncReminderFromSettings(...)` 之后调用 `await clearDeviceAutoCaptures(db, autoBookkeepingNative)`，再 `refresh(); await load();`。
- `handleClearTransactions`：`clearTransactions(db)` 之后 `await clearDeviceAutoCaptures(db, autoBookkeepingNative)`。
- `handleFactoryReset`：`factoryReset(db)` 之后 `await clearDeviceAutoCaptures(db, autoBookkeepingNative, { resetPreferences: true })`，再 `refresh(); await load();`。
- 注意原生调用失败时走现有 `guarded` 的 Alert，不重复恢复/清空。

- [ ] **Step 6: 注册路由**

在 `src/app/_layout.tsx` 添加 `<Stack.Screen name="auto-bookkeeping" options={{ headerShown: false }} />`。

- [ ] **Step 7: 验证**

Run: `npx tsc --noEmit`；`npx jest --runInBand`
Expected: 全部通过。

- [ ] **Step 8: Commit**

`git add src/autoBookkeeping/status.ts __tests__/autoBookkeeping/status.test.ts src/app/auto-bookkeeping.tsx src/app/_layout.tsx 'src/app/(tabs)/settings.tsx'`
`git commit -m "feat: add auto bookkeeping settings and reset cleanup"`。

---

### Task 12: 全量验证、APK 构建与文档

**Files:**
- Modify: `docs/build-apk.md`（自动记账权限与限制说明，可选但推荐）
- Possibly fix compile errors across tasks.

- [ ] **Step 1: 跑全部 JS 测试与类型检查**

Run: `npx jest --runInBand`
Expected: 所有 suite 通过（原 95 个 + 新增）。
Run: `npx tsc --noEmit`
Expected: 无输出。

- [ ] **Step 2: 跑全部 Kotlin 规则测试**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew test`
Expected: PASS。

- [ ] **Step 3: 检查原生模块解析**

Run: `npx expo-modules-autolinking resolve --platform android | grep -i auto-bookkeeping`
Expected: 包含本地模块。

- [ ] **Step 4: EAS preview 构建新 APK**

Run: `npx eas-cli@latest build -p android --profile preview`（若本机代理未运行，按 `docs/build-apk.md` 的环境方式执行；登录过期时按既有设备码流程重新登录）。
Expected: EAS build FINISHED；下载 APK 链接。若 Gradle 编译失败，按日志修 Kotlin/Manifest/资源问题后重跑。

- [ ] **Step 5: 更新 `docs/build-apk.md`**

补充“自动记账（仅 Android）”说明：首次需在设置 → 自动记账授权无障碍 / 通知使用权；短信可选并需 RECEIVE_SMS；新原生模块必须重新构建 APK，Expo Go 不支持；JSON 备份不包含自动捕获队列；以及微信页面版本变化可能影响识别的已知限制。

- [ ] **Step 6: Commit 与交付**

`git add docs/build-apk.md`（及本轮必要修正）
`git commit -m "docs: document auto bookkeeping setup"`。
向用户汇报：APK 链接、改动摘要、自动化测试结果、真机验收清单（设计 6.12 的 8 条）；说明 EAS 构建中哪些步骤已实际执行。
