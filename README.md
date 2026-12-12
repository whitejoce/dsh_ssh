# dsh-ssh

DeepSeek Harness (DSH) 的 SSH 主机管理、连接池复用与会话级 SSH/SFTP 工具插件。

## 目录结构

- `client.js`：DSH 前端 UI（侧栏概览拓扑/列表管理页、对话栏主机切换器、认证 Dock、只读 `~/.ssh/config` 预览）
- `index.js`：DSH Host 服务入口（暴露 `sshDesk/call` 与 `sshDesk/manage`）
- `desk.mjs`：共享连接池、会话绑定、Agent 工具注册（`ssh_exec` / `ssh_upload` / `ssh_download` / `ssh_status` / `ssh_output` / `ssh_connect`）以及 DSH `sandboxPolicy` / `approval` / `sessionTitle` 集成
- `engine.mjs` / `auth.mjs` / `vault.mjs`：SSH 引擎、交互式认证事务、Windows 凭据管理器存储
- `config.mjs` / `policy.mjs`：OpenSSH 配置安全读写（带备份）与 `~/.ssh/dsh-ssh.json` 策略及自定义指标配置
- `core/`：独立运行的 SSH/SFTP 核心运行时（可通过 `npm run build:core` 从 `../pi_ssh` 重新同步转译）
- `release.mjs`：生成隔离发布目录 `dist/<version>/`（包名重写为 `@local/dsh-ssh-hosts`）

## 开发与发布

```powershell
# 安装依赖（ssh2）
npm ci

# 运行单元测试
npm test

# 生成发布产物 dist/0.3.0/
npm run release

# （可选）从 ../pi_ssh 重新同步转译 core/
npm run build:core
```

DSH Web Profile（`~/.dsh/profiles/web/package.json`）通过 `link:` 指向本仓库的 `dist/0.3.0/`。修改 Host 侧 `.mjs` 后需重启 DSH 或在插件页开关重载；仅修改 `client.js` 后运行 `npm run release` 并强制刷新浏览器即可。
