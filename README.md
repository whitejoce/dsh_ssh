# DSH 原生SSH连接
> `Pi Agent `实现 请看我的 [pi-extensions](https://github.com/whitejoce/pi-extensions) !

DeepSeek Harness (DSH) 的 SSH 主机管理、连接池复用与会话级 SSH/SFTP 工具插件。

## 效果预览

| 浅色主题（Light Theme） | 深色主题（Dark Theme） |
| :---: | :---: |
| ![DSH SSH 浅色主题预览](imgs/demo-light.png) | ![DSH SSH 深色主题预览](imgs/demo-dark.png) |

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

```text
dsh_ssh/
├── package.json            # DSH Bundle 清单（dsh.bundle / dsh.client / engines.dsh）
├── cordis.patch.yml        # DSH Bundle 配置层补丁
├── index.js                # Bundle Host 入口（暴露 sshDesk/call 与 sshDesk/manage）
├── icon.svg                # 插件图标
├── src/
│   ├── client.js           # DSH 前端 UI（管理台、切换器、常驻 HUD、右侧栏、工具卡片）
│   ├── desk.mjs            # 连接池、会话绑定、Agent 工具与管理 RPC、SFTP 与原生服务集成
│   ├── engine.mjs          # SSH 引擎封装与会话级输出隔离
│   ├── auth.mjs            # 交互式认证事务
│   ├── vault.mjs           # 凭据保管库
│   ├── config.mjs          # OpenSSH 配置安全读写（带备份）
│   ├── policy.mjs          # ~/.ssh/dsh-ssh.json 策略、自定义路径与自定义指标
│   └── core/               # 独立运行的 SSH/SFTP 核心运行时
├── locale/                 # 中英文国际化文案（en.json / zh.json）
├── test/                   # 单元测试与集成测试（*.test.mjs）
├── scripts/
│   ├── release.mjs         # 生成本地隔离发布目录 dist/<version>/
│   └── build-core.mjs      # （可选）从上游 pi_ssh 重新转译 src/core/
└── imgs/                   # README 演示截图（不随插件打包）
```

## 安装与使用

### 方式一：直接从 GitHub 安装（推荐）

本插件为纯 ESM JS 实现，无需安装期构建脚本与 `allowBuilds` 授权，可直接通过 `dsh plugin` 安装到指定 Profile：

```sh
# 安装到 web profile（可追加 #<commit-sha> 锁定版本）
dsh plugin --profile web add github:whitejoce/dsh_ssh

# 验证配置层是否生效
dsh --profile web --dump-config

# 启动 DSH
dsh --profile web
```

卸载插件：

```sh
dsh plugin --profile web remove @local/dsh-ssh
```

### 方式二：本地源码开发与链接

```powershell
# 1. 安装依赖（ssh2）
npm ci

# 2. 直接链接源码目录，或生成隔离发布目录 dist/<version>/
npm run release
dsh plugin --profile web add ./dist/0.4.0
```

> 仅修改 `src/client.js` 后运行 `npm run release` 并强制刷新浏览器（`Ctrl+Shift+R`）即可生效；修改 Host 侧 `.mjs` 后需重启 DSH 或在插件页开关重载。

## 开发与测试

```powershell
# 运行全量单元测试（41 项）
npm test

# （可选）从上游 ../pi_ssh 重新同步转译 src/core/
npm run build:core
```
