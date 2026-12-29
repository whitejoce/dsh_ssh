# DSH SSH 插件

**用一句话，管理你的服务器。**

在 DeepSeek Harness 的对话里选好 SSH 主机，用自然语言告诉 AI 你想做什么。AI 可以通过 SSH 运行命令、通过 SFTP 传输文件。你可以在对话里核对命令和输出，在右侧查看远程文件和 Linux 状态。

[快速开始](#快速开始) · [权限与安全](#权限与安全) · [自定义监控](docs/monitoring.md) · [开发文档](docs/development.md)

[![DSH SSH 对话与主机概览](imgs/framed/demo-dark.svg)](imgs/demo-dark.png)


- **每个对话单独选主机。** 输入框下方显示当前目标。切换对话时，各自的选择互不影响，选「本地」即可退出远程模式。
- **沿用已有的 SSH 配置。** 直接选择 OpenSSH 别名，支持私钥、密码和跳板机。多条对话可以复用连接，也可以为每条对话独立连接。
- **随时自己接手。** 在主机卡片点「远程文件」即可预览文本、拖入文件上传，切到「主机概览」查看 CPU、内存、磁盘和负载。需要手动操作时可点「打开终端」。

## 快速开始


### 1. 安装插件

如果 DSH 正在运行，先在启动它的终端按 `Ctrl+C` 停止。依次执行下面两条命令，安装插件并启动网页端。

```sh
dsh plugin --profile web add github:whitejoce/dsh_ssh
dsh web
```

刷新 DSH 页面，左侧出现 **SSH 主机** 就表示加载成功。

### 2. 添加主机

点左侧 **SSH 主机**。如果列表里已经有你在 `~/.ssh/config` 中配置的主机，可以直接去第 3 步。

[![新建主机表单](imgs/framed/ssh-connect.svg)](imgs/ssh-connect.png)

### 3. 在对话里选择主机

1. 回到对话，点输入框下方的 **SSH**，选择刚才的主机。
2. 首次连接时，向管理员核对服务器指纹，一致后再确认。需要密码或私钥口令时，在认证窗口填写。

## 权限与安全

- 在管理台连接主机不会自动授权给对话。默认由你选择目标，只有在「Agent 与隔离」中开启「允许 Agent 自主连接」后，AI 才能自主连接该主机。
- 只有插件的 SSH 和 SFTP 工具访问远端。DSH 的普通 Shell 和文件工具仍在本地执行。
- DSH 的沙箱模式与审批策略共同决定远程操作能否执行。`workspace-write`/`read-only` 下需要审批的 SSH 操作由审批策略处理；审批策略为 `never` 时会直接拒绝而不弹窗。`danger-full-access` 下 SSH 工具不请求审批，会直接执行，只有确认需要放开时才使用「完全权限」。只读的 `ssh_status`/`ssh_output` 不触发审批。
- 建议使用权限受限的远端账号，并注意命令输出和文件内容可能进入模型上下文。
- 需要输入凭据时，请通过 HTTPS 或本机回环地址访问 DSH。更改 SSH 配置后，如果看到配置变化提示，请核对地址并在对应对话中重新连接。

## 卸载

```sh
dsh plugin --profile web remove @local/dsh-ssh
```

重启 DSH 并刷新页面后生效。

## 更多资料

- [自定义监控](docs/monitoring.md) · 添加指标、设置单台主机的覆盖规则
- [开发文档](docs/development.md) · 本地安装、测试、发布和实现细节
- [Pi Agent 版本](https://github.com/whitejoce/pi-extensions) · [MIT 许可证](LICENSE)
