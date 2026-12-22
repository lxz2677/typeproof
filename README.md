# Typeproof

在网页写内容时静默记录本地打字节奏与过程，一键生成极简高质感的静态证明卡片（PNG），用于优雅、有梗地自证「手搓创作」。

- 面向 **Chromium 内核浏览器**（Chrome / Edge / Brave / Arc，Manifest V3）
- V1 首发支持 **X（`x.com` / `twitter.com`）** 的主发推框、弹层发推框与评论回复框
- **MIT 协议开源**，极简权限（仅申请 `storage` 与 X 站点匹配）

## 核心特性

- **双风格高清证明卡（3x Canvas PNG）**
  - **热敏小票风**：暖米白热敏纸与上下锯齿边缘、等宽数字账单、敲击/删除/粘贴脉冲条与微斜印章（`100% 纯手搓` / `含 X% 粘贴`）。
  - **极简打字心电图风**：一键切换深色 / 浅色示波器风格，绿色输入波形、红色退格尖峰、橙色粘贴竖线与最长停顿标注。
  - 支持「复制图片」（直接 `Cmd+V` / `Ctrl+V` 回 X 输入框作为配图）与「下载 PNG」。
- **零侵入录制 & 实时草稿置顶**
  - 不向 X 页面注入任何浮动按钮或角标。
  - 敲下第一个字即在内存中实时记录；**发推前**打开浏览器右上角 Popup，第一条默认置顶并选中当前实时草稿，随手即可复制证明卡贴进同一条推文。
  - 发推 / 回复提交后自动归档至 `chrome.storage.local`（滚动保留最近 20 条），支持历史切换、单条删除与一键清空。
- **智能粘贴豁免**
  - 粘贴图片 / 文件（例如把刚复制的证明图贴进推文）：自动豁免。
  - 纯 URL 链接、`@username`、`#hashtag`、纯表情/符号、以及去除 URL 后 ≤ 10 字符的短专有名词/版本号：自动豁免，不误判为搬运正文；混合粘贴仅统计剔除 URL 后的正文部分。
- **中 / 英双语 & 本地按键明细**
  - 默认跟随浏览器语言，Popup 右上角支持 `中文 / EN` 一键切换并记住偏好。
  - Popup 底部提供默认折叠的「本地按键明细」（支持连续退格聚合 `⌫ ×6`、停顿 `⏸ Xs`、中文 IME 上屏词与已豁免粘贴记录），**仅本地可见，绝不印在导出的 PNG 图片上**。
- **纯本地运行，不联网、不上传**
  - 所有录制数据与历史记录仅保存在本地浏览器，不发起任何网络请求。

## 本地开发与 Chrome 加载

环境要求：Node.js 22+、pnpm 10+。

```bash
# 安装依赖
pnpm install

# 类型检查
pnpm typecheck

# 运行单元测试
pnpm test

# 构建 Chromium 扩展（产物输出至 .output/chrome-mv3）
pnpm build

# 打包发布用 ZIP（产物输出至 .output/typeproof-<version>-chrome.zip）
pnpm zip

# 本地热更新开发
pnpm dev
```

在 Chrome 中加载本地构建产物：

1. 打开 `chrome://extensions/`
2. 打开右上角「开发者模式」
3. 点击「加载已解压的扩展程序」，选择 `.output/chrome-mv3` 目录
4. 访问 `x.com`，在任意发推框或回复框敲几行字，点击右上角 Typeproof 图标即可预览与复制证明卡

## 架构与新增站点 Adapter

核心录制（`src/core/`）、Canvas 渲染（`src/render/`）与站点适配（`src/adapters/`）完全解耦。

后续接入 Threads、小红书、即刻等平台只需三步：

1. 在 `src/adapters/` 下新建适配器，实现 `SiteAdapter` 接口（定义 `id`、`siteLabel`、`matchPatterns`、`matchesUrl`、`resolveEditor`、`findEditors`、`readPlainText` 与 `observeSubmit`）；
2. 在 `src/adapters/registry.ts` 中调用 `registerSiteAdapter(YourAdapter)` 注册；
3. 在 `entrypoints/content.ts` 的 `matches` 数组中补充对应的站点匹配规则。

## 发版流程（Tag 自动构建与 Release）

仓库配置了 `.github/workflows/release.yml`：

1. 更新 `package.json` 中的 `version`（例如 `0.1.0`）并合入 `main`；
2. 打同名 tag 并推送：
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. GitHub Actions 将自动执行：
   - 类型检查、单元测试、版本号一致性校验
   - 打包 Chromium 扩展 ZIP 并校验 `manifest.json` 权限最小化
   - 生成 `SHA256SUMS.txt` 并通过 `gh release create` 自动创建 GitHub Release

## License

[MIT](./LICENSE)
