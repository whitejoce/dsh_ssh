[返回 DSH SSH](../README.md) · [自定义监控](monitoring.md)

# 开发 DSH SSH

插件使用 ESM JavaScript，前端面向 DSH Web。兼容版本以 [package.json](../package.json) 的 `engines.dsh` 为准。以下命令在仓库根目录使用 PowerShell 执行，要求本机已有 Node.js、npm 和 DSH。

## 链接源码

先运行 `dsh --profile web --dump-config`，检查当前配置里是否已安装此插件。只保留一种安装来源，避免重复注册 `sshDesk`。

| 来源 | 包名 | 配置条目 |
| --- | --- | --- |
| GitHub 或本地源码 | `@local/dsh-ssh` | `local-ssh-desk` |
| 本地发布目录 | `@local/dsh-ssh-hosts` | `local-ssh-hosts` |

切换来源前，用 `dsh plugin --profile web remove 包名` 移除旧来源。已经链接本仓库时无需重复添加。

```powershell
npm ci
$path = (Get-Location).Path
dsh plugin --profile web add "$path"
dsh --profile web --dump-config
dsh web
```

链接源码后，修改 `src/client.js` 可用 `Ctrl+Shift+R` 强制刷新页面。修改 `index.js` 或服务端模块后重启 DSH。使用发布目录时，先重新生成发布文件，再刷新或重启。

## 测试

`npm test` 运行单元测试和集成测试，其中 SSH vault 测试会在系统凭据管理器中临时写入并读取凭据。

如需跳过该测试，可执行下面的命令。示例路径适用于通过 npm 全局安装 DSH 的 Windows 环境，其他安装方式请将 `DSH_INSTALL_DIR` 指向实际的 DSH 包目录。

```powershell
$env:DSH_INSTALL_DIR = Join-Path $env:APPDATA 'npm/node_modules/@deepseek-ai/dsh'
node --test --test-skip-pattern='SSH vault round trip' test/*.test.mjs
```

## 生成本地发布目录

```powershell
npm run release
```

[发布脚本](../scripts/release.mjs) 会**清空并重建** `dist/<version>/`，复制清单中的插件文件，改写包名、配置条目和客户端命名空间，并移除脚本字段。它不会发布到 npm 或自动安装插件。

要验证发布产物，先移除同一配置下的源码链接，再从版本目录安装。只做源码开发时可以跳过这一步。

```powershell
$version = (Get-Content -Raw -Encoding utf8 package.json | ConvertFrom-Json).version
dsh plugin --profile web add "./dist/$version"
```

## 代码导航

| 文件 | 职责 |
| --- | --- |
| [cordis.patch.yml](../cordis.patch.yml) · [index.js](../index.js) | 加载插件，注册 `sshDesk/call` 与 `sshDesk/manage` |
| [src/client.js](../src/client.js) | 主机管理台、对话切换器、主机卡片、右侧面板与工具结果 |
| [src/desk.mjs](../src/desk.mjs) | 连接池、会话绑定、Agent 工具、管理接口、SFTP 和 DSH 审批 |
| [src/engine.mjs](../src/engine.mjs) · [src/core](../src/core/) | SSH/SFTP 运行时、输出隔离和指标采集 |
| [src/auth.mjs](../src/auth.mjs) · [src/vault.mjs](../src/vault.mjs) | 交互认证和凭据存储 |
| [src/config.mjs](../src/config.mjs) · [src/policy.mjs](../src/policy.mjs) | OpenSSH 配置读写与备份、主机策略和指标 |
| [locale](../locale/) · [test](../test/) | 插件中英文简介与自动化测试 |

`src/core/` 已随仓库提供。仅当需要从相邻的 `../pi_ssh` 工程同步时，才运行 `npm run build:core`。请先检查[转译脚本](../scripts/build-core.mjs)所需的 TypeScript 环境，并保存本地修改，生成过程会覆盖核心文件。

## 连接与配置

- 管理接口仅对 Owner 开放。管理台连接与对话授权分开处理。只有开启 `autoConnect` 的主机才会列入 Agent 自主连接清单。
- `shared` 复用底层连接，`ScopedOutputStore` 分开保存各对话的输出缓存和单轮预算。`isolated` 为每个对话建立独立连接。`standbyIdleMin` 控制空闲回收。
- 自定义 OpenSSH 路径可以是文件或目录，目录会自动追加 `config`。策略独立存放在 `~/.ssh/dsh-ssh.json`。
- 配置版本覆盖主文件及其 Include 文件，编辑其他主机也可能触发变更提示。已有连接仍会保留，远程操作需在对应对话核对地址并重新连接。管理台重连不会替换其他对话的连接。
- 主机列表概览仅显示最近 90 秒的缓存指标，未采样或过期时显示「—」。

## 文件操作边界

- 右侧文件面板跟随当前对话，从主机默认目录或远端用户主目录开始。每页最多 500 条，搜索只筛选当前页。翻页期间目录有变化时应刷新。
- 浏览器上传、下载单文件上限均为 8 MiB。删除或重命名符号链接只操作链接本身，预览和下载会跟随链接。删除文件或空目录无法撤销。
- 上传新文件采用排他创建。覆盖普通文件时先写入同目录临时文件，再用 OpenSSH 的 `posix-rename@openssh.com` 扩展替换。缺少扩展或父目录创建权限时，覆盖会失败。
- 替换会保留普通读写执行权限位，所有者、ACL 和扩展属性可能变化。连接异常中断可能留下未完成的新文件或临时文件。
