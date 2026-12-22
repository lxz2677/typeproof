# Typeproof

在网页写内容时静默记录本地打字节奏，一键生成简洁的静态证明卡片（PNG），用于自证「手搓创作」。

- 支持 **Chromium 内核浏览器**（Chrome / Edge / Arc / Brave，Manifest V3）
- V1 支持 **X（`x.com` / `twitter.com`）** 的主发推框、弹层发推框与评论回复框
- **MIT 协议开源**，极简权限（仅申请 `storage` 与 X 站点匹配）

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/assets/preview-receipt.png" width="340" alt="Typeproof 热敏小票风证明卡示例" />
    </td>
    <td align="center" width="50%">
      <img src="./docs/assets/preview-ecg.png" width="400" alt="Typeproof 打字心电图深色版证明卡示例" />
    </td>
  </tr>
  <tr>
    <td align="center"><strong>热敏小票风</strong><br />暖米白锯齿纸面、脉冲节奏条与手搓印章</td>
    <td align="center"><strong>打字心电图（深色版）</strong><br />输入/退格波形、最长停顿标注与四栏指标</td>
  </tr>
</table>

## 安装

现阶段暂不上架 Chrome 应用商店，请直接通过 GitHub Releases 手动安装，适用于 Chrome、Edge、Arc、Brave 等 Chromium 内核浏览器：

1. 前往本仓库 [Releases](https://github.com/lxz2677/typeproof/releases/latest) 页面，下载最新的 `typeproof-*-chrome.zip`（如 `typeproof-0.1.0-chrome.zip`）；
2. 将压缩包解压到本地固定目录（不要删除解压后的文件夹）；
3. 在浏览器地址栏打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启右上角「开发者模式」；
4. 点击「加载已解压的扩展程序」，选择刚才解压出来的文件夹即可。

安装完成后打开 `x.com`，在任意发推框或回复框正常打字，点击浏览器右上角 Typeproof 图标即可预览、复制或下载证明卡。

- **如何升级**：下载新版 `typeproof-*-chrome.zip` 覆盖解压到原目录，再在扩展管理页点击 Typeproof 卡片上的刷新按钮即可。
- **隐私说明**：所有输入与历史记录仅存本地浏览器，不联网、不上传任何内容；扩展仅申请 `storage` 权限及 `x.com` / `twitter.com` 站点匹配。

## 功能介绍

- **双风格高清证明卡（3x Canvas PNG）**
  - **热敏小票**：暖米白纸面与上下锯齿边缘、敲击/删除/粘贴脉冲条、等宽数字账单与微斜印章（`100% 纯手搓` / `含 X% 粘贴`）。
  - **打字心电图**：支持切换深色 / 浅色风格，包含绿色输入波形、红色退格尖峰、橙色粘贴竖线与最长停顿标注（停顿 ≥ 10 秒时显示）。
  - 支持「复制图片」（直接 `Cmd+V` / `Ctrl+V` 贴回 X 输入框作为配图）与「下载 PNG」。
- **零侵入录制与实时草稿置顶**
  - 不向 X 页面注入任何浮动按钮或角标。
  - 敲下第一个字即在内存中实时记录；**发推前**点开 Popup，当前「实时草稿」会默认置顶并选中，可直接复制证明卡贴进同一条推文。
  - 发推或回复提交后自动归档至 `chrome.storage.local`（滚动保留最近 20 条），支持历史切换、单条删除与二次确认清空。
- **智能粘贴豁免**
  - 粘贴图片 / 文件（例如把刚复制的证明卡贴进推文）：自动豁免。
  - 纯 URL 链接、`@username`、`#hashtag`、纯表情/符号，以及去除 URL 后 ≤ 10 字符的短专有名词/版本号：自动豁免；混合粘贴仅统计剔除 URL 后的正文部分。
- **中 / 英双语与折叠「按键明细」**
  - 默认跟随浏览器语言，Popup 右上角支持 `中文 / EN` 一键切换并记住偏好。
  - Popup 底部提供默认折叠的「按键明细」（聚合连续退格 `⌫ ×6`、停顿 `⏸ Xs`、中文输入法上屏词与已豁免粘贴记录），仅本地弹窗可见，不会印在导出的 PNG 上。

## 本地开发与构建

环境要求：Node.js 22+、pnpm 10+。

```bash
# 安装依赖
pnpm install

# 类型检查
pnpm typecheck

# 运行单元测试
pnpm test

# 构建 Chromium 扩展（输出至 .output/chrome-mv3）
pnpm build

# 打包发布用 ZIP（输出至 .output/typeproof-<version>-chrome.zip）
pnpm zip

# 本地热更新开发
pnpm dev
```

本地调试时，在 `chrome://extensions` 开启「开发者模式」，点击「加载已解压的扩展程序」并选择 `.output/chrome-mv3` 目录即可。

## 架构与新增站点 Adapter

核心录制（`src/core/`）、Canvas 渲染（`src/render/`）与站点适配（`src/adapters/`）相互解耦。

后续接入 Threads、小红书、即刻等平台只需三步：

1. 在 `src/adapters/` 下新建适配器，实现 `SiteAdapter` 接口（`id`、`siteLabel`、`matchPatterns`、`matchesUrl`、`resolveEditor`、`findEditors`、`readPlainText`、`observeSubmit`）；
2. 在 `src/adapters/registry.ts` 中调用 `registerSiteAdapter(YourAdapter)` 注册；
3. 在 `entrypoints/content.ts` 的 `matches` 数组中补充对应的站点匹配规则。

## 发版流程

仓库配置了 `.github/workflows/release.yml`：

1. 更新 `package.json` 中的 `version`（例如 `0.1.0`）并合入 `main`；
2. 打同名 tag 并推送：
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. GitHub Actions 将自动执行类型检查、单元测试、版本号一致性校验，打包 `typeproof-<version>-chrome.zip` 并校验 `manifest.json` 最小权限，生成 `SHA256SUMS.txt` 后自动创建 GitHub Release。

## License

[MIT](./LICENSE)
