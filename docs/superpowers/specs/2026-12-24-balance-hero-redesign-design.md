# 记账本 App · 余额卡视觉改版设计

日期：2026-12-24
状态：已确认（2026-12-24）

## 1. 意图与原因

用户反馈：首页突出「本月支出」不符合自己的使用心理，希望第一眼看到的是**本月预算还剩多少**；同时希望整个 App 的界面重新设计一遍，让各页面视觉语言统一。

核心诉求：打开 App 第一眼 = 本月预算还剩多少钱。

## 2. 目标 / 非目标 / 反目标

### 目标
- 首页顶部 hero 卡片突出「本月还剩」金额，成为第一视觉焦点
- 覆盖三种预算状态：正常剩余、已超支、未设预算（退化为本月结余）
- 首页 + 统计 + 搜索 + 设置 + 记一笔全部统一到同一套卡片/标题/分段控件视觉语言
- 现有功能、数据模型、计算口径全部不变

### 非目标
- 不改数据库、不改统计口径、不做预算按月单独设置
- 不新增功能区（不新增报表、不新增提醒逻辑）
- 不改导航结构（4 Tab + 悬浮 +，记一笔仍是 modal）
- 不改业务逻辑测试（现有 83 个单测必须继续通过）

### 反目标（技术上成立也算失败）
- 第一屏仍被「本月支出」数字抢走注意力
- 剩余数字在小屏被截断、换行或挤成小字
- 未设预算时首页报错、空白或显示 NaN
- 改版后记账路径变慢（记一笔仍要 3 秒内完成）

## 3. 约束

- 沿用 A·薄荷白 色系（背景 `#F4F6F8`、卡片 `#FFFFFF`、主色 `#10B981`）；新增深绿渐变 hero 卡片
- 渐变用已有的 `react-native-svg`（`LinearGradient` + `Rect` 圆角）实现，**不引入新的原生依赖**
- 深色模式跟随系统
- 只支持 Android；改完后用 EAS 重新构建 APK 验证

## 4. 方案对比（已选定方案 1）

| 方案 | 做法 | 优点 | 代价 |
|---|---|---|---|
| **1. 余额卡** ✅ | 首页顶部深绿渐变 hero 卡片，白字大号「本月还剩」 | 第一眼就是剩余；浅底最抢眼；其他页易统一 | hero 约占 1/4 屏；深色模式需另配色 |
| 2. 留白大字 | 不铺色块，把剩余做成最大字号 + 环形进度 | 清爽、克制，深色几乎零成本 | 视觉冲击弱，和现状差别不大 |
| 3. 仪表盘 | 剩余金额放在环形进度圈中间 | 剩余与进度一图看懂 | 小屏环内数字受限，信息密度高 |

选择方案 1：用户要「突出剩余」，hero 卡片最直接；同时确定了统一卡片语言的改版范围。

## 5. 详细设计

### 5.1 视觉 token 增补（`src/theme/tokens.ts`）

在现有 `Theme` 上新增 hero 字段：

| token | 浅色 | 深色 |
|---|---|---|
| `heroFrom` | `#047857` | `#065F46` |
| `heroTo` | `#059669` | `#059669` |
| `heroText` | `#FFFFFF` | `#FFFFFF` |
| `heroSub` | `rgba(255,255,255,0.82)` | `rgba(255,255,255,0.82)` |
| `heroTrack` | `rgba(255,255,255,0.28)` | `rgba(255,255,255,0.28)` |
| `heroFill` | `#FFFFFF` | `#FFFFFF` |
| `heroPill` | `rgba(255,255,255,0.18)` | `rgba(255,255,255,0.18)` |
| `heroDangerFrom` | `#B91C1C` | `#991B1B` |
| `heroDangerTo` | `#DC2626` | `#DC2626` |

其余色值不变。卡片统一圆角 `18`，hero 圆角 `22`，按钮/分段圆角 `12`。

### 5.2 余额状态纯函数（`src/lib/balance.ts`）

把 hero 的三种状态计算做成纯函数，先写测试再实现：

```ts
export type HeroMode = 'budget' | 'over' | 'noBudget';

export interface HeroBalance {
  mode: HeroMode;
  label: string;          // '本月还剩' | '已超支' | '本月结余'
  amountCents: number;    // 始终为 >= 0 的展示金额
  isNegative: boolean;    // 仅 noBudget 且结余为负时为 true
  percentUsed: number;    // 整数百分比，超支可 > 100
  usedCents: number;
  budgetCents: number | null;
}

export function heroBalance(totals: MonthTotals, budgetCents: number | null): HeroBalance;
```

规则：

| 条件 | mode | label | amountCents | percentUsed |
|---|---|---|---|---|
| 未设预算（null） | `noBudget` | 本月结余 | `income - expense`（负则取绝对值并 `isNegative=true`） | 0 |
| 预算已设且 `expense <= budget` | `budget` | 本月还剩 | `budget - expense` | `Math.round(expense / budget * 100)` |
| 预算已设且 `expense > budget` | `over` | 已超支 | `expense - budget` | `Math.round(expense / budget * 100)` |

测试用例（`__tests__/lib/balance.test.ts`）：
- 预算 400000、支出 234050 → budget，amount 165950，percentUsed 59
- 预算 400000、支出 400000 → budget，amount 0，percentUsed 100
- 预算 400000、支出 500000 → over，amount 100000，percentUsed 125
- 无预算、收入 800000、支出 234050 → noBudget，amount 565950，isNegative false
- 无预算、收入 0、支出 100 → noBudget，amount 100，isNegative true

### 5.3 首页（`src/app/(tabs)/index.tsx`）

自上而下：

1. `MonthSwitcher`（本月月份切换，保持原行为）
2. **`HeroBalanceCard`**（新组件）
   - 深绿渐变圆角卡片（`heroDangerFrom/To` 用于 `over`）
   - 第一行：左 `label`（15px，`heroText`）；右圆角小胶囊 `已用 X%`（仅 budget/over 显示；底色 `heroPill`、文字 `heroText`）
   - 第二行：金额 `¥1,659.50`（38px，粗体，tabular-nums，`heroText`，`isNegative` 时前缀 `-`）
   - 第三行（budget / over）：进度条（`heroTrack` 底 + `heroFill` 填充，超支填满），下方小字 `预算 ¥4,000.00 · 已花 ¥2,340.50`（12px，`heroSub`）
   - 第三行（noBudget）：小字 `设个月预算，看每月还剩多少` + 白色胶囊按钮 `去设置 ›`（底色 `heroPill`、文字 `heroText`，**不用 `theme.accent`**，避免绿底绿字对比度不足），点击跳 `/settings`
- **加载态（本设计裁定）**：数据加载完成前不渲染任何真实金额。hero 显示同尺寸骨架卡（渐变底、`label` 为「本月预算」、金额 `¥—`、无进度条、小字「正在加载…」），避免冷启动时先闪一帧「本月结余 ¥0.00」再跳成「本月还剩」。首页用 `loaded` 状态标记：首次进入、切月份、`version` 变化重新加载时均回到骨架态；加载失败时 hero 显示「加载失败」+「重试」按钮（调用现有 `load()`），下方不再重复错误文案
3. 两张并排迷你统计卡：**本月收入**、**本月结余**（11px 标签 + 17px 金额；结余为负显示 `-`）
4. `SectionTitle`「钱花在哪了」 + `CategoryBars`（仅当月支出 > 0 时渲染）
5. 流水按天分组（`SectionList` 保持原实现）：组头日期 + 当日支出/收入；组内 `TransactionRow`
6. 空状态保持「这个月还没有记账 / 点下面的 + 记第一笔」

> 原 `BudgetBar` 组件从首页移除并删除（无其他引用）。

### 5.4 统一样式组件（`src/components/`）

- `Card`：圆角 18、`borderWidth 1`、`borderColor theme.line`、`backgroundColor theme.card`、默认内边距 14；接受 `style` 覆盖
- `ScreenHeader`：标题 24px 粗体 + 可选副标题 12px 次要色
- `SectionTitle`：14px 600
- `SegmentedControl`：轨道 `theme.line` 圆角 12 内边距 3；选中项 `theme.card` 圆角 9 + 轻阴影；文本 13px；替代统计页与记一笔页各自的实现
- `MonthSwitcher`：保持结构，标签 17px 600

### 5.5 其余页面改版（不改变交互与数据）

- **统计**（`stats.tsx`）：`ScreenHeader`「统计」→ `MonthSwitcher` → `SegmentedControl(支出/收入)` → 环形图 `Card` → `SectionTitle`「分类排行」+ `Card` → `SectionTitle`「近 6 个月」+ `TrendChart` `Card`。点击逻辑、合并项禁用逻辑（`isOtherBucket`）全部保持。
- **搜索**（`search.tsx`）：`ScreenHeader`「搜索」→ 搜索输入圆角卡 → 日期/金额筛选行 → 分类 chips → 结果汇总 `Card` → 结果列表 `Card`。所有筛选行为、参数同步逻辑保持。
- **设置**（`settings.tsx`）：`ScreenHeader`「设置」→ 分组卡（每行左侧 22px 圆角图标底 + 文案，右侧值/开关）→ 预算弹窗圆角 20。所有操作、确认弹窗、提醒逻辑保持。
- **记一笔**（`add.tsx`）：顶栏（取消 / 标题 / 保存）保持；`SegmentedControl` 复用；分类网格圆角 12；日期+备注 `Card`；键盘按键圆角 12；「完成」主色；删除行保持。
- **Tab 栏**（`(tabs)/_layout.tsx`）：高度 58 + 安全区，选中色 `theme.accent`，标签 11px；悬浮 `+` 保持 52px 绿色圆形。

### 5.6 深色模式

所有颜色走 `useTheme()`；hero 在深色模式使用 `heroFrom #065F46 → heroTo #059669`，白字对比度足够；超支使用深色红色值。不新增硬编码色值（除 hero 渐变 token）。

### 5.7 边界状态

| 场景 | 页面表现 |
|---|---|
| 首次进入 / 切月份 / 数据刷新中 | hero 显示渐变骨架卡（「本月预算」「¥—」「正在加载…」），不显示 0 值 |
| 加载失败 | hero 显示「加载失败」+「重试」按钮 |
| 未设预算 + 当月无流水 | hero：本月结余 ¥0.00 + 去设置提示；流水空状态 |
| 预算已设 + 当月无流水 | hero：本月还剩 = 全部预算，已用 0%，进度 0；流水空状态 |
| 超支 | 红色渐变 hero：已超支 ¥x，已用 >100%，进度条填满；下方仍显示预算与已花 |
| 无预算且收入 < 支出 | 本月结余显示 `-¥x`（`isNegative`） |
| 切到历史月份 | 预算沿用每月默认值；剩余按所选月份支出计算（与现口径一致） |

## 6. 错误处理

- 首页数据加载失败：hero 卡片内显示「加载失败」+「重试」（重试调用现有 `load()`），不再在 hero 上方显示零值或重复错误文案
- 不新增数据请求；不改变数据库与备份格式

## 7. 验证方式

- 新增 `__tests__/lib/balance.test.ts`（先失败后通过）
- 全量单测、`npm run typecheck`、`npx expo export --platform android` 通过
- EAS preview 重新构建 APK；真机逐页检查：
  1. 首页第一眼是「本月还剩」，切月份数字随之变化；冷启动与切月份时先出现骨架卡，不会闪出「本月结余 ¥0.00」
  2. 临时把预算改小触发超支 → 红色 hero 显示「已超支」
  3. 清除预算 → hero 显示「本月结余」+ 去设置入口
  4. 统计/搜索/设置/记一笔页面视觉一致、功能正常
  5. 系统切深色模式检查各页可读性

## 8. 留给实现者的决定

- 具体间距、阴影、字号微调
- 设置页各行图标的具体选择（Ionicons 或 emoji）
- 渐变在 `react-native-svg` 中的具体实现方式（LinearGradient + 圆角 Rect，包在 `overflow: hidden` 容器里）
- 是否加细微入场动画（默认不加，避免复杂度）

## 9. 风险

- 多页面改版可能引入视觉回归 → 仅改样式不改逻辑，逐步用 `typecheck` + bundle 验证
- 深色模式对比度需真机/DOM 人工确认
- 改版后需重新出 APK 才能看到效果（纯 JS 改动，仍走 EAS preview）

## 10. 实现中由我自行决定的问题（builder check 结论）

- hero 蝶片加载前显示骨架卡，不显示 0 值；加载失败显示错误 + 重试 — 避免冷启动闪「本月结余 ¥0.00」
- hero 内的「去设置 ›」与「已用 X%」使用 `heroPill` 半透明白底 + `heroText` 白字，不用 `theme.accent` — 深绿底上绿字对比度不足
