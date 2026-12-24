# 记账本 App · 奶油纸本整体改版设计

日期：2026-12-24
状态：已确认（2026-12-24）

## 1. 意图与原因

用户对上一版「薄荷白 + 深绿渐变 hero」整体界面仍不满意，要求做一次**大的视觉调整**，并已在浏览器中从四个方向里选定 **B · 奶油纸本**（并确认了首页、统计、记一笔、设置四页的细节稿）。

目标：把整个 App 换成「纸质账本」气质的视觉语言——奶油纸底、陶土橙强调、衬线数字与标题、虚线/点线纸卡；同时保留上一版已经确认的信息层级：**首页第一眼永远是「本月还剩」**。

## 2. 目标 / 非目标 / 反目标

### 目标
- 全部 5 个页面（首页 / 统计 / 搜索 / 设置 / 记一笔）+ 底部导航栏切换到奶油纸本风格
- 浅色与深色模式都提供完整 token
- 首页继续突出「本月还剩」（预算内 / 超支 / 未设预算退化结余三种状态都保留）
- 图表统一为暖色纸本色板（陶土橙/橄榄/麦芽/浅咖…）
- 功能、数据模型、统计口径、交互逻辑完全不变

### 非目标
- 不新增功能（不改预算规则、不改提醒、不改导出/恢复）
- 不改数据库 schema、种子分类数据、备份格式
- 不改导航结构（4 Tab + 悬浮 +，记一笔 modal）
- 不打包额外中文字体（见约束）

### 反目标
- 只是把上一版换个颜色、结构完全没变 → 用户仍然不满意
- 首页第一眼不再是「剩余」，或「剩余」字号小于其他数字
- 深色模式不可读
- 记账路径变慢，或已有 91 个测试/既有交互被改坏

## 3. 约束

- 沿用现有技术栈（Expo SDK 58 / React Native / TS / expo-router / react-native-svg）；**不新增原生依赖**
- 渐变 hero 取消：余额卡改为奶油纸卡（实/虚线边框 + 陶土橙进度条），不再用 `react-native-svg` 的 `LinearGradient` 做背景
- **字体现实**：Android 上 `fontFamily: 'serif'` 对数字/拉丁字符生效（Georgia-like），中文标题是否呈现宋体取决于系统内置字体；**不打包 Noto Serif SC**（会增加几十 MB）。因此中文以系统字体渲染，数字与标题尽量走 `serif`
- **虚线边框**：`borderStyle: 'dashed'` 在 Android + borderRadius 下由 RN 渲染；若真机出现虚线与圆角不兼容，可退化为 1px 浅咖 `#D9C6A6` 实线（视觉差异可接受）
- 只支持 Android；改完用 EAS preview 重新出 APK

## 4. 方案对比（已选定 B · 奶油纸本）

浏览器中对比了四个方向：
- A · 夜墨金（深墨底 + 香槟金）
- **B · 奶油纸本（米纸底 + 陶土橙 + 衬线 + 虚线纸卡）** ✅
- C · 极简黑白（纯白黑字 + 荧光黄）
- D · 柔雾渐变（薄荷/淡紫雾面 + 蓝紫渐变主卡）

用户选择 B，并确认了 B 的统计 / 记一笔 / 设置细节稿。

## 5. 详细设计

### 5.1 主题 token（`src/theme/tokens.ts`）

浅色：
| token | 值 |
|---|---|
| `bg` | `#F8F2E4` |
| `card` | `#FFFDF6` |
| `text` | `#3A3025` |
| `sub` | `#8E7E69` |
| `line` | `#E6D9C1` |
| `accent` | `#C2703D`（陶土橙） |
| `accentSoft` | `#F4E7D6` |
| `danger` | `#B0453A`（砖红） |
| `dangerSoft` | `#F6DAD3` |
| `income` | `#5F7042`（深橄榄） |

深色：
| token | 值 |
|---|---|
| `bg` | `#1F1A15` |
| `card` | `#2A241D` |
| `text` | `#F3ECDF` |
| `sub` | `#A3927B` |
| `line` | `#3A3029` |
| `accent` | `#D98A55` |
| `accentSoft` | `#3A2A1D` |
| `danger` | `#E07A6A` |
| `dangerSoft` | `#3A211D` |
| `income` | `#A8BE7E` |

- **移除**上一版的 9 个 hero 渐变 token（`heroFrom/heroTo/heroText/heroSub/heroTrack/heroFill/heroPill/heroDangerFrom/heroDangerTo`）；`__tests__/theme.test.ts` 同步改为断言奶油纸本 token
- 新增 `SERIF_FONT`：`Platform.select({ android: 'serif', default: 'Georgia' })`；**使用位置严格按 mockup**：`ScreenHeader` 标题、`SectionTitle`、`MonthSwitcher` 月份、首页 hero 的 label/金额、记一笔的标题/金额/「金额」小字、环形图中心文字、设置分组标签；迷你卡数字、流水行、分类条/排行/图例/搜索汇总/键盘等保持无衬线
- 冷启动 splash：`app.json` 中 `expo-splash-screen` 的 `backgroundColor` 由 `#208AEF` 改为 `#C2703D`（白 logo 配陶土橙，和主色一致）；App 图标/adaptiveIcon 素材本次不动

### 5.2 奶油纸本色板（`src/theme/palette.ts`）

图表颜色**不再直接使用数据库里的 `category.color`**（避免改数据/改备份），统一经 `chartColor(categoryId)` 映射到暖色纸本色板；数据库字段与备份保持原样。

```ts
export const CREAM_PALETTE = [
  '#C2703D', '#7E8B5A', '#D89A62', '#B08968', '#9C6B72',
  '#A98A4B', '#6F8B83', '#C99A79', '#8C7A5B', '#B0453A',
  '#D4A373', '#BFA98A',
];
export function chartColor(categoryId: string): string;
```

内置分类映射：`exp-food #C2703D`、`exp-transport #7E8B5A`、`exp-shopping #D89A62`、`exp-daily #B08968`、`exp-housing #9C6B72`、`exp-fun #C99A79`、`exp-medical #B0453A`、`exp-education #A98A4B`、`exp-gift #D4A373`、`exp-travel #6F8B83`、`exp-phone #8C7A5B`、`exp-other #BFA98A`、`inc-salary #6F8B83`、`inc-bonus #A98A4B`、`inc-invest #7E8B5A`、`inc-redpacket #B0453A`、`inc-other #8C7A5B`。未知分类用字符码求和取模 `CREAM_PALETTE` 作确定性回退。**`__other__` 合并项特判为中性色 `#BFA98A`**（不计入分桶回退）。

### 5.3 形状与共享组件

- `Card`：圆角 12（纸卡更方一点）、边框 1px `theme.line`、背景 `theme.card`、默认内边距 14；新增 `dashed?: boolean`（`borderStyle: 'dashed'`，边框色 `#D9C6A6` 浅色 / `#4A3A2E` 深色，通过 `theme.paperDash` 提供）
- 新增 `paperDash` token：浅 `#D9C6A6`、深 `#4A3A2E`
- `ScreenHeader`：标题 21px 粗体、`SERIF_FONT`；副标题 12px `sub`
- `SectionTitle`：`SERIF_FONT` 12px，颜色 `sub`；新增可选 `right?: string`（10px `sub` 无衬线，显示在右侧）。使用：首页「钱花在哪了 / TOP 5」、统计「分类排行 / 点分类看明细」「近 6 个月 / 支出 · 收入」
- `SegmentedControl`：轨道 `accentSoft`（浅色；深色 `#3A2A1D`）→ 实际使用 `theme.line`；`borderRadius 10`、`padding 2`；选中项 `theme.card` + 轻阴影；未选中文字 `sub`
- 顶部 Tab 栏：`theme.card` 底、上边 `theme.line`；FAB 改为 52px 圆角方形（`borderRadius 14`）陶土橙、白加号
- 交易行分隔线改为点线：`borderStyle: 'dotted'`、`borderBottomColor: theme.line`

### 5.4 首页

保持上一版信息层级，换成奶油纸卡：
1. `MonthSwitcher`：月份标签使用 `SERIF_FONT` 16–17px
2. `HeroBalanceCard`（重写为纸卡）：
   - 卡片：`Card dashed`，圆角 14 + `paperDash` 虚线，`padding 14`；无渐变
   - 第一行：左 `本月还剩`（`SERIF_FONT`，13px，`accent`）；右胶囊 `已用 X%`（`accentSoft` 底、`accent` 字、圆角 6）
   - 金额：`SERIF_FONT` 36px 700、`tabular-nums`、`text` 色；负结余带 `-`
   - 进度条：高 5、圆角 3、底 `#EDE2CF`（深色用 `theme.line`），填充 `accent`；超支填满
   - 底部小字：`预算 ¥… · 已花 ¥…`，`sub` 色
   - **超支态**：卡片边框 `danger` 虚线、label/金额/进度填充 `danger`、胶囊 `dangerSoft` 底 `danger` 字
   - **未设预算**：label `本月结余`，底部 `设个月预算，看每月还剩多少` + `去设置 ›` 胶囊（`accentSoft` 底、`accent` 字）
   - 加载态：同款虚线纸卡，`本月预算` / `¥—` / `正在加载…`；错误态：`Card` 内 `加载失败` + 说明 + `重试`
3. 两张迷你统计卡：`Card` 实线，`flex:1`（保持上一版结构）
4. `SectionTitle 钱花在哪了`（right `TOP 5`）+ `CategoryBars`：纸卡（`dashed` 或实线均可，取 `Card dashed` 与稿一致），条颜色用 `chartColor(row.category_id)`
5. 流水列表：组头保持；每笔行背景纸卡、点线分隔；空态/骨架门控保持上一版（`loaded` + `ready`）

### 5.5 其他页面

- **统计**：`ScreenHeader 统计` → `MonthSwitcher` → `SegmentedControl` → 环形图卡（`Card dashed`）+ 图例（`chartColor`）→ `SectionTitle 分类排行` + `Card solid`（虚线点线行、暖色条、`chartColor`）→ `SectionTitle 近 6 个月` + `TrendChart`（支出 `accent` / 收入 `income`）。逻辑与交互保持（`isOtherBucket` 禁用/不高亮、排行跳搜索、空态、错误文案）。
- **搜索**：`ScreenHeader 搜索`；搜索框纸卡圆角 12；日期/金额筛选圆角 10；分类 chips `accentSoft` 选中；汇总与结果 `Card`；点线结果行。逻辑保持。
- **设置**：`ScreenHeader 设置`；分组标签 `SERIF_FONT` 12px `sub`；`Card padding={0}`；行左侧 22px `accentSoft` 图标底 + `accent` 图标（Ionicons 映射沿用上一版）；开关轨道 `accent`；危险行 `danger`；预算弹窗圆角 16、按钮 `accent`。逻辑保持。
- **记一笔**：顶栏标题 `SERIF_FONT 15px`；`SegmentedControl`；金额 `SERIF_FONT 40px`；分类格 `Card` 风格 + 选中 `accentSoft`/`accent` 边；日期/备注 `Card padding={0}` 点线行；键盘奶油白按键圆角 9、`完成` `accent`。逻辑保持。
- **Tab 栏**：见 5.3。

### 5.6 深色模式

按 5.1 的深色 token 走 `useTheme()`；`paperDash` 深色为 `#4A3A2E`；图表色板沿用同一组暖色（在深底可读）。

### 5.7 边界状态

- 上一版所有边界保持：冷启动/切月份骨架态不闪 0 值；加载失败显示重试；超支红色；未设预算显示结余 + 去设置；结余为负显示 `-`；预算为 0 视为未设。
- 数据加载、空态、删除确认、恢复确认等行为不变。

## 6. 错误处理

- 首页加载失败：纸卡内 `加载失败` + `重试`（沿用上一版 `onRetry`）
- 不新增数据请求；不改变备份/恢复格式

## 7. 验证方式

- 更新 `__tests__/theme.test.ts`（奶油纸本 token）、新增 `__tests__/theme/palette.test.ts`（颜色映射与回退）、新增 `__tests__/lib/balance.test.ts` 保持现有
- `npx tsc --noEmit`、`npx jest --runInBand`（全部测试）、`npx expo export --platform android` 通过
- EAS preview 重新构建 APK；真机逐页检查：
  1. 首页第一眼「本月还剩」，纸卡质感/虚线/衬线数字
  2. 超支（管理器把预算改小）→ 砖红虚线卡「已超支」
  3. 清除预算 → 「本月结余」+「去设置 ›」
  4. 统计/搜索/设置/记一笔全部为奶油纸本风格，功能正常
  5. 系统深色模式可读
- 视觉确认已通过浏览器稿（visual-directions.html + detail-b.html）

## 8. 留给实现者的决定

- 具体 padding / 字号微调（以稿为准，不改变信息层级）
- 虚线边框若 Android 渲染异常，退化为 `paperDash` 实线
- 图标沿用上一版 Ionicons 方案
- 是否加极轻的阴影（默认用 `shadowOpacity 0.06` 或不用）

## 9. 风险

- Android 中文宋体不可保证 → 中文标题回退系统字体（数字/拉丁走 serif）；若用户坚持中文宋体需另行打包字体（+体积）
- `borderStyle: 'dashed'` + 圆角在部分 Android 机型渲染差异 → 有实线回退
- 改动面覆盖全部页面 → 通过保持逻辑不变 + 回归测试 + 真机检查控制
- 需重新构建 APK 才能看到效果

## 10. 实现中由我自行决定的问题（builder check 结论）

- `SERIF_FONT` 只按 mockup 指定的位置使用（标题、大金额、环形图中心、分组标签），其余数字保持无衬线
- 启动屏背景改为陶土橙 `#C2703D`；App 图标/adaptiveIcon 素材不动
- `SectionTitle` 增加可选 `right` 文案；首页显示真实 `TOP 5`（不是 mockup 里的 TOP 4）
- `chartColor('__other__')` 返回中性色 `#BFA98A`（图例/环形图/排行的「其他」不染色板色）
