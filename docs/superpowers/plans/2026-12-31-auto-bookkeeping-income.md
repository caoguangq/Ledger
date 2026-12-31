# 自动记账支持收入 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让自动记账同时识别收入（微信收款到账/红包/转账收款、支付宝收款），沿用「页面高置信自动入账、通知低置信待确认」策略。

**Architecture:** 原生 `CaptureDraft/StoredCapture` 与 JS `auto_captures` 增加 `direction: expense | income`；解析器先跑现有支出分支、未命中再跑收入分支；判重按方向隔离；同步/确认按方向选分类并写 `type = direction` 的流水。

**Tech Stack:** Kotlin（JVM 规则模块 + Android 原生模块）、Expo SDK 58、expo-sqlite、Jest、JUnit 4。

**Spec:** `docs/superpowers/specs/2026-12-31-auto-bookkeeping-income-design.md`

## Global Constraints

- 不执行 `git commit` / `git push`（用户全局规则：未经要求不提交）。每个任务以测试通过为终点，改动留在工作区。
- 不改 `SmsParser`（收入短信仍不产出）。
- 金额以分整数存储；交易日为本地 `YYYY-MM-DD`；`transactions.type` 取 `expense | income`。
- 原生 `CaptureStore`：`DB_VERSION = 3`；JS `SCHEMA_VERSION = 4`；旧记录默认 `direction = 'expense'`。
- Kotlin 测试命令：`cd tools/auto-bookkeeping-rules-test && ./gradlew.bat test --offline`。
- JS 测试命令：`cd /d/orca/记账本 && npx jest <path>`；类型检查 `npx tsc --noEmit`。
- Android 原生层（`modules/auto-bookkeeping/android/`）本机无 Android SDK，无法本地编译，只做代码修改与静态自查；真机校验见最终任务。

## Review Focus

- 微信支付成功页/通知含「对方已收款」字样（如 `支付成功，对方已收款 ¥0.01`）时，必须仍记为支出而不是收入——现有 `NotificationParserTest` 的该用例保持通过，Task 3/4 各加一条含收入字样但应走支出/被排除的用例。
- 收入红包页「已领取 + 红包」与营销「待领取 / 立即领取 / 活动」必须区分——Task 3/4 测试覆盖。
- 同一笔收入先后被页面（高置信）和通知（低置信）捕获，应在原生合并为一条收入且不降级——Task 1 的 `CaptureEngineTest` 覆盖。
- 收入账单详情页超过 30 分钟/7 天的时间窗处理——Task 3 覆盖 HIGH/LOW/超窗丢弃。
- 老 `auto_captures` 行升级后出现在待确认页时按支出分类展示，不因缺 `direction` 崩溃——Task 5 迁移测试 + Task 7 工厂数据覆盖。

---

### Task 1: Kotlin 规则层增加 `direction` 并隔离判重/合并

**Files:**
- Modify: `modules/auto-bookkeeping/rules/src/main/kotlin/com/jizhangben/autobookkeeping/rules/CaptureModels.kt`
- Modify: `modules/auto-bookkeeping/rules/src/main/kotlin/com/jizhangben/autobookkeeping/rules/PaymentMatcher.kt`
- Test: `modules/auto-bookkeeping/rules/src/test/kotlin/com/jizhangben/autobookkeeping/rules/PaymentMatcherTest.kt`
- Test: `modules/auto-bookkeeping/rules/src/test/kotlin/com/jizhangben/autobookkeeping/rules/CaptureEngineTest.kt`

**Interfaces:**
- Produces:
  - `enum class CaptureDirection(val wire: String) { EXPENSE("expense"), INCOME("income") }`
  - `CaptureDraft` 末尾参数 `val direction: CaptureDirection = CaptureDirection.EXPENSE`
  - `StoredCapture` 末尾参数 `val direction: CaptureDirection = CaptureDirection.EXPENSE`
  - `PaymentMatcher.isSamePayment(existing, incoming)` 在方向不同时返回 `false`；`merge` 结果保持 `existing.direction`（`copy` 天然保留，无需改）。

- [ ] **Step 1: 写失败测试**

`PaymentMatcherTest.kt`：给 `stored(...)`、`draft(...)` 辅助方法各加一个末尾参数 `direction: CaptureDirection = CaptureDirection.EXPENSE` 并传给构造函数；新增：

```kotlin
@Test
fun `same amount and time expense and income are not the same payment`() {
    assertFalse(PaymentMatcher.isSamePayment(stored(), draft(direction = CaptureDirection.INCOME)))
    assertFalse(PaymentMatcher.isSamePayment(stored(direction = CaptureDirection.INCOME), draft()))
    assertTrue(PaymentMatcher.isSamePayment(stored(direction = CaptureDirection.INCOME), draft(direction = CaptureDirection.INCOME)))
}
```

`CaptureEngineTest.kt`：新增：

```kotlin
@Test
fun `same amount and time expense and income stay separate captures`() {
    val repo = FakeRepo()
    val engine = CaptureEngine(repo)
    val expense = engine.ingest(newDraft { copy(confidence = Confidence.HIGH, source = CaptureSource.ACCESSIBILITY, merchant = "") }, 1_000_000)
    val income = engine.ingest(newDraft {
        copy(confidence = Confidence.HIGH, source = CaptureSource.ACCESSIBILITY, merchant = "", direction = CaptureDirection.INCOME)
    }, 1_000_000)
    assertEquals(2, repo.items.size)
    assertEquals(CaptureDirection.EXPENSE, expense.direction)
    assertEquals(CaptureDirection.INCOME, income.direction)
}

@Test
fun `income page and notification of the same payment merge and keep income`() {
    val repo = FakeRepo()
    val engine = CaptureEngine(repo)
    val notification = engine.ingest(
        CaptureDraft(
            CaptureSource.NOTIFICATION, CaptureProvider.WECHAT, Confidence.LOW, 1, "", 1_000_000, "", "notification",
            direction = CaptureDirection.INCOME,
        ),
        1_000_000,
    )
    val page = engine.ingest(
        CaptureDraft(
            CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 1, "红包", 1_005_000, "T1", "page",
            direction = CaptureDirection.INCOME,
        ),
        1_005_000,
    )
    assertEquals(1, repo.items.size)
    assertEquals(notification.id, page.id)
    assertEquals(Confidence.HIGH, page.confidence)
    assertEquals(Policy.AUTO, page.policy)
    assertEquals(CaptureDirection.INCOME, page.direction)
    assertEquals("红包", page.merchant)
}
```

- [ ] **Step 2: 运行确认失败**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew.bat test --offline`
Expected: 编译失败（`CaptureDirection` / `direction` 不存在）或断言失败。

- [ ] **Step 3: 实现**

- `CaptureModels.kt`：加 `CaptureDirection` 枚举；`CaptureDraft`、`StoredCapture` 构造参数末尾加 `val direction: CaptureDirection = CaptureDirection.EXPENSE`。
- `PaymentMatcher.isSamePayment` 第一行增加：

```kotlin
if (existing.direction != incoming.direction) return false
```

- 确认 `FakeRepo.findCandidates`、`CaptureStore.findCandidates` 已按金额取候选（现状如此），方向过滤由 `isSamePayment` 完成。

- [ ] **Step 4: 运行全部 Kotlin 测试**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew.bat test --offline`
Expected: BUILD SUCCESSFUL，0 failures。

---

### Task 2: Android 原生存储与模块桥接写入 `direction`

**Files:**
- Modify: `modules/auto-bookkeeping/android/src/main/java/com/jizhangben/autobookkeeping/CaptureStore.kt`
- Modify: `modules/auto-bookkeeping/android/src/main/java/com/jizhangben/autobookkeeping/AutoBookkeepingModule.kt`

**Interfaces:**
- Consumes: Task 1 的 `CaptureDirection` / `StoredCapture.direction`。
- Produces: 原生 SQLite 表 `captures` 新增列 `direction TEXT NOT NULL DEFAULT 'expense'`；`getCaptures()` 返回的 map 增加字符串键 `"direction"`（`"expense"` 或 `"income"`）。

- [ ] **Step 1: 修改 `CaptureStore.kt`**

- `DB_VERSION = 3`。
- `CREATE_TABLE` 增加 `direction TEXT NOT NULL DEFAULT 'expense'`。
- `onUpgrade` 在现有 `if (oldVersion < 2)` 之后增加：

```kotlin
if (oldVersion < 3) {
    db.execSQL("ALTER TABLE captures ADD COLUMN direction TEXT NOT NULL DEFAULT 'expense'")
}
```

- `upsert` 的 `ContentValues` 增加 `put("direction", capture.direction.wire)`。
- `toCapture` 增加 `val direction = CaptureDirection.values().firstOrNull { it.wire == getString(getColumnIndexOrThrow("direction")) } ?: CaptureDirection.EXPENSE`，并在 `StoredCapture(...)` 末尾命名传入 `direction = direction`；补 `import ...rules.CaptureDirection`。

- [ ] **Step 2: 修改 `AutoBookkeepingModule.kt`**

`captureToMap` 增加 `"direction" to capture.direction.wire`。

- [ ] **Step 3: 静态自查**

Run: `grep -n "direction" modules/auto-bookkeeping/android/src/main/java/com/jizhangben/autobookkeeping/CaptureStore.kt modules/auto-bookkeeping/android/src/main/java/com/jizhangben/autobookkeeping/AutoBookkeepingModule.kt`
Expected: 列名、`DB_VERSION = 3`、upsert、toCapture、captureToMap 均已出现。本机无法编译 Android 模块，编译校验留到最终任务（EAS 构建）。

---

### Task 3: 无障碍页面收入解析（`PaymentPageDetector`）

**Files:**
- Modify: `modules/auto-bookkeeping/rules/src/main/kotlin/com/jizhangben/autobookkeeping/rules/PaymentPageDetector.kt`
- Test: `modules/auto-bookkeeping/rules/src/test/kotlin/com/jizhangben/autobookkeeping/rules/PaymentPageDetectorTest.kt`

**Interfaces:**
- Consumes: Task 1 的 `CaptureDirection`。
- Produces: `PaymentPageDetector.detect(packageName, texts, hasEditableNode, nowMs)` 签名不变；支出分支不变，未命中时尝试收入分支并返回 `CaptureDraft(..., direction = CaptureDirection.INCOME)`；仍返回 `null` 表示不识别。

- [ ] **Step 1: 写失败测试**

`PaymentPageDetectorTest.kt` 新增（并删除现有排除用例中 `assertNull(... listOf("收款成功", "¥28.50") ...)` 这一行，因为它现在应被识别为收入）：

```kotlin
@Test
fun `wechat receipt page and red packet page are income`() {
    val receipt = PaymentPageDetector.detect(
        "com.tencent.mm",
        listOf("收款到账", "¥0.01", "已存入零钱", "微信支付"),
        false,
        1_000_000,
    )!!
    assertEquals(CaptureDirection.INCOME, receipt.direction)
    assertEquals(CaptureProvider.WECHAT, receipt.provider)
    assertEquals(1L, receipt.amountCents)
    assertEquals(Confidence.HIGH, receipt.confidence)
    assertEquals("", receipt.merchant)

    val redPacket = PaymentPageDetector.detect(
        "com.tencent.mm",
        listOf("红包", "¥5.20", "已领取", "已存入零钱"),
        false,
        1_000_000,
    )!!
    assertEquals(CaptureDirection.INCOME, redPacket.direction)
    assertEquals(520L, redPacket.amountCents)
    assertEquals("红包", redPacket.merchant)
}

@Test
fun `wechat transfer received page extracts payer and id`() {
    val d = PaymentPageDetector.detect(
        "com.tencent.mm",
        listOf("已收钱", "¥200.00", "转账", "来自 李四", "转账单号 10001073012026123100160426673187"),
        false,
        1_000_000,
    )!!
    assertEquals(CaptureDirection.INCOME, d.direction)
    assertEquals(20000L, d.amountCents)
    assertEquals("李四", d.merchant)
    assertEquals("10001073012026123100160426673187", d.externalId)
    assertEquals(1_000_000L, d.occurredAtMs)
}

@Test
fun `alipay receipt success page is income`() {
    val d = PaymentPageDetector.detect(
        "com.eg.android.AlipayGphone",
        listOf("收款成功", "¥66.00", "付款方 王五"),
        false,
        1_000_000,
    )!!
    assertEquals(CaptureDirection.INCOME, d.direction)
    assertEquals(CaptureProvider.ALIPAY, d.provider)
    assertEquals(6600L, d.amountCents)
    assertEquals("王五", d.merchant)
}

@Test
fun `income bill detail uses receipt time window`() {
    val previous = TimeZone.getDefault()
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
    try {
        val texts = listOf("账单详情", "已收款", "收款时间", "2026-12-31 09:00:00", "¥0.01", "付款方 王五")
        val nowMs = alipayTime(2026, 12, 31, 9, 10, 0)
        val fresh = PaymentPageDetector.detect("com.eg.android.AlipayGphone", texts, false, nowMs)!!
        assertEquals(CaptureDirection.INCOME, fresh.direction)
        assertEquals(Confidence.HIGH, fresh.confidence)
        assertEquals(alipayTime(2026, 12, 31, 9, 0, 0), fresh.occurredAtMs)

        val twoDays = PaymentPageDetector.detect("com.eg.android.AlipayGphone", texts, false, alipayTime(2027, 1, 2, 9, 0, 0))!!
        assertEquals(Confidence.LOW, twoDays.confidence)
        assertNull(PaymentPageDetector.detect("com.eg.android.AlipayGphone", texts, false, alipayTime(2027, 1, 8, 9, 0, 0)))
    } finally {
        TimeZone.setDefault(previous)
    }
}

@Test
fun `rejects income marketing refund and expense pages`() {
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("红包", "¥5.00", "恭喜发财", "待领取红包"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("收款到账", "¥28.50", "退款"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("微信红包", "¥5.00"), false, 1))
    assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("当前状态", "已收款", "¥28.50"), false, 1))
    assertNull(PaymentPageDetector.detect("com.eg.android.AlipayGphone", listOf("支付成功", "¥28.50", "已收款"), false, 1))
    assertEquals(
        CaptureDirection.EXPENSE,
        PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50", "收款方", "美团"), false, 1)!!.direction,
    )
    assertEquals(
        CaptureDirection.EXPENSE,
        PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "对方已收款", "¥0.01"), false, 1)!!.direction,
    )
}
```

（若 `alipayTime` 辅助函数的签名与现有测试不同，按其实际签名调整调用。）

- [ ] **Step 2: 运行确认失败**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew.bat test --offline`
Expected: 新用例失败（收入页返回 null / `direction` 不匹配）。

- [ ] **Step 3: 实现**

`PaymentPageDetector.kt`：

1. 把现有 `detect` 中 provider/editable 检查之后的整段支出逻辑原样抽成 `private fun detectExpense(provider, texts, combined, compact, nowMs): CaptureDraft?`（行为不变，返回的 `CaptureDraft` 仍用默认 `direction = EXPENSE`）；`detect` 改为：

```kotlin
if (STRONG_INCOME_SIGNALS.any { combined.contains(it) || compact.contains(it) }) {
    detectIncome(provider, texts, combined, compact, nowMs)?.let { return it }
}
detectExpense(provider, texts, combined, compact, nowMs)?.let { return it }
return detectIncome(provider, texts, combined, compact, nowMs)
```

`已收款` 不在 `STRONG_INCOME_SIGNALS` 中：支出成功页会出现「支付成功，对方已收款」，必须仍走支出分支。在 `wechat transfer received page extracts payer and id` 测试的 texts 中再加 `"转账成功"` 一项，确保强收入信号优先于支出成功词。

2. 新增常量（值按 spec 6.3）：

```kotlin
private val INCOME_WORDS = listOf("收款到账", "收款成功", "已收钱", "已收款", "已存入零钱", "已存入账户")
private val STRONG_INCOME_SIGNALS = listOf("收款到账", "收款成功", "已收钱", "已存入零钱", "已存入账户")
private val INCOME_EXCLUDED_WORDS = listOf(
    "支付成功", "付款成功", "交易成功", "支付失败", "付款失败", "转账失败", "交易失败", "交易关闭",
    "待支付", "等待付款", "确认支付", "输入密码", "退款", "优惠", "立减", "代金券", "验证码",
    "待领取", "立即领取", "活动", "当前状态", "支付时间",
)
private val INCOME_AMOUNT_LABELS = listOf("收款金额", "到账金额", "红包金额", "领取金额", "实收", "已存入")
private val INCOME_EXCLUDED_AMOUNT_LABELS = listOf("优惠", "立减", "抵扣", "积分", "返现", "代金券", "原价", "手续费", "服务费", "余额")
private val INCOME_TIME_LABELS = listOf("收款时间", "到账时间")
private val INCOME_MERCHANT_LABELS = listOf("付款方", "对方", "来自", "转账来自", "收款方")
```

3. `detectIncome(provider, texts, combined, compact, nowMs): CaptureDraft?`：

- **账单详情优先**：若 `texts` 含 `INCOME_TIME_LABELS` 任一且含 `INCOME_WORDS` 任一 → 用现有 `PAYMENT_TIME` / `ALIPAY_PAYMENT_TIME` 正则从标签同行或下一行取时间；`aged = nowMs - time`，早于 `-BILL_FUTURE_SKEW_MS` 或超过 `BILL_PENDING_WINDOW_MS` 返回 `null`；`<= BILL_AUTO_WINDOW_MS` 为 `HIGH` 否则 `LOW`；金额用 `AmountParser.extractAmountCents(texts, INCOME_AMOUNT_LABELS, INCOME_EXCLUDED_AMOUNT_LABELS)`，取不到返回 `null`。检查 `INCOME_EXCLUDED_WORDS` 前先剔除 `当前状态`/`支付时间` 两项（账单页豁免）。
- **普通成功页**：`INCOME_EXCLUDED_WORDS` 任一命中 `combined` 或 `compact` → `null`。成功条件：`INCOME_WORDS` 任一命中，或（`provider == WECHAT` 且 `compact.contains("已领取") && compact.contains("红包")`）。金额同上，微信可取不到时再试 `extractBareTwoDecimalAmount(texts)`；仍取不到返回 `null`。
- **merchant**：`extractIncomeMerchant(texts)` —— 对 `INCOME_MERCHANT_LABELS` 按「整行等于标签 / 标签+空白或冒号+值」取同行值，否则下一行；用 `isValidMerchant` 过滤；取不到时若 `compact.contains("红包")` 返回 `"红包"`，否则 `""`。
- **externalId**：复用 `extractExternalId(texts)`（在 `EXTERNAL_ID_LABELS` 增加 `"收款单号"`）。
- 返回 `CaptureDraft(source = ACCESSIBILITY, provider, confidence, amountCents, merchant, occurredAtMs = 时间或 nowMs, externalId, rawText = combined.take(500), direction = CaptureDirection.INCOME)`。

- [ ] **Step 4: 运行全部 Kotlin 测试**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew.bat test --offline`
Expected: BUILD SUCCESSFUL；原有 `PaymentPageDetectorTest` 支出用例全部通过。

---

### Task 4: 通知收入解析（`NotificationParser`）

**Files:**
- Modify: `modules/auto-bookkeeping/rules/src/main/kotlin/com/jizhangben/autobookkeeping/rules/NotificationParser.kt`
- Test: `modules/auto-bookkeeping/rules/src/test/kotlin/com/jizhangben/autobookkeeping/rules/NotificationParserTest.kt`

**Interfaces:**
- Consumes: Task 1 的 `CaptureDirection`。
- Produces: `NotificationParser.detect(packageName, title, text, nowMs)` 签名不变；支出分支先执行，未命中时尝试收入分支，收入结果 `direction = INCOME`、`confidence = LOW`、`source = NOTIFICATION`。

- [ ] **Step 1: 写失败测试**

`NotificationParserTest.kt`：把现有 `rejects income marketing otp unknown package` 中的 `收款到账 28.50 元` 断言移除（现在应识别为收入），新增：

```kotlin
@Test
fun `wechat receipt notification becomes low confidence income`() {
    val d = NotificationParser.detect("com.tencent.mm", "微信支付", "收款到账 ¥0.01", 100)!!
    assertEquals(CaptureDirection.INCOME, d.direction)
    assertEquals(CaptureProvider.WECHAT, d.provider)
    assertEquals(Confidence.LOW, d.confidence)
    assertEquals(Policy.CONFIRM, d.policy)
    assertEquals(1L, d.amountCents)
    assertEquals("", d.merchant)
}

@Test
fun `wechat red packet notification and alipay receipt income`() {
    val packet = NotificationParser.detect("com.tencent.mm", "微信支付", "红包已存入零钱 ¥5.20", 100)!!
    assertEquals(CaptureDirection.INCOME, packet.direction)
    assertEquals(520L, packet.amountCents)

    val alipay = NotificationParser.detect("com.eg.android.AlipayGphone", "支付宝", "你已收款 28.50 元", 100)!!
    assertEquals(CaptureDirection.INCOME, alipay.direction)
    assertEquals(CaptureProvider.ALIPAY, alipay.provider)
    assertEquals(2850L, alipay.amountCents)
}

@Test
fun `rejects marketing refund otp unionpay and expense notifications as income`() {
    assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "恭喜发财，立即领取红包 5 元", 1))
    assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "收款到账 ¥5.00，已退款", 1))
    assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "验证码 1234", 1))
    assertNull(NotificationParser.detect("com.unionpay", "云闪付", "收款到账 5 元", 1))
    val expense = NotificationParser.detect("com.tencent.mm", "微信支付", "支付成功，对方已收款 ¥0.01", 100)!!
    assertEquals(CaptureDirection.EXPENSE, expense.direction)
}
```

- [ ] **Step 2: 运行确认失败**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew.bat test --offline`
Expected: 新用例失败（返回 null / direction 为 EXPENSE）。

- [ ] **Step 3: 实现**

`NotificationParser.kt`：

1. 现有 `detect` 逻辑原样抽成 `private fun detectExpense(...)`；`detect` 改为 `detectExpense(...) ?: detectIncome(...)`。
2. 新增：

```kotlin
private val INCOME_WORDS = listOf("收款到账", "收款成功", "已收款", "已收钱", "收到转账", "转账到账", "已存入零钱", "红包已存入零钱")
private val INCOME_EXCLUDED_WORDS = listOf(
    "支付", "付款", "消费", "扣款", "支出", "退款", "验证码", "优惠", "立减", "代金券",
    "待领取", "立即领取", "领取", "活动", "失败", "取消",
)
private val INCOME_PREFERRED_LABELS = listOf("收款", "到账", "红包")
private val INCOME_EXCLUDED_LABELS = listOf("优惠", "立减", "抵扣", "积分", "返现", "代金券", "原价", "手续费", "服务费", "余额")
```

（红包金额本身是收入，所以 `INCOME_EXCLUDED_LABELS` 不排除「红包」。）

3. `detectIncome(packageName, title, text, nowMs): CaptureDraft?`：
- `provider = PackageProviders.forPackage(packageName) ?: return null`；仅 `WECHAT` / `ALIPAY` 允许，其余（`UNIONPAY`、`BANK`）返回 `null`。
- `genericTitle = isGenericTitle(cleanTitle)`；`scanned = if (genericTitle) cleanText else combined`。
- `INCOME_EXCLUDED_WORDS.any { scanned.contains(it) }` → `null`；`INCOME_WORDS.none { scanned.contains(it) }` → `null`。
- 金额：`AmountParser.extractAmountCents(listOf(combined), INCOME_PREFERRED_LABELS, INCOME_EXCLUDED_LABELS) ?: return null`。
- `merchant = if (genericTitle) "" else cleanTitle`。
- 返回 `CaptureDraft(NOTIFICATION, provider, Confidence.LOW, amountCents, merchant, nowMs, "", combined.take(500), direction = CaptureDirection.INCOME)`。

注意标题「微信支付」是通用标题，`scanned` 只取正文，避免标题里的「支付」触发排除词。

- [ ] **Step 4: 运行全部 Kotlin 测试**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew.bat test --offline`
Expected: BUILD SUCCESSFUL。

---

### Task 5: JS 数据模型与 `SCHEMA_VERSION 4` 迁移

**Files:**
- Modify: `src/db/types.ts`
- Modify: `src/db/schema.ts`
- Modify: `__tests__/db/schema.test.ts`
- Modify: `__tests__/db/autoCaptures.test.ts`（`capture()` 工厂加默认 `direction: 'expense'`）

**Interfaces:**
- Produces:
  - `src/db/types.ts`：`export type CaptureDirection = 'expense' | 'income';`；`AutoCapture` 增加 `direction: CaptureDirection`。
  - `src/db/schema.ts`：`SCHEMA_VERSION = 4`；新库 `auto_captures` 含 `direction TEXT NOT NULL DEFAULT 'expense' CHECK(direction IN ('expense','income'))`；v3→v4 迁移回填 `'expense'`。

- [ ] **Step 1: 写失败测试**

`__tests__/db/schema.test.ts` 新增：

```ts
test('v3 升级到 v4 给旧 auto_captures 补默认 direction=expense', async () => {
  const db = makeTestDb();
  await db.execAsync(`
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL, type TEXT NOT NULL, sort_order INTEGER NOT NULL, is_builtin INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE transactions (id TEXT PRIMARY KEY, type TEXT NOT NULL, amount_cents INTEGER NOT NULL, category_id TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', occurred_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE auto_captures (
      id TEXT PRIMARY KEY, source TEXT NOT NULL, channels TEXT NOT NULL, provider TEXT NOT NULL,
      confidence TEXT NOT NULL, policy TEXT NOT NULL, status TEXT NOT NULL, amount_cents INTEGER NOT NULL,
      merchant TEXT NOT NULL DEFAULT '', occurred_at_ms INTEGER NOT NULL, external_id TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL DEFAULT '', transaction_ref TEXT, created_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL
    );
    INSERT INTO auto_captures VALUES ('c1','accessibility','accessibility','wechat','high','auto','imported',2850,'美团',1,'','','tx',1,1);
    PRAGMA user_version = 3;
  `);

  await migrate(db);

  expect(await db.getFirstAsync<{ direction: string }>("SELECT direction FROM auto_captures WHERE id='c1'")).toEqual({ direction: 'expense' });
  await db.runAsync(
    "INSERT INTO auto_captures (id, source, channels, provider, confidence, policy, status, amount_cents, merchant, occurred_at_ms, external_id, raw_text, transaction_ref, created_at_ms, updated_at_ms, direction) VALUES ('c2','notification','notification','wechat','low','confirm','pending',520,'',2,'','',NULL,2,2,'income')",
  );
  expect(await db.getFirstAsync<{ direction: string }>("SELECT direction FROM auto_captures WHERE id='c2'")).toEqual({ direction: 'income' });
  const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  expect(v?.user_version).toBe(SCHEMA_VERSION);
  db.close();
});
```

`__tests__/db/autoCaptures.test.ts`：`capture()` 工厂对象字面量加 `direction: 'expense'`。

- [ ] **Step 2: 运行确认失败**

Run: `npx jest __tests__/db/schema.test.ts`
Expected: 失败（`SCHEMA_VERSION` 仍为 3、无 `direction` 列）。

- [ ] **Step 3: 实现**

- `src/db/types.ts`：加 `CaptureDirection`，`AutoCapture` 加 `direction: CaptureDirection`（放在 `status` 之后、`amount_cents` 之前即可，注意与 SQL 列顺序无关，查询用 `SELECT *` 按名映射）。
- `src/db/schema.ts`：`SCHEMA_VERSION = 4`；`CREATE_AUTO_CAPTURES` 增加 `direction TEXT NOT NULL DEFAULT 'expense' CHECK(direction IN ('expense','income'))`；`migrate` 增加：

```ts
if (version < 4) {
  await txn.execAsync(
    "ALTER TABLE auto_captures ADD COLUMN direction TEXT NOT NULL DEFAULT 'expense' CHECK(direction IN ('expense','income'))",
  );
}
```

若测试 SQLite 拒绝带 CHECK 的 ADD COLUMN，迁移改为不带 CHECK 的 `ADD COLUMN direction TEXT NOT NULL DEFAULT 'expense'`，新建表保留 CHECK。

- [ ] **Step 4: 运行测试**

Run: `npx jest __tests__/db/schema.test.ts __tests__/db/autoCaptures.test.ts`
Expected: 全部通过（此步 `autoCaptures.ts` 插入语句尚未写 `direction`，测试因默认值仍应通过；如 `insertAutoCapture` 显式列名不匹配导致失败，把 `direction` 写入留到 Task 7 之前先在本任务补齐 `insertAutoCapture` 的列与参数）。

---

### Task 6: JS 判重方向隔离与收入分类建议

**Files:**
- Modify: `src/lib/autoCapture.ts`
- Test: `__tests__/lib/autoCapture.test.ts`

**Interfaces:**
- Produces:
  - `PaymentIdentity` 增加 `direction: CaptureDirection`。
  - `isSamePayment(a, b)`：`direction` 不同返回 `false`（其余规则不变）。
  - `suggestCategoryId(merchant: string, rawText = '', direction: CaptureDirection = 'expense'): string`：支出 → `'exp-other'`；收入 → `merchant` 或 `rawText` 含「红包」返回 `'inc-redpacket'`，否则 `'inc-other'`。

- [ ] **Step 1: 写失败测试**

`__tests__/lib/autoCapture.test.ts` 新增（并给已有 `isSamePayment` 用例的 identity 对象补 `direction: 'expense' as const`，否则 TS 报错）：

```ts
test('同额同时间不同方向不算同一笔付款', () => {
  const expense = { provider: 'wechat' as const, amountCents: 520, occurredAtMs: 1_000_000, externalId: '', merchant: '', direction: 'expense' as const };
  const income = { ...expense, direction: 'income' as const };
  expect(isSamePayment(expense, income)).toBe(false);
  expect(isSamePayment(income, { ...income, occurredAtMs: 1_000_500 })).toBe(true);
  // 收入与银行短信（方向不同）也不互相消重
  expect(isSamePayment({ ...expense, provider: 'bank' }, income)).toBe(false);
  expect(isSamePayment({ ...income, provider: 'wechat' }, { ...income, provider: 'bank' })).toBe(true);
});

test('收入默认分类：红包与其余收入，支出仍归其他', () => {
  expect(suggestCategoryId('美团', '美团外卖', 'expense')).toBe('exp-other');
  expect(suggestCategoryId('', '微信红包 已存入零钱', 'income')).toBe('inc-redpacket');
  expect(suggestCategoryId('红衣', '', 'income')).toBe('inc-redpacket');
  expect(suggestCategoryId('李四', '已收钱 ¥200.00', 'income')).toBe('inc-other');
  expect(suggestCategoryId('', '', 'income')).toBe('inc-other');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx jest __tests__/lib/autoCapture.test.ts`
Expected: 新用例失败（方向未参与判重；`suggestCategoryId` 忽略方向）。

- [ ] **Step 3: 实现**

`src/lib/autoCapture.ts`（从 `../db/types` 引入 `CaptureDirection`）：

```ts
export function isSamePayment(a: PaymentIdentity, b: PaymentIdentity): boolean {
  if (a.direction !== b.direction) return false;
  // 以下保持现有 provider 兼容、金额、时间窗、单号、商户比较
}
```

```ts
export function suggestCategoryId(
  merchant: string,
  rawText = '',
  direction: CaptureDirection = 'expense',
): string {
  if (direction === 'expense') return 'exp-other';
  return `${merchant}\n${rawText}`.includes('红包') ? 'inc-redpacket' : 'inc-other';
}
```

- [ ] **Step 4: 运行测试**

Run: `npx jest __tests__/lib/autoCapture.test.ts`
Expected: 全部通过。

---

### Task 7: JS 同步、镜像表与确认入账按方向写入

**Files:**
- Modify: `src/autoBookkeeping/types.ts`（`NativeCapture` 加 `direction: CaptureDirection`）
- Modify: `src/db/autoCaptures.ts`
- Modify: `src/autoBookkeeping/sync.ts`
- Test: `__tests__/autoBookkeeping/sync.test.ts`
- Test: `__tests__/db/autoCaptures.test.ts`

**Interfaces:**
- Consumes: Task 5 的 `CaptureDirection` / `AutoCapture.direction`；Task 6 的 `isSamePayment` / `suggestCategoryId`。
- Produces:
  - `NativeCapture.direction: CaptureDirection`（与原生 map 键 `"direction"` 对应）。
  - `insertAutoCapture` 写 `direction`；`AutoCaptureSourcePatch` 与 `updateAutoCaptureSource` 增加 `direction: CaptureDirection`。
  - `confirmPendingCapture` 写入 `transactions.type = row.direction`。
  - `syncCaptures`：高置信收入自动入账 `type = 'income'`、分类 `inc-redpacket` / `inc-other`；低置信收入 `pending`。

- [ ] **Step 1: 写失败测试**

`__tests__/autoBookkeeping/sync.test.ts`：`cap()` 工厂加 `direction: 'expense'` 默认；新增：

```ts
test('高置信收入自动入账并按红包/其他收入分类', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('r1', { source: 'accessibility', direction: 'income', amountCents: 520, merchant: '红包', rawText: '红包 已领取 已存入零钱', confidence: 'high', policy: 'auto' }),
    cap('r2', { source: 'accessibility', direction: 'income', amountCents: 20000, merchant: '李四', rawText: '已收钱 来自 李四', confidence: 'high', policy: 'auto', occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(2);
  const rows = await listTransactions(db, {});
  expect(rows.find((r) => r.note === '红包')).toMatchObject({ type: 'income', category_id: 'inc-redpacket', amount_cents: 520 });
  expect(rows.find((r) => r.note === '李四')).toMatchObject({ type: 'income', category_id: 'inc-other', amount_cents: 20000 });
  expect(await getAutoCapture(db, 'r1')).toMatchObject({ direction: 'income', status: 'imported' });
  db.close();
});

test('低置信收入进入待确认', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('r1', { source: 'notification', channels: 'notification', direction: 'income', confidence: 'low', policy: 'confirm', merchant: '', rawText: '收款到账 ¥5.20' }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result).toEqual({ insertedTransactions: 0, changed: true });
  expect(await getAutoCapture(db, 'r1')).toMatchObject({ status: 'pending', direction: 'income' });
  expect(await listTransactions(db, {})).toHaveLength(0);
  db.close();
});

test('同额同时间的收入与支出各自入账，不互判重复', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('e1', { provider: 'wechat', direction: 'expense', amountCents: 520, merchant: '美团' }),
    cap('r1', { provider: 'wechat', direction: 'income', amountCents: 520, merchant: '红包', source: 'accessibility', occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(2);
  const rows = await listTransactions(db, {});
  expect(rows.map((r) => r.type).sort()).toEqual(['expense', 'income']);
  db.close();
});
```

`__tests__/db/autoCaptures.test.ts` 新增：

```ts
test('确认收入待确认记录写入 income 流水，且不与同额已入账支出判重', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-exp', {
    status: 'imported', confidence: 'high', policy: 'auto', transaction_ref: 'tx-expense',
    provider: 'wechat', direction: 'expense', amount_cents: 520, occurred_at_ms: T1,
  }));
  await insertAutoCapture(db, capture('cap-income', {
    source: 'notification', channels: 'notification', provider: 'wechat', direction: 'income',
    amount_cents: 520, merchant: '', occurred_at_ms: T1 + 3_000,
  }));

  const txId = await confirmPendingCapture(db, 'cap-income', 'inc-redpacket', '2026-12-31T10:00:00Z');

  expect(txId).not.toBe('');
  const tx = await db.getFirstAsync<{ type: string; category_id: string; amount_cents: number }>(
    'SELECT type, category_id, amount_cents FROM transactions WHERE id = ?', [txId]);
  expect(tx).toEqual({ type: 'income', category_id: 'inc-redpacket', amount_cents: 520 });
  expect(await getAutoCapture(db, 'cap-income')).toMatchObject({ status: 'confirmed', transaction_ref: txId });
  db.close();
});
```

并更新该文件中直接调用 `insertAutoCapture` 的对象字面量补 `direction: 'expense'`（或依赖 `capture()` 工厂）。`sync.test.ts` 中直接书写完整捕获对象的几处（`clearDeviceAutoCaptures`、`clearNativeAutoCaptures` 等用例）同样补 `direction: 'expense'`。

- [ ] **Step 2: 运行确认失败**

Run: `npx jest __tests__/autoBookkeeping/sync.test.ts __tests__/db/autoCaptures.test.ts`
Expected: 新用例失败（收入被写成 expense / 分类是 exp-other / 判重把收入当重复）。

- [ ] **Step 3: 实现**

- `src/autoBookkeeping/types.ts`：`NativeCapture` 增加 `direction: CaptureDirection`（从 `../db/types` 引入）。
- `src/db/autoCaptures.ts`：
  - `insertAutoCapture` 列清单和参数加 `direction`（位于 `status` 附近，与其余列对应即可）。
  - `AutoCaptureSourcePatch` 加 `direction: CaptureDirection`；`updateAutoCaptureSource` 的 SET 与参数加 `direction = ?`。
  - `confirmPendingCapture` 的 `insertTransaction` 用 `type: row.direction`；该函数内传给 `isSamePayment` 的两个 identity 对象补上 `direction: other.direction` / `direction: row.direction`（Task 6 后 `direction` 是必填字段）。
- `src/autoBookkeeping/sync.ts`：
  - `toIdentity` / `toIncomingIdentity` 加 `direction`。
  - `mirrorRow` 加 `direction: capture.direction`；`sourceChanged` 比较 `existing.direction !== capture.direction`；`updateAutoCaptureSource` 调用传入 `direction: capture.direction`。
  - `pickCategoryId(db, capture)`：`const type = capture.direction; const categories = await listCategories(db, type);` 建议 `suggestCategoryId(capture.merchant, capture.rawText, capture.direction)`；回退 `type === 'income' ? 'inc-other' : 'exp-other'` 再回退 `categories[0].id`。
  - `insertAutoTransaction`：`type: capture.direction`。

- [ ] **Step 4: 运行测试**

Run: `npx jest __tests__/autoBookkeeping/sync.test.ts __tests__/db/autoCaptures.test.ts`
Expected: 全部通过。

---

### Task 8: 待确认页与自动记账页展示方向

**Files:**
- Modify: `src/app/pending.tsx`
- Modify: `src/app/auto-bookkeeping.tsx`

**Interfaces:**
- Consumes: `AutoCapture.direction`、`listCategories(db, 'expense' | 'income')`、`suggestCategoryId(merchant, rawText, direction)`。

- [ ] **Step 1: 修改 `src/app/pending.tsx`**

- 状态 `categories` 改为 `{ expense: Category[]; income: Category[] }`（或两个状态数组）；`load()` 同时 `listCategories(db, 'expense')` 与 `listCategories(db, 'income')`。
- `pickDefaultCategory(categories, capture)` 使用 `capture.direction` 对应的分类数组和 `suggestCategoryId(capture.merchant, capture.raw_text, capture.direction)`；回退 `capture.direction === 'income' ? 'inc-other' : 'exp-other'`，再回退该方向第一个分类。
- 卡片顶行 `sourceLabel` 旁增加方向标签：`capture.direction === 'income'` 时显示「收入」（文字色 `theme.income`，样式可复用 badge）；支出保持现状。
- 选择分类弹层 `CategoryGrid` 使用 `capture.direction` 对应的分类数组（`editing` 需记录 `direction` 或通过 `captureId` 查对应捕获）。

- [ ] **Step 2: 修改 `src/app/auto-bookkeeping.tsx`**

- 顶部说明文案改为「只在本机识别微信 / 支付宝的支付与收款页面、支付通知，不会上传数据。…」。
- 「最近识别」行次行文字：`{capture.direction === 'income' ? '收入' : '支出'} · {sourceLabel(capture.source)} · {formatCaptureTime(capture.occurred_at_ms)}`；收入行金额前可显示 `+`（可选，保持样式一致）。

- [ ] **Step 3: 验证**

Run: `npx tsc --noEmit`
Expected: 通过（无类型错误）。
说明：项目没有界面单元测试，界面改动在最终任务真机验收。

---

### Task 9: 全量验证与真机验收清单

**Files:** 无新增代码，只跑验证。

- [ ] **Step 1: JS 全量测试与类型检查**

Run:
```bash
cd /d/orca/记账本 && npx jest && npx tsc --noEmit
```
Expected: 所有套件通过，`tsc` 退出码 0。

- [ ] **Step 2: Kotlin 规则测试**

Run: `cd tools/auto-bookkeeping-rules-test && ./gradlew.bat test --offline`
Expected: BUILD SUCCESSFUL，0 failures。

- [ ] **Step 3: 静态检查原生改动**

Run: `grep -rn "direction" modules/auto-bookkeeping/android/src/main/java` 与 `grep -n "DB_VERSION" modules/auto-bookkeeping/android/src/main/java/com/jizhangben/autobookkeeping/CaptureStore.kt`
Expected: `CaptureStore` 表结构/upsert/toCapture/onUpgrade、`AutoBookkeepingModule.captureToMap` 均包含 direction，版本为 3。

- [ ] **Step 4: 真机验收（需用户用 EAS 重新构建 APK 后执行）**

按 spec 6.8：
- 红包 / 收款到账页与通知 → 收入记录，分类「红包」。
- 好友转账确认收款页与通知 → 收入记录，分类「其他收入」。
- 支付宝收款页 / 通知 → 收入记录，分类「其他收入」。
- 支出扫码 / 转账发出行为不变；旧数据升级后仍为支出。
- 同笔收款同时命中页面与通知只生成一条收入。

未执行真机验收前，只能声明单元/规则测试通过，不能声明端到端已可用。
