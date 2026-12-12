# dsh-ssh

DeepSeek Harness (DSH) 的 SSH 主机管理、连接池复用与会话级 SSH/SFTP 工具插件。

## 效果预览

### 浅色主题（Light Theme）
![DSH SSH 浅色主题预览](imgs/demo-light.png)

### 深色主题（Dark Theme）
![DSH SSH 深色主题预览](imgs/demo-dark.png)

## 核心特性

- **多入口管理与交互**：
  - **SSH 主机管理台**：支持「概览拓扑图」「Tabby 风格分标签列表（通用 / Agent 与隔离 / 机器状态 / 远程文件）」「带语法高亮与字段注释的只读配置文件视图」。
  - **对话内快捷交互**：输入框主机切换器（含悬停实时状态卡）、右上角常驻磨砂状态浮窗（展开显示完整指标 + 自定义指标，折叠态显示 CPU / 内存 / 延迟芯片）、右侧边栏「远程 SSH」面板与原生 `tool.call.toolview` 命令卡片。
- **连接池与会话隔离**：
  - 支持 `shared`（多会话复用底层连接，通过 `ScopedOutputStore` 隔离各会话输出缓存与单轮预算）与 `isolated`（会话独占连接）模式，支持空闲自动回收（`standbyIdleMin`）。
  - 仅 `autoConnect: true` 的主机暴露给对话 Prompt；管理台连接不会自动授权给对话 Agent；所有管理 RPC 严格限定 Owner。
- **SFTP 与主机监控**：
  - 内置远程文件浏览、下载与拖拽上传（单文件上限 8 MiB），支持局部异步刷新。
  - 实时采集 CPU、内存、磁盘、负载、Uptime、延迟与活跃通道，支持按主机配置自定义监控命令指标。
- **自定义 SSH 配置路径与 DSH 原生能力复用**：
  - 支持指定自定义 SSH 配置文件或目录（自动拼接 `config`），策略文件独立持久化在 `~/.ssh/dsh-ssh.json`。
  - 复用 DSH 原生 `Menu`、`Modal`、`DisclosureRow`、`TerminalBlock`、`SegmentedTabs`、`Switch`、`Tag`、`StateDot` 组件，以及 `open-in-app`、`openWorkspacePath`、`directoryPicker`、`sandboxPolicy`、`approval` 服务，完整适配 Light / Dark 双主题。

## 目录结构

- `client.js`：DSH 前端 UI（管理台全视图、对话主机切换器、常驻 HUD、右侧栏面板、工具渲染卡片）
- `index.js`：DSH Host 服务入口（暴露 `sshDesk/call` 与 `sshDesk/manage`）
- `desk.mjs`：共享连接池、会话绑定、Agent 工具注册（`ssh_exec` / `ssh_upload` / `ssh_download` / `ssh_status` / `ssh_output` / `ssh_connect`）、SFTP 管理接口与 DSH `sandboxPolicy` / `approval` / `sessionTitle` / `directoryPicker` 集成
- `engine.mjs` / `auth.mjs` / `vault.mjs`：SSH 引擎、交互式认证事务、凭据保管库
- `config.mjs` / `policy.mjs`：OpenSSH 配置安全读写（带备份）与 `~/.ssh/dsh-ssh.json` 策略、自定义路径及自定义指标配置
- `core/`：独立运行的 SSH/SFTP 核心运行时（可通过 `npm run build:core` 从上游 `pi_ssh` 重新同步转译）
- `locale/`：中英文国际化文案
- `release.mjs`：生成隔离发布目录 `dist/<version>/`（包名重写为 `@local/dsh-ssh-hosts`，仅打包 `package.json` `files` 白名单内容，不含演示图片与测试文件）
- `imgs/`：README 演示截图（仅用于仓库文档展示，不随插件发布包分发）

## 安装与使用

```powershell
# 1. 安装依赖（ssh2）
npm ci

# 2. 生成发布产物 dist/0.3.0/
npm run release
```

在 DSH Web Profile（`~/.dsh/profiles/web/package.json`）中链接本地发布目录：

```json
{
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "@local/dsh-ssh-hosts"
      ]
    }
  },
  "dependencies": {
    "@local/dsh-ssh-hosts": "link:<path-to-dsh_ssh>/dist/0.3.0"
  }
}
```

> 仅修改 `client.js` 后运行 `npm run release` 并强制刷新浏览器（`Ctrl+Shift+R`）即可生效；修改 Host 侧 `.mjs` 后需重启 DSH 或在插件页开关重载。

## 开发与测试

```powershell
# 运行全量单元测试（41 项）
npm test

# （可选）从上游 ../pi_ssh 重新同步转译 core/
npm run build:core
```

## 分发控制与隐私边界

本仓库通过 `.gitignore` 与 `package.json` `files` 白名单实行严格分发控制，以下内容**永不同步**至 GitHub 或插件发布包：

- **本地私有与敏感信息**：个人 `~/.ssh/config`、策略文件 `dsh-ssh.json` / `ssh.json`、私钥与凭据（`*.pem`、`*.key`、`*.ppk`、`id_rsa*`、`id_ed25519*`、`known_hosts*`、`.env*`、`*credentials*`、`*token*`）。
- **未分发与本地临时内容**：`dist/` 构建产物、`node_modules/`、本地调试笔记与草稿（`docs/local/`、`*.local.md`、`scratch/`、`tmp/`）。
- **发布包白名单隔离**：`release.mjs` 仅打包 `package.json` `files` 声明的运行时文件，演示图片 `imgs/` 与单元测试 `*.test.mjs` 不会进入 `dist/<version>/`。
