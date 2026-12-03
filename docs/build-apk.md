# 构建 Android APK

本项目用 EAS（Expo Application Services）云构建产出 APK，本机不需要装 Android Studio 或 SDK。

## 前置

- 免费注册 Expo 账号：https://expo.dev/signup
- 本机已安装 Node 22 与项目依赖（`npm install`）

## 步骤

### 1. 登录（仅需一次）

在 Claude Code 终端里执行（`!` 前缀让命令直接在本会话里跑，输出会回到对话中）：

```
! npx eas-cli@latest login
```

会打开浏览器让你授权；授权成功后终端显示 `Logged in as <你的账号>`。

### 2. 关联项目（仅需一次）

```
npx eas-cli@latest init
```

会询问是否创建新的 EAS 项目，选 **Yes**，并把 `projectId` 写进 `app.json` 的 `extra.eas.projectId`。

> 注意：`init` 会提示是否覆盖 `android.package`，保持 `com.jizhangben.app` 不要改。

### 3. 构建 APK

```
npx eas-cli@latest build -p android --profile preview
```

- 首次构建会排队，通常 10–30 分钟
- 完成后终端与 https://expo.dev 的构建页面都会给出 APK 下载链接
- `preview` 配置使用 `distribution: internal` + `buildType: apk`，可以直接下载安装

### 4. 安装到手机

1. 手机上打开构建页给出的链接（或把 APK 传到手机）
2. 允许「安装未知来源应用」
3. 安装后首次启动会请求通知权限（用于记账提醒）

### 5. 后续更新

改了代码后再跑一次第 3 步即可。若只改了 JS，也可以用 `npx eas-cli@latest update` 做 OTA 更新（无需重新安装 APK）。

## 已知限制

- **只支持 Android**：Windows 环境无法构建 iOS 包
- **提醒通知**：本地每日通知在正式 APK 中可正常工作；Expo Go 中表现可能受限，请以 APK 为准
- **数据只在本机**：卸载应用或用「清除数据」会丢失全部记录，请在设置页定期「导出 JSON 备份」。换机时在新手机上用「从 JSON 恢复」导入
- **系统分享面板**：导出 CSV/JSON 依赖手机上的分享面板，可选择保存到文件或发送给自己

## 常见问题

| 现象 | 处理 |
|---|---|
| `eas build` 报未登录 | 重新执行 `npx eas-cli@latest login` |
| 构建失败在 Gradle 阶段 | 到 https://expo.dev 的构建日志看具体报错；多数是依赖版本，可执行 `npx expo-doctor` 检查 |
| 安装时报「应用未安装」 | 手机上已有同包名不同签名的旧版本，先卸载旧版 |
| 提醒不触发 | 检查系统设置里「记账本」的通知权限与电池优化；部分国产 ROM 需要额外允许「自启动」 |
