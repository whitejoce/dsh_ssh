# DSH 原生SSH连接
> `Pi Agent `实现 请看我的 [pi-extensions](https://github.com/whitejoce/pi-extensions) !

DeepSeek Harness (DSH) 的 SSH 主机管理、连接池复用与会话级 SSH/SFTP 工具插件。

## 效果预览

以下为旧版对话界面截图。适配 DSH 0.3 后，主机摘要已移到会话面板，文件浏览器可在右侧「远程 SSH」标签页打开。

| 浅色主题（Light Theme） | 深色主题（Dark Theme） |
| :---: | :---: |
| ![DSH SSH 浅色主题预览](imgs/demo-light.png) | ![DSH SSH 深色主题预览](imgs/demo-dark.png) |

## 核心特性

- **多入口管理与交互**：
  - **SSH 主机管理台**：支持「拓扑图 / 主机表格」「Tabby 风格分标签列表（通用 / Agent 与隔离 / 机器状态 / 远程文件）」「带语法高亮与字段注释的只读配置文件视图」。
  - **对话内快捷交互**：输入框可切换主机、置顶常用目标、查看最近使用的主机或返回本地。会话面板的 SSH 主机卡片默认展开，可查看实际连接地址、默认目录、连接模式和指标。右侧面板默认打开「远程文件」，切换到「主机概览」可查看运行状态、自定义指标和可折叠的连接信息。两个标签页顶部均可复制地址、打开终端或进入主机设置。
- **连接池与会话隔离**：
  - 支持 `shared`（多会话复用底层连接，通过 `ScopedOutputStore` 隔离各会话输出缓存与单轮预算）与 `isolated`（会话独占连接）模式，支持空闲自动回收（`standbyIdleMin`）。
  - 只有开启 `autoConnect` 的主机才会列入 Agent 可自主连接的清单。管理台连接不会自动授权给对话 Agent。管理 RPC 仅向 Owner 开放。
- **SFTP 与主机监控**：
  - 管理台和右侧面板共用文件浏览器，支持文本预览、下载、拖拽多文件上传、新建目录、重命名和删除。右键或使用文件行的「•••」菜单操作。每页最多 500 条，搜索筛选当前页。浏览器上传、下载单文件上限均为 8 MiB。
  - 采集 Linux CPU、内存、磁盘、负载、运行时间与延迟，显示活跃通道。概览表只展示最近 90 秒的缓存指标，未采样或过期时显示「—」。
- **自定义 SSH 配置路径与 DSH 原生能力复用**：
  - 支持指定自定义 SSH 配置文件或目录（自动拼接 `config`），策略文件独立持久化在 `~/.ssh/dsh-ssh.json`。
  - 复用 DSH 原生 `Menu`、`Modal`、`DisclosureRow`、`TerminalBlock`、`SegmentedTabs`、`Switch`、`Tag`、`StateDot` 组件，以及 `open-in-app`、`openWorkspacePath`、`directoryPicker`、`sandboxPolicy`、`approval` 服务，完整适配 Light / Dark 双主题。

## 连接与文件操作

- 修改 SSH 配置、切换配置路径或修改 Include 文件后，旧连接会保留，界面提示配置已变化。配置版本按整份文件及其 Include 计算，编辑其他主机也可能触发提示。请核对实际地址和新配置，在用到该主机的会话中重新连接，再执行远程命令或文件操作。管理台重新连接不会替换其他会话的连接。
- 右侧文件面板跟随当前会话，打开时使用主机默认目录，未设置时从远端用户主目录开始。目录翻页期间若内容变化，可刷新后重新定位。
- 删除或重命名符号链接只操作链接本身。预览、下载会跟随链接。删除文件或空目录无法撤销，确认前请核对主机和完整路径。
- 浏览器上传新文件采用排他创建。覆盖已有普通文件时先写入同目录临时文件，再使用 OpenSSH 的 `posix-rename@openssh.com` 扩展替换。服务器不支持该扩展或不允许在父目录创建文件时，覆盖会失败。替换会保留普通读写执行权限位，所有者、ACL 和扩展属性可能变化。连接异常中断时，可能留下未完成的新文件或临时文件。

## 自定义监控

在主机的「机器状态」页展开「自定义采集指标 (JSON)」，选择「仅此主机」或「全局默认」。原有全局配置继续生效。单台主机保存自己的 JSON 后会替代全局列表，保存 `[]` 可停用该主机的自定义指标。「恢复使用全局指标」会移除该主机的覆盖配置。

```json
[
  { "key": "kernel", "label": "内核版本", "command": "uname -r" }
]
```

每个列表最多 8 项。界面采样时会自动在远端运行这些命令，请只填写可信的只读命令。Agent 的 `ssh_status` 只采集内置指标。

## 目录结构

```text
dsh_ssh/
├── package.json            # DSH Bundle 清单（dsh.bundle / dsh.client / engines.dsh）
├── cordis.patch.yml        # DSH Bundle 配置层补丁
├── index.js                # Bundle Host 入口（暴露 sshDesk/call 与 sshDesk/manage）
├── icon.svg                # 插件图标
├── src/
│   ├── client.js           # DSH 前端 UI（管理台、切换器、会话面板、右侧栏、工具卡片）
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
dsh plugin --profile web add ./dist/0.5.0
```

> 仅修改 `src/client.js` 后运行 `npm run release` 并强制刷新浏览器（`Ctrl+Shift+R`）即可生效；修改 Host 侧 `.mjs` 后需重启 DSH 或在插件页开关重载。

## 开发与测试

```powershell
# 运行单元与集成测试（包含系统凭据管理器临时凭据读写）
npm test

# （可选）从上游 ../pi_ssh 重新同步转译 src/core/
npm run build:core
```
