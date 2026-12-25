# 记账本 App · 实时自动记账设计（无障碍 + 通知/短信）

日期：2026-12-25
状态：待确认（2026-12-25）

## 1. 意图与原因

用户平时主要用微信支付，手动记账麻烦；之前担心“只监听通知”不可靠。调研 GitHub 上的自动记账实现后，确定采用两条互补渠道：

- **A · 无障碍读取支付成功页**：监听微信 / 支付宝支付成功页，直接读取页面文字，识别“支付成功 + 金额 + 商户 + 订单号”。这是主渠道。
- **B · 通知监听（+ 可选短信）**：监听微信支付 / 支付宝 / 云闪付 / 银行类通知，以及可选的银行消费短信，作为兜底和补充。

用户在两条路线之间选择了 **A + B 结合**，并选择了 **分级处理** 的入账方式：支付成功页识别到的高置信记录直接入账；通知 / 短信识别的低置信记录进入“待确认”列表，由用户确认后再写入账本。

## 2. 目标 / 非目标 / 反目标

### 目标

- Android 上实时、自动地记录 **支出**：
  - 无障碍读取微信 / 支付宝支付成功页（高置信，自动入账）
  - 通知监听（低置信，待确认）
  - 短信识别（可选、默认关闭；低置信，待确认）
- 同一笔支付同时被 A、B 命中时，合并为一条记录，不重复入账
- App 进程被系统杀掉时，原生服务仍能识别并暂存在本机；用户下次打开 App 时同步进账本
- 新增“自动记账”设置页（权限状态、渠道开关、最近捕获）和“待确认”页（确认 / 改分类 / 忽略）
- 首页在有待确认记录时显示入口
- 只在本机处理与保存，不联网上传
- 保持奶油纸本视觉风格、深色模式与既有功能 / 测试不回归

### 非目标

- 不使用 Root、Xposed、LSPosed、LSPatch
- 首版不做截图与 OCR（不打包 OCR 模型与运行库）
- 首版不自动识别收入（收款、红包、退款、到账等）
- 不做 AI 自动分类、云端解析
- 不做 iOS / Web 的自动记账（仅 Android；其他平台显示不可用）
- 不把自动捕获队列、原生开关写入 JSON 备份
- 不做后台 Headless JS 或 React Native 后台任务

### 反目标

- 误把“待支付 / 支付失败 / 输入密码 / 优惠金额 / 收入”页面当作成功支出自动入账
- 同一笔支付被无障碍和通知各记一次
- 用户不知道自动记账已开启 / 未开启，或不知道权限被系统收回
- 破坏现有的提醒、备份恢复、清空流水、恢复出厂行为
- 把只在安装包（EAS build）里可用的功能做成 Expo Go 里“看起来能用、实际不工作”

## 3. 约束

- 项目是 **Expo SDK 58 托管模式**（无 `android/` 目录），没有现成的 Expo API 可监听其他 App 通知或读取无障碍节点。
  - 需要新增本地 Expo 原生模块 `modules/auto-bookkeeping/`，用 Kotlin 实现 Android 服务与解析引擎。
  - 本地模块需要重新做原生构建（EAS preview 出新的 APK）；**Expo Go 不包含该模块**，自动记账只在安装新 APK / development build 后可用。JS 侧（同步、镜像表、待确认逻辑）仍可用 Jest 测试。
  - 原生 Service / Receiver 声明放在本地模块的 `AndroidManifest.xml` 与 `res/xml` 中，随 Gradle manifest merge 进入 App；不手写或提交 `android/` 目录。
- 只使用 Android 系统 API：
  - `AccessibilityService`（节点文本读取）
  - `NotificationListenerService`（通知读取）
  - `BroadcastReceiver` + `RECEIVE_SMS`（可选短信）
  - `SQLiteOpenHelper` / `SharedPreferences`
  - 不引入第三方原生库（不含 OCR、Shizuku、Xposed）；开发期的纯 JVM 测试工具链不打包进 APK
- 沿用现有数据约束：
  - 金额以“分”为单位的整数
  - 交易日 `occurred_at` 是本地 `YYYY-MM-DD`，不能用 UTC / `toISOString`
  - 数据库通过 `DB` 接口访问，测试用 Node `node:sqlite`
- 微信 / 支付宝页面结构可能随版本变化，识别规则需要可快速修改并配单元测试；不保证所有版本 / 所有支付场景都能识别。
- 自动记账需要用户在系统设置中手动授权无障碍 / 通知使用权；App 不尝试自动开启（不使用 Root / Shizuku 改设置）。
- 只面向自用安装 APK，不考虑应用商店上架政策。

## 4. 方案对比（已选定 A + B，分级入账）

- **A · 无障碍读取支付成功页**：不 Root、不依赖通知；只识别用户实际展示过的支付成功页。成本是需要原生无障碍服务，页面结构变化会影响识别。
- **B · 通知监听 + 短信**：轻量，但微信支付并不可靠（常不带金额的通知、可被用户关闭、厂商限制），单独使用漏报明显；用户此前也认为通知监听不可靠。
- **C · Root / Xposed / LSPosed**：最准最全，但需要 Root 或修改微信 / 支付宝安装包，维护风险高，不适合本项目。
- **选定 A + B**：A 负责主路径，B 覆盖 A 漏掉的场景（例如用户快速离开成功页、只看到支付通知、银行卡短信），两条渠道共用一个去重 / 合并引擎。只靠 B 不划算，只靠 A 覆盖不足。
- **入账策略（用户已选“分级处理”）**：
  - 支付成功页（无障碍）→ 高置信 → 直接入账
  - 通知 / 短信 → 低置信 → 待确认列表

## 5. 已确定的决定

| 问题 | 决定 |
|---|---|
| 入账策略 | 分级处理：高置信直接入账；低置信待确认 |
| 首版支持的金额方向 | 仅支出（expense） |
| 无障碍识别范围 | 微信、支付宝的支付成功页 |
| 通知监听范围 | 首版内置白名单：微信、支付宝、云闪付；代码中可扩展，不提供增删白名单 UI |
| 短信 | 可选渠道，默认关闭；开启时申请 `RECEIVE_SMS` 权限 |
| OCR | 首版不做；不申请截图权限，不增加 OCR 依赖 |
| 无损兼容微信节点 | 无障碍服务使用开源项目验证过的兼容入口类名（见 6.3） |
| 原生数据存储 | 独立的原生 SQLite 队列（保留 30 天 / 最多 500 条），与 `jizhang.db` 隔离 |
| JS 侧存储 | `jizhang.db` 升级到 v2，新增 `auto_captures` 镜像表 |
| 自动分类 | 轻量关键词映射到内置支出分类；无命中时用“其他”（`exp-other`）；待确认页面可改分类 |
| 自动入账的备注 | 有商户用商户名；否则用渠道名（微信支付 / 支付宝 / 云闪付 / 短信消费） |
| 后台提示 | 首版不额外发系统通知；App 前台时页面即时刷新，后台捕获的在下次打开 / 回前台时同步 |
| 备份 | JSON 备份不包含自动捕获记录与原生开关；恢复 / 清空 / 恢复出厂时清掉本地捕获队列 |

---

## 6. 详细设计

### 6.1 总体结构

```
微信/支付宝支付成功页 ──> AccessibilityService ─┐
微信/支付宝/云闪付通知 ──> NotificationListener ─┼─> CaptureEngine ──> CaptureStore (原生 SQLite 队列, 30天)
银行消费短信 ───────────> SmsReceiver            ┘   (过滤/解析/合并)     │
                                                                          │ 原生事件 onCapture
                                                                          │ 或 App 打开/回前台
                                                                          ▼
                                                              JS syncCaptures(db)
                                                                          │ upsert auto_captures 镜像
                                                                          ├─ high → 写入 transactions
                                                                          └─ low  → pending（待确认）
                                                                          ▼
                                                         首页待确认入口 / 待确认页 / 自动记账设置页
```

- 采集、解析、合并、暂存全部在原生层完成，App 进程被杀时服务仍可工作。
- 入账策略、分类建议、待确认交互全部在 JS 层完成；原生层不直接写 `jizhang.db`，避免与 expo-sqlite 的迁移和事务并发耦合。
- App 存活时，原生模块发 `onCapture` 事件，JS 立即同步；App 未存活时只写原生队列，下次启动 / 回前台时补同步。

### 6.2 本地 Expos 模块与原生层

目录：

```
modules/auto-bookkeeping/
  expo-module.config.json       # platforms: ["android"]；声明 Android 模块类
  index.ts                      # 可选 JS 入口；项目实际使用 src/autoBookkeeping/native.ts 包装
  android/src/main/AndroidManifest.xml
  android/src/main/res/xml/auto_accessibility_service.xml
  android/src/main/java/.../
    AutoBookkeepingModule.kt          # Expo Module：状态、开关、读取队列、清空、发送事件
    AutoBookkeepingPreferences.kt     # SharedPreferences：渠道开关
    CaptureStore.kt                   # SQLiteOpenHelper：原生捕获队列
    CaptureEngine.kt                  # 解析入口 + 合并 / 去重（纯逻辑，便于单元测试）
    PaymentPageDetector.kt            # 支付成功页文字判定与字段提取
    NotificationParser.kt             # 通知解析
    SmsParser.kt                      # 银行消费短信解析
    AutoNotificationListenerService.kt
    AutoSmsReceiver.kt
    com/google/android/accessibility/selecttospeak/SelectToSpeakService.kt  # 无障碍兼容入口
```

**原生模块 JS API（以 `src/autoBookkeeping/native.ts` 包装，非 Android 或模块不存在时返回安全默认值）：**

```ts
type Channel = 'accessibility' | 'notification' | 'sms';

interface AutoStatus {
  available: boolean;
  accessibilityEnabled: boolean;      // 系统无障碍权限是否已授权
  notificationListenerEnabled: boolean;
  smsPermissionGranted: boolean;
  channelPrefs: Record<Channel, boolean>; // 本 App 的渠道偏好开关（与系统权限分开）
}

getStatus(): Promise<AutoStatus>
setChannel(channel: Channel, enabled: boolean): Promise<void>
requestSmsPermission(): Promise<boolean>     // 系统运行时权限弹窗；不弹出跳到别处
openSystemSettings(target: 'accessibility' | 'notification' | 'appDetails'): Promise<void>
getCaptures(): Promise<NativeCapture[]>   // 返回原生队列中未过期记录（幂等，可反复拉取）
clearCaptures(): Promise<void>            // 清空原生队列
resetPreferences(): Promise<void>         // 恢复默认渠道偏好
onCapture(listener: () => void): () => void  // App 存活时的“有新捕获”通知
```

**有效开启的定义（权限与开关的关系）：**

- `有效 = 渠道偏好为 true && 系统权限已授权`。设置页的 Switch 与入口摘要一律反映**有效状态**，不直接显示渠道偏好；避免“开关看着开着、实际收不到任何事件”。
- 渠道偏好默认：`accessibility=true`、`notification=true`、`sms=false`。
- **无障碍 / 通知监听**：用户把 Switch 从关拨到开时，先把渠道偏好写为 `true`，再检查系统权限；未授权则提示并打开对应系统设置。用户从系统设置返回后刷新状态：若已授权，Switch 自动变为开（有效）；若未授权则仍显示关（偏好保留 true，用户下次点击仍会去设置）。已授权时把 Switch 关掉 → 把渠道偏好写为 `false`（系统权限保持，但服务忽略事件）。
- **短信**：打开 Switch 时先调用 `requestSmsPermission()`；授权成功才把偏好写为 `true` 并显示开，拒绝则偏好保持 `false`、Switch 保持关。已授权后关闭 Switch → 偏好写 `false`。
- 入口摘要：至少一个渠道处于有效状态 → `已开启`；否则 `未开启`；有待确认记录时追加 `· 待确认 N 笔`。用户可进入页面看到每个渠道的“系统权限已授权 / 未授权”状态与独立开关。

- 无障碍列表与通知监听权限状态用系统 API 实时查询（`Settings.Secure` / `AccessibilityManager` / `NotificationManagerCompat.getEnabledListenerPackages`），不做缓存。
- 短信权限用 `checkSelfPermission(RECEIVE_SMS)`；开启短信渠道时用 `requestSmsPermission()` 弹系统权限框，拒绝则不开启渠道并保持开关关闭。
- 打开系统设置使用：
  - 无障碍：`Settings.ACTION_ACCESSIBILITY_SETTINGS`
  - 通知使用权：`android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS`
  - 应用详情：`Settings.ACTION_APPLICATION_DETAILS_SETTINGS`（用于后台运行提示）
- 渠道偏好存原生 `SharedPreferences`，默认 `accessibility=true`、`notification=true`、`sms=false`。不写入 `settings` 表 / JSON 备份（属于设备侧权限配置）。有效状态的规则见上方 API 说明。

**原生队列 `auto_capture.db` 的 `captures` 表：**

| 字段 | 说明 |
|---|---|
| `id TEXT PRIMARY KEY` | UUID；同一笔合并后 id 保持不变 |
| `source TEXT` | 主来源：`accessibility` / `notification` / `sms` |
| `channels TEXT` | 已命中渠道，逗号分隔（合并后可能是多个） |
| `provider TEXT` | `wechat` / `alipay` / `unionpay` / `bank` / `other` |
| `direction TEXT` | 固定 `expense`（首版） |
| `confidence TEXT` | `high` / `low` |
| `policy TEXT` | `auto` / `confirm`（由 confidence 推导） |
| `amount_cents INTEGER` | 必填，> 0 |
| `merchant TEXT` | 可为空 |
| `occurred_at_ms INTEGER` | 识别到支付的时间（epoch ms） |
| `external_id TEXT` | 订单号 / 交易单号，可为空 |
| `raw_text TEXT` | 截断到 500 字符，用于本地排查 |
| `created_at_ms INTEGER` / `updated_at_ms INTEGER` | 队列内时间 |

- 每次写入时清理超过 30 天或超出最近 500 条的旧记录。
- 合并 / 去重时先查最近 2 分钟内同 `provider`、同 `direction`、同 `amount_cents` 的记录；`id` 保持不变并更新 `updated_at_ms`、`channels`、缺失字段。
- JS 每次同步都拉取全量未过期队列（通常很少），靠 `id` 幂等 upsert；不需要 ack 协议。原生保留 30 天足以覆盖晚到的合并事件。

### 6.3 无障碍支付成功页识别（A 渠道）

**服务与权限：**

- 服务类使用兼容入口 `com.google.android.accessibility.selecttospeak.SelectToSpeakService`（huayoupu-ledger 与 AutoAccounting 都验证过：部分微信支付成功页在普通类名下只返回空节点，改用该类名后能读到完整节点；不引入 Google 代码，用户看到的服务名仍是“记账本 · 自动记账”）。若后续微信改变行为导致失效，作为已知风险记录；不改成其他绕过方式。
- 无障碍配置 XML：
  - `android:accessibilityEventTypes` = window state / window content / windows changed
  - `android:canRetrieveWindowContent="true"`
  - `android:packageNames="com.tencent.mm,com.eg.android.AlipayGphone"`（系统层面只投递这两个包的事件）
  - `android:accessibilityFeedbackType="feedbackGeneric"`、`android:notificationTimeout="300"`
- `onAccessibilityEvent`：
  - 渠道开关关闭 → 直接忽略
  - 包名必须是微信或支付宝
  - 主动窗口内容变化 300ms 防抖；`rootInActiveWindow` 为空时跳过（不重试轰炸）
  - 页面节点收集最多 150 个、深度 30；收集 `text` 与 `contentDescription`；同时检查是否存在 `isEditable` 节点

**判定规则（`PaymentPageDetector`）：**

1. **排除可编辑页面**：存在可编辑节点，或文本包含“请输入支付密码 / 输入密码 / 确认支付 / 确认付款” → 跳过。
2. **成功状态**：文本中必须出现以下之一：`支付成功`、`付款成功`、`交易成功`、`转账成功`。
3. **失败 / 非支出排除**：文本出现以下任一 → 跳过：
   - 支付类：`支付失败`、`付款失败`、`转账失败`、`交易失败`、`交易关闭`、`待支付`、`等待付款`、`已退款`、`退款中`、`退款成功`
   - 收入 / 红包类：`收款成功`、`收款到账`、`已收款`、`到账`、`入账`、`红包`
4. **金额提取**：
   - 金额模式：`[¥￥]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)` 或 `([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*元`
   - 行内含 `优惠 / 立减 / 抵扣 / 红包 / 积分 / 返现 / 代金券 / 原价` 的金额不作为候选
   - 优先取带 `实付 / 支付金额 / 付款金额 / 转账金额 / 交易金额` 标签的金额
   - 候选去重后必须唯一；多个不同金额且无法消歧 → 跳过，不猜
   - 转换为“分”（字符串 / BigDecimal 处理，不用浮点）
5. **商户提取**（尽量）：
   - 在 `商户 / 收款方 / 收款商户 / 商品说明 / 交易对象 / 对方账户 / 付款给 / 转账给` 等标签的同一行或下一行取值
   - 取不到时留空，由通知 / 后续处理补充；不把“支付”“成功”“金额”等通用词当商户
6. **订单号提取**（尽量）：
   - 在 `交易单号 / 转账单号 / 订单号 / 订单编号 / 支付宝交易号 / 交易号` 标签附近提取 `[0-9A-Za-z]{16,64}`
7. **时间**：支付成功页通常不显示时间，使用事件发生时刻（`now`）。

**重复抑制：**

- 对收集到的文本做归一化签名（去空格、金额/数字归一化），同一包名 + 同一签名在 10 秒内只处理一次；真正的跨渠道合并在 CaptureEngine 完成。

**已知限制：**

- 首版不截图 / 不 OCR，因此只依赖节点文字；若某版本微信 / 支付宝成功页节点文本为空且兼容入口也无效，就无法从该页面捕获，B 渠道仍可产生待确认记录。
- 微信更新可能改变文案或页面结构，导致漏识别或误识别；规则集中且配单测，便于更新。

### 6.4 通知监听（B 渠道之一）

**服务：**

- `AutoNotificationListenerService extends NotificationListenerService`
- 渠道开关关闭 → 忽略；`onListenerDisconnected` 且渠道开启时调用 `requestRebind(ComponentName(...))`
- 只处理内置包名白名单：
  - `com.tencent.mm`（微信）
  - `com.eg.android.AlipayGphone`（支付宝）
  - `com.unionpay`（云闪付）
- 跳过 `isOngoing`、group summary 通知
- 读取 `EXTRA_TITLE`；正文优先 `EXTRA_BIG_TEXT` → `EXTRA_TEXT` → `EXTRA_TEXT_LINES` 拼接

**解析（`NotificationParser`）：**

- 合并成一段文本后：
  - 必须含支出词：`支付`、`付款`、`消费`、`扣款`、`支出`、`已支付`、`付款成功`
  - 出现以下任一则跳过：`收款`、`到账`、`入账`、`收到`、`红包`、`退款`、`优惠`、`立减`、`代金券`、`领取`、`验证码`
  - 金额规则与 6.3 相同的 `¥/￥/元` 提取；必须唯一且 > 0
  - 商户：仅当通知标题是具体商户名时才写入 `merchant`；标题为空、是 App 名或通用词（`微信`、`微信支付`、`微信收款助手`、`支付宝`、`云闪付`、`服务通知` 等）时，`merchant` 留空，备注使用 6.8 的渠道名
- 产出 `confidence=low`、`policy=confirm`；`provider` 由包名映射。
- 相同包名 + 相同标题正文的签名 10 秒内只处理一次（防通知更新重复触发）。

**说明：** 通知渠道漏报率高于无障碍（微信很多支付不发带金额的通知），它只做兜底，不单独承担自动入账。

### 6.5 银行短信解析（可选渠道）

- `AutoSmsReceiver` 声明 `SMS_RECEIVED` 广播接收器（`android:permission="android.permission.BROADCAST_SMS"`），并声明 `RECEIVE_SMS` 权限。
- 只有用户打开短信渠道且已授权 `RECEIVE_SMS` 时处理。
- 通用银行消费短信规则（不按具体银行写死）：
  - 含金额（`¥/￥/元/人民币`）且金额唯一
  - 含支出词：`消费`、`支出`、`扣款`、`转出`、`支付`
  - 排除：`收入`、`入账`、`存入`、`转入`、`到账`、`退款`、`验证码`、`优惠`、`活动`、`退订`、`额度`、`申请`
- 产出 `confidence=low`、`policy=confirm`、`provider=bank`、`merchant` 为空（保留发送方号码 / 名称在 raw_text）。
- **已知重复**：银行短信与支付成功页 / 支付通知没有共同的订单号，跨渠道不自动合并；开启短信后可能多出一条待确认记录，由用户忽略。首版接受这一取舍，短信默认关闭。

### 6.6 合并与去重（`CaptureEngine`）

原生层在写入新候选时执行：

1. 查最近 120 秒内、同一 `provider`、同一 `direction`、同一 `amount_cents` 的已有记录。
2. 决定是否同一笔：
   - 两边都有非空 `external_id`：
     - 相同 → 同一笔
     - 不同 → **不是**同一笔
   - 一边有 `external_id`、另一边没有 → 同一笔（可信订单号补全）
   - 两边都没有 `external_id`：
     - 两边都有“具体商户”且归一化后不同 → **不是**同一笔
     - 其他情况 → 同一笔（金额 + 同渠道 + 2 分钟内）
   - “具体商户”排除空值与通用词（`微信`、`微信支付`、`支付宝`、`云闪付`、`服务通知` 等），避免通知标题“微信支付”与页面商户“美团”冲突而无法合并。
3. 合并到已有记录（id 不变）：
   - `channels` 取并集
   - `confidence` 取高：任一 `high` 则 `high`，`policy` 随之变为 `auto`
   - `merchant` 优先取非空的具体商户（优先无障碍来源）；`external_id` 优先非空
   - `occurred_at_ms` 保留较早的时间
   - `raw_text` 合并后截断 500 字符
   - 更新 `updated_at_ms`
4. 不匹配则新建记录（UUID）。
5. 同一页面的重复事件 / 同一通知的重复更新由来源层的 10 秒签名抑制先处理；即使漏过，也会被上面的 2 分钟合并吸收。

**优先级结果：** 无障碍（high）与通知（low）合并后变为 high → 自动入账；只有通知 / 短信 → low → 待确认。

### 6.7 JS 同步、数据库与入账（`jizhang.db`）

**Schema 升级：`SCHEMA_VERSION` 1 → 2**

新增镜像表（不改动现有 `transactions` / `categories` / `settings`）：

```sql
CREATE TABLE IF NOT EXISTS auto_captures (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  channels TEXT NOT NULL,
  provider TEXT NOT NULL,
  confidence TEXT NOT NULL CHECK(confidence IN ('high','low')),
  policy TEXT NOT NULL CHECK(policy IN ('auto','confirm')),
  status TEXT NOT NULL CHECK(status IN ('pending','imported','confirmed','dismissed','duplicate')),
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  merchant TEXT NOT NULL DEFAULT '',
  occurred_at_ms INTEGER NOT NULL,
  external_id TEXT NOT NULL DEFAULT '',
  raw_text TEXT NOT NULL DEFAULT '',
  transaction_ref TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auto_captures_status ON auto_captures(status);
CREATE INDEX IF NOT EXISTS idx_auto_captures_time ON auto_captures(occurred_at_ms);
```

迁移必须在 `withTransactionAsync` 中完成，保留已有数据；`SCHEMA_VERSION = 2`。

**同步流程（`src/autoBookkeeping/sync.ts`，要求串行、幂等）：**

`syncCaptures(db)` 拉取原生 `getCaptures()`，逐条：

1. **不存在则插入镜像**：
   - `policy = auto` → 立即入账：选分类（6.8）→ `insertTransaction`（`type='expense'`，`occurred_at = toLocalDateString(new Date(occurred_at_ms))`，`note = merchant || providerLabel`，`now = 当前本地时间字符串`）→ `status='imported'`，`transaction_ref = 新 id`
   - `policy = confirm` → `status='pending'`
2. **已存在则更新来源字段**（`channels / provider / confidence / policy / amount_cents / merchant / occurred_at_ms / external_id / raw_text / updated_at_ms`），但**不覆盖**本地状态与 `transaction_ref`：
   - 原状态 `pending` 且新 `policy = auto` → 升级为自动入账（同上，写 transaction，`status='imported'`）
   - 原状态 `pending` 且仍 `confirm` → 保持待确认
   - 原状态 `imported` / `confirmed` / `dismissed` / `duplicate` → 只更新来源字段，**绝不再次入账**
3. **重复兜底**：入账 / 转为 pending 前，如果镜像中已存在另一条 `status IN ('imported','confirmed')` 且满足以下**全部条件**的记录 → 本条标 `duplicate`，不再入账：
   - 同 `provider`、同 `direction`、同 `amount_cents`；
   - `occurred_at_ms` 相差 ≤ 120 秒；
   - **不是**“两边都有非空 `external_id` 且不同”；
   - **不是**“两边都有非空的具体商户且归一化后不同”。
   
   该判定与 6.6 的“是否同一笔”规则一致（共享同一 `isSamePayment` 判定逻辑 / 测试用例），避免把 2 分钟内同额的两笔真实支付（不同订单号或不同商户）误标为 duplicate 而静默丢掉一笔。
4. 同步中若发生任何异常：本批不中断整个 App；已写入的保持幂等，下次重试可继续（依赖主键与状态检查）。

**触发时机（`DataProvider`）：**

- 数据库打开后立即同步一次
- 订阅原生 `onCapture` 事件后同步
- `AppState` 从 background/inactive 回到 `active` 时同步
- 同步完成后若新增了 transaction 或 pending 变化，调用现有 `refresh()` 自增 `version`，首页 / 待确认 / 设置页随之刷新
- 非 Android 或原生模块不存在：直接跳过，不影响现有功能

**待确认操作（`src/db/autoCaptures.ts`）：**

- `listPendingCaptures(db)`：`status='pending'`，按 `occurred_at_ms DESC`
- `countPendingCaptures(db)`
- `confirmCapture(db, id, categoryId)`：校验仍为 pending → `insertTransaction`（type expense、amount、category、note、occurred_at 由 `occurred_at_ms` 本地日期得出）→ `status='confirmed'`、`transaction_ref`；同一事务内完成，避免重复确认
- `dismissCapture(db, id)`：`status='dismissed'`
- `suggestCategoryId(db, merchant, rawText)`：轻量关键词映射（如 美团/饿了么/餐饮 → `exp-food`；滴滴/地铁/打车 → `exp-transport`；淘宝/京东/拼多多 → `exp-shopping`；药店/医院 → `exp-medical`；超市/便利店/日用 → `exp-daily` 等）；无命中返回 `exp-other`。关键词表集中在 `src/autoBookkeeping/categoryHints.ts`，测试覆盖。
- 删除已关联的 transaction 时（现有 `deleteTransaction` 调用处）：把 `auto_captures` 中 `transaction_ref = id` 的记录置 `dismissed` 并清空 `transaction_ref`，避免诊断页显示已入账或误重复。

**清空 / 恢复 / 恢复出厂：**

- `clearTransactions`：事务中清空 `auto_captures`，并调用原生 `clearCaptures()`（缺失模块时忽略）
- `restoreBackup`：恢复前清空 `auto_captures` 与原生 `clearCaptures()`，避免旧队列在新数据上重新出现
- `factoryReset`：清空 `auto_captures` + 原生 `clearCaptures()` + `resetPreferences()`（渠道开关回到默认，短信默认关闭；系统权限本身无法由 App 关闭）
- 备份导出保持现状：不导出 `auto_captures`、原生开关、原生队列

### 6.8 分类与备注

- 自动入账：`note = merchant`（正则清洗首尾空白，截断 40 字）；无商户则 `providerLabel`：
  - `wechat` → `微信支付`；`alipay` → `支付宝`；`unionpay` → `云闪付`；`bank` → `短信消费`；其他 → `自动记账`
- `category_id = suggestCategoryId(...)`
- 待确认：默认选中建议分类，用户可在待确认页更换；确认时用所选分类。

### 6.9 界面设计（沿用奶油纸本）

**入口：设置页**

- 在“记账”分组卡片中新增一行：“自动记账”，图标 `scan-outline`，右侧显示摘要：至少一个渠道有效 → `已开启`，否则 `未开启`；有待确认时追加 `· 待确认 N 笔`（如 `已开启 · 待确认 2 笔`）+ `›`，点击进入 `/auto-bookkeeping`。

**`/auto-bookkeeping`（新 Stack 页面）**

- 顶部返回 + 标题“自动记账”
- 说明卡（虚线 Card）：
  > 只在本机识别微信 / 支付宝支付成功页和支付通知，不会上传数据。需要你在系统设置里授权无障碍和通知使用权。
- “识别渠道” Card（奶油纸本普通 Card），每个渠道的 Switch 显示**有效状态**（渠道偏好 && 系统权限；见 6.2）：
  - 无障碍识别 — 副标题“读取支付成功页，直接入账”；右侧 Switch（有效状态）+ 状态行：`系统权限已授权` / `系统权限未授权 · 去设置`。未授权时拨开开关 → 偏好置 true、提示并打开系统无障碍设置；从系统设置返回且已授权后自动显示为开。已授权时关闭开关 → 偏好置 false。
  - 通知监听 — 副标题“读取支付通知，进入待确认”；交互同上，打开通知使用权设置。
  - 短信识别 — 副标题“读取银行消费短信，进入待确认”；默认关；打开时调用 `requestSmsPermission()`，授权成功才开启，拒绝则保持关闭并提示。
- “待确认”行（仅 count > 0 时显示）：`有 N 笔待确认 ›` → `/pending`
- “其他” Card：
  - 后台运行提示 — 副标题“部分机型会清理后台，建议允许自启动 / 不限制耗电”，点击打开应用详情
  - 最近识别 — 展示最近 10 条 `auto_captures` 镜像（时间、渠道、金额、商户、状态：已入账 / 待确认 / 已忽略 / 疑似重复）；用于让用户确认自动记账在工作、排查漏识别
- 页面获得焦点时重新调用 `getStatus()` 刷新权限状态（用户从系统设置返回后能马上看到）
- 非 Android / 模块不可用：显示“当前安装包不支持自动记账，请安装最新 APK”，渠道不可点

**`/pending`（新 Stack 页面）**

- 顶部返回 + 标题“待确认”
- 空态：“没有待确认的记录”
- 每条卡片（普通或虚线 Card 均可，保持纸卡）：
  ```
  [通知]  美团                         ¥28.50
          12月25日 14:20 · 餐饮
                            [忽略]  [确认]
  ```
  - 来源徽标：无障碍 / 通知 / 短信
  - 金额用衬线数字
  - 分类可点，弹出分类选择（复用现有 `CategoryGrid` 或同风格网格），默认建议分类
  - 确认 → `confirmCapture`；忽略 → `dismissCapture`；操作后刷新列表与 `version`
  - 多笔时逐条操作，不要求全部处理

**首页**

- 在 `HeroBalanceCard` 下方、统计卡上方，仅当 pending count > 0 时显示一张可点击的虚线 Card：
  `有 2 笔待确认 · 查看 ›` → `/pending`
- 自动入账后由 `version` 自增重新加载，当月统计、TOP 5、流水列表自然更新（按 `occurred_at` 落月）。

**视觉与结构：**

- 复用 `Card`、`ScreenHeader`、`SectionTitle`、`SegmentedControl`（如需）、`tokens` 的奶油纸本颜色；深色模式自动适配
- 新页面 via `src/app/_layout.tsx` 的 Stack（`auto-bookkeeping`、`pending`，普通 push，不遮罩）
- 不改 4 Tab + 悬浮 FAB 导航

### 6.10 原生 → JS 的边界与异常处理

- **App 被杀**：服务继续识别并写原生队列；无 JS 事件，用户下次打开 App 时 `syncCaptures` 补处理。30 天 / 500 条上限保证不会无限增长。
- **服务断开**：通知监听在 `onListenerDisconnected` 时尝试 `requestRebind`；无障碍由系统重绑；页面状态在回到前台时重新查询。
- **权限被收回**：开关仍可能为“开启”，但状态显示“系统权限未授权”；服务事件会被系统停止投递，不报错；页面提供“去设置”。
- **短信权限被拒绝**：渠道开关回退为关闭，提示去系统设置开启。
- **重复 / 晚到合并**：
  - A 先到（已自动入账）→ B 晚到同笔 → 原生合并到同一 id（仍 high）；JS 看到已 `imported`，只更新来源字段，不重复入账
  - B 先到（pending）→ A 晚到同笔 → 原生把同 id 升为 high；JS 把 pending 转为自动入账并写 transaction
  - 用户已手动确认 pending → A 晚到 → 状态已是 confirmed，只更新来源字段，不再入账
  - 用户删除自动入账的 transaction → 镜像置 dismissed，后续不会重记
  - 两个不同订单号同金额同渠道 → 原生不合并
- **页面误判**：密码 / 支付确认 / 失败 / 退款 / 收入 / 优惠金额均被规则排除；无法消歧的金额直接跳过；低置信永远不自动入账。
- **重启手机**：系统按已授权状态重新绑定无障碍 / 通知监听服务；原生队列在磁盘上不丢；JS 打开后同步。
- **OEM 后台清理**：无障碍 / 通知监听可能被系统或厂商清理；提供应用详情入口和提示，不承诺 100% 存活。
- **换机 / 恢复备份**：原生队列与开关不随 JSON 备份迁移；恢复备份会清掉当前设备的队列和镜像，避免旧记录串入。

### 6.11 隐私与安全

- 全部处理与存储在本机；原生模块与 JS 同步均不发起网络请求。
- 无障碍只订阅并接收微信 / 支付宝的事件（`packageNames` 限制），其他 App 页面不读取。
- 无障碍遇到可编辑节点或密码 / 支付确认页面直接跳过，不保存这些页面的文本。
- 通知只处理白名单包名；短信只在用户显式开启并授权后处理，排除验证码与营销短信。
- `raw_text` 仅本地保存、截断 500 字符，仅用于最近识别列表与排查；恢复出厂 / 清空流水 / 恢复备份会清理。
- 用户必须自己在系统设置中启用无障碍 / 通知使用权；App 提供清晰说明与关闭开关，不尝试用 Root / Shizuku 改系统设置。
- 权限状态与渠道开关只存本机，不写入备份。

### 6.12 验证与验收

- Kotlin 规则单元测试的运行方式（本机无 Android SDK，EAS 只负责编译）：
  - 把纯规则代码（`PaymentPageDetector`、`NotificationParser`、`SmsParser`、`CaptureEngine` 及共享的 `isSamePayment` / 金额解析）写成**不依赖任何 `android.*` 的纯 Kotlin** 文件，放在原生模块源码目录。
  - 新增独立的纯 JVM Gradle 测试子工程 `tools/auto-bookkeeping-rules-test/`：用 `kotlin("jvm")` + JUnit 4，把上述纯 Kotlin 源文件与 `modules/auto-bookkeeping/android/src/test/java` 下的测试一起编译运行；不依赖 Android SDK / 模拟器。
  - 固定 Gradle 8.7、Kotlin 1.9.24、JUnit 4.13.2（本机 Gradle 缓存已有），执行 `./gradlew test`（或本机缓存的 Gradle 8.7）；仓库内提交最小 wrapper 或提供等价命令。该测试工具链只用于开发验证，不进入 APK。
  - EAS build 负责编译 Android 模块本身（Android 依赖与 Service 类）；两边共同保证规则逻辑与原生代码可编译/可测试。

**自动化测试：**

- Kotlin 单元测试（纯解析 / 合并逻辑，不依赖 Android 运行时，通过上述 JVM 测试工程运行）：
  - `PaymentPageDetector`：支付成功页提取金额 / 商户 / 订单号；密码页、确认支付页、失败页、退款页、收入页、优惠金额干扰、多金额歧义、空节点均不产出；金额转分正确
  - `NotificationParser`：微信 / 支付宝支出通知；收款 / 退款 / 营销 / 验证码不产出；金额解析
  - `SmsParser`：银行消费短信；验证码 / 营销 / 收入短信不产出
  - `CaptureEngine`：无障碍 + 通知同笔合并为 high；同渠道金额相同 2 分钟内合并；订单号不同不合并；商户冲突不合并；通用标题（“微信支付”）商户留空后仍能与页面商户“美团”合并；超时不合并；重复页面不产生多条；`isSamePayment` 规则用例与 JS 侧共享语义一致
- Jest（JS，使用现有 `node:sqlite` 测试 helper）：
  - schema v1 → v2 迁移保留数据并创建 `auto_captures`
  - 同步：high 自动入账一次；重复同步不重复入账；low 进 pending；pending 升级 high 自动入账；confirmed/dismissed 不重复入账；同订单号兜底判 duplicate
  - 同步兜底去重：同 provider 同金额 2 分钟内、外部订单号不同（或具体商户不同）的两笔真实支付**不**判 duplicate，两条都保留；只有订单号不冲突且商户不冲突时才允许判重
  - `isSamePayment` 的 JS / Kotlin 规则表逐条对齐（相同输入得到相同结果）
  - 权限与开关语义：偏好 true + 未授权 → 有效关闭；从设置返回授权后自动有效；关闭开关写偏好 false；短信拒绝授权保持关闭
  - 待确认 confirm / dismiss（含事务与状态校验）
  - 分类建议、备注与本地日期转换
  - 清空 / 恢复 / 恢复出厂清理镜像并调用原生清空（mock 原生）
  - 非 Android / 原生模块缺失时降级不报错
- 原有 95 个测试保持通过；`tsc --noEmit` 干净

**手工 / 真机验收（需要在新 APK 上跑）：**

1. EAS preview 重新构建 APK（新原生模块不能靠热更新 / 旧 APK 生效）；确认包体增量可接受。
2. 安装后在“设置 → 自动记账”依次授权无障碍、通知使用权；确认状态显示“已授权”。
3. 用微信支付一笔小额（如 0.01 元，商户 / 转账均可）：支付成功页停留片刻 → 首页出现该笔已入账记录，金额 / 日期正确，分类合理；深色与浅色模式页面正常。
4. 把无障碍渠道关闭、仅留通知渠道，再支付一笔（或制造一条支付通知）→ 进入待确认；在 `/pending` 确认后入账、改分类生效、忽略后不再出现。
5. 同时开 A + B 支付一笔 → 只产生一条记录，不重复入账。
6. App 从最近任务划掉后支付一笔 → 重新打开 App，记录自动同步进账本 / 待确认。
7. 清空全部流水 / 恢复备份 / 恢复出厂后，待确认与最近识别清空，旧队列不复活。
8. 确认无障碍服务在系统设置中显示为“记账本 · 自动记账”，打开微信聊天 / 首页不会误触发。

## 7. 留给实现者的细节

- 原生模块的具体包名、Kotlin 类拆分与 SQLiteOpenHelper 版本号由实现者按 Expo 本地模块惯例决定。
- 具体金额 / 商户 / 订单号正则可在上述规则框架内调整，但必须先写失败测试再实现。
- 分类关键词映射表的具体词条由实现者补充常见商户，但需保持集中、可测试。
- 诊断页“最近识别”的具体展示条数 / 文案可在 10 条 / 现有奶油纸本风格内微调。
- 各 OEM 的后台设置路径不逐一适配，统一打开应用详情并提供说明。
