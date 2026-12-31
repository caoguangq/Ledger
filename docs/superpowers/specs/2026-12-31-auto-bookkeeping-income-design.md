# 记账本 App · 自动记账支持收入（微信收款 / 红包 / 转账 / 支付宝收款）设计

日期：2026-12-31
状态：待确认

## 1. 意图与原因

现有自动记账只记录支出。用户平时还会收到钱（微信收款到账、微信红包、好友微信转账收款、支付宝收款），希望这些也能像支出一样自动进入账本，减少手动补记。

沿用 2026-12-25「自动记账」的分级策略：

- 无障碍识别到的收款 / 到账成功页（高置信）→ 直接入账，类型为收入。
- 通知监听到的收款到账通知（低置信）→ 进入待确认，确认时按收入分类写入。

## 2. 目标 / 非目标 / 反目标

### 目标

- 识别以下收入场景（渠道以用户确认的为准）：
  - 微信「收款到账」：通知，或微信支付 / 零钱到账页（含收到微信红包并存入零钱的页面）
  - 微信好友转账收款：「已收钱」页面或对应通知
  - 支付宝收款：收款成功页 / 账单详情页，或支付宝收款通知
- 收入捕获与支出捕获结构一致，同样走原生队列 → 同步 → 自动入账 / 待确认。
- 收入默认分类：红包 →「红包」（`inc-redpacket`），其余收入 →「其他收入」（`inc-other`）；待确认页可按方向改分类。
- 同一金额、同一时间窗内的支出与收入互不判重；已有跨 provider 判重规则（银行短信兼容任意渠道）继续生效。
- 已有数据平滑升级：原生队列与 `auto_captures` 镜像表旧记录一律视为支出。
- 支出识别行为不回归。

### 非目标

- 不识别银行入账短信、云闪付收款通知。
- 不识别退款（仍按支出反例排除）。
- 不做收入自动分类（仍是「红包 / 其他收入」两档，不支持按商户细分）。
- 不把收入写进原生通知；后台捕获仍在下次打开 / 回前台时同步。
- 不改备份、导出格式（`transactions.type` 已支持 `income`）。

### 反目标

- 把支付成功 / 付款成功 / 待支付 / 退款 / 营销「领取红包」页面或通知识别成收入。
- 把收到的钱识别成支出，或把发出的钱识别成收入。
- 同一笔收入被页面与通知各记一次。
- 升级迁移丢数据或让旧记录方向变成收入。

## 3. 约束

- 仍是 Expo SDK 58 托管模式 + 本地原生模块 `modules/auto-bookkeeping/`；服务、解析、判重全在原生层，入账 / 分类 / 待确认在 JS 层（`src/autoBookkeeping/sync.ts`、`src/db/autoCaptures.ts`、`src/lib/autoCapture.ts`）。
- 原生数据：`CaptureStore`（`auto_capture.db`，当前 `DB_VERSION = 2`）；JS 数据：`jizhang.db` 的 `auto_captures` 表（当前 `SCHEMA_VERSION = 3`）。两边都需要加字段并迁移。
- 微信 / 支付宝页面与通知文案随版本变化；规则需配 JVM 单元测试，并在真机上覆盖一次真实收款页面。
- 沿用既有约束：金额以分整数存储；本地日期 `YYYY-MM-DD`；`transactions.type` 取 `expense | income`。

## 4. 方案对比

1. **捕获记录加收支方向字段（已选）**：原生 `CaptureDraft/StoredCapture` 与 `auto_captures` 表增加 `direction: expense | income`；三个解析器分别产出支出或收入；沿用分级入账；默认分类「红包 → 红包，其余 → 其他收入」；判重按方向隔离。改动集中，后续扩展收入场景只需改规则。
2. 收入一律进待确认：结构改动与方案 1 相同，但收入无论来源都需手动确认；抢红包等高频小额操作繁琐。
3. 收入另建一套表 / 通道：不碰支出代码，但同步、判重、待确认页都要复制一遍，改动更多、维护更差。

用户选择方案 1，默认分类按「红包 → 红包，其余 → 其他收入」。

## 5. 已确定的决定

| 问题 | 决定 |
|---|---|
| 识别范围 | 微信收款到账（通知 / 零钱到账页 / 红包页）、微信好友转账收款（已收钱页 / 通知）、支付宝收款（页面 / 通知） |
| 入账策略 | 与支出一致：无障碍高置信直接入账；通知低置信待确认 |
| 方向存储 | 原生 `StoredCapture.direction` 与 JS `auto_captures.direction`，取 `expense / income` |
| 收入默认分类 | 原文或备注含「红包」→ `inc-redpacket`；否则 `inc-other` |
| 收入备注 | 有对方昵称用昵称；红包页无昵称写「红包」；都没有则回退渠道名（微信支付 / 支付宝） |
| 判重 | `isSamePayment` 增加方向必须相同；跨 provider 规则（银行短信）不变 |
| 银行入账短信 | 非目标，短信解析仍只识别支出 |
| 旧数据 | 原生库 `DB_VERSION 3`、JS `SCHEMA_VERSION 4`，旧记录默认 `expense` |
| 待确认页 | 同时加载支出与收入分类，按每条捕获的方向选择分类和默认值；卡片显示方向标签 |
| 自动记账设置页 | 「最近识别」显示收入 / 支出方向，文案补充收款 |

## 6. 详细设计

### 6.1 数据模型（原生）

`modules/auto-bookkeeping/rules/.../CaptureModels.kt`：

```kotlin
enum class CaptureDirection(val wire: String) {
    EXPENSE("expense"),
    INCOME("income"),
}
```

- `CaptureDraft`、`StoredCapture` 末尾新增 `direction: CaptureDirection = CaptureDirection.EXPENSE`（带默认值，旧调用与测试保持兼容）。
- 原生存储 `modules/auto-bookkeeping/android/.../CaptureStore.kt`：
  - `DB_VERSION = 3`；`CREATE_TABLE` 增加 `direction TEXT NOT NULL DEFAULT 'expense'`。
  - `onUpgrade`：`if (oldVersion < 3) db.execSQL("ALTER TABLE captures ADD COLUMN direction TEXT NOT NULL DEFAULT 'expense'")`。
  - `upsert` 写 `direction.wire`；`toCapture` 读出，未知值回退 `EXPENSE`。
- `AutoBookkeepingModule.kt` 的 `captureToMap` 增加 `"direction" to capture.direction.wire`。

### 6.2 判重与合并

- `PaymentMatcher.isSamePayment`：在 provider / 金额检查之前增加 `existing.direction != incoming.direction → false`。
- `PaymentMatcher.merge`：合并只在同方向时发生（由 `isSamePayment` 保证），`direction` 保持不变。
- 跨 provider 兼容规则不变：`bank` 与任意 provider 兼容（仅同方向内有效）。
- JS `src/lib/autoCapture.ts` 的 `PaymentIdentity` 增加 `direction`；`isSamePayment` 增加方向相等检查。

### 6.3 解析规则

#### 无障碍页面（`PaymentPageDetector`）

`detect()` 入口逻辑保持不变（只要 provider 是微信 / 支付宝且无输入框）。分支顺序：

1. 页面含**强收款信号**（`收款到账`、`收款成功`、`已收钱`、`已存入零钱`、`已存入账户`）时先跑收入分支；
2. 再跑原有**支出**分支；
3. 支出分支不命中时再跑收入分支。

「已收款」不作为强收款信号，因为支出成功页会出现「支付成功，对方已收款」，这类页面必须仍记为支出。这样收到的转账页即使同时出现「转账成功」和「已收钱」，也会先命中收入分支。

收入分支自带成功词、排除词、金额标签，不直接复用支出排除词（支出排除词里含「收款成功 / 到账 / 红包」）。

- **收入成功词（微信）**：`收款到账`、`收款成功`、`已收钱`、`已收款`、`已存入零钱`、`已存入账户`、`已领取`（需与红包 / 红包金额同页）。
- **收入成功词（支付宝）**：`收款成功`、`已收款`、`收到转账`、`转账到账`、`收款到账`。
- **收入排除词**：`支付成功`、`付款成功`、`支付失败`、`付款失败`、`待支付`、`等待付款`、`确认支付`、`输入密码`、`退款`、`优惠`、`立减`、`代金券`、`验证码`、`待领取`、`立即领取`、`活动`、`当前状态`、`支付时间`（`当前状态` / `支付时间` 仅在带收款时间的账单详情分支豁免）。
- **金额**：`AmountParser.extractAmountCents(texts, preferredLabels = 收入标签, excludedLabels = 收入排除标签)`。
  - 收入首选标签：`收款金额`、`到账金额`、`实收`、`转账金额`、`红包金额`、`领取金额`、`已存入`（金额在附近）。
  - 收入排除标签：`优惠`、`立减`、`抵扣`、`积分`、`返现`、`代金券`、`原价`、`手续费`、`服务费`、`余额`、`零钱余额`。
- **对方（merchant）**：沿用支出商户标签，并补充 `付款方`、`对方`、`来自` 的下一个字段取值；过滤通用词与噪声（复用 `isValidMerchant` 思路，不把「微信」「支付宝」「零钱」当商户）。红包页无昵称时写 `红包`。
- **单号**：沿用 `交易单号 / 转账单号 / 订单号 / 收款单号` 提取；有单号用于跨渠道合并。
- **时间**：
  - 成功页无收款时间 → `occurredAtMs = nowMs`，`Confidence.HIGH`（自动入账）。
  - 红包页：「已领取」+「红包」同页也算成功；营销页靠 `待领取` / `立即领取` / `活动` / `优惠` 等排除词挡住。
  - 收款账单详情页（含「收款时间 / 到账时间」）：沿用支出账单页时间窗——30 分钟内 `HIGH`，7 天内 `LOW`，更早或未来超过 5 分钟忽略；时间格式解析复用 `toEpochMillis` 思路。
- **方向**：`CaptureDirection.INCOME`，`source = ACCESSIBILITY`。

#### 通知（`NotificationParser`）

原有支出分支先执行；未命中时执行收入分支：

- 仅接受 provider 为微信 / 支付宝（云闪付收入通知不在范围）。
- 标题是通用词（`微信支付`、`支付宝` 等）时只扫描正文，避免标题里的「支付」触发排除词；标题是具体名称时扫描标题 + 正文。
- 必须命中收入词：`收款到账`、`收款成功`、`已收款`、`已收钱`、`收到转账`、`转账到账`、`已存入零钱`、`红包已存入零钱`。
- 命中任一排除词即放弃：`支付`、`付款`、`消费`、`扣款`、`支出`、`退款`、`验证码`、`优惠`、`立减`、`代金券`、`领取`、`待领取`、`活动`、`支付失败`、`付款失败`、`对方已收款`、`对方已收钱`（含通用标题下的「支付」类文案；后两项用于挡住发出的转账通知被当成收入）。
- 金额：同收入金额标签 / 排除标签规则。
- merchant：标题是通用词则留空，否则取标题（与原支出分支一致）；备注回退渠道名。
- 统一 `Confidence.LOW`、`policy = confirm` → 待确认，`source = NOTIFICATION`、`direction = INCOME`。

#### 短信（`SmsParser`）

不改。收入短信仍被排除。

### 6.4 JS 侧同步与入账

`src/db/types.ts`、`src/db/schema.ts`：

- `export type CaptureDirection = 'expense' | 'income'`；`AutoCapture` 增加 `direction: CaptureDirection`。
- `SCHEMA_VERSION = 4`：`CREATE_AUTO_CAPTURES` 增加 `direction TEXT NOT NULL DEFAULT 'expense' CHECK(direction IN ('expense','income'))`；迁移 `if (version < 4) await txn.execAsync("ALTER TABLE auto_captures ADD COLUMN direction TEXT NOT NULL DEFAULT 'expense' CHECK(direction IN ('expense','income'))")`。（若测试用 SQLite 不接受带 CHECK 的 ADD COLUMN，则迁移用无 CHECK 的 ADD COLUMN，新建表保留 CHECK。）

`src/db/autoCaptures.ts`：

- `insertAutoCapture` 写入 `direction`。
- `updateAutoCaptureSource` / `AutoCaptureSourcePatch` 增加 `direction`。
- `confirmPendingCapture` 写流水时 `type: row.direction`；判重仍用 `isSamePayment`（已含方向）。
- `dismissPendingCapture`、计数、列表不变。

`src/autoBookkeeping/sync.ts`：

- `mirrorRow` 带 `direction`，`sourceChanged` 比较 `direction`。
- `pickCategoryId(db, capture)`：按 `capture.direction` 调 `listCategories(db, direction)`；用 `suggestCategoryId(merchant, rawText, direction)` 取默认；不存在时回退 `direction === 'income' ? 'inc-other' : 'exp-other'`，再回退该类型第一个分类。
- `insertAutoTransaction`：`type: capture.direction`。
- `findDuplicate` 不变（`isSamePayment` 已含方向）。

`src/lib/autoCapture.ts`：

```ts
export function suggestCategoryId(
  merchant: string,
  rawText = '',
  direction: CaptureDirection = 'expense',
): string {
  if (direction === 'expense') return 'exp-other';
  return /红包/.test(`${merchant}\n${rawText}`) ? 'inc-redpacket' : 'inc-other';
}
```

### 6.5 界面

- `src/app/pending.tsx`：
  - 加载 `listCategories(db, 'expense')` 与 `listCategories(db, 'income')`，按捕获的 `direction` 选择分类列表和 `pickDefaultCategory`。
  - 卡片在 `sourceLabel` 徽标旁增加方向标签：收入用 `theme.income` 色文字「收入」，支出保持现状或不额外显示；`CategoryGrid` 弹层显示对应方向的分类。
- `src/app/auto-bookkeeping.tsx`：
  - 顶部说明补充「收款页面和收款通知」。
  - 「最近识别」行显示方向（收入 / 支出）与金额。
- `src/app/(tabs)/index.tsx` 待确认入口不变（按 `status = 'pending'` 计数）。

### 6.6 迁移与兼容

- 原生 `captures` 旧行通过 `ALTER TABLE ... DEFAULT 'expense'` 视为支出；`DB_VERSION` 升级触发 `onUpgrade`。
- JS `auto_captures` 旧行同样默认 `expense`。
- `NativeCapture` TS 类型新增 `direction`；`createNativeBridge` 对返回数据直接透传（原生不可用时无数据）。
- 测试辅助文件 `__tests__` 中的 `capture()` / `cap()` 工厂增加默认 `direction: 'expense'`，不改变现有断言。

### 6.7 测试

- Kotlin（`tools/auto-bookkeeping-rules-test`）：
  - `PaymentPageDetectorTest`：微信收款到账 / 零钱到账页、微信红包页、微信「已收钱」转账页、支付宝收款成功页 / 收款账单详情；金额 / 币种 / 商户 / 单号；排除支付成功页里的收入词误判、退款与营销页；现有支出用例不回归。
  - `NotificationParserTest`：微信 / 支付宝收款到账、红包到账、转账到账通知；排除支付通知、营销「领取红包」、验证码、退款。
  - `PaymentMatcherTest` / `CaptureEngineTest`：同金额同时间不同方向不合并、不判重；同方向跨 provider（银行短信）仍合并；`direction` 在合并后保持。
  - `SmsParserTest`：收入短信仍不产出。
- Jest：
  - `__tests__/db/schema.test.ts` / `openDatabase.test.ts`：v3 → v4 迁移后旧 `auto_captures` 行 `direction = 'expense'`，可插入 `income` 行。
  - `__tests__/db/autoCaptures.test.ts`：确认收入待确认记录写入 `type = 'income'` 与收入分类；收入待确认不会与同额已入账支出判重。
  - `__tests__/autoBookkeeping/sync.test.ts`：高置信收入自动入账（`type = 'income'`、红包 → `inc-redpacket`、其他 → `inc-other`）；低置信收入进待确认；同额同时间支出 + 收入各自入账不互判重复；已有支出用例不回归。
  - `__tests__/lib/autoCapture.test.ts`：`isSamePayment` 方向不相等返回 false；`suggestCategoryId` 收入红包 / 其他收入、支出仍 `exp-other`。

### 6.8 真机验收

- 用另一个微信账号给自己发 0.01 元红包：打开红包 / 看到收款到账通知 → 收入记录自动或待确认进入，分类「红包」。
- 好友发起 0.01 元转账并自己点「确认收款」：页面或通知触发收入记录，分类「其他收入」。
- 支付宝收款一笔 0.01 元：页面或通知触发收入记录，分类「其他收入」。
- 支出（扫码付款 / 转账发出）行为不变；已有旧数据升级后仍为支出。
- 同一笔收款同时命中页面与通知时只产生一条收入记录。

## 7. 留给实现者

- 微信 / 支付宝实际页面与通知文案的具体变体（如红包页是否出现「已领取」、转账详情页「已收钱」放置位置）在真机验收时对照调整规则常量与测试样例。
- `AmountParser` 的标签距离 / 多金额歧义处理是否需要针对收入页新增位置判断，按测试样例决定。
- 待确认 / 最近识别页的视觉细节沿用现有主题 token。
