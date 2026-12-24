# 奶油纸本整体改版 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把整个记账 App 的视觉语言从「薄荷白 + 绿渐变」切换为已确认的 **B · 奶油纸本**（米纸底、陶土橙、衬线数字、虚线纸卡、暖色图表），覆盖首页/统计/搜索/设置/记一笔/Tab 栏，功能与数据不变。

**Architecture:** 第一步换掉主题 token 与图表色板（展示层 `chartColor`，不改数据库分类颜色）；随后改造共享组件、余额卡与各页面样式；余额状态计算 `heroBalance()` 与所有业务逻辑保持不动。

**Tech Stack:** Expo SDK 58、React Native、TypeScript、expo-router、react-native-svg。

**Spec:** `docs/superpowers/specs/2026-12-24-cream-paper-redesign-design.md`

## Global Constraints

- 浅色 token：`bg #F8F2E4`、`card #FFFDF6`、`text #3A3025`、`sub #8E7E69`、`line #E6D9C1`、`accent #C2703D`、`accentSoft #F4E7D6`、`danger #B0453A`、`dangerSoft #F6DAD3`、`income #5F7042`、`paperDash #D9C6A6`。
- 深色 token：`bg #1F1A15`、`card #2A241D`、`text #F3ECDF`、`sub #A3927B`、`line #3A3029`、`accent #D98A55`、`accentSoft #3A2A1D`、`danger #E07A6A`、`dangerSoft #3A211D`、`income #A8BE7E`、`paperDash #4A3A2E`。
- 删除 hero 渐变 token；余额卡不再使用 `react-native-svg` LinearGradient。
- `SERIF_FONT = Platform.select({ android: 'serif', default: 'Georgia' }) ?? 'serif'`；**只用**于 ScreenHeader、SectionTitle、MonthSwitcher、hero label/金额、记一笔标题/金额/「金额」、环形图中心、设置分组标签；其余数字无衬线。
- 图表颜色用 `chartColor(categoryId)`（`CREAM_PALETTE` 暖色纸本色板；`__other__` → `#BFA98A`；未知 id 码位和取模回退）；不改数据库、seeds、备份格式。
- 圆角：`Card` 12、hero 14、分段控件 10、FAB 14；快速/流畅度不变。
- 不新增原生依赖；不打包中文字体；不改数据库、统计口径、导航、备份恢复。
- 现有 91 个测试必须继续通过（theme 测试随 token 更新）；新增 palette 测试。
- 支持深色模式；只支持 Android；最后 EAS preview 重新出 APK。
- `app.json` 中 `expo-splash-screen` 的 `backgroundColor` 改为 `#C2703D`；App 图标/adaptiveIcon 不动。

## Review Focus

1. 删除旧 hero token 后全仓库无残留引用（`HeroBalanceCard`、`theme.test.ts`、`tokens.ts`）→ `tsc` + 测试。
2. `chartColor` 对内置分类、`__other__`、未知分类的返回值确定且稳定 → Task 1 `palette.test.ts`。
3. 首页三种余额状态（预算内 / 超支 / 未设预算）与加载/错误态在纸卡上保持正确（骨架不闪 0 值、超支砖红、负结余带 `-`）→ 现有 `balance.test.ts` + Task 3/4。
4. 深色模式下新 token 对比度与虚线可读 → Task 1 测试断言 + Task 9 真机检查。
5. 改版不破坏既有交互：统计「其他」禁用/不高亮、搜索参数同步/非法金额清空、提醒恢复、记一笔保存删除 → 现有 91 测试 + Task 9 真机检查。

---

### Task 1: 奶油纸本主题 token 与图表色板（TDD）

**Files:**
- Modify: `src/theme/tokens.ts`
- Create: `src/theme/palette.ts`
- Modify: `__tests__/theme.test.ts`
- Create: `__tests__/theme/palette.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/theme/tokens.ts
  export interface Theme {
    bg: string; card: string; text: string; sub: string; line: string;
    accent: string; accentSoft: string; danger: string; dangerSoft: string;
    income: string; paperDash: string;
  }
  export const lightTheme: Theme;
  export const darkTheme: Theme;
  export const SERIF_FONT: string;
  export function useTheme(): Theme;

  // src/theme/palette.ts
  export const CREAM_PALETTE: readonly string[];
  export const OTHER_COLOR: string; // '#BFA98A'
  export function chartColor(categoryId: string): string;
  ```
- Consumes: `OTHER_BUCKET_ID`（`src/lib/stats.ts`）

- [ ] **Step 1: 写测试**

替换 `__tests__/theme.test.ts` 全文：

```ts
import { lightTheme, darkTheme, SERIF_FONT } from '../src/theme/tokens';

test('浅色奶油纸本 token 符合设计稿', () => {
  expect(lightTheme.bg).toBe('#F8F2E4');
  expect(lightTheme.card).toBe('#FFFDF6');
  expect(lightTheme.text).toBe('#3A3025');
  expect(lightTheme.sub).toBe('#8E7E69');
  expect(lightTheme.line).toBe('#E6D9C1');
  expect(lightTheme.accent).toBe('#C2703D');
  expect(lightTheme.accentSoft).toBe('#F4E7D6');
  expect(lightTheme.danger).toBe('#B0453A');
  expect(lightTheme.dangerSoft).toBe('#F6DAD3');
  expect(lightTheme.income).toBe('#5F7042');
  expect(lightTheme.paperDash).toBe('#D9C6A6');
});

test('深色奶油纸本 token 符合设计稿', () => {
  expect(darkTheme.bg).toBe('#1F1A15');
  expect(darkTheme.card).toBe('#2A241D');
  expect(darkTheme.text).toBe('#F3ECDF');
  expect(darkTheme.accent).toBe('#D98A55');
  expect(darkTheme.accentSoft).toBe('#3A2A1D');
  expect(darkTheme.danger).toBe('#E07A6A');
  expect(darkTheme.income).toBe('#A8BE7E');
  expect(darkTheme.paperDash).toBe('#4A3A2E');
});

test('SERIF_FONT 已定义', () => {
  expect(typeof SERIF_FONT).toBe('string');
  expect(SERIF_FONT.length).toBeGreaterThan(0);
});
```

`__tests__/theme/palette.test.ts`：

```ts
import { chartColor, CREAM_PALETTE, OTHER_COLOR } from '../../src/theme/palette';

test('内置分类映射到暖色纸本色板', () => {
  expect(chartColor('exp-food')).toBe('#C2703D');
  expect(chartColor('exp-transport')).toBe('#7E8B5A');
  expect(chartColor('exp-shopping')).toBe('#D89A62');
  expect(chartColor('inc-salary')).toBe('#6F8B83');
});

test('「其他」合并项用中性色', () => {
  expect(chartColor('__other__')).toBe(OTHER_COLOR);
  expect(OTHER_COLOR).toBe('#BFA98A');
});

test('未知分类确定性回退到色板', () => {
  expect(CREAM_PALETTE).toContain(chartColor('custom-xyz'));
  expect(chartColor('custom-xyz')).toBe(chartColor('custom-xyz'));
});
```

- [ ] **Step 2: 跑测试确认失败**

```bash
npx jest --runInBand __tests__/theme.test.ts __tests__/theme/palette.test.ts
```

Expected: FAIL（token 不匹配；palette 模块不存在）。

- [ ] **Step 3: 实现**

`src/theme/tokens.ts`：按 Global Constraints 重写 `Theme`/`lightTheme`/`darkTheme`；导入 `Platform` 并导出 `SERIF_FONT = Platform.select({ android: 'serif', default: 'Georgia' }) ?? 'serif'`。删除 hero 系列字段。

`src/theme/palette.ts`：
- `CREAM_PALETTE` 12 色：`#C2703D #7E8B5A #D89A62 #B08968 #9C6B72 #A98A4B #6F8B83 #C99A79 #8C7A5B #B0453A #D4A373 #BFA98A`
- 内置分类映射按设计 §5.2（exp-food→#C2703D、exp-transport→#7E8B5A、exp-shopping→#D89A62、exp-daily→#B08968、exp-housing→#9C6B72、exp-fun→#C99A79、exp-medical→#B0453A、exp-education→#A98A4B、exp-gift→#D4A373、exp-travel→#6F8B83、exp-phone→#8C7A5B、exp-other→#BFA98A、inc-salary→#6F8B83、inc-bonus→#A98A4B、inc-invest→#7E8B5A、inc-redpacket→#B0453A、inc-other→#8C7A5B）。
- `OTHER_COLOR = '#BFA98A'`；`categoryId === OTHER_BUCKET_ID`（从 `../lib/stats` 相对导入）返回它。
- 未知 id：各字符 `charCodeAt` 求和 `% CREAM_PALETTE.length`。

- [ ] **Step 4: 跑测试确认通过**

```bash
npx jest --runInBand __tests__/theme.test.ts __tests__/theme/palette.test.ts
```

Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add src/theme/tokens.ts src/theme/palette.ts __tests__/theme.test.ts __tests__/theme/palette.test.ts
git commit -m "feat: switch theme to cream paper palette"
```

---

### Task 2: 共享组件与图表组件奶油纸本化

**Files:**
- Modify: `src/components/Card.tsx`
- Modify: `src/components/ScreenHeader.tsx`
- Modify: `src/components/SectionTitle.tsx`
- Modify: `src/components/SegmentedControl.tsx`
- Modify: `src/components/MonthSwitcher.tsx`
- Modify: `src/components/TransactionRow.tsx`
- Modify: `src/components/CategoryBars.tsx`
- Modify: `src/components/TrendChart.tsx`
- Modify: `src/components/DonutChart.tsx`

**Interfaces:**
- Consumes: `SERIF_FONT`、`chartColor`（Task 1）
- Produces:
  ```tsx
  export function Card(props: { children: React.ReactNode; style?: StyleProp<ViewStyle>; padding?: number; dashed?: boolean }): JSX.Element;
  export function SectionTitle(props: { children: React.ReactNode; right?: string }): JSX.Element;
  ```
  （`ScreenHeader` / `SegmentedControl` / `MonthSwitcher` / `TransactionRow` / `CategoryBars` / `TrendChart` / `DonutChart` 签名不变）

- [ ] **Step 1: 改 `Card`**

- `borderRadius: 12`；`padding` 默认 14。
- 新增 `dashed?: boolean`：`borderColor: dashed ? theme.paperDash : theme.line`，`borderStyle: dashed ? 'dashed' : 'solid'`。

- [ ] **Step 2: 改文字类组件**

- `ScreenHeader`：标题 `fontFamily: SERIF_FONT`、字号 21、`fontWeight: '700'`；其余不变。
- `SectionTitle`：`fontFamily: SERIF_FONT`、`fontSize: 12`、`color: theme.sub`；新增 `right?: string`，外层 `View` 横排 `justifyContent: 'space-between'`，右侧文字 10px `theme.sub`（无衬线）。
- `MonthSwitcher`：`label` 加 `fontFamily: SERIF_FONT`，字号 17。
- `SegmentedControl`：`track` 圆角 10、padding 2、底色 `theme.line`；`item` 圆角 8、paddingVertical 5；选中项 `theme.card` + 阴影保持；文字 13。

- [ ] **Step 3: 改列表与图表组件**

- `TransactionRow`：行 `borderBottomWidth: 1` 且 `borderStyle: 'dotted'`（替换 `StyleSheet.hairlineWidth`）。
- `CategoryBars`：外层 `<Card dashed style={styles.card}>`；每行条颜色改为 `chartColor(row.category_id)`（替换 `row.color`）；图标底 `theme.accentSoft` 保持。
- `TrendChart`：已有 `Card`，仅依赖新 token；不改结构。
- `DonutChart`：导入 `chartColor` 与 `SERIF_FONT`；渲染扇区时颜色用 `chartColor(segment.id)`（不直接用 `segment.color`）；`centerLabel`、`centerValue` 加 `fontFamily: SERIF_FONT`（`centerValue` 字号 13-14）。

- [ ] **Step 4: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试全部通过。

- [ ] **Step 5: 提交**

```bash
git add src/components/Card.tsx src/components/ScreenHeader.tsx src/components/SectionTitle.tsx src/components/SegmentedControl.tsx src/components/MonthSwitcher.tsx src/components/TransactionRow.tsx src/components/CategoryBars.tsx src/components/TrendChart.tsx src/components/DonutChart.tsx
git commit -m "feat: restyle shared components and charts for cream paper theme"
```

---

### Task 3: HeroBalanceCard 纸卡重写

**Files:**
- Modify: `src/components/HeroBalanceCard.tsx`

**Interfaces:**
- Consumes: `Card`（`dashed`）、`heroBalance`、`formatCents`、`SERIF_FONT`
- Produces: 组件 props 不变 `{ totals, budgetCents, loading, error, onRetry, onOpenBudgetSettings }`

- [ ] **Step 1: 重写组件**

删除 `react-native-svg` 导入与渐变层；用 `<Card dashed>` 承载：

- 错误态：`<Card dashed style={[styles.hero, { borderColor: theme.danger }]}>`，`加载失败`（danger 14 600）+ error 文案 + `重试` 按钮（`theme.accent` 底白字，`onRetry`）。
- 加载态：`<Card dashed style={styles.hero}>`：`本月预算`（`SERIF_FONT` 13、`theme.sub`）/ `¥—`（`SERIF_FONT` 36 700、`theme.text`）/ `正在加载…`（12、`theme.sub`）。
- 数据态：`balance = heroBalance(...)`：
  - 卡片 `style={[styles.hero, balance.mode === 'over' && { borderColor: theme.danger }]}`。
  - 第一行：label `SERIF_FONT` 13、颜色 `over ? danger : accent`；胶囊 `已用 {percentUsed}%`（仅非 noBudget；`dangerSoft`/`accentSoft` 底、`danger`/`accent` 字、圆角 6、10px）。
  - 金额：`{isNegative ? '-' : ''}¥{formatCents(amountCents)}`，`SERIF_FONT` 36 700、`letterSpacing: -0.5`、`tabular-nums`、颜色 `over ? danger : text`。
  - budget/over：进度条高 5 圆角 3、底 `theme.accentSoft`、填充 `over ? danger : accent`，宽度 `${Math.min(percentUsed, 100)}%`；小字 `预算 ¥{…} · 已花 ¥{…}` 12px `theme.sub`。
  - noBudget：小字 `设个月预算，看每月还剩多少`（`theme.sub`）+ `去设置 ›` 胶囊（`accentSoft` 底、`accent` 字、`onOpenBudgetSettings`）。
- 样式：`hero: { borderRadius: 14, gap: 8, padding: 14 }`（Card style 覆盖默认）。
- 布局/行为与上一版一致（loading/error 优先级：error 先返回）。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试通过（旧 hero token 引用已清除）。

- [ ] **Step 3: 提交**

```bash
git add src/components/HeroBalanceCard.tsx
git commit -m "feat: rewrite hero balance card as cream paper card"
```

---

### Task 4: 首页奶油纸本化

**Files:**
- Modify: `src/app/(tabs)/index.tsx`

**Interfaces:**
- Consumes: `SectionTitle`（`right`）、`Card`、`HeroBalanceCard`、新 token（Task 1–3）

- [ ] **Step 1: 调整首页**

- `SectionTitle` 加右侧文案：`<SectionTitle right="TOP 5">钱花在哪了</SectionTitle>`。
- 流水分组卡片 `styles.card`：`borderRadius: 18 → 12`（其余 padding 保持）。
- 组头 `sectionTitle` 可保持无衬线（不改）；`sectionSum` 保持。
- 确认使用 `Card` 的迷你统计卡自动变为纸卡；`HeroBalanceCard` 自动为纸卡；`CategoryBars` 为虚线纸卡。
- 保持 `loaded` 门控、sections 空数组门控、空态、下拉刷新、点击流水跳转编辑等逻辑不变。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
npx expo export --platform android --output-dir "$TEMP/expo-export-cream-home"
```

Expected: 类型无错、测试通过、export 成功。

- [ ] **Step 3: 提交**

```bash
git add "src/app/(tabs)/index.tsx"
git commit -m "feat: apply cream paper style to home screen"
```

---

### Task 5: 统计页奶油纸本化

**Files:**
- Modify: `src/app/(tabs)/stats.tsx`

**Interfaces:**
- Consumes: `chartColor`、`SectionTitle right`、`Card dashed`

- [ ] **Step 1: 调整统计页**

- 导入 `chartColor`（`@/theme/palette`）。
- 环形图卡：`<Card dashed style={styles.donutCard}>`。
- 图例圆点颜色：`backgroundColor: chartColor(row.category_id)`。
- 排行榜条颜色：`backgroundColor: chartColor(row.category_id)`。
- 小标题：`<SectionTitle right="点分类看明细">分类排行</SectionTitle>`、`<SectionTitle right="支出 · 收入">近 6 个月</SectionTitle>`。
- 保持所有逻辑：`hasData` 空态、`isOtherBucket` 禁用/高亮、排行跳搜索、`maxRankCents`、错误文案。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试通过。

- [ ] **Step 3: 提交**

```bash
git add "src/app/(tabs)/stats.tsx"
git commit -m "feat: apply cream paper style to stats screen"
```

---

### Task 6: 搜索页奶油纸本化

**Files:**
- Modify: `src/app/(tabs)/search.tsx`

**Interfaces:**
- Consumes: `Card`、`ScreenHeader`、`TransactionRow`（Task 1–2）

- [ ] **Step 1: 调整样式**

- `styles.search`：`borderRadius: 12`（其他保持）。
- `styles.filterBtn`：`borderRadius: 10`；`styles.amountInput`：`borderRadius: 10`。
- 分类 chips 保持 `accentSoft`/`accent` 选中（token 自动变陶土橙）。
- 汇总与结果所辖 `Card` 自动更新为纸卡；`TransactionRow` 自动点线。
- 不改任何逻辑：防抖、路由参数同步、非法金额清空、分类多选、空态、`useFocusEffect`。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试通过。

- [ ] **Step 3: 提交**

```bash
git add "src/app/(tabs)/search.tsx"
git commit -m "feat: apply cream paper style to search screen"
```

---

### Task 7: 设置页奶油纸本化

**Files:**
- Modify: `src/app/(tabs)/settings.tsx`

**Interfaces:**
- Consumes: `SERIF_FONT`、`Card`、`ScreenHeader`（Task 1–2）

- [ ] **Step 1: 调整设置页**

- 导入 `SERIF_FONT`；`styles.groupLabel` 加 `fontFamily: SERIF_FONT`，字号 12。
- `styles.row` 增加 `borderStyle: 'dotted'`（保留 `borderBottomWidth: StyleSheet.hairlineWidth`）。
- `styles.modalCard` 圆角 `20 → 16`；`styles.modalInput`/`styles.modalBtn` 保持 10。
- 保持所有逻辑、图标、确认弹窗、提醒/恢复同步不变（Card 圆角/边框自动变化）。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试通过。

- [ ] **Step 3: 提交**

```bash
git add "src/app/(tabs)/settings.tsx"
git commit -m "feat: apply cream paper style to settings screen"
```

---

### Task 8: 记一笔页、键盘、分类格、Tab 栏与启动屏

**Files:**
- Modify: `src/app/add.tsx`
- Modify: `src/components/Keypad.tsx`
- Modify: `src/components/CategoryGrid.tsx`
- Modify: `src/app/(tabs)/_layout.tsx`
- Modify: `app.json`

**Interfaces:**
- Consumes: `SERIF_FONT`、`Card`、`SegmentedControl`

- [ ] **Step 1: 记一笔页**

- 导入 `SERIF_FONT`；`styles.title` 加 `fontFamily: SERIF_FONT`、字号 15；`styles.amountLabel` 加 `fontFamily: SERIF_FONT`；`styles.amount` 加 `fontFamily: SERIF_FONT`、字号 40。
- `styles.line` 增加 `borderStyle: 'dotted'`（保留 paddingHorizontal 12）。
- 保持所有输入/保存/编辑/删除逻辑不变。

- [ ] **Step 2: 键盘与分类格**

- `Keypad.tsx`：`key` 圆角 `12 → 9`；`fn` 背景 `theme.line → theme.accentSoft`；`done` 保持启用时 `theme.accent`、禁用 `theme.line`。
- `CategoryGrid.tsx`：`tile` 圆角 `12 → 9`；选中态保持 `accentSoft` 底 + `accent` 边/字。

- [ ] **Step 3: Tab 栏**

`src/app/(tabs)/_layout.tsx`：FAB `borderRadius: 26 → 14`（保持 52px、`theme.accent` 底、白色 +）；Tab 栏样式保持现有 `height: 58 + insets.bottom`、`paddingBottom: insets.bottom`、`paddingTop: 6`；标签 11px 600 保持。

- [ ] **Step 4: 启动屏**

`app.json` 中 `expo-splash-screen` 插件配置的 `backgroundColor`：`#208AEF → #C2703D`。其他配置/图标不动。

- [ ] **Step 5: 验证**

```bash
npm run typecheck
npx jest --runInBand
npx expo export --platform android --output-dir "$TEMP/expo-export-cream-add"
```

Expected: 类型无错、测试通过、export 成功。

- [ ] **Step 6: 提交**

```bash
git add src/app/add.tsx src/components/Keypad.tsx src/components/CategoryGrid.tsx "src/app/(tabs)/_layout.tsx" app.json
git commit -m "feat: apply cream paper style to add screen, tab bar and splash"
```

---

### Task 9: 全量验证、审查与 APK 重建

**Files:**
- Modify: `docs/superpowers/specs/2026-12-24-cream-paper-redesign-design.md`（状态置「已确认」）

**Interfaces:**
- Consumes: 全部前序任务

- [ ] **Step 1: 本地验证**

```bash
npm run typecheck
npx jest --runInBand
npx expo export --platform android --output-dir "$TEMP/expo-export-cream-final"
```

Expected: typecheck 无错、全部测试 PASS、export 成功。

- [ ] **Step 2: 整分支独立审查**

按分支基线生成审查 diff，派 fresh reviewer 检查 Review Focus 与既有交互回归；发现真问题先修复并复跑全量测试。

- [ ] **Step 3: 重新构建 preview APK**

```bash
HTTP_PROXY= HTTPS_PROXY= ALL_PROXY= npx eas-cli@latest build -p android --profile preview --non-interactive
```

Expected: 输出 APK 链接；记录构建 ID 与体积。

- [ ] **Step 4: 真机检查清单（用户协助）**

1. 启动屏先出现陶土橙 → 首页纸卡「本月还剩」；冷启动/切月份不闪 0 值
2. 超支时 hero 变砖红虚线卡「已超支」；清除预算显示「本月结余」+「去设置 ›」
3. 统计环形图/图例/排行榜为暖色纸本色板，「其他」是中性色且不可跳转
4. 搜索、设置、记一笔均为奶油纸本风格；保存/删除/提醒/恢复功能正常
5. 深色模式各页可读；Android 虚线+圆角渲染正常（异常则实线回退）

- [ ] **Step 5: 提交文档状态**

```bash
git add docs/superpowers/specs/2026-12-24-cream-paper-redesign-design.md
git commit -m "docs: mark cream paper redesign as confirmed"
```

---

## Self-Review

- **Spec coverage:** 5.1 token/SERIF → Task 1；5.2 palette → Task 1；5.3 组件/形状 → Task 2/3；5.4 首页 → Task 3/4；5.5 统计/搜索/设置/记一笔/Tab → Task 5/6/7/8；5.6 深色 → Task 1 + Task 9；启动屏 → Task 8；验证 → Task 9。
- **Review Focus 对应:** 1 → Task 1 测试 + tsc；2 → Task 1 palette 测试；3 → 现有 balance 测试 + Task 3/4；4 → Task 1 测试 + Task 9；5 → 现有 91 测试 + Task 9。
- **类型一致性:** `Card.dashed`、`SectionTitle.right` 在 Task 2 定义，Task 3/4/5 消费；`chartColor` 在 Task 1 定义，Task 2/5 消费。
- **未决项:** 无。
