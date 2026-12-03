# 记账本 App 设计文档

日期：2026-12-03
状态：已确认（2026-12-03）

## 1. 意图与原因

用户需要一个**个人使用的手机端记账 App**，用来：
- 每天随手记花销（多笔/天，单笔几元到几百元）；
- 月末能看清「钱都花在哪了」（分类占比、月度趋势）。

核心体验目标是**快**：记一笔应在 3 秒内完成——打开、输金额、点分类、保存。任何需要填写的非必填项都不应挡在路径上。

## 2. 目标 / 非目标 / 反目标

### 目标
- 极速记支出/收入（金额 + 分类必填，日期默认今天，备注可选）
- 首页本月概览：支出、收入、预算进度、分类占比、按天分组的流水
- 统计：当月分类占比图、近 6 个月收支趋势
- 月度总预算与超支提示
- 每日定时记账提醒
- 按日期区间、分类、金额区间、备注关键词筛选流水
- 本地存储 + 一键导出 CSV/JSON 备份
- 从 JSON 备份**导入恢复**（整体覆盖）
- 打包为可安装的 Android APK

### 非目标
- 多设备云同步 / 账号体系 / 家庭共享
- iOS、Web 端
- 多币种、汇率
- 账单自动导入（支付宝/微信账单解析）
- 应用商店上架（先侧载安装 APK）

### 反目标（技术上成立也算失败）
- 记账步骤繁琐、需要反复填表
- 数据丢失且无法恢复
- 统计数字和流水对不上
- 金额出现浮点误差（如 0.1+0.2 问题）

## 3. 约束

- 开发机：Windows 11，已有 Node 22 / Java 21，**无 Android SDK、无 Mac**
- 网络：环境变量 HTTP_PROXY/HTTPS_PROXY 指向 127.0.0.1:7890，但该代理当前未运行，npm 默认会连接失败；执行 npm 命令时需临时清空代理变量（`HTTP_PROXY= HTTPS_PROXY= ALL_PROXY= npm ...`），不要改动用户 npm 配置
- 因此 iOS 不可打包；Android APK 通过 EAS 云构建产出
- 开发期用 Expo Go 扫码预览；正式包需免费 Expo 账号
- 用户为单一个人，数据仅存在本机，无后端

## 4. 方案对比（已选定方案 A）

| 方案 | 装到手机的方式 | 优点 | 代价 |
|---|---|---|---|
| **A. Expo (React Native) + EAS 云构建** ✅ | 开发期 Expo Go 扫码；正式版云构建 APK | 真正的原生 App；无需本地 Android SDK | 需注册 Expo 账号；云构建排队 |
| B. 网页版 PWA | 浏览器「添加到主屏幕」 | 零工具链、最快 | 无 APK，离线能力有限 |
| C. Web + Capacitor 本地打包 | 本地 Android SDK 构建 APK | 真 APK + Web 效率 | 需装 Android Studio（3–4GB），工具链最重 |

选择 A：用户明确要「真正的 App」，A 是唯一不用装 Android SDK 就能拿到 APK 的路，且开发期零成本预览。

## 5. 技术设计

### 5.1 技术栈
- **Expo SDK 最新稳定版** + React Native + TypeScript
- 路由：expo-router（文件式路由，Tabs + Stack）
- 数据库：**expo-sqlite**（本地 SQLite，WAL 模式）
- 图表：**react-native-svg** 手写环形图/柱状图组件（不引入重型图表库）
- 通知：expo-notifications（本地定时通知）
- 文件导出：expo-file-system + expo-sharing
- 状态管理：React Context + hooks（数据量小，不引入 Redux/Zustand）
- 包名：`com.jizhangben.app`；应用显示名：`记账本`

### 5.2 数据模型（金额一律用「分」存储为 INTEGER）

```sql
-- 分类
categories(
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,          -- emoji 或图标名
  color TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('expense','income')),
  sort_order INTEGER NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 1
)

-- 流水
transactions(
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('expense','income')),
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  category_id TEXT NOT NULL REFERENCES categories(id),
  note TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,   -- 'YYYY-MM-DD' 本地日期
  created_at TEXT NOT NULL,    -- ISO 时间戳
  updated_at TEXT NOT NULL
)
CREATE INDEX idx_tx_date ON transactions(occurred_at);
CREATE INDEX idx_tx_cat ON transactions(category_id);

-- 预算：不单独建表。作为 settings 中的 monthly_budget_cents 保存，
-- 是「每月默认预算」，对所有月份生效，不支持按月单独覆盖。

-- 设置：键值对
settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)
```

预置支出分类 12 个：餐饮、交通、购物、日用、居住、娱乐、医疗、教育、人情、旅行、通讯、其他。
预置收入分类：工资、奖金、理财、红包、其他收入。
第一版分类固定，不做自定义（用户未选该需求）。

### 5.3 页面与导航

底部 Tab（4 个）+ 中间悬浮「+」按钮：

```
[首页]  [统计]  [搜索]  [设置]
              (+)
```

- **首页**
  - 顶部月份切换（‹ 2026年12月 ›），本月支出/收入大字
  - 预算条：已用 X / 预算 Y，剩余金额；超支变红并显示超出额
  - 分类占比横向条形榜（Top 分类 + 其余合并）
  - 流水按日分组，每组显示当日合计；点击某笔 → 编辑/删除
- **记一笔（全屏 Modal）**
  - 支出/收入切换
  - 大数字显示区 + 自定义数字键盘（含小数点、退格、完成）
  - 分类图标网格
  - 日期选择（默认今天，可选往期）、备注输入
  - 金额为 0 不允许保存；保存后关闭并刷新
- **统计**
  - 月份切换
  - 环形图：分类占比（点击扇区高亮并显示金额/占比）
  - 近 6 个月支出/收入柱状图
  - 分类排行榜列表
- **搜索**
  - 关键词（备注/分类名）
  - 日期区间、分类多选、金额上下限
  - 结果列表显示合计
- **设置**
  - 每月预算（一个默认值，对所有月份生效）
  - 记账提醒开关 + 时间选择
  - 导出 CSV / 导出 JSON 备份（系统分享面板保存/发送）
  - 从 JSON 恢复（选择文件 → 校验 → 预览 → 二次确认覆盖）
  - 清空数据（二次确认）
  - 版本信息

### 5.4 关键交互规则
- 金额输入限制两位小数，内部转分存储
- 删除流水需二次确认
- 首页数据在保存/编辑/删除后立即刷新（Context 提供变更信号）
- 空状态：无流水时显示引导文案，不显示空图表
- 深色模式跟随系统

### 5.5 预算
- 预算是一个**每月默认值**，对所有月份生效；切换历史/未来月份沿用同一数值
- 设置页只提供「每月预算」，不按月分别设置，也不回写历史
- 预算为可选设置，未设置则首页不显示预算条
- 进度 = 所浏览月份的支出合计 / 月预算
- 超过 100% 时进度条变红，文案显示「已超支 ¥x」

### 5.6 提醒
- 基于 expo-notifications 的**本地**每日定时通知（默认 21:00，可改）
- 开关关闭时取消已调度通知
- 不做「当天已记账则跳过」的智能判断：每天固定提醒。理由是在纯本地定时通知下没有可靠的后台执行，智能跳过会显著增加复杂度且不可靠
- 风险：Expo Go 在 Android 上不支持远程推送，但本地通知仍可用；如遇限制，以开发构建/正式 APK 验证为准，实现中保留降级提示

### 5.7 导出
- CSV 列：日期,类型,分类,金额,备注（UTF-8 带 BOM，Excel 可直接打开）
- JSON：完整表结构快照，含 schema_version、categories、transactions、settings
- CSV/JSON 均通过系统分享面板保存到文件/发送
- **导入恢复**：
  - 用 expo-document-picker 选择 `.json` 文件
  - 校验：JSON 可解析、`schema_version` 已知且不高于当前版本、各表字段类型正确、金额为正整数（分）
  - 预览：显示待恢复的流水条数、日期范围、分类数，以及「将覆盖当前全部数据」警告
  - 二次确认后，在单个 SQLite 事务内清空并写入全部表；任一步失败整体回滚，原数据不受影响
  - 分类随备份一起恢复（JSON 自带 categories），不依赖当前分类表做 ID 映射
- 恢复范围：全部流水、分类、设置（含月预算、提醒设置）

## 5.8 视觉方向（已选定 A · 薄荷白）

- 背景 `#F4F6F8`，卡片 `#FFFFFF`，主色 `#10B981`（翡翠绿），主文字 `#0F172A`，次要文字 `#7C8595`，分隔线 `#EAEDF1`，主色浅底 `#E6F8F1`
- 卡片圆角 15–16px，按钮/分段控件圆角 9–14px，分类图标为圆角方块底 + emoji
- 所有金额与数字使用 tabular-nums；首页本月支出 27px 粗体，记一笔金额 40px
- 底部导航 4 项 + 中间悬浮「＋」按钮（绿色渐变）
- 深色模式跟随系统：背景 `#0F1216`、卡片 `#181C22`、主色 `#34D399`、主文字 `#F2F4F8`
- 详情页布局已用真机比例稿向用户确认（记一笔 / 统计 / 设置）

## 6. 错误处理与边界
- 数据库初始化使用事务 + 版本号迁移（PRAGMA user_version）
- 所有写操作 try/catch，失败提示且不破坏已有数据
- 导出失败给出明确提示
- 金额解析对非法输入（多个小数点、超长）做防护
- 时区：occurred_at 使用本地日期字符串，避免 UTC 跨日错位

## 7. 验证方式
- 关键逻辑（金额转分、月度聚合、预算计算、CSV 生成）写单元测试（Jest），先写测试再实现
- 在真机（用户手机）上通过 Expo Go 验证主流程
- 最终产出 APK 并在手机上安装验证

## 8. 留给实现者的决定
- Expo SDK 具体版本以 `create-expo-app` 生成结果为准
- 视觉风格细节（配色、圆角、字号）在执行时按移动端记账类应用惯例确定，遵循 frontend-design 指引
- 图表组件具体参数（环的粗细、动画）由实现者决定
- 数据库迁移框架从简：版本号 + switch 迁移函数即可

## 9. 风险
- **EAS 云构建需 Expo 账号**：用户需注册/登录；首次构建可能排队 10–30 分钟
- 无 Android SDK：若云构建不可用，回退方案 B（PWA）或装 Android Studio
- Expo Go 对通知的限制：可能需开发构建才能验证提醒功能

## 10. 实现中由我自行决定的问题（builder check 结论）
- 提醒不做「当天已记账则跳过」，每天固定提醒
- 预算为每月默认值，不分月设置
- Top 分类展示 5 个，其余合并为「其他」；环形图与排行榜只统计支出
- 搜索结果按日期倒序，不分页（本地数据量小）
- 清空数据分两种：清空全部流水 / 恢复出厂（流水+分类+预算+设置，需二次确认）
- 通知权限被拒时，设置页显示说明并引导到系统设置；不阻断记账
- 视觉采用 A · 薄荷白，配色与布局见 §5.8
- JSON 导入支持整体覆盖恢复，校验失败或写入失败均不改动原数据
