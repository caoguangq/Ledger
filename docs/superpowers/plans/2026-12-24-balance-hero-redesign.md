# 余额卡界面改版 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 首页用深绿渐变「余额卡」突出「本月还剩」预算金额，并把统计、搜索、设置、记一笔统一到同一套卡片视觉语言。

**Architecture:** 新增纯函数 `heroBalance()` 计算三种余额状态（预算内 / 超支 / 未设预算退化为结余），由 `HeroBalanceCard` 用 `react-native-svg` 渐变渲染；新增共享组件 `Card` / `ScreenHeader` / `SectionTitle` / `SegmentedControl` 供各页面复用。只改表现层，不动数据库、查询与业务逻辑。

**Tech Stack:** Expo SDK 58、React Native、TypeScript、expo-router、react-native-svg（渐变，不新增依赖）。

**Spec:** `docs/superpowers/specs/2026-12-24-balance-hero-redesign-design.md`

## Global Constraints

- 沿用 A·薄荷白：浅色 `bg #F4F6F8`、`card #FFFFFF`、`accent #10B981`、`text #0F172A`、`sub #7C8595`、`line #EAEDF1`、`accentSoft #E6F8F1`、`danger #DC2626`、`income #3B82F6`；深色 `bg #0F1216`、`card #181C22`、`accent #34D399`、`text #F2F4F8`。
- 新增 hero token 精确值：浅色 `heroFrom #047857`、`heroTo #059669`、`heroDangerFrom #B91C1C`、`heroDangerTo #DC2626`；深色 `heroFrom #065F46`、`heroTo #059669`、`heroDangerFrom #991B1B`、`heroDangerTo #DC2626`；两者相同：`heroText #FFFFFF`、`heroSub rgba(255,255,255,0.82)`、`heroTrack rgba(255,255,255,0.28)`、`heroFill #FFFFFF`、`heroPill rgba(255,255,255,0.18)`。
- 不新增原生依赖（渐变只用已有的 `react-native-svg`）；不改数据库、统计口径、备份格式、导航结构。
- 现有 83 个单测必须继续通过；新增 `heroBalance` 单测。
- 圆角：卡片 `18`、hero `22`、分段控件 `12`；hero 金额 `38px` 粗体 `tabular-nums`。
- 数据加载完成前 hero 不显示任何 0 值；加载失败显示「加载失败 + 重试」。
- 只支持 Android；改完用 EAS preview 重新出 APK。

## Review Focus

1. 冷启动 / 切月份首帧不能闪出「本月结余 ¥0.00」→ Task 4 的 `loaded` 门控 + Task 3 骨架卡，真机检查。
2. 预算边界：刚好花完（`expense === budget`）→ mode `budget`、amount 0、`percentUsed 100`；预算为 0/负数 → 按未设预算处理 → Task 1 测试。
3. 未设预算且入不敷出 → `isNegative true`、amount 取绝对值、显示 `-¥x` → Task 1 测试。
4. 超支 → mode `over`、`已超支`、amount 超支额、`percentUsed > 100`、进度条填满、红渐变 → Task 1 测试 + Task 3。
5. 深色模式下 hero 与各页可读性 → Task 3 只用 token，Task 9 真机检查清单。

---

### Task 1: 主题 hero token 与余额状态纯函数（TDD）

**Files:**
- Modify: `src/theme/tokens.ts`
- Modify: `__tests__/theme.test.ts`
- Create: `src/lib/balance.ts`
- Test: `__tests__/lib/balance.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/theme/tokens.ts（Theme 新增字段）
  heroFrom: string; heroTo: string; heroText: string; heroSub: string;
  heroTrack: string; heroFill: string; heroPill: string;
  heroDangerFrom: string; heroDangerTo: string;

  // src/lib/balance.ts
  export type HeroMode = 'budget' | 'over' | 'noBudget';
  export interface HeroBalance {
    mode: HeroMode;
    label: string;          // '本月还剩' | '已超支' | '本月结余'
    amountCents: number;    // 展示金额，非负
    isNegative: boolean;    // 仅 noBudget 且结余为负时为 true
    percentUsed: number;    // 整数百分比
    usedCents: number;
    budgetCents: number | null;
  }
  export function heroBalance(totals: MonthTotals, budgetCents: number | null): HeroBalance;
  ```
- Consumes: `MonthTotals`（`src/db/types.ts`）

- [ ] **Step 1: 写失败测试**

`__tests__/theme.test.ts` 追加：

```ts
test('hero token 符合设计稿', () => {
  expect(lightTheme.heroFrom).toBe('#047857');
  expect(lightTheme.heroTo).toBe('#059669');
  expect(lightTheme.heroPill).toBe('rgba(255,255,255,0.18)');
  expect(darkTheme.heroFrom).toBe('#065F46');
  expect(darkTheme.heroDangerFrom).toBe('#991B1B');
});
```

`__tests__/lib/balance.test.ts`：

```ts
import { heroBalance } from '../../src/lib/balance';

test('预算内：显示本月还剩与已用百分比', () => {
  expect(heroBalance({ expense_cents: 234050, income_cents: 800000 }, 400000)).toEqual({
    mode: 'budget', label: '本月还剩', amountCents: 165950, isNegative: false,
    percentUsed: 59, usedCents: 234050, budgetCents: 400000,
  });
});

test('刚好花完预算：还剩 0，已用 100%', () => {
  expect(heroBalance({ expense_cents: 400000, income_cents: 0 }, 400000)).toMatchObject({
    mode: 'budget', amountCents: 0, percentUsed: 100,
  });
});

test('超支：显示超支额与大于 100%', () => {
  expect(heroBalance({ expense_cents: 500000, income_cents: 0 }, 400000)).toMatchObject({
    mode: 'over', label: '已超支', amountCents: 100000, percentUsed: 125,
  });
});

test('未设预算：退化为本月结余', () => {
  expect(heroBalance({ expense_cents: 234050, income_cents: 800000 }, null)).toEqual({
    mode: 'noBudget', label: '本月结余', amountCents: 565950, isNegative: false,
    percentUsed: 0, usedCents: 234050, budgetCents: null,
  });
});

test('未设预算且入不敷出：标记负数并取绝对值', () => {
  expect(heroBalance({ expense_cents: 100, income_cents: 0 }, null)).toMatchObject({
    mode: 'noBudget', amountCents: 100, isNegative: true,
  });
});

test('预算为 0 或负数按未设预算处理', () => {
  expect(heroBalance({ expense_cents: 100, income_cents: 500 }, 0).mode).toBe('noBudget');
  expect(heroBalance({ expense_cents: 100, income_cents: 500 }, -1).mode).toBe('noBudget');
});

test('当月无支出：还剩全部预算，已用 0%', () => {
  expect(heroBalance({ expense_cents: 0, income_cents: 0 }, 400000)).toMatchObject({
    mode: 'budget', label: '本月还剩', amountCents: 400000, percentUsed: 0,
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

```bash
npx jest --runInBand __tests__/theme.test.ts __tests__/lib/balance.test.ts
```

Expected: FAIL（`heroBalance` 模块不存在；theme 断言失败）。

- [ ] **Step 3: 实现 token 与 `heroBalance`**

`src/theme/tokens.ts`：在 `Theme` 接口与 `lightTheme`/`darkTheme` 中按 Global Constraints 的精确值补 9 个字段。

`src/lib/balance.ts`：
- `budgetCents === null || budgetCents <= 0` → `noBudget`：`raw = income - expense`；`amountCents = Math.abs(raw)`；`isNegative = raw < 0`；`percentUsed = 0`；`usedCents = expense`；`budgetCents = null`。
- `expense <= budget` → `budget`：`amountCents = budget - expense`；`percentUsed = Math.round((expense / budget) * 100)`；`isNegative = false`。
- `expense > budget` → `over`：`amountCents = expense - budget`；`percentUsed = Math.round((expense / budget) * 100)`；`isNegative = false`。
- `usedCents = expense`，`budgetCents = budget`。

- [ ] **Step 4: 跑测试确认通过**

```bash
npx jest --runInBand __tests__/theme.test.ts __tests__/lib/balance.test.ts
```

Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add src/theme/tokens.ts __tests__/theme.test.ts src/lib/balance.ts __tests__/lib/balance.test.ts
git commit -m "feat: add hero theme tokens and balance state helper"
```

---

### Task 2: 共享 UI 组件

**Files:**
- Create: `src/components/Card.tsx`
- Create: `src/components/ScreenHeader.tsx`
- Create: `src/components/SectionTitle.tsx`
- Create: `src/components/SegmentedControl.tsx`
- Modify: `src/components/MonthSwitcher.tsx`（标签 17px 600）
- Modify: `src/components/CategoryBars.tsx`（用 `Card`，圆角 18）
- Modify: `src/components/TrendChart.tsx`（用 `Card`，圆角 18）

**Interfaces:**
- Consumes: `useTheme`（Task 1 的 Theme）
- Produces:
  ```tsx
  export function Card(props: { children: React.ReactNode; style?: StyleProp<ViewStyle>; padding?: number }): JSX.Element;
  export function ScreenHeader(props: { title: string; subtitle?: string; right?: React.ReactNode }): JSX.Element;
  export function SectionTitle(props: { children: React.ReactNode }): JSX.Element;
  export function SegmentedControl<T extends string>(props: {
    options: { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
  }): JSX.Element;
  ```

- [ ] **Step 1: 实现四个组件**

- `Card`：`backgroundColor: theme.card`、`borderColor: theme.line`、`borderWidth: 1`、`borderRadius: 18`、`padding`（默认 14）；`style` 合并在最后，允许覆盖 flexDirection 等。
- `ScreenHeader`：标题 24px 粗体 `theme.text`；可选副标题 12px `theme.sub`；`right` 可选放在同一行右侧。
- `SectionTitle`：`fontSize: 14, fontWeight: '600', color: theme.text`。
- `SegmentedControl`：外框 `backgroundColor: theme.line`、`borderRadius: 12`、`padding: 3`、`flexDirection: 'row'`；每项 `flex: 1`，`paddingVertical: 6`，`borderRadius: 9`；选中项 `backgroundColor: theme.card` + 轻阴影；文字 13px，选中 `theme.text` 600，未选中 `theme.sub` 400；`Pressable` 调 `onChange(value)`，不改变外部行为。

- [ ] **Step 2: 调整现有组件**

- `MonthSwitcher`：`label` 字号 16 → 17，其余不变。
- `CategoryBars`：外层 `View` 改为 `<Card>`，保留内部 `gap: 10`。
- `TrendChart`：外层 `View` 改为 `<Card>`，保留 `gap: 10`。

- [ ] **Step 3: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、现有测试全部通过。

- [ ] **Step 4: 提交**

```bash
git add src/components/Card.tsx src/components/ScreenHeader.tsx src/components/SectionTitle.tsx src/components/SegmentedControl.tsx src/components/MonthSwitcher.tsx src/components/CategoryBars.tsx src/components/TrendChart.tsx
git commit -m "feat: add shared card, header, section title and segmented controls"
```

---

### Task 3: HeroBalanceCard（渐变余额卡）

**Files:**
- Create: `src/components/HeroBalanceCard.tsx`

**Interfaces:**
- Consumes: `heroBalance`、`formatCents`（`src/lib/money.ts`）、`Theme`、`MonthTotals`
- Produces:
  ```tsx
  export function HeroBalanceCard(props: {
    totals: MonthTotals;
    budgetCents: number | null;
    loading: boolean;
    error: string | null;
    onRetry: () => void;
    onOpenBudgetSettings: () => void;
  }): JSX.Element;
  ```

- [ ] **Step 1: 实现组件**

- 渐变底：`View` 圆角 22、`overflow: 'hidden'`；内部绝对定位 `<Svg width="100%" height="100%">` + `<LinearGradient id="heroGrad" x1="0" y1="0" x2="1" y2="1">` + `<Rect width="100%" height="100%" rx={22} fill="url(#heroGrad)" />`；`from/to`：error/loading 或 `mode==='budget'` 用 `theme.heroFrom/heroTo`，`mode==='over'` 用 `theme.heroDangerFrom/heroDangerTo`。
- 异常态（`error` 非空）：渲染 `<Card>`：`加载失败`（`theme.danger`，14px 600）+ 说明文字 + `重试` 按钮（`theme.accent` 底白字，点击 `onRetry`）。
- 加载态（`loading`）：渐变卡：第一行 `本月预算`；第二行 `¥—`；第三行小字 `正在加载…`；不显示胶囊、进度条。
- 数据态：调用 `heroBalance(totals, budgetCents)`：
  - 第一行：左 `balance.label`（15px，`theme.heroText`）；右胶囊 `已用 {percentUsed}%`（仅 `mode !== 'noBudget'`；`backgroundColor: theme.heroPill`、文字 `theme.heroText`、11px、圆角 10、paddingHorizontal 8/paddingVertical 3）。
  - 第二行：`{isNegative ? '-' : ''}¥{formatCents(amountCents)}`（38px 700，letterSpacing -1，`fontVariant: ['tabular-nums']`，`theme.heroText`）。
  - 第三行（budget/over）：进度条（高 6、圆角 3、底 `theme.heroTrack`、填充 `theme.heroFill`，宽度 `${Math.min(percentUsed, 100)}%`）；其下小字 `预算 ¥{formatCents(budgetCents!)} · 已花 ¥{formatCents(usedCents)}`（12px `theme.heroSub`）。
  - 第三行（noBudget）：小字 `设个月预算，看每月还剩多少`（`theme.heroSub`） + `Pressable` 胶囊 `去设置 ›`（`theme.heroPill` 底、`theme.heroText` 字）→ `onOpenBudgetSettings()`。
- 卡片 `padding: 18`、`minHeight: 150`；金额字号严格 38。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试通过。

- [ ] **Step 3: 提交**

```bash
git add src/components/HeroBalanceCard.tsx
git commit -m "feat: add gradient hero balance card"
```

---

### Task 4: 首页改版

**Files:**
- Modify: `src/app/(tabs)/index.tsx`
- Delete: `src/components/BudgetBar.tsx`

**Interfaces:**
- Consumes: `HeroBalanceCard`（Task 3）、`Card`、`SectionTitle`（Task 2）、`MonthSwitcher`、`CategoryBars`、`TransactionRow`、`EmptyState`、`groupByDay`、`formatCents`、`router`
- Produces: 无（页面）

- [ ] **Step 1: 改造首页状态与加载逻辑**

- 新增 `const [loaded, setLoaded] = useState(false);`
- `load`：成功时 `setError(null)` → 写入 totals/budget/category/groups → `setLoaded(true)`；失败时 `setError(msg)`（不置 `loaded`）。`finally` 里 `setLoading(false)`。
- 月份切换用独立回调：`handleMonthChange(next)`：若 `next !== month`，先 `setLoaded(false)` 再 `setMonth(next)`；把 `MonthSwitcher` 的 `onChange` 接到它。
- `useEffect(() => { setLoading(true); void load(); }, [load, version])` 保持； `useFocusEffect(load)` 保持（不重置 `loaded`）。

- [ ] **Step 2: 重排 ListHeader**

按顺序渲染：
1. `<HeroBalanceCard totals={totals} budgetCents={budgetCents} loading={!loaded && !error} error={error} onRetry={load} onOpenBudgetSettings={() => router.push('/settings')} />`
2. 仅 `loaded && !error` 时：两列迷你统计卡（用 `Card`，`flex: 1`）：`本月收入` / `¥{formatCents(totals.income_cents)}`；`本月结余` / `{netCents < 0 ? '-' : ''}¥{formatCents(Math.abs(netCents))}`（11px 标签 `theme.sub`、17px 金额 `theme.text` 600）。
3. 仅 `loaded && !error && totals.expense_cents > 0` 时：`<SectionTitle>钱花在哪了</SectionTitle>` + `<CategoryBars totals={categoryTotals} />`。
4. 删除原「本月支出」大字块、原 `BudgetBar`、原错误文案（错误已由 hero 展示）。

- [ ] **Step 3: 清理列表与空态**

- `ListEmptyComponent`：仅当 `loaded && !error` 时渲染 `<EmptyState title="这个月还没有记账" hint="点下面的 + 记第一笔" />`，否则 `null`。
- 删除未使用的 `isEmpty` 变量、`BudgetBar` import。
- 删除 `src/components/BudgetBar.tsx`（全仓库无其他引用）。

- [ ] **Step 4: 验证**

```bash
npm run typecheck
npx jest --runInBand
npx expo export --platform android --output-dir "$TEMP/expo-export-home-redesign"
```

Expected: 类型无错、测试全部通过、export 成功产出 bundle。

- [ ] **Step 5: 提交**

```bash
git add "src/app/(tabs)/index.tsx" src/components/BudgetBar.tsx
git commit -m "feat: redesign home around remaining budget hero"
```

---

### Task 5: 统计页改版

**Files:**
- Modify: `src/app/(tabs)/stats.tsx`

**Interfaces:**
- Consumes: `ScreenHeader`、`SectionTitle`、`SegmentedControl`、`Card`、`MonthSwitcher`、`DonutChart`、`TrendChart`

- [ ] **Step 1: 套用统一视觉**

- 顶部加 `<ScreenHeader title="统计" />`，然后 `<MonthSwitcher />`。
- 原内联分段控件替换为 `<SegmentedControl options={[{value:'expense',label:'支出'},{value:'income',label:'收入'}]} value={type} onChange={(t) => { setType(t); setSelectedId(null); }} />`（保持切换时清空选中）。
- 环形图卡片、分类排行卡片改用 `<Card>`（donut 卡片保留 `flexDirection:'row'`、`alignItems:'center'`、`gap:12`）。
- 两个小标题「分类排行」「近 6 个月」改用 `<SectionTitle>`。
- 保持所有逻辑不变：`hasData` 空态、`isOtherBucket` 禁用与高亮、`ranked`、`maxRankCents`、排行榜点击跳搜索、错误文案。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试通过。

- [ ] **Step 3: 提交**

```bash
git add "src/app/(tabs)/stats.tsx"
git commit -m "feat: restyle stats screen with shared components"
```

---

### Task 6: 搜索页改版

**Files:**
- Modify: `src/app/(tabs)/search.tsx`

**Interfaces:**
- Consumes: `ScreenHeader`、`Card`（Task 2）

- [ ] **Step 1: 套用统一视觉**

- 顶部加 `<ScreenHeader title="搜索" />`。
- 搜索输入框：`borderRadius 14`、`paddingVertical 11`、字号 14（仍用 `theme.card` 底 + `theme.line` 边框）。
- 日期筛选按钮、金额输入框圆角统一 12。
- 汇总条与结果列表改用 `<Card>`（汇总条 `padding: 12`；结果卡片 `paddingHorizontal: 10`）。
- 保持所有逻辑不变：300ms 防抖、路由参数同步 effect、非法金额清空 effect、分类多选、`parseAmountToCents`、空态。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试通过。

- [ ] **Step 3: 提交**

```bash
git add "src/app/(tabs)/search.tsx"
git commit -m "feat: restyle search screen with shared components"
```

---

### Task 7: 设置页改版

**Files:**
- Modify: `src/app/(tabs)/settings.tsx`

**Interfaces:**
- Consumes: `ScreenHeader`、`Card`（Task 2）、`Ionicons`（`@expo/vector-icons`）

- [ ] **Step 1: 套用统一视觉**

- 顶部 `<Text 页面标题>` 换成 `<ScreenHeader title="设置" />`。
- 分组容器改用 `<Card padding={0}>`，组内行保持 `paddingHorizontal: 12, paddingVertical: 13`。
- 每行左侧加 22px 圆角图标底（`theme.accentSoft` 底、`theme.accent` 图标，Ionicons 15px）+ 文案；图标按下表：
  - 每月预算 `wallet-outline`；提醒时间 `time-outline`；记账提醒 `notifications-outline`；导出 CSV `document-text-outline`；导出 JSON 备份 `archive-outline`；从 JSON 恢复 `cloud-download-outline`；清空全部流水 `trash-outline`；恢复出厂设置 `refresh-outline`；关于 `information-circle-outline`。
- 预算弹窗卡片圆角 18 → 20。
- 保持所有逻辑、确认弹窗、提醒与恢复同步逻辑完全不变。

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npx jest --runInBand
```

Expected: 类型无错、测试通过。

- [ ] **Step 3: 提交**

```bash
git add "src/app/(tabs)/settings.tsx"
git commit -m "feat: restyle settings screen with icons and shared cards"
```

---

### Task 8: 记一笔页与底部导航栏

**Files:**
- Modify: `src/app/add.tsx`
- Modify: `src/components/Keypad.tsx`（按键圆角 12）
- Modify: `src/components/CategoryGrid.tsx`（分类块圆角 12）
- Modify: `src/app/(tabs)/_layout.tsx`（Tab 栏高 58 + 安全区）

**Interfaces:**
- Consumes: `SegmentedControl`、`Card`（Task 2）

- [ ] **Step 1: 记一笔页**

- 支出/收入内联分段替换为 `<SegmentedControl options={[{value:'expense',label:'支出'},{value:'income',label:'收入'}]} value={type} onChange={changeType} />`（`changeType` 仍清空 `categoryId`）。
- 日期+备注容器改用 `<Card padding={0}>`，行内保留 `paddingHorizontal: 12`。
- `Keypad.tsx`：`key` 的 `borderRadius` 10 → 12；`CategoryGrid.tsx`：`tile` 的 `borderRadius` 10 → 12。
- 顶栏标题 15 → 16、`fontWeight 600`；保存按钮圆角保持。
- 所有输入/保存/删除逻辑不变。

- [ ] **Step 2: Tab 栏**

`src/app/(tabs)/_layout.tsx` 的 `tabBarStyle`：
```ts
tabBarStyle: {
  backgroundColor: theme.card,
  borderTopColor: theme.line,
  height: 58 + insets.bottom,
  paddingBottom: insets.bottom,
  paddingTop: 6,
},
```
标签 11px 600 保持；悬浮 `+` 52px 保持。`useSafeAreaInsets` 已存在。

- [ ] **Step 3: 验证**

```bash
npm run typecheck
npx jest --runInBand
npx expo export --platform android --output-dir "$TEMP/expo-export-add-redesign"
```

Expected: 类型无错、测试通过、export 成功。

- [ ] **Step 4: 提交**

```bash
git add src/app/add.tsx src/components/Keypad.tsx src/components/CategoryGrid.tsx "src/app/(tabs)/_layout.tsx"
git commit -m "feat: restyle add screen and tab bar"
```

---

### Task 9: 全量验证与 APK 重建

**Files:**
- Modify: `docs/superpowers/specs/2026-12-24-balance-hero-redesign-design.md`（状态改「已确认」）
- 无代码改动（或修正验证发现的问题）

**Interfaces:**
- Consumes: 全部前序任务

- [ ] **Step 1: 本地验证**

```bash
npm run typecheck
npx jest --runInBand
npx expo export --platform android --output-dir "$TEMP/expo-export-redesign-final"
```

Expected: typecheck 无错、全部测试 PASS、export 成功。

- [ ] **Step 2: 重新构建 preview APK**

```bash
npx eas-cli@latest build -p android --profile preview --non-interactive
```

Expected: 构建结束后输出 APK 链接（首次排队 10–30 分钟）。记录构建 ID 与 APK 链接。

- [ ] **Step 3: 真机验证清单（用户协助）**

1. 首页第一眼是「本月还剩」；切月份数字随之变化；冷启动/切月份先出现骨架卡，不闪「本月结余 ¥0.00」
2. 临时把预算改小触发超支 → 红渐变 hero「已超支」
3. 设置里清除预算 → hero 显示「本月结余」+「去设置 ›」跳设置页
4. 统计 / 搜索 / 设置 / 记一笔视觉一致、功能正常（含统计排行点「其他」不跳转、搜索分类跳转正确、提醒提醒恢复）
5. 系统切深色模式，各页可读

- [ ] **Step 4: 提交文档状态**

```bash
git add docs/superpowers/specs/2026-12-24-balance-hero-redesign-design.md
git commit -m "docs: mark balance hero redesign as confirmed"
```

---

## Self-Review

- **Spec coverage:** 5.1 token → Task 1；5.2 heroBalance → Task 1；5.3 首页 → Task 3/4；5.4 共享组件 → Task 2；5.5 其余页面 → Task 5/6/7/8；5.6 深色 → token + Task 9 清单；5.7 边界 → Task 1 测试 + Task 4 骨架门控；6 错误处理 → Task 3/4；7 验证 → Task 9。
- **Review Focus 对应测试:** 2/3/4 → Task 1 `balance.test.ts`；1 → Task 4 `loaded` 门控 + Task 9 真机；5 → Task 3 只用 token + Task 9 真机。
- **类型一致性:** `HeroBalance`/`HeroMode`/`heroBalance` 在 Task 1 定义，Task 3 使用；组件 props 名称与 Task 2/3 的 Interfaces 一致。
- **未决项:** 无。
