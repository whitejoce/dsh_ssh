window.__ModuleLoader__.load({
  id: '@local/dsh-ssh',
  factory(require) {
    const {
      createElement: h, Fragment, Component, useState, useRef, useLayoutEffect, useEffect, useCallback, useSyncExternalStore,
    } = require('react');
    const { createPortal } = require('react-dom');
    const ui = require('@deepseek-ai/dsh-client-ui-primitives');
    const {
      Button, Input, Checkbox, Switch, StateDot, Tag, Menu, MenuSurface, SegmentedTabs, Modal, useDismissOnOutsidePointer,
      DisclosureRow, TerminalBlock, ReadBlock, CodeBlock, languageForPath, FileTypeIcon, TextShimmer,
      IconSearchOutlineRegular, IconEyeOutlineRegular, IconEyeOffOutlineRegular,
      IconChevronDownOutlineRegular, IconChevronRightOutlineRegular, IconChevronLeftOutlineRegular,
      IconCheckOutlineRegular, IconCloseOutlineRegular, IconPlusOutlineRegular, IconRefreshOutlineRegular,
      IconEditOutlineRegular, IconShieldOutlineRegular, IconGaugeOutlineRegular, IconRightUpOutlineRegular,
      IconTrashOutlineRegular, IconSettingsOutlineRegular, IconLinkOutlineRegular, IconCopyOutlineRegular,
      IconCodeOutlineRegular, IconUploadOutlineRegular, IconDownloadOutlineRegular,
    } = ui;
    const svgIcon = path => ({ size = 16 }) => h('svg', {
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
      stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
    }, h('path', { d: path }));
    // Fallback for icons introduced after DSH 0.2.2-rc.5.
    const IconTerminalOutlineRegular = ui.IconTerminalOutlineRegular || svgIcon('M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M6 9l3 3-3 3m6 0h5');
    const IconWindowOutlineRegular = ui.IconWindowOutlineRegular || svgIcon('M3 4h18v12H3zM12 16v4m-5 0h10');
    const IconWifiOutlineRegular = ui.IconWifiOutlineRegular || IconLinkOutlineRegular;
    const IconWifiOffOutlineRegular = ui.IconWifiOffOutlineRegular || IconCloseOutlineRegular;
    const IconFolderFallback = svgIcon('M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z');
    const IconFileFallback = svgIcon('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5');
    const fileGlyph = (item, size = 16) => FileTypeIcon
      ? h(FileTypeIcon, item?.kind === 'dir' ? { kind: 'folder', size } : { path: item?.name || 'file', size })
      : (item?.kind === 'dir' ? h(IconFolderFallback, { size }) : h(IconFileFallback, { size }));

    const fields = ['Host', 'HostName', 'Port', 'User', 'IdentityFile', 'ProxyJump'];
    const hints = ['dev', 'dev.example.org', '22', 'ubuntu', '~/.ssh/id_ed25519', 'bastion'];
    const messages = {
      hostSummary: ['主机概览', 'Host overview'], runtimeStats: ['运行状态', 'System status'],
      extraStats: ['自定义指标', 'Custom metrics'], connectionInfo: ['连接信息', 'Connection details'],
      commandTime: ['命令延迟', 'Command latency'], architecture: ['系统架构', 'Architecture'], kernelVersion: ['内核版本', 'Kernel'],
      justUpdated: ['刚刚更新', 'Just updated'], secondsAgo: [' 秒前更新', 's ago'],
      lineWrap: ['自动换行', 'Wrap lines'], noLineWrap: ['取消换行', 'Unwrap lines'],
      emptyFile: ['空文件', 'Empty file'], clipboardError: ['复制失败', 'Copy failed'],
      backToFiles: ['返回列表', 'Back to files'], editPath: ['输入路径', 'Edit path'], linesCount: ['行', 'lines'],
      staleConfig: ['SSH 配置已变化，请核对地址并重新连接。', 'SSH configuration changed. Check the address and reconnect.'],
      activeTarget: ['实际连接', 'Live target'], configuredTarget: ['当前配置', 'Configured target'],
      fileActions: ['文件操作', 'File actions'], searchFiles: ['筛选当前页', 'Filter this page'],
      previousPage: ['上一页', 'Previous'], nextPage: ['下一页', 'Next'],
      currentDir: ['默认目录', 'Default directory'],
      uploadProgress: ['正在上传', 'Uploading'], staleData: ['数据已过期', 'Stale data'],
      pin: ['置顶主机', 'Pin host'], unpin: ['取消置顶', 'Unpin host'],
      recentHosts: ['最近使用', 'Recent'], pinnedHosts: ['已置顶', 'Pinned'], moreHosts: ['其他主机', 'Other hosts'],
      tableView: ['列表', 'Table'], graphView: ['拓扑', 'Topology'], connectionTab: ['连接', 'Connection'],
      metricScope: ['仅此主机', 'This host'], metricGlobal: ['全局默认', 'Global defaults'],
      metricWarning: ['采样时会自动执行这些命令，请仅填写可信的只读命令。', 'These commands run automatically during sampling. Enter only trusted read-only commands.'],
      metricInherit: ['恢复使用全局指标', 'Use global metrics'],
      metricInheritHint: ['移除此主机的自定义配置并恢复使用全局监控命令？', 'Remove this host override and resume the global monitoring commands?'],
      metricOverride: ['此主机已覆盖全局默认值', 'This host overrides global defaults'],
      linkTarget: ['预览将跟随符号链接', 'Preview follows the symbolic link'],
      title: ['SSH 主机', 'SSH hosts'], close: ['关闭', 'Close'], add: ['新建主机', 'New host'], search: ['搜索别名、地址或用户', 'Find host or user'],
      reload: ['重新加载', 'Reload'], empty: ['未找到主机', 'No matching hosts'], config: ['配置', 'Config'], source: ['主文件原文', 'Main file'], metrics: ['机器状态', 'System'],
      connect: ['连接并授权', 'Connect & authorize'], disconnect: ['断开', 'Disconnect'], select: ['设为目标', 'Select target'], current: ['当前目标', 'Current target'],
      connected: ['已连接', 'Connected'], disconnected: ['未连接', 'Disconnected'], connecting: ['连接中', 'Connecting'], error: ['连接失败', 'Connection failed'],
      Host: ['别名', 'Alias'], HostName: ['主机地址', 'Address'], Port: ['端口', 'Port'], User: ['用户名', 'User'], IdentityFile: ['密钥路径', 'Key path'], ProxyJump: ['跳板机', 'Jump host'],
      readonly: ['此条目只读。请在来源文件中编辑。', 'Read only. Edit this entry in its source file.'],
      preview: ['预览更改', 'Review changes'], save: ['确认保存', 'Save changes'], back: ['返回编辑', 'Back to edit'], undo: ['撤销修改', 'Reset'],
      discard: ['放弃尚未保存的修改？', 'Discard unsaved changes?'], discardTitle: ['放弃未保存修改', 'Discard changes'],
      saved: ['已保存。新配置在下次连接时生效。', 'Saved. Changes apply on the next connection.'],
      unchanged: ['没有内容变动', 'No changes'], busy: ['处理中…', 'Working…'], review: ['核对将写入的内容', 'Review changes before saving'],
      channels: ['活跃通道', 'Active channels'], sample: ['获取状态', 'Read stats'], help: ['基于当前活跃 SSH 连接按需采集基础指标。', 'Collect core Linux metrics over the live SSH connection.'],
      offline: ['请先连接此主机，再查看机器状态。', 'Connect to this host to view system metrics.'], os: ['操作系统', 'System'], uptime: ['运行时间', 'Uptime'], load: ['系统负载', 'Load'],
      cpu: ['CPU', 'CPU'], memory: ['内存', 'Memory'], disk: ['磁盘', 'Disk'], latency: ['延迟', 'Latency'], intent: ['连接后，本会话的助手将按 DSH 的沙箱模式与审批策略执行远程命令；需要审批而策略不允许时会直接拒绝。', 'Connecting lets this session’s agent use SSH under DSH sandbox and approval rules; actions that need approval are rejected when the policy disallows prompts.'],
      switch: ['切换成功后将关闭原连接，中断活跃通道。继续？', 'Switching will interrupt active channels on the previous host. Continue?'],
      interruptTitle: ['中断活跃通道', 'Interrupt active channels'],
      statusError: ['暂时无法确认连接状态', 'Connection status unavailable'],
      auth: ['认证', 'Authentication'], test: ['连接主机', 'Connect'], isolated: ['连接池中的热连接可供会话复用；管理页连接本身不会自动授权给对话 Agent。', 'Pooled connections can be reused by sessions; connecting here does not auto-authorize any chat agent.'],
      verified: ['登录成功', 'Login successful'], stored: ['此别名已保存系统凭据', 'System credential stored for this alias'], replace: ['更换密码', 'Replace password'],
      binding: ['仅在登录地址、用户名、端口和主机指纹匹配时使用已保存的密码。', 'A saved password is used only if the endpoint, user, port and host fingerprint match.'],
      confirmForget: ['删除此别名在系统凭据管理器中保存的密码？', 'Delete this alias’s saved system credential?'],
      verifySave: ['验证并保存', 'Verify and save'], savedLogin: ['已验证登录并保存密码', 'Password verified and saved'],
      needSave: ['请先保存连接配置。', 'Save connection settings first.'], backChat: ['返回会话', 'Back to chat'],
      unavailable: ['无法读取 SSH 配置', 'Cannot read SSH configuration'], updated: ['采集于', 'Sampled at'],
      password: ['登录密码', 'Password'], passphrase: ['私钥口令', 'Key passphrase'], keyboard: ['交互式验证', 'Keyboard-interactive verification'],
      show: ['显示', 'Show'], hide: ['隐藏', 'Hide'], next: ['继续', 'Continue'], skip: ['跳过此密钥', 'Skip this key'],
      cancel: ['取消连接', 'Cancel connection'], cancelAction: ['取消', 'Cancel'], confirmAction: ['确认', 'Confirm'], cancelled: ['已取消连接', 'Connection cancelled'],
      remember: ['在当前会话中记住', 'Remember for this session'], persist: ['保存密码到系统凭据管理器', 'Save password in system credential store'],
      forget: ['忘记已保存的密码', 'Forget saved password'], forgotten: ['已移除保存的密码', 'Saved password removed'], absent: ['未找到保存的密码', 'No saved password found'],
      verify: ['首次连接，核对主机指纹', 'Verify the new host key'], trust: ['信任并继续', 'Trust and continue'],
      compare: ['请通过可信渠道核对 SHA256 指纹。确认后会将主机密钥写入本机的 known_hosts，用于校验后续连接。', 'Verify the SHA256 fingerprint with a trusted source. Trusting this key saves it to known_hosts for future connections.'],
      expired: ['验证已超时，请重新连接。', 'Verification expired. Please reconnect.'],
      committing: ['正在验证，成功后将保存密码…', 'Verifying before saving your password…'],
      vaultError: ['无法读取系统凭据，请手动输入。', 'Cannot read saved system credentials. Enter your password manually.'],
      clearSession: ['断开连接后会清除会话缓存。', 'Disconnect to clear the session cache.'],
      retry: ['验证未通过，请重试。', 'Authentication failed. Try again.'], authError: ['验证失败，请重新连接。', 'Verification failed. Reconnect to try again.'],
      insecure: ['请通过 HTTPS 或本机回环地址打开 DSH 后再输入凭据。', 'Open DSH over HTTPS or a loopback address to enter credentials.'],
      waiting: ['等待验证', 'Awaiting auth'],
      swAuthBusy: ['请先完成或取消当前认证', 'Complete or cancel the active login first'],
      settings: ['主机设置', 'Host settings'], connConfig: ['连接配置', 'Connection'],
      unsaved: ['有未保存修改', 'Unsaved'], readonlyTag: ['只读', 'Read-only'],
      connectNow: ['立即连接主机', 'Connect now'], linesCount: ['行', 'lines'], hostList: ['主机列表', 'Hosts'],
      viewOverview: ['概览', 'Overview'], viewList: ['列表', 'List'], viewSource: ['配置文件', 'Config file'],
      copyAll: ['复制原文', 'Copy'], copied: ['已复制', 'Copied'],
      locateSource: ['在配置文件中查看定位', 'Locate in config file'],
      locatedAt: ['已定位', 'Located'], backList: ['返回主机', 'Back to host'],
      topoApp: ['此应用 · 会话', 'Sessions'], topoHub: ['SSH 连接池', 'SSH Pool'], topoHosts: ['SSH 主机', 'SSH Hosts'],
      thisDevice: ['此设备（无活跃 SSH 会话）', 'This device (no active SSH session)'],
      stateActive: ['使用中', 'Active'], stateStandby: ['备用', 'Standby'], stateOffline: ['离线', 'Offline'],
      sessionBadge: ['会话', 'sessions'], currentSession: ['当前会话', 'Current session'],
      hostCount: ['台机器', 'hosts'], activeSessionsTitle: ['活跃会话与连接复用', 'Active sessions & pool'],
      disconnectHost: ['断开主机连接', 'Disconnect host'],
      disconnectHostConfirm: ['断开此主机的底层 SSH 连接？这会解绑该主机上的所有会话并中断活跃通道。', 'Close the SSH connection for this host? All bound sessions and active channels will be interrupted.'],
      disconnectSessionConfirm: ['断开此会话的 SSH 连接？该会话将切回本地模式。', 'Disconnect SSH for this session? The session will return to local mode.'],
      standbyHint: ['当前位于连接池备用状态，切换会话即可秒连复用。', 'Warm in the shared pool — sessions can reuse this connection instantly.'],
      autoConnectTitle: ['允许 Agent 自主连接', 'Allow autonomous agent connect'],
      autoConnectDesc: ['开启后，Agent 可通过 ssh_connect 按需接入或复用此主机；具体指令执行仍受 DSH 沙箱模式与审批策略约束，审批被禁用时，需要审批的远程操作会被拒绝。', 'Lets the agent connect or reuse this host via ssh_connect; execution remains governed by DSH sandbox and approval rules, and actions that need approval are rejected when prompts are disabled.'],
      autoTag: ['Agent 自动', 'Agent auto'],
      customMetricsTitle: ['自定义采集指标 (JSON)', 'Custom metrics (JSON)'],
      customMetricsHint: ['可选预留：以 JSON 数组定义额外只读命令，例如 [{"key":"gpu","label":"GPU","command":"nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader"}]', 'Optional JSON array of extra read-only commands, e.g. [{"key":"gpu","label":"GPU","command":"..."}]'],
      saveJson: ['保存配置', 'Save JSON'], jsonSaved: ['自定义指标配置已保存', 'Custom metrics saved'],
      invalidJson: ['JSON 格式无效，需要包含 key / label / command 的对象数组', 'Invalid JSON: expected an array of { key, label, command } objects'],
      findHost: ['查找机器', 'Find host'],
      connModeLabel: ['连接模式', 'Connection mode'],
      modeShared: ['复用', 'Shared'],
      modeIsolated: ['独立', 'Isolated'],
      modeInherit: ['跟随默认', 'Default'],
      modeSharedLong: ['复用连接', 'Shared pool'],
      modeIsolatedLong: ['独立连接', 'Isolated'],
      modeDesc: ['复用模式共享底层 SSH 连接并隔离各会话输出预算；独立模式为每个对话建立专属连接，彻底隔离通道与生命周期。', 'Shared mode reuses one SSH transport with per-session output isolation; isolated mode gives every chat its own dedicated SSH connection.'],
      standbyIdleLabel: ['备用回收', 'Standby idle'],
      standbyNever: ['不自动回收', 'Never'],
      standbyMin: ['分钟', 'min'],
      hostMetaTitle: ['主机元信息与隔离策略', 'Agent metadata & isolation'],
      hostNoteLabel: ['机器备注', 'Host note'],
      hostNotePlaceholder: ['例如：内网编译机 / GPU 训练节点（供 Agent 选机参考）', 'e.g. Build server / GPU node (helps agent pick hosts)'],
      defaultCwdLabel: ['默认远程目录', 'Default remote cwd'],
      defaultCwdPlaceholder: ['例如：/srv/app 或 ~/workspace', 'e.g. /srv/app or ~/workspace'],
      savePolicy: ['保存策略', 'Save policy'],
      policySaved: ['主机策略已保存', 'Host policy saved'],
      isolatedTag: ['独立', 'Isolated'],
      sharedTag: ['复用', 'Shared'],
      legendIsolated: ['独立直连', 'Isolated'],
      jumpSession: ['跳转到该会话', 'Open conversation'],
      copySshCmd: ['复制 ssh 命令', 'Copy ssh cmd'],
      filesTab: ['远程文件', 'Files'],
      filesOffline: ['请先连接此主机，再浏览远程文件。', 'Connect to this host to browse remote files.'],
      parentDir: ['上级目录', 'Up'],
      uploadFile: ['上传文件', 'Upload'],
      downloadFile: ['下载', 'Download'],
      emptyDir: ['此目录为空', 'Directory is empty'],
      dropUploadHint: ['支持将本地文件拖拽到此处上传（单文件上限 8 MiB）', 'Drop a local file here to upload (up to 8 MiB)'],
      overwriteTitle: ['覆盖远程文件', 'Overwrite remote file'],
      overwriteConfirm: ['目标文件已存在，是否覆盖？', 'The target file already exists. Overwrite it?'],
      uploadedOk: ['文件已上传', 'File uploaded'],
      downloadedOk: ['已开始下载', 'Download started'],
      fileTooLarge: ['文件超过 8 MiB 浏览器传输上限，请在对话中使用 ssh_upload 工具传输大文件。', 'File exceeds 8 MiB browser limit. Use ssh_upload in chat for larger files.'],
      toolExecTitle: ['SSH 命令', 'SSH Exec'],
      toolUploadTitle: ['SFTP 上传', 'SFTP Upload'],
      toolDownloadTitle: ['SFTP 下载', 'SFTP Download'],
      toolConnectTitle: ['SSH 连接', 'SSH Connect'],
      toolStatusTitle: ['SSH 状态', 'SSH Status'],
      toolOutputTitle: ['SSH 输出分页', 'SSH Output'],
      toolRunning: ['执行中…', 'Running…'],
      toolFailed: ['执行失败', 'Failed'],
      toolDone: ['已完成', 'Done'],
      toolNoOutput: ['（无输出）', '(no output)'],
      toolCollapse: ['收起', 'Collapse'],
      toolExpandRest: ['展开其余行', 'Show remaining lines'],
      toolCopy: ['复制', 'Copy'],
      healthOk: ['运行正常', 'Healthy'],
      healthWarn: ['资源偏紧', 'Elevated'],
      healthHigh: ['负载偏高', 'High load'],
      latFast: ['极快', 'Fast'],
      latGood: ['良好', 'Good'],
      latFair: ['一般', 'Fair'],
      latSlow: ['偏慢', 'Slow'],
      lvlIdle: ['空闲', 'Idle'],
      lvlNormal: ['正常', 'Normal'],
      lvlBusy: ['偏高', 'Busy'],
      lvlFull: ['紧张', 'High'],
      loadShort: ['1/5/15m 负载', '1/5/15m load'],
      availLabel: ['可用', 'free'],
      leftLabel: ['剩余', 'free'],
      diskRoot: ['磁盘 /', 'Disk /'],
      usedLabel: ['已用', 'Used'],
      onlyOnline: ['仅看在线', 'Online only'],
      hubPoolSub: ['共享复用池', 'Shared pool'],
      hubIsoSub: ['默认独立直连', 'Isolated by default'],
      hostDetails: ['主机详情', 'Host details'],
      hostSettingsJump: ['主机设置', 'Host settings'],
      tabGeneral: ['通用', 'General'],
      tabAgent: ['Agent 与隔离', 'Agent & isolation'],
      railStatus: ['运行概况', 'Status'],
      railSessions: ['使用中的会话', 'Sessions'],
      railNoSession: ['暂无会话使用此主机', 'No session is using this host'],
      railOffline: ['未连接。连接后显示实时资源占用。', 'Not connected. Connect to see live resource usage.'],
      railPolicy: ['Agent 策略', 'Agent policy'],
      railEdit: ['编辑', 'Edit'],
      railAuto: ['自主连接', 'Auto-connect'],
      railOn: ['已开启', 'On'],
      railOff: ['未开启', 'Off'],
      railNone: ['未设置', 'Not set'],
      connType: ['连接方式', 'Connection'],
      connDirect: ['直连', 'Direct'],
      connJump: ['跳板机', 'Jump host'],
      authMethod: ['身份验证方法', 'Authentication method'],
      authAuto: ['自动', 'Auto'],
      authPassword: ['密码', 'Password'],
      authKey: ['密钥', 'Key'],
      authAutoHint: ['优先使用默认密钥与 ssh-agent，需要时自动弹出交互验证。', 'Tries default SSH keys and ssh-agent first, prompting interactively when needed.'],
      pwdSavedDesc: ['此连接已保存密码', 'Password saved for this host'],
      pwdNoneDesc: ['尚未保存密码，连接时会按需询问或在此预验证保存。', 'No password saved yet. Enter one below to verify and save.'],
      forgetShort: ['忘记', 'Forget'],
      rightTabTitle: ['远程 SSH', 'Remote SSH'],
      rightTabDesc: ['在对话右侧实时查看 SSH 主机状态与远程文件。', 'Inspect SSH host status and browse remote files beside the chat.'],
      rightPaneEmpty: ['当前会话处于本地模式，未连接 SSH 主机。', 'This session is local — no SSH host connected.'],
      openDesk: ['打开 SSH 主机管理', 'Open SSH hosts'],
      openRightPane: ['查看主机速览', 'Quick host overview'],
      openSideFiles: ['右侧文件栏', 'Remote files pane'],
      configPathLabel: ['配置位置', 'Config location'],
      pickFolder: ['选择目录', 'Choose folder'],
      applyPath: ['应用路径', 'Apply'],
      resetDefaultPath: ['恢复默认', 'Reset default'],
      openFolder: ['打开文件夹', 'Open folder'],
      openInEditor: ['在编辑器中打开', 'Open in editor'],
      openSystemDefault: ['系统默认程序打开文件', 'Open file in default app'],
      editThisHost: ['去编辑', 'Edit'],
      configPathSaved: ['SSH 配置文件路径已切换', 'SSH config path updated'],
      openFailed: ['无法在本地打开该路径', 'Could not open path locally'],
      configPathHint: ['可输入 config 文件路径或所在目录（自动读取其下 config），切换后立即生效。', 'Enter a config file path or folder (loads config inside it). Takes effect immediately.'],
      customTag: ['自定义路径', 'Custom'],
      droppedTitle: ['连接已中断', 'Connection lost'],
      droppedHint: ['SSH 连接已意外断开，请重新连接后再继续远程操作。', 'The SSH connection dropped unexpectedly. Reconnect before running remote actions.'],
      restoreTitle: ['上次连接', 'Last connected'],
      restoreBtn: ['恢复连接', 'Restore'],
      restoreInstant: ['在线可秒连', 'Online · instant'],
      dismissBtn: ['忽略', 'Dismiss'],
      localNode: ['本机', 'Local'],
      samplingMetrics: ['正在采集系统指标…', 'Sampling system metrics…'],
      openTerminal: ['打开终端', 'Open terminal'],
      newFolder: ['新建文件夹', 'New folder'],
      folderNamePrompt: ['输入新文件夹名称', 'Enter new folder name'],
      folderCreated: ['已创建文件夹', 'Folder created'],
      renameItem: ['重命名', 'Rename'],
      renamePrompt: ['输入新名称', 'Enter new name'],
      renamedOk: ['已重命名', 'Renamed'],
      deleteItem: ['删除', 'Delete'],
      deleteItemConfirm: ['确认删除此远程文件或空目录？此操作不可撤销。', 'Delete this remote file or empty directory? This cannot be undone.'],
      deletedOk: ['已删除', 'Deleted'],
      copyPath: ['复制路径', 'Copy path'],
      pathCopied: ['已复制路径', 'Path copied'],
      previewFile: ['预览', 'Preview'],
      previewTruncated: ['仅显示前 256 KiB', 'Showing first 256 KiB'],
      terminalUnavailable: ['当前会话未启用侧栏终端', 'Sidebar terminal is unavailable in this session'],
    };

    const SSH_DIRECTIVE_HINTS = {
      hostname: ['主机地址', 'Host address'],
      user: ['用户名', 'Username'],
      port: ['端口', 'Port'],
      identityfile: ['私钥路径', 'Private key'],
      proxyjump: ['跳板机', 'Jump host'],
      pubkeyauthentication: ['公钥认证', 'Pubkey auth'],
      passwordauthentication: ['密码认证', 'Password auth'],
      identitiesonly: ['仅用指定密钥', 'Identities only'],
      forwardagent: ['转发 SSH Agent', 'Forward agent'],
      serveraliveinterval: ['心跳间隔 (秒)', 'Keepalive (s)'],
      stricthostkeychecking: ['指纹校验策略', 'Host key check'],
      include: ['引入外部配置', 'Include file'],
      match: ['条件块 (只读)', 'Match block'],
    };
    const APP_FALLBACK_NAMES = {
      explorer: '文件资源管理器', finder: 'Finder', filemanager: '文件管理器',
      vscode: 'VS Code', vscodeinsiders: 'VS Code Insiders', cursor: 'Cursor',
      windsurf: 'Windsurf', zed: 'Zed', sublimetext: 'Sublime Text',
      windowsterminal: 'Windows Terminal', terminal: 'Terminal', iterm: 'iTerm',
      intellij: 'IntelliJ IDEA', pycharm: 'PyCharm', webstorm: 'WebStorm',
      goland: 'GoLand', rider: 'Rider', rustrover: 'RustRover',
    };
    const FILE_MANAGER_APPS = new Set(['explorer', 'finder', 'filemanager']);
    const TERMINAL_APPS = new Set(['windowsterminal', 'terminal', 'iterm', 'ghostty', 'warp', 'kitty', 'gitbash', 'gnometerminal', 'konsole']);

    const css = `
.sshDesk{--edge:var(--dsw-alias-border-l2,rgba(0,0,0,.1));--sub:var(--dsw-alias-label-secondary);--accent:var(--dsw-alias-link);--hover:var(--dsw-alias-interactive-bg-hover);--ok:var(--dsw-alias-state-success-primary);--ok-text:#15803d;--warn:var(--dsw-alias-state-warn-primary,#d97706);--warn-text:var(--dsw-alias-state-warn-label,#b45309);--bad:var(--dsw-alias-state-error-primary);--surface-sub:var(--dsw-alias-card-fill,#f7f8fa);--sidebar-bg:var(--dsw-specific-sidebar-fill,#f9fafb);--track:rgba(15,23,42,.09);--card-shadow:0 1px 2px rgba(15,23,42,.04);--mono:var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono","SF Mono",Consolas,Menlo,monospace);font:inherit;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary)}
body[data-ds-dark-theme] .sshDesk{--ok-text:var(--dsw-alias-state-success-secondary,#4ed17e);--warn-text:var(--dsw-alias-state-warn-secondary,#f7ad31);--surface-sub:var(--dsw-alias-bg-layer-2);--sidebar-bg:color-mix(in srgb,var(--hover) 30%,transparent);--track:var(--edge);--card-shadow:none}
.sshDesk *{box-sizing:border-box;min-width:0}
.sshDesk.sshPage{display:grid;grid-template-rows:auto minmax(0,1fr);width:100%;height:100%;min-height:0;flex:1;overflow:hidden;container-type:inline-size}
.sshDesk.sshDock{box-sizing:border-box;flex:none;width:calc(100% - var(--dsh-composer-side-clearance,16px)*2 - var(--dsh-composer-dock-inset,8px)*2);max-width:calc(var(--dsh-composer-card-max-width,760px) - var(--dsh-composer-dock-inset,8px)*2);max-height:46dvh;overflow:auto;padding:12px 16px;margin:0 auto 2px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-1));backdrop-filter:var(--dsw-menu-backdrop-filter,none);border:0.5px solid var(--dsw-alias-border-l1,var(--edge));border-radius:var(--dsw-radius-lg,14px);box-shadow:var(--dsw-elevation-panel,0 4px 18px rgba(0,0,0,.22));--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}
.sshDesk .row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.sshDesk .grow{flex:1}.sshDesk .cut{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sshDesk .bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;padding:10px 16px;border-bottom:0.5px solid var(--edge);background:var(--dsw-alias-bg-base,transparent)}.sshDesk strong{font-size:14px;font-weight:600}
.sshDesk .bar-left{display:flex;align-items:center;gap:8px;justify-self:start}
.sshDesk .ver-tag{font-family:var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono",Consolas,monospace);font-size:11px;font-weight:500;line-height:1;padding:3px 6px;border-radius:999px;color:var(--dsw-alias-label-secondary);background:var(--surface-sub);border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.22));letter-spacing:.01em;user-select:all}
.sshDesk .bar-center{display:flex;align-items:center;justify-self:center}
.sshDesk .bar-right{display:flex;align-items:center;gap:4px;justify-self:end}
.sshDesk .mode-tabs{width:156px}
.sshDesk .cols{display:grid;grid-template-columns:276px minmax(0,1fr);min-height:0}
.sshDesk .hosts{display:flex;flex-direction:column;gap:8px;padding:12px 10px 10px;border-right:0.5px solid var(--edge);background:var(--sidebar-bg);min-height:0}
.sshDesk .hosts-head{display:flex;align-items:center;gap:6px;padding:0 2px}.sshDesk .hosts-title{font-size:12px;font-weight:600;color:var(--sub);letter-spacing:.02em}
.sshDesk .scroll{overflow:auto;overscroll-behavior:contain;min-height:0;padding:2px}
.sshDesk .host-btn{display:flex;align-items:center;width:100%;justify-content:flex-start;text-align:left;padding:8px 9px;gap:9px;margin-bottom:2px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;color:inherit;font:inherit;cursor:pointer;transition:background 80ms ease}
.sshDesk .host-btn:hover:not(:disabled){background:var(--hover)}.sshDesk .host-btn[aria-pressed=true]{background:color-mix(in srgb,var(--accent) 13%,transparent);color:var(--accent)}
.sshDesk .host-btn .host-sub{display:block;font-size:11.5px;line-height:1.4;font-variant-numeric:tabular-nums;letter-spacing:.01em;color:var(--sub);margin-top:1px}
.sshDesk .host-btn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--accent));outline-offset:-2px}
.sshDesk .host-btn:disabled{opacity:.48;cursor:default}
.sshDesk .lead{width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;flex:none}
.sshDesk small,.sshDesk .note{display:block;color:var(--sub);font-size:12px;overflow-wrap:anywhere}
.sshDesk .fail{color:var(--bad);overflow-wrap:anywhere;max-height:80px;overflow:auto;font-size:12px}
.sshDesk .detail-pane{overflow-y:auto;overscroll-behavior:contain;min-height:0;padding:24px clamp(20px,4cqw,40px) 40px}
.sshDesk .desk-col{width:100%;max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
.sshDesk .desk-col.wide{max-width:1120px}
.sshDesk .desk-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
.sshDesk .desk-main{display:flex;flex-direction:column;gap:14px;min-width:0}
.sshDesk .desk-rail{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;align-items:start;min-width:0}
@container(min-width:1180px){.sshDesk .desk-grid.has-rail{grid-template-columns:minmax(0,1fr) 284px;gap:20px}.sshDesk .desk-rail{grid-template-columns:100%;position:sticky;top:0}}
.sshDesk .rail-card .card-head{padding:9px 12px;gap:6px;min-height:40px}
.sshDesk .rail-card .card-title{font-size:12.5px}
.sshDesk .rail-body{padding:12px;display:flex;flex-direction:column;gap:10px}
.sshDesk .rail-empty{display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.sshDesk .rail-muted{color:var(--sub);font-size:12px;line-height:1.5}
.sshDesk .rail-gauges{display:flex;flex-direction:column;gap:8px;width:100%;padding:10px;border:0.5px solid var(--edge);border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:border-color 120ms ease}
.sshDesk .rail-gauges:hover{border-color:color-mix(in srgb,var(--accent) 45%,var(--edge))}
.sshDesk .rail-gauges:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--accent));outline-offset:1px}
.sshDesk .rail-g{display:flex;flex-direction:column;gap:4px}
.sshDesk .rail-g-top{display:flex;justify-content:space-between;gap:6px;font-size:11.5px;color:var(--sub);font-variant-numeric:tabular-nums}
.sshDesk .rail-g-top b{color:var(--dsw-alias-label-primary);font-weight:600}
.sshDesk .rail-bar{height:4px;border-radius:999px;background:var(--track);overflow:hidden}
.sshDesk .rail-bar i{display:block;height:100%;border-radius:inherit;background:var(--ok);transition:width 180ms ease}
.sshDesk .rail-bar i.mid{background:var(--warn)}.sshDesk .rail-bar i.high{background:var(--bad)}
.sshDesk .rail-meta{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--sub);font-variant-numeric:tabular-nums}
.sshDesk .rail-meta b{margin-left:5px;color:var(--dsw-alias-label-primary);font-weight:500}
.sshDesk .rail-extras{display:flex;flex-direction:column;gap:4px;max-height:132px;overflow-y:auto;padding:7px 9px;border:0.5px solid var(--edge);border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub)}
.sshDesk .rail-extra-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11.5px;font-variant-numeric:tabular-nums}
.sshDesk .rail-extra-row span{color:var(--sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sshDesk .rail-extra-row b{color:var(--dsw-alias-label-primary);font-weight:600;max-width:56%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex-shrink:0}
.sshDesk .rail-label{display:flex;align-items:center;gap:6px;padding-top:10px;border-top:0.5px solid var(--edge);font-size:11.5px;font-weight:600;color:var(--sub)}
.sshDesk .rail-count{min-width:18px;padding:0 5px;border-radius:999px;background:var(--hover);text-align:center;font-weight:500;font-variant-numeric:tabular-nums}
.sshDesk .rail-sessions{display:flex;flex-direction:column;gap:2px;margin:0 -6px}
.sshDesk .rail-sess{display:flex;align-items:center;gap:8px;width:100%;padding:6px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;text-align:left;cursor:pointer}
.sshDesk .rail-sess:hover:enabled{background:var(--hover)}.sshDesk .rail-sess:disabled{cursor:default}
.sshDesk .rail-ext{display:inline-flex;color:var(--sub);opacity:0;transition:opacity 100ms ease}.sshDesk .rail-sess:hover .rail-ext{opacity:1}
.sshDesk .rail-kv{margin:0;padding:4px 12px 8px;display:flex;flex-direction:column}
.sshDesk .rail-kv-row{display:grid;grid-template-columns:72px minmax(0,1fr);gap:8px;align-items:baseline;padding:6px 0;font-size:12px}
.sshDesk .rail-kv-row+.rail-kv-row{border-top:0.5px solid color-mix(in srgb,var(--edge) 70%,transparent)}
.sshDesk .rail-kv dt{color:var(--sub)}
.sshDesk .rail-kv dd{margin:0;color:var(--dsw-alias-label-primary);text-align:right}
.sshDesk .rail-kv dd.is-ok{color:var(--ok-text)}.sshDesk .rail-kv dd.is-muted{color:var(--sub);opacity:.75}.sshDesk .rail-kv dd.is-mono{font-family:var(--mono);font-size:11.5px}
.sshDesk .hero-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.sshDesk .hero-title{font-size:20px;line-height:28px;font-weight:600;margin:0;color:var(--dsw-alias-label-primary)}
.sshDesk .hero-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;font-size:12.5px;line-height:1.5;font-variant-numeric:tabular-nums;color:var(--sub)}
.sshDesk .hero-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-top:2px}
.sshDesk .desk-tabs{max-width:340px}
.sshDesk .tabby-tabs{display:flex;align-items:center;gap:22px;border-bottom:0.5px solid var(--edge);padding:0 2px}
.sshDesk .tabby-tab{position:relative;display:inline-flex;align-items:center;gap:6px;padding:8px 2px 10px;border:0;background:transparent;color:var(--sub);font:inherit;font-size:13.5px;font-weight:500;cursor:pointer;transition:color 100ms ease}
.sshDesk .tabby-tab:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.sshDesk .tabby-tab[aria-selected=true]{color:var(--dsw-alias-label-primary)}
.sshDesk .tabby-tab[aria-selected=true]::after{content:'';position:absolute;left:0;right:0;bottom:-0.5px;height:2px;border-radius:2px;background:var(--dsw-alias-label-primary)}
.sshDesk .tabby-row1{display:grid;grid-template-columns:116px minmax(0,1fr) 92px;gap:12px}
.sshDesk .select-menu-full{display:block;width:100%}
.sshDesk .dsh-select-trigger{display:inline-flex;align-items:center;justify-content:space-between;gap:8px;height:32px;padding:0 9px 0 10px;border:0.5px solid var(--dsw-alias-border-l4,var(--edge));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer;transition:border-color 100ms ease,background 100ms ease}
.sshDesk .dsh-select-trigger.full{width:100%;background:var(--dsw-alias-bg-layer-2)}
.sshDesk .dsh-select-trigger.compact{height:26px;padding:0 7px 0 9px;border-radius:7px;font-size:12px;min-width:96px}
.sshDesk .dsh-select-trigger:hover:not(:disabled){background:var(--hover);border-color:color-mix(in srgb,var(--accent) 45%,var(--edge))}
.sshDesk .dsh-select-trigger[aria-expanded=true]{border-color:var(--dsw-alias-state-business-primary,var(--accent))}
.sshDesk .dsh-select-trigger:disabled{opacity:.5;cursor:default}
.sshDesk .dsh-select-trigger .chev{display:inline-flex;flex:none;color:var(--sub);transition:transform 120ms ease}
.sshDesk .dsh-select-trigger[aria-expanded=true] .chev{transform:rotate(180deg)}
.sshDesk .auth-seg{display:grid;grid-template-columns:repeat(3,1fr);border-radius:var(--dsw-radius-md,10px);border:0.5px solid var(--edge);background:var(--surface-sub);overflow:hidden}
.sshDesk .auth-seg-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:10px 8px;border:0;border-right:0.5px solid var(--edge);background:transparent;color:var(--sub);font:inherit;font-size:12.5px;cursor:pointer;transition:background 100ms ease,color 100ms ease}
.sshDesk .auth-seg-btn:last-child{border-right:0}
.sshDesk .auth-seg-btn:hover:not(:disabled){background:var(--hover);color:var(--dsw-alias-label-primary)}
.sshDesk .auth-seg-btn[aria-pressed=true]{background:var(--dsw-alias-bg-layer-1);color:var(--accent);font-weight:600;box-shadow:0 1px 2px rgba(15,23,42,.07)}
body[data-ds-dark-theme] .sshDesk .auth-seg-btn[aria-pressed=true]{background:color-mix(in srgb,var(--accent) 18%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font-weight:500;box-shadow:none}
.sshDesk .pwd-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 12px;border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);border:0.5px solid var(--edge)}
.sshDesk .danger-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:0.5px solid color-mix(in srgb,var(--bad) 45%,transparent);border-radius:var(--dsw-radius-md,8px);background:color-mix(in srgb,var(--bad) 16%,transparent);color:var(--bad);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;transition:background 100ms ease}
.sshDesk .danger-btn:hover:not(:disabled){background:color-mix(in srgb,var(--bad) 24%,transparent)}
.sshDesk .danger-btn:disabled{opacity:.45;cursor:default}
.sshDesk .source-link{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border:0;border-radius:6px;background:transparent;color:var(--sub);font:12px/1.4 var(--mono);cursor:pointer;transition:background 80ms ease,color 80ms ease}
.sshDesk .source-link:hover{background:var(--hover);color:var(--accent)}
.sshDesk .code-view{max-height:calc(100dvh - 280px);overflow:auto;padding:8px 0;font:12px/1.75 var(--mono);tab-size:4}
.sshDesk .code-line{display:grid;grid-template-columns:46px minmax(0,1fr) auto;align-items:baseline;gap:8px;padding:1px 14px 1px 0;border-left:2px solid transparent}
.sshDesk .code-line.is-host{margin-top:6px;padding-top:6px;border-top:0.5px solid var(--edge)}
.sshDesk .code-line.is-host:first-child{margin-top:0;padding-top:2px;border-top:0}
.sshDesk .code-line.hl{background:color-mix(in srgb,var(--accent) 11%,transparent);border-left-color:var(--accent)}
.sshDesk .code-ln{padding:0 12px 0 10px;text-align:right;color:var(--sub);opacity:.55;user-select:none;font-variant-numeric:tabular-nums}
.sshDesk .code-txt{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary)}
.sshDesk .code-comment{color:var(--sub);opacity:.78;font-style:italic}
.sshDesk .code-kw{color:var(--accent);font-weight:600}
.sshDesk .code-host-alias{color:var(--dsw-alias-label-primary);font-weight:600}
.sshDesk .code-hint{font-family:inherit;font-size:11px;color:var(--sub);opacity:.82;white-space:nowrap;padding:0 6px;border-radius:4px;background:var(--surface-sub);border:0.5px solid var(--edge)}
.sshDesk .code-jump{display:inline-flex;align-items:center;gap:3px;padding:1px 7px;border:0.5px solid var(--edge);border-radius:5px;background:var(--surface-sub);color:var(--sub);font-family:inherit;font-size:11px;cursor:pointer;white-space:nowrap;transition:color 100ms ease,border-color 100ms ease,background 100ms ease}
.sshDesk .code-jump:hover{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 45%,var(--edge));background:var(--hover)}
.sshDesk .cfg-loc{padding:11px 16px;border-bottom:0.5px solid var(--edge);background:var(--surface-sub);display:flex;flex-direction:column;gap:7px}
.sshDesk .cfg-loc-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sshDesk .cfg-loc-input{flex:1 1 280px}
.sshDesk .app-icon-img{width:14px;height:14px;object-fit:contain;border-radius:3px;flex:none}
.sshDesk .banner{display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:var(--dsw-radius-md,8px);font-size:12px;border:0.5px solid var(--edge);background:var(--dsw-alias-bg-layer-1)}
.sshDesk .banner.is-err{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 35%,transparent);background:color-mix(in srgb,var(--bad) 8%,transparent)}
.sshDesk .banner.is-ok{color:var(--ok-text);border-color:color-mix(in srgb,var(--ok) 35%,transparent);background:color-mix(in srgb,var(--ok) 8%,transparent)}
.sshDesk .desk-card{border:0.5px solid var(--edge);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--card-shadow);overflow:hidden}
.sshDesk .desk-card.highlight{border-color:color-mix(in srgb,var(--accent) 55%,var(--edge))}
.sshDesk .card-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:12px 16px;border-bottom:0.5px solid var(--edge)}
.sshDesk .card-title{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.sshDesk .card-body{padding:16px;display:flex;flex-direction:column;gap:14px}
.sshDesk .card-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 16px;border-top:0.5px solid var(--edge);background:color-mix(in srgb,var(--hover) 24%,transparent)}
.sshDesk .grid-primary{display:grid;grid-template-columns:1fr 1.25fr 92px;gap:12px}
.sshDesk .grid-secondary{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.sshDesk .field{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--sub)}
.sshDesk .field-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.sshDesk .field-code{opacity:.7;font:11px/16px var(--mono)}
.sshDesk .full-input{width:100%}.sshDesk .full-input input[readonly]{color:var(--sub)}
.sshDesk .cred-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.sshDesk .cred-row .secret-box{flex:1 1 240px}
.sshDesk .policy-row{display:flex;align-items:center;justify-content:space-between;gap:16px}
.sshDesk .sess-item{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);border:0.5px solid var(--edge)}
.sshDesk .sess-id{font-size:12.5px;line-height:1.4;color:var(--dsw-alias-label-primary)}
.sshDesk pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.7 var(--mono);margin:0;tab-size:4}
.sshDesk .diff-box{padding:12px 14px;border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);border:0.5px solid var(--edge);max-height:420px;overflow:auto}
.sshDesk .plus{color:var(--ok-text)}.sshDesk .minus{color:var(--bad)}
.sshDesk .metrics-meta{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;padding:9px 12px;border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);border:0.5px solid var(--edge);font-size:12px;color:var(--sub)}
.sshDesk .metrics-meta-item{display:inline-flex;align-items:center;gap:6px;font-variant-numeric:tabular-nums}
.sshDesk .metrics-meta-item b{color:var(--dsw-alias-label-primary);font-weight:500}
.sshDesk .metrics-meta-sep{width:1px;height:12px;background:var(--edge)}
.sshDesk .metrics-kernel{font-family:var(--mono);font-size:11.5px;color:var(--dsw-alias-label-primary)}
.sshDesk .lat-good{color:var(--ok-text)}.sshDesk .lat-fair{color:var(--warn-text)}.sshDesk .lat-slow{color:var(--bad)}
.sshDesk .metrics-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.sshDesk .stat-tile{padding:10px 12px;border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);border:0.5px solid var(--edge)}
.sshDesk .stat-label{font-size:11.5px;color:var(--sub)}.sshDesk .stat-val{font-size:14px;font-weight:600;margin-top:2px;font-variant-numeric:tabular-nums}
.sshDesk .gauge-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.sshDesk .gauge-card{padding:13px 14px;border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);border:0.5px solid var(--edge);display:flex;flex-direction:column;gap:9px}
.sshDesk .gauge-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.sshDesk .gauge-title{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-primary)}
.sshDesk .gauge-lvl{font-size:11px;padding:0 5px;border-radius:4px;line-height:17px;background:color-mix(in srgb,var(--ok) 14%,transparent);color:var(--ok-text)}
.sshDesk .gauge-lvl.mid{background:color-mix(in srgb,var(--warn) 16%,transparent);color:var(--warn-text)}
.sshDesk .gauge-lvl.high{background:color-mix(in srgb,var(--bad) 16%,transparent);color:var(--bad)}
.sshDesk .gauge-pct{font-size:21px;line-height:24px;font-weight:600;font-variant-numeric:tabular-nums}
.sshDesk .gauge-bar{height:5px;border-radius:999px;background:var(--track);overflow:hidden}
.sshDesk .gauge-bar i{display:block;height:100%;border-radius:999px;background:var(--ok);transition:width 200ms ease}
.sshDesk .gauge-bar i.mid{background:var(--warn)}.sshDesk .gauge-bar i.high{background:var(--bad)}
.sshDesk .gauge-sub{font-size:11.5px;line-height:1.45;color:var(--sub);font-variant-numeric:tabular-nums}
.sshDesk .extra-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
.sshDesk .json-area{width:100%;min-height:220px;resize:vertical;padding:10px 12px;border:0.5px solid var(--edge);border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);color:var(--dsw-alias-label-primary);font:12px/1.55 var(--mono)}
.sshDesk .json-area:focus{outline:none;border-color:var(--accent)}
@keyframes dshShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
@keyframes dshPacket{0%{left:-24%;opacity:0}18%{opacity:1}82%{opacity:1}100%{left:104%;opacity:0}}
@keyframes dshFadeIn{from{opacity:.25;transform:translateY(2px)}to{opacity:1;transform:none}}
.sshDesk .sk{background:linear-gradient(90deg,rgba(15,23,42,.06) 25%,rgba(15,23,42,.13) 50%,rgba(15,23,42,.06) 75%);background-size:200% 100%;animation:dshShimmer 1.5s ease-in-out infinite;border-radius:6px}
body[data-ds-dark-theme] .sshDesk .sk{background:linear-gradient(90deg,rgba(255,255,255,.045) 25%,rgba(255,255,255,.11) 50%,rgba(255,255,255,.045) 75%);background-size:200% 100%}
.sshDesk .sk-line{height:11px}
.sshDesk .sk-big{height:22px;width:54px;border-radius:6px}
.sshDesk .sk-bar{height:5px;width:100%;border-radius:999px}
.sshDesk .link-strip{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:var(--dsw-radius-md,8px);background:var(--surface-sub);border:0.5px solid color-mix(in srgb,var(--accent) 34%,var(--edge));flex-wrap:wrap}
.sshDesk .link-node{font:600 12px/1.3 var(--mono);color:var(--dsw-alias-label-primary)}
.sshDesk .mini-track{position:relative;width:68px;height:2px;background:var(--edge-strong);border-radius:999px;overflow:hidden;flex-shrink:0}
.sshDesk .link-packet{position:absolute;top:-3px;width:24px;height:8px;border-radius:999px;background:radial-gradient(circle,var(--accent) 0%,transparent 72%);animation:dshPacket 1.35s cubic-bezier(.4,0,.2,1) infinite}
.sshDesk .link-packet.p2{animation-delay:.68s}
.sshDesk .link-status{font-size:12px;color:var(--dsw-alias-label-secondary)}
.sshDesk .link-timer{font:11.5px/1 var(--mono);color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums}
.sshDesk .metrics-fade{animation:dshFadeIn 220ms ease}
.sshDesk .empty-card{padding:28px 16px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px;color:var(--sub)}
.sshDesk .auth{display:grid;gap:10px;max-width:560px;overflow-wrap:anywhere}.sshDesk.sshDock .auth,.sshDesk .desk-card .auth{max-width:none;width:100%;gap:9px}
.sshDesk .auth-head{display:flex;align-items:center;gap:8px;min-height:26px}.sshDesk .target-tag{font-family:var(--mono);max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sshDesk .auth-prompt{font-size:12px;color:var(--sub);white-space:pre-wrap}
.sshDesk .auth pre{padding:10px 12px;margin:2px 0;background:var(--surface-sub);border:0.5px solid var(--edge);border-radius:var(--dsw-radius-md,8px)}
.sshDesk .secret-box{display:flex;align-items:center;gap:4px;height:32px;padding:0 4px 0 10px;border:0.5px solid var(--dsw-alias-border-l4,var(--edge));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1);transition:border-color 120ms ease}
.sshDesk .secret-box:focus-within{border-color:var(--dsw-alias-state-business-primary,var(--accent))}
.sshDesk .secret-box input{flex:1;min-width:0;border:0;outline:none;background:transparent;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary)}
.sshDesk .secret-box input::placeholder{color:var(--dsw-alias-label-tertiary)}
.sshDesk .auth-opts{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px}
.sshDesk .auth-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-top:2px}
.sshDesk .icon-only{padding:0!important;width:28px;min-width:28px}
.sshDesk .dot-standby{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--accent);flex:none}
/* Topology Overview Map (Reference A + B fusion) */
.sshDesk .overview-wrap{display:flex;flex-direction:column;min-height:0;height:100%;overflow:hidden}
.sshDesk .overview-bar{width:100%;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;padding:10px 16px;border-bottom:0.5px solid var(--edge);background:var(--sidebar-bg)}
.sshDesk .overview-left{display:flex;align-items:center;gap:8px;justify-self:start}
.sshDesk .overview-center{display:flex;align-items:center;gap:14px;flex-wrap:wrap;justify-self:center}
.sshDesk .overview-right{display:flex;align-items:center;gap:10px;justify-self:end}
.sshDesk .overview-search{width:clamp(130px,18cqw,240px)!important}
.sshDesk .host-table-wrap{min-height:0;flex:1;overflow:auto;padding:0 18px 20px}
.sshDesk .host-table{width:100%;border-collapse:collapse;text-align:left;font-variant-numeric:tabular-nums}
.sshDesk .host-table :is(td,th){padding:10px 12px;border-bottom:1px solid var(--edge);white-space:nowrap}
.sshDesk .host-table th{position:sticky;top:0;background:var(--sidebar-bg);font-size:12px;color:var(--sub);font-weight:500}
.sshDesk .host-table tbody tr:hover{background:var(--hover)}
.sshDesk .host-table button{display:grid;gap:3px;text-align:left;color:inherit;font:inherit;border:0;background:none;padding:0;cursor:pointer}
.sshDesk .host-table button:hover{color:var(--accent)}
.sshDesk .host-table small{max-width:32ch;overflow:hidden;text-overflow:ellipsis}
@container(max-width:1160px){.sshDesk .overview-bar{display:flex;flex-wrap:wrap;justify-content:space-between}.sshDesk .overview-left,.sshDesk .overview-right{flex-wrap:wrap}}
@container(max-width:560px){.sshDesk .tabby-row1{grid-template-columns:1fr}.sshDesk .host-table-wrap{padding:0 6px}.sshDesk .host-table :is(td,th):nth-child(n+5){display:none}.sshDesk .host-table :is(td,th){padding:8px 5px}.sshDesk .host-table small{max-width:18ch}}
.sshDesk .filter-chip{height:24px;padding:0 9px;border-radius:999px;border:0.5px solid var(--edge);background:transparent;color:var(--sub);font:inherit;font-size:11.5px;cursor:pointer;transition:background 80ms ease,color 80ms ease,border-color 80ms ease}
.sshDesk .filter-chip:hover{color:var(--dsw-alias-label-primary);background:var(--hover)}
.sshDesk .filter-chip.on{border-color:color-mix(in srgb,var(--ok) 50%,var(--edge));background:color-mix(in srgb,var(--ok) 12%,transparent);color:var(--ok-text);font-weight:500}
.sshDesk .hub-sub{font-size:11px;color:var(--sub);opacity:.78;margin-top:-4px}
.sshDesk .overview-ctrl{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--sub)}
.sshDesk .mode-pill-group{display:inline-flex;align-items:center;padding:2px;border-radius:8px;border:0.5px solid var(--edge);background:var(--surface-sub)}
.sshDesk .mode-pill{border:0;background:transparent;color:var(--sub);font:inherit;font-size:11.5px;padding:2px 8px;border-radius:6px;cursor:pointer;transition:background 80ms ease,color 80ms ease}
.sshDesk .mode-pill:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.sshDesk .mode-pill.on{background:var(--dsw-alias-bg-layer-1);color:var(--accent);font-weight:600;box-shadow:0 1px 2px rgba(15,23,42,.08)}
body[data-ds-dark-theme] .sshDesk .mode-pill.on{background:color-mix(in srgb,var(--accent) 16%,transparent);font-weight:500;box-shadow:none}
.sshDesk .overview-stat{font-size:12px;color:var(--sub);font-variant-numeric:tabular-nums}
.sshDesk .topo-scroll{flex:1 1 auto;min-height:0;overflow:auto;display:flex;flex-direction:column;padding:22px 24px 32px;background-color:var(--sidebar-bg);background-image:radial-gradient(color-mix(in srgb,var(--sub) 22%,transparent) 1px,transparent 1px);background-size:20px 20px}
body[data-ds-dark-theme] .sshDesk .topo-scroll{background-color:transparent;background-image:radial-gradient(color-mix(in srgb,var(--sub) 18%,transparent) 1px,transparent 1px)}
.sshDesk .topo-stage{position:relative;width:100%;max-width:1100px;min-height:360px;margin:auto;flex:none;display:grid;grid-template-columns:minmax(220px,280px) 120px minmax(280px,380px);justify-content:space-between;align-items:center;gap:16px;padding:10px 8px}
.sshDesk .topo-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.sshDesk .topo-edge{fill:none;stroke-linecap:round;transition:stroke-opacity 150ms ease,stroke-width 150ms ease}
.sshDesk .topo-edge.active{stroke:var(--ok);stroke-width:2}
.sshDesk .topo-edge.isolated{stroke:var(--accent);stroke-width:2;stroke-dasharray:6 3}
.sshDesk .topo-edge.standby{stroke:var(--sub);stroke-width:1.5;stroke-opacity:.65}
.sshDesk .topo-edge.offline{stroke:color-mix(in srgb,var(--sub) 42%,transparent);stroke-width:1.1;stroke-dasharray:4 4;stroke-opacity:.55}
body[data-ds-dark-theme] .sshDesk .topo-edge.offline{stroke:var(--edge);stroke-opacity:.32}
.sshDesk .topo-edge.error{stroke:var(--bad);stroke-width:1.6;stroke-dasharray:4 3}
.sshDesk .topo-edge.connecting{stroke:var(--warn);stroke-width:1.8;stroke-dasharray:5 3;animation:sshFlowDash 1.1s linear infinite}
.sshDesk .topo-edge.dim{stroke-opacity:.14}
.sshDesk .topo-edge.lit{stroke-width:2.5;stroke-opacity:1}
.sshDesk .topo-flow{fill:none;stroke:var(--ok);stroke-width:2.6;stroke-linecap:round;stroke-dasharray:10 18;stroke-opacity:.9;animation:sshFlowDash 1.1s linear infinite}
.sshDesk .topo-flow.isolated{stroke:var(--accent)}
.sshDesk .topo-pulse{fill:var(--ok);filter:drop-shadow(0 0 4px var(--ok))}
.sshDesk .topo-pulse.isolated{fill:var(--accent);filter:drop-shadow(0 0 4px var(--accent))}
@keyframes sshFlowDash{from{stroke-dashoffset:28}to{stroke-dashoffset:0}}
.sshDesk .topo-col{position:relative;z-index:1;display:flex;flex-direction:column;gap:9px}
.sshDesk .topo-col-label{font-size:11.5px;color:var(--sub);opacity:.78;font-weight:500;padding-left:4px;margin-bottom:2px}
.sshDesk .topo-hub-col{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px}
.sshDesk .topo-hub{width:58px;height:58px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--edge);box-shadow:var(--dsw-elevation-soft,0 2px 10px rgba(15,23,42,.08));color:var(--dsw-alias-label-primary)}
body[data-ds-dark-theme] .sshDesk .topo-hub{box-shadow:0 4px 20px rgba(0,0,0,.38)}
.sshDesk .topo-hub.live{border-color:color-mix(in srgb,var(--ok) 55%,var(--edge));color:var(--ok)}
.sshDesk .topo-node{display:flex;align-items:center;gap:9px;padding:9px 12px;border-radius:12px;border:0.5px solid var(--edge);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--card-shadow);color:var(--dsw-alias-label-primary);transition:border-color 120ms ease,background 120ms ease,opacity 120ms ease}
.sshDesk .topo-node.offline{opacity:.78}.sshDesk .topo-node.offline:hover{opacity:1}
body[data-ds-dark-theme] .sshDesk .topo-node.offline{opacity:.68}
.sshDesk .topo-node.clickable{cursor:pointer}.sshDesk .topo-node.clickable:hover{border-color:color-mix(in srgb,var(--accent) 45%,var(--edge));background:var(--dsw-alias-card-fill-hover,var(--dsw-alias-bg-layer-2))}
.sshDesk .topo-node.active{border-color:color-mix(in srgb,var(--ok) 48%,var(--edge))}
.sshDesk .topo-node.isolated{border-color:color-mix(in srgb,var(--accent) 52%,var(--edge))}
.sshDesk .topo-node.standby{border-color:color-mix(in srgb,var(--accent) 38%,var(--edge))}
.sshDesk .topo-node.error{border-color:color-mix(in srgb,var(--bad) 48%,var(--edge))}
.sshDesk .topo-node-sub{display:block;font-size:11.5px;line-height:1.4;font-variant-numeric:tabular-nums;letter-spacing:.01em;color:var(--sub)}
.sshDesk .topo-legend{display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:9px 20px;border-top:0.5px solid var(--edge);font-size:12px;color:var(--sub);background:var(--dsw-alias-bg-base,transparent)}
.sshDesk .legend-item{display:inline-flex;align-items:center;gap:6px}
.sshDesk .legend-line{display:inline-block;width:16px;height:0;border-top:2px solid var(--edge)}
.sshDesk .legend-line.active{border-top-color:var(--ok)}
.sshDesk .legend-line.isolated{border-top-style:dashed;border-top-color:var(--accent)}
.sshDesk .legend-line.standby{border-top-color:var(--sub)}
.sshDesk .legend-line.offline{border-top-style:dashed;border-top-color:var(--sub);opacity:.6}
.sshDesk .sftp-bar{display:flex;align-items:center;gap:4px;min-width:0}
.sshDesk .sftp-path{flex:1 1 100px;min-width:0}
.sshDesk .sftp-crumbs{display:flex;align-items:center;gap:1px;flex:1 1 0;min-width:0;overflow-x:auto;scrollbar-width:none;height:30px;padding:0 6px;border-radius:var(--dsw-radius-sm,6px);border:0.5px solid var(--edge);background:var(--surface-sub);font:12px/1 var(--mono)}
.sshDesk .sftp-crumbs::-webkit-scrollbar{display:none}
.sshDesk .sftp-crumb{border:0;background:transparent;color:var(--sub);font:inherit;padding:4px 5px;border-radius:4px;cursor:pointer;white-space:nowrap;flex:none}
.sshDesk .sftp-crumb:hover{background:var(--hover);color:var(--dsw-alias-label-primary)}
.sshDesk .sftp-crumb.is-cur{color:var(--dsw-alias-label-primary);font-weight:500}
.sshDesk .sftp-crumb-sep{color:var(--sub);opacity:.45;user-select:none;flex:none;font-size:11px}
.sshDesk .sftp-filter-row{display:flex;align-items:center;gap:6px;min-width:0}
.sshDesk .sftp-filter-row>:first-child{flex:1;min-width:0}
.sshDesk .sftp-drop{container:remote-files / inline-size;position:relative;display:flex;flex-direction:column;overflow:hidden}
.sshDesk .sftp-drop button.sftp-name,.sshDesk .file-more{color:inherit;cursor:pointer;border:none;background:transparent;padding:4px 0;text-align:start}
.sshDesk .file-more{width:28px;text-align:center;font-size:10px;color:var(--sub);border-radius:6px}
.sshDesk .file-more:hover{background:var(--hover);color:var(--accent)}
.sshDesk .sftp-drop button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.sshDesk .sftp-drop .card-body{padding:8px 10px;gap:6px;flex:none;border-bottom:0.5px solid var(--edge)}
.sshDesk .sftp-drop .sftp-row{flex:none}
.sshDesk .sftp-drop{transition:border-color 120ms ease,background 120ms ease}
.sshDesk .sftp-drop.over{border-color:var(--accent)}
.sshDesk .sftp-drop-overlay{position:absolute;inset:0;z-index:10;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:16px;text-align:center;pointer-events:none;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 86%,transparent);backdrop-filter:blur(2px);color:var(--accent);font-size:12.5px;font-weight:500;border:1.5px dashed var(--accent);border-radius:inherit}
.sshDesk .sftp-split{display:flex;flex-direction:column;flex:1 1 0;min-height:0;overflow:hidden}
.sshDesk .sftp-list-pane{display:flex;flex-direction:column;flex:1 1 0;min-height:0;min-width:0;overflow:hidden}
.sshDesk .sftp-list{display:flex;flex-direction:column;flex:1 1 0;min-height:0;max-height:460px;overflow:auto;transition:opacity 120ms ease}
.sshDesk .sftp-list.is-loading{opacity:.54;pointer-events:none}
.sshDesk .sftp-row{display:grid;grid-template-columns:20px minmax(0,1fr) 82px 132px auto;align-items:center;gap:10px;padding:7px 12px;border-bottom:0.5px solid var(--edge);font-size:12.5px}
.sshDesk .sftp-row:last-child{border-bottom:0}
.sshDesk .sftp-row.dir,.sshDesk .sftp-row.file-clickable{cursor:pointer}
.sshDesk .sftp-row.dir:hover,.sshDesk .sftp-row.file-clickable:hover{background:var(--hover)}
.sshDesk .sftp-row.is-active{background:color-mix(in srgb,var(--accent) 12%,transparent)}
.sshDesk .sftp-viewer{display:flex;flex-direction:column;flex:1 1 0;min-height:0;min-width:0;overflow:hidden;background:var(--dsw-alias-bg-layer-1,transparent)}
.sshDesk .sftp-viewer-head{display:flex;align-items:center;gap:6px;padding:6px 10px;border-bottom:0.5px solid var(--edge);flex:none;min-height:38px}
.sshDesk .sftp-viewer-title{display:flex;align-items:center;gap:6px;min-width:0;flex:1}
.sshDesk .sftp-viewer-name{font:500 12.5px/1.3 var(--mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sshDesk .sftp-viewer-meta{font-size:11px;color:var(--sub);white-space:nowrap;font-variant-numeric:tabular-nums;flex:none}
.sshDesk .sftp-viewer-actions{display:flex;align-items:center;gap:2px;flex:none}
.sshDesk .sftp-viewer-actions .is-on{color:var(--accent);background:color-mix(in srgb,var(--accent) 12%,transparent)}
.sshDesk .sftp-viewer-body{flex:1 1 0;min-height:0;overflow:auto;background:var(--dsw-alias-markdown-code-block,var(--surface-sub))}
.sshDesk .sftp-viewer-body>*{margin:0!important;border:0!important;border-radius:0!important;background:transparent!important}
.sshDesk .sftp-viewer-body .sftp-plain{padding:10px 12px}
.sshDesk .sftp-viewer-body.is-wrap pre,.sshDesk .sftp-viewer-body.is-wrap code{white-space:pre-wrap!important;overflow-wrap:anywhere!important;word-break:break-word}
.sshDesk .sftp-drop.has-preview .sftp-list-pane{display:none}
.sshDesk .sftp-viewer-close{display:none}
@container remote-files (min-width:820px){.sshDesk .sftp-drop:not(.is-compact).has-preview .sftp-split{display:grid;grid-template-columns:minmax(280px,42%) minmax(0,1fr);height:520px}.sshDesk .sftp-drop:not(.is-compact).has-preview .sftp-list-pane{display:flex;border-right:0.5px solid var(--edge)}.sshDesk .sftp-drop:not(.is-compact).has-preview .sftp-list{max-height:none}.sshDesk .sftp-drop:not(.is-compact).has-preview .sftp-viewer-back{display:none}.sshDesk .sftp-drop:not(.is-compact).has-preview .sftp-viewer-close{display:inline-flex}}
.sshDesk .sftp-drop:not(.is-compact).has-preview .sftp-viewer{min-height:420px;max-height:560px}
@container remote-files (max-width:540px){.sshDesk .sftp-drop .sftp-row{grid-template-columns:16px minmax(0,1fr) 60px 28px;gap:6px;padding:5px 9px}.sshDesk .sftp-drop .file-date{display:none}.sshDesk .sftp-drop .card-head{padding:8px 10px;gap:4px}}
@container remote-files (max-width:270px){.sshDesk .sftp-drop .sftp-row{grid-template-columns:16px minmax(0,1fr) 28px}.sshDesk .sftp-drop .sftp-meta{display:none}}
.sshDesk .sftp-name{font-family:var(--mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sshDesk .sftp-meta{font-size:11.5px;color:var(--sub);font-variant-numeric:tabular-nums;text-align:right}
.sshDesk .policy-divider{border-top:0.5px solid var(--edge);margin:2px 0}
.sshDesk .sess-link{border:0;background:transparent;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
.sshDesk .sess-link:hover{color:var(--accent);text-decoration:underline}
.sshTool-sep{display:inline-block;width:1px;height:10px;margin:0 6px;background:var(--dsw-alias-border-l2,rgba(128,128,128,.35));vertical-align:middle}
.sshTool-host{display:inline-flex;align-items:center;padding:0 6px;height:18px;border-radius:5px;margin-right:6px;font:11px/18px var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono",Consolas,monospace);background:color-mix(in srgb,var(--dsw-alias-link,#3b82f6) 14%,transparent);color:var(--dsw-alias-link,#3b82f6);vertical-align:middle}
.sshTool-summary{font-family:var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono",Consolas,monospace);font-size:12px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:440px;display:inline-block;vertical-align:middle}
.sshTool-summary.is-err{color:var(--dsw-alias-state-error-primary)}
.sshTool-meta{margin-left:6px;font:11px/16px var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono",Consolas,monospace);color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.sshTool-exit{margin-left:6px;padding:0 5px;border-radius:4px;font:11px/16px var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono",Consolas,monospace);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 16%,transparent);color:var(--dsw-alias-state-error-primary,#ef4444)}
.sshTool-body{padding:6px 0 4px 22px}
.sshTool-pre{margin:0;padding:10px 12px;border-radius:var(--dsw-radius-md,8px);border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-markdown-code-block,var(--dsw-alias-bg-layer-2));font:12px/1.6 var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono",Consolas,monospace);white-space:pre-wrap;overflow-wrap:anywhere;max-height:320px;overflow:auto;color:var(--dsw-alias-label-primary)}
@container(max-width:740px){.sshDesk .cols{grid-template-columns:100%;grid-template-rows:auto minmax(0,1fr)}.sshDesk .hosts{padding:8px;border-right:none;border-bottom:0.5px solid var(--edge);gap:6px}.sshDesk .hosts .scroll{display:flex;gap:6px}.sshDesk .host-btn{width:auto;max-width:160px;flex:none;padding:5px 8px}.sshDesk .host-btn .host-sub{display:none}.sshDesk .detail-pane{padding:14px}.sshDesk .grid-primary,.sshDesk .grid-secondary,.sshDesk .metrics-summary,.sshDesk .gauge-grid{grid-template-columns:1fr}.sshDesk .field-code{display:none}.sshDesk .bar{display:flex;flex-wrap:wrap;justify-content:space-between;padding:8px 10px}.sshDesk .topo-stage{grid-template-columns:1fr;gap:20px}.sshDesk .topo-svg{display:none}}
/* Composer Switcher */
.dss-trigger-wrap{display:inline-flex;min-width:0}
.dss-trigger{display:inline-flex;align-items:center;gap:5px;min-width:0;max-width:160px;height:28px;padding:0 6px 0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);outline:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;cursor:pointer;transition:background 80ms ease,color 80ms ease}
.dss-trigger.active{color:var(--dsw-alias-label-primary)}
@media(hover:hover){.dss-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}
.dss-trigger:focus-visible{box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}
.dss-trigger .cut{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-trigger .chev{display:inline-flex;flex:none;color:var(--dsw-alias-label-caption,var(--dsw-alias-label-secondary));transition:transform 120ms ease}
.dss-trigger[aria-expanded=true] .chev{transform:rotate(180deg)}
.dss-portal{--ds-sep:var(--dsw-alias-border-l1,var(--dsw-alias-border-l3));--ds-muted:var(--dsw-alias-label-secondary);--ds-hover:var(--dsw-alias-interactive-bg-hover);--ds-accent:var(--dsw-alias-link);--ds-warn:var(--dsw-alias-state-error-primary);position:fixed;inset:auto;z-index:1100;font:inherit;font-size:13px;line-height:1.45;color:var(--dsw-alias-label-primary)}
.dss-portal *{box-sizing:border-box;min-width:0}
.dss-pane{display:flex;flex-direction:column;overflow:hidden;max-height:var(--ds-height);border:0;box-shadow:var(--dsw-elevation-prominent,0 8px 28px rgba(0,0,0,.16));--dsw-elevation-stroke-color:var(--dsw-alias-border-l2);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);overflow-wrap:anywhere}
.dss-detail-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:6px}
.dss-head{flex:none;padding:6px 6px 4px;border-bottom:0.5px solid var(--ds-sep);display:flex;flex-direction:column;gap:4px}
.dss-search{width:100%!important;height:30px!important}.dss-search input{font-size:12px!important}
.dss-body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 6px}
.dss-foot{flex:none;padding:4px 6px 6px;border-top:0.5px solid var(--ds-sep)}
.dss-detail{position:absolute;width:284px}
.dss-row{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:5px 8px;border:0;border-radius:var(--dsw-radius-sm,7px);background:transparent;color:inherit;font:inherit;text-align:start;white-space:nowrap;cursor:pointer;transition:background 80ms ease,color 80ms ease}
.dss-row:hover:enabled{background:var(--ds-hover)}.dss-row:disabled{opacity:.45;cursor:default}.dss-row:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--ds-accent));outline-offset:-2px}
.dss-pair{display:flex;align-items:center;border-radius:var(--dsw-radius-sm,7px);padding-right:3px;transition:background 80ms ease}
.dss-pair:hover,.dss-pair.picked,.dss-pair:focus-within{background:var(--ds-hover)}
.dss-pair.auth-active{background:color-mix(in srgb,var(--ds-accent) 13%,transparent);color:var(--ds-accent)}
.dss-pair.auth-active .dss-host-main:disabled{opacity:1;color:inherit}
.dss-pair>.dss-host-main{flex:1;background:transparent!important;padding:5px 6px 5px 8px}
.dss-pair>.dss-arrow{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--ds-muted);cursor:pointer;opacity:.45;transition:opacity 80ms ease,color 80ms ease}
.dss-pair:hover>.dss-arrow,.dss-pair.picked>.dss-arrow,.dss-pair>.dss-arrow:focus-visible{opacity:1;color:var(--dsw-alias-label-primary)}
.dss-pair>.dss-arrow:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--ds-accent));outline-offset:-2px}
.dss-lead{width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;flex:none;color:var(--ds-muted)}
.dss-cut{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-check{display:inline-flex;flex:none;color:var(--ds-accent)}
.dss-ext{display:inline-flex;flex:none;margin-left:auto;color:var(--ds-muted)}
.dss-split{border-top:0.5px solid var(--ds-sep);margin:4px 2px}
.dss-info{padding:6px 8px;color:var(--ds-muted);font-size:12px;display:flex;flex-direction:column;gap:4px}
.dss-hint{padding:0 8px 6px 32px;font-size:11px;line-height:1.45;color:var(--ds-muted);white-space:normal}
.dss-line{display:flex;align-items:center;gap:6px;font-variant-numeric:tabular-nums}.dss-line strong{color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600}
.dss-addr{display:block;font-size:12px;line-height:1.45;font-variant-numeric:tabular-nums;color:var(--ds-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-error{color:var(--ds-warn);font-size:12px}
.dss-meter{flex:1;height:4px;background:var(--ds-sep);border-radius:9px;overflow:hidden}.dss-meter i{display:block;height:100%;background:var(--ds-accent)}
.dss-percent{width:4ch;text-align:right}
.dss-mini-btn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--ds-muted);cursor:pointer;flex:none}
.dss-mini-btn:hover:enabled{background:var(--ds-hover);color:var(--dsw-alias-label-primary)}.dss-mini-btn:disabled{opacity:.4;cursor:default}
.dss-info.clickable{cursor:pointer;border-radius:var(--dsw-radius-sm,7px);transition:background 80ms ease}
.dss-info.clickable:hover{background:var(--ds-hover)}
.dss-extras{display:flex;flex-direction:column;gap:3px;margin:4px 0 3px;padding-top:5px;border-top:0.5px solid var(--ds-sep);max-height:124px;overflow-y:auto}
.dss-extra-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11.5px;line-height:1.4;font-variant-numeric:tabular-nums}
.dss-extra-row span{color:var(--ds-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-extra-row b{color:var(--dsw-alias-label-primary);font-weight:500;max-width:56%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex-shrink:0}
.dss-header-pill{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 9px;border-radius:999px;border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 8%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1;font-variant-numeric:tabular-nums;cursor:pointer;transition:background 80ms ease,border-color 80ms ease;max-width:280px}
.dss-header-pill:hover{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 55%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 14%,var(--dsw-alias-bg-layer-1))}
.dss-header-pill.connecting{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d97706) 10%,var(--dsw-alias-bg-layer-1))}
.dss-header-pill .pill-meta{color:var(--dsw-alias-label-secondary);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-header-pill .pill-iso{padding:1px 5px;border-radius:4px;font-size:10.5px;background:color-mix(in srgb,var(--dsw-alias-link,#3b82f6) 16%,transparent);color:var(--dsw-alias-link,#3b82f6)}
.dss-header-pill[aria-expanded=true]{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 60%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 15%,var(--dsw-alias-bg-layer-1))}
.dss-panel-section{display:flex;flex-direction:column;gap:8px;padding:2px 0;font:inherit;font-size:12px;line-height:1.45;color:var(--dsw-alias-label-primary)}
.dss-panel-section *{box-sizing:border-box;min-width:0}
.dss-panel-card{padding:0;display:flex;flex-direction:column;gap:8px;background:transparent;border:0}
.dss-panel-card.is-dropped{padding-left:8px;border-left:2px solid var(--dsw-alias-state-error-primary,#ef4444)}
.dss-panel-sep{height:0.5px;background:var(--dsw-alias-border-l1,rgba(128,128,128,.16));margin:1px 0}
.dss-tri-gauges{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:2px 0}
.dss-tri-g{display:flex;flex-direction:column;gap:4px}
.dss-tri-top{display:flex;align-items:baseline;justify-content:space-between;gap:4px;font-size:11px;font-variant-numeric:tabular-nums}
.dss-tri-top span{color:var(--dsw-alias-label-secondary)}
.dss-tri-top b{color:var(--dsw-alias-label-primary);font-weight:600}
.dss-tri-bar{height:3px;border-radius:999px;background:rgba(15,23,42,.09);overflow:hidden}
body[data-ds-dark-theme] .dss-tri-bar{background:var(--dsw-alias-border-l2,rgba(255,255,255,.14))}
.dss-tri-bar i{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-state-success-primary,#22c55e);transition:width 180ms ease}
.dss-tri-bar i.mid{background:var(--dsw-alias-state-warn-primary,#d97706)}
.dss-tri-bar i.high{background:var(--dsw-alias-state-error-primary,#ef4444)}
.dss-flat-extras{display:flex;flex-direction:column;gap:4px;max-height:168px;overflow-y:auto}
.dss-panel-sub{font-family:var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono",Consolas,monospace);font-size:11px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.dss-flat-actions{display:flex;align-items:center;gap:4px;padding-top:2px}
.dss-flat-actions button{flex:1 1 auto;font-size:12px}
.dss-pop{position:fixed;z-index:40;width:288px;max-width:calc(100vw - 24px);font:inherit;font-size:12px;line-height:1.45;color:var(--dsw-alias-label-primary)}
.dss-pop *{box-sizing:border-box;min-width:0}
.dss-pop-card{padding:10px 12px;display:flex;flex-direction:column;gap:8px;border:0;box-shadow:var(--dsw-elevation-panel,0 6px 22px rgba(15,23,42,.12));--dsw-elevation-stroke-color:var(--dsw-alias-border-l2)}
.dss-pop-card.is-collapsed{padding:6px 8px 6px 12px}
.dss-pop-head{display:flex;align-items:center;gap:6px}
.dss-pop-head.is-clickable{cursor:pointer}
.dss-pop-kernel{font-family:var(--ds-font-family-code,"Cascadia Mono","JetBrains Mono",Consolas,monospace);font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-pop-gauges{display:flex;flex-direction:column;gap:6px;padding:8px 9px;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-card-fill,#f7f8fa);border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2))}
body[data-ds-dark-theme] .dss-pop-gauges{background:var(--dsw-alias-bg-layer-2)}
.dss-pop-g{display:flex;flex-direction:column;gap:3px}
.dss-pop-g-top{display:flex;align-items:baseline;justify-content:space-between;gap:6px;font-size:11px;font-variant-numeric:tabular-nums}
.dss-pop-g-top span{color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-pop-g-top b{color:var(--dsw-alias-label-primary);font-weight:600;flex:none}
.dss-pop-bar{height:4px;border-radius:999px;background:rgba(15,23,42,.09);overflow:hidden}
body[data-ds-dark-theme] .dss-pop-bar{background:var(--dsw-alias-border-l2,rgba(255,255,255,.14))}
.dss-pop-bar i{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-state-success-primary,#22c55e);transition:width 180ms ease}
.dss-pop-bar i.mid{background:var(--dsw-alias-state-warn-primary,#d97706)}
.dss-pop-bar i.high{background:var(--dsw-alias-state-error-primary,#ef4444)}
.dss-pop-meta{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;flex-wrap:wrap}
.dss-pop-extras{display:flex;flex-direction:column;gap:4px;max-height:148px;overflow-y:auto;padding:7px 9px;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-card-fill,#f7f8fa);border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2))}
body[data-ds-dark-theme] .dss-pop-extras{background:var(--dsw-alias-bg-layer-2)}
.dss-pop-extra-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11px;line-height:1.4;font-variant-numeric:tabular-nums}
.dss-pop-extra-row span{color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-pop-extra-row b{color:var(--dsw-alias-label-primary);font-weight:600;max-width:56%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex-shrink:0}
.dss-pop-actions{display:flex;gap:6px}
.dss-pop-actions button{width:100%}
.dss-pop-actions.is-split button:first-child{flex:1.4}
.dss-pop-actions.is-split button:last-child{flex:.8}
.dss-pop-card.is-dropped{--dsw-elevation-stroke-color:var(--dsw-alias-state-error-primary,#ef4444)}
.dss-pop-hint{font-size:11.5px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.dss-pop-anchor{display:inline-block;width:0;height:24px;pointer-events:none}
.dss-pop-mini{display:inline-flex;align-items:center;gap:6px;flex-shrink:0;font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.dss-pop-chip{display:inline-flex;align-items:baseline;gap:3px;white-space:nowrap}
.dss-pop-chip i{font-style:normal;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.dss-pop-chip b{font-weight:600;color:var(--dsw-alias-label-primary)}
.dss-pop-chip.mid b{color:var(--dsw-alias-state-warn-label,#d97706)}
.dss-pop-chip.high b{color:var(--dsw-alias-state-error-primary,#ef4444)}
.dss-pop-sep{width:1px;height:10px;background:var(--dsw-alias-border-l2,rgba(128,128,128,.28));flex:none}
.sshDesk.sshRightPane{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;background:var(--dsw-alias-bg-base,transparent)}
.sshDesk .sftp-plain{margin:0;white-space:pre;overflow:auto;font:12px/1.6 var(--mono);user-select:text}
.sshDesk.sshRightPane{container:ssh-right / inline-size}
.sshRightPane .rp-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 16px;border-bottom:1px solid var(--edge);flex:none}
.sshRightPane .rp-address{font:12px var(--mono);border:0;background:none;text-align:left;color:var(--sub);cursor:pointer;max-width:55%;padding:2px}
.sshRightPane .rp-address:hover{color:var(--accent)}
.sshRightPane .rp-body{flex:1;min-height:0;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:16px}
.sshRightPane .rp-overview{display:grid;gap:22px;font-variant-numeric:tabular-nums}
.sshRightPane .rp-section{display:grid;gap:10px;min-width:0}
.sshRightPane .rp-heading{display:flex;align-items:center;gap:8px;min-height:28px}
.sshRightPane .rp-heading strong,.sshRightPane summary{font-weight:600;font-size:13px}
.sshRightPane .rp-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.sshRightPane .rp-tile{min-width:0;display:flex;flex-direction:column;gap:6px;overflow-wrap:anywhere}
.sshRightPane .rp-tile small{font-size:12px;color:var(--sub)}
.sshRightPane .rp-tile b{font-size:14px;font-weight:550;white-space:pre-wrap;user-select:text}
.sshRightPane .rp-resources .rp-tile,.sshRightPane .rp-extras .rp-tile{padding:14px;border:1px solid var(--edge);border-radius:11px;background:var(--surface-sub)}
.sshRightPane .rp-resources b{font-size:23px;line-height:1.25;font-weight:600}
.sshRightPane .rp-facts{gap:18px 12px;padding:10px 15px 0}
.sshRightPane .rp-extras b{margin-top:auto;font-size:16px}
.sshRightPane .rp-wide{grid-column:1/-1}
.sshRightPane .rp-extras .rp-good{color:var(--ok-text)}
.sshRightPane .rp-extras .rp-bad{color:var(--bad)}
.sshRightPane .rp-extras .rp-warn{color:var(--warn-text)}
.sshRightPane .rp-extras .rp-quiet{color:var(--sub)}
.sshRightPane summary{cursor:pointer;padding:6px 0}
.sshRightPane .rp-connection{padding:14px;border-radius:10px;border:1px solid var(--edge);margin-top:8px;grid-template-columns:repeat(2,minmax(0,1fr))}
.sshRightPane .rp-command{display:flex;align-items:center;gap:8px;border-top:1px solid var(--edge);padding-top:10px}
.sshRightPane .rp-command code{flex:1;overflow-wrap:anywhere;user-select:text}
@container ssh-right (max-width:759px){.sshRightPane :is(.rp-facts,.rp-extras){grid-template-columns:repeat(2,minmax(0,1fr))}.sshRightPane .rp-grid{gap:10px}.sshRightPane .rp-facts{padding:6px 4px;row-gap:16px}}
@container ssh-right (max-width:519px){.sshRightPane .rp-address{order:3;flex-basis:100%;max-width:100%}.sshRightPane .rp-body{padding:12px}.sshRightPane .rp-connection{grid-template-columns:1fr}.sshRightPane .rp-resources .rp-tile{padding:9px}.sshRightPane .rp-resources b{font-size:19px}.sshRightPane .rp-resources small{font-size:11px}}
@container ssh-right (max-width:359px){.sshRightPane .rp-grid{grid-template-columns:1fr}.sshRightPane .rp-resources .rp-tile{display:grid;grid-template-columns:1fr auto;align-items:center}.sshRightPane .rp-resources :is(.gauge-bar,small:last-child){grid-column:1/-1}}
.sshRightPane .sftp-row{font-size:12px}
.sshRightPane .rp-tab{display:flex;flex-direction:column;gap:10px;flex:1;min-width:0;min-height:0}
.sshRightPane .rp-tab>.desk-card{flex:none;overflow-wrap:anywhere}
.sshRightPane .rp-tab>.sftp-drop{display:flex;flex-direction:column;min-height:280px;flex:1 1 0;overflow:hidden}
.sshRightPane .sftp-drop .sftp-list{flex:1 1 0;max-height:none;min-height:0}
.dss-group{font-size:11px;font-weight:500;padding:7px 9px 4px;color:var(--ds-muted)}
.dss-host-text{display:grid;flex:1;min-width:0;gap:1px}
.dss-host-text small,.dss-host-main small{font-size:11px;color:var(--ds-muted)}
.dss-pair .dss-arrow[aria-pressed=true]{opacity:1;color:var(--dsw-alias-state-warn-label,#b7791f)}
.dss-target{font:11.5px/1.55 var(--ds-font-family-code,monospace);color:var(--dsw-alias-label-secondary)}
.dss-target div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dss-flat-actions,.dss-panel-card.is-collapsed .dss-pop-head{flex-wrap:wrap}
.dss-panel-card.is-collapsed .dss-pop-mini{order:2;width:100%;justify-content:flex-start}
.dss-modal-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;width:100%}
`;

    function secureOrigin() {
      const { hostname, protocol } = window.location;
      return window.isSecureContext === true || (protocol === 'http:' && /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i.test(hostname));
    }

    function useConfirm(t) {
      const [request, setRequest] = useState(null);
      const pending = useRef(null);
      const finish = useCallback(result => {
        const resolve = pending.current;
        pending.current = null;
        setRequest(null);
        resolve?.(result);
      }, []);
      useEffect(() => () => { pending.current?.(false); pending.current = null; }, []);
      const confirm = useCallback(spec => new Promise(resolve => {
        pending.current?.(false);
        pending.current = resolve;
        setRequest(spec);
      }), []);
      const dialog = request ? h(Modal, {
        open: true,
        onClose: () => finish(false),
        title: request.title,
        tone: request.tone ?? 'warning',
        closeLabel: t('close'),
        description: request.description,
        footer: h('div', { className: 'dss-modal-actions' },
          h(Button, { variant: 'outline', size: 'sm', onClick: () => finish(false) }, request.cancelLabel ?? t('cancelAction')),
          h(Button, { variant: 'primary', size: 'sm', onClick: () => finish(true) }, request.confirmLabel ?? t('confirmAction'))),
      }) : null;
      return [confirm, dialog];
    }

    function Authentication({ t, challenge: c, answer, onCancel }) {
      const secret = useRef(null);
      const [visible, setVisible] = useState(false);
      const [remember, setRemember] = useState(true);
      const [save, setSave] = useState(false);
      const trust = c.kind === 'host-key', safe = secureOrigin();
      const title = t(trust ? 'verify' : c.kind === 'keyboard-interactive' ? 'keyboard' : c.kind);
      const canSave = c.kind === 'password' && c.canSave === true;
      useLayoutEffect(() => {
        const input = secret.current;
        input?.focus();
        return () => { if (input) input.value = ''; };
      }, []);
      function submit(event) {
        event.preventDefault(); event.stopPropagation();
        if (!secureOrigin() || !secret.current) return;
        const value = secret.current.value;
        secret.current.value = '';
        answer(c.id, value, remember, canSave && save);
      }
      const cancelBtn = onCancel && h(Button, { variant: 'outline', size: 'sm', onClick: onCancel }, t('cancel'));
      return h('form', { className: 'auth', onKeyDown: e => { if (e.key !== 'Escape') e.stopPropagation(); }, onSubmit: submit, autoComplete: 'off' },
        h('div', { className: 'auth-head' },
          trust && h(IconShieldOutlineRegular, { size: 16 }),
          h('strong', null, title),
          h(Tag, { tone: 'neutral', className: 'target-tag' }, h('bdi', { title: c.target }, c.target)),
          h('span', { className: 'grow' }),
          onCancel && h(Button, {
            variant: 'ghost', size: 'sm', className: 'icon-only',
            'aria-label': t('cancel'), title: t('cancel'), onClick: onCancel,
            icon: h(IconCloseOutlineRegular, { size: 14 }),
          })),
        c.unavailable && h('div', { className: 'fail', role: 'alert' }, t('vaultError')),
        c.retry && h('div', { className: 'fail', role: 'alert' }, t('retry')),
        c.prompt && h('div', { id: 'sshDeskPrompt', className: 'auth-prompt', dir: 'auto' }, c.prompt),
        trust ? h('div', { className: 'auth' },
          h('small', null, t('compare')),
          h('pre', null, [c.keyType, c.fingerprint].filter(Boolean).join('\n')),
          h('div', { className: 'auth-actions' },
            h(Button, {
              variant: 'primary', size: 'sm',
              disabled: !/^SHA256:[A-Za-z0-9+/]+={0,2}$/.test(c.fingerprint || ''),
              onClick: () => answer(c.id, 'trust', false, false),
            }, t('trust')),
            cancelBtn))
          : !safe ? h('div', { className: 'auth' },
            h('div', { className: 'fail', role: 'alert' }, t('insecure')),
            cancelBtn && h('div', { className: 'auth-actions' }, cancelBtn))
            : h('div', { className: 'auth' },
              h('div', { className: 'secret-box' },
                h('input', {
                  ref: secret, type: visible ? 'text' : 'password', maxLength: 8192,
                  autoComplete: 'off', spellCheck: false, autoCapitalize: 'none', autoCorrect: 'off',
                  placeholder: title, 'aria-label': title, 'aria-describedby': c.prompt ? 'sshDeskPrompt' : undefined,
                  required: c.kind !== 'keyboard-interactive',
                }),
                h(Button, {
                  variant: 'ghost', size: 'sm', className: 'icon-only',
                  'aria-pressed': visible, 'aria-label': t(visible ? 'hide' : 'show'), title: t(visible ? 'hide' : 'show'),
                  onClick: () => setVisible(v => !v),
                  icon: h(visible ? IconEyeOffOutlineRegular : IconEyeOutlineRegular, { size: 15 }),
                })),
              (c.kind !== 'keyboard-interactive' || canSave) && h('div', { className: 'auth-opts' },
                c.kind !== 'keyboard-interactive' && h(Checkbox, { checked: remember, onChange: setRemember, label: t('remember') }),
                canSave && h(Checkbox, { checked: save, onChange: setSave, label: t('persist') })),
              h('div', { className: 'auth-actions' },
                h(Button, { type: 'submit', variant: 'primary', size: 'sm' }, t('next')),
                c.kind === 'passphrase' && h(Button, { variant: 'outline', size: 'sm', onClick: () => answer(c.id, null, false, false) }, t('skip')),
                cancelBtn)));
    }

    function difference(before, after) {
      const a = before.split('\n'), b = after.split('\n');
      let start = 0, end = 0;
      while (start < a.length && a[start] === b[start]) start++;
      while (end < Math.min(a.length, b.length) - start && a[a.length - end - 1] === b[b.length - end - 1]) end++;
      return [
        ...a.slice(Math.max(0, start - 2), start).map(s => '  ' + s),
        ...a.slice(start, a.length - end).map(s => '- ' + s),
        ...b.slice(start, b.length - end).map(s => '+ ' + s),
        ...b.slice(b.length - end, b.length - end + 2).map(s => '  ' + s),
      ];
    }

    function snapshot(initial) {
      let value = initial;
      const listeners = new Set();
      return {
        read: () => value,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        set(next) { value = next; for (const fn of listeners) fn(); },
      };
    }

    function dotState(status, op, alias) {
      if (op?.busy && op.alias === alias) return op.waiting ? 'warning' : 'ongoing';
      if (op?.failed === alias) return 'error';
      if (status === 'connected' || status === 'active') return 'done';
      if (status === 'connecting') return 'ongoing';
      if (status === 'error') return 'error';
      return 'idle';
    }

    function shortSession(id) {
      const clean = String(id || '').replace(/^session[-_:]?/i, '');
      return clean.length > 8 ? clean.slice(-6) : clean || String(id || '');
    }
    function sessionDisplayName(s, sourceAgentId, t) {
      if (s.title) return s.title;
      if (s.agentId === sourceAgentId) return t('currentSession');
      return `${t('sessionBadge')} #${shortSession(s.agentId)}`;
    }

    const SidebarIcon = () => h(IconTerminalOutlineRegular, { size: 16 });

    return {
      inject: ['slots', 'locale', 'connection', 'layout'],
      apply(ctx) {
        const ns = 'sshDesk';
        const space = h('span', { className: 'grow' });
        const tabIds = (prefix, items) => items.map(item => ({
          ...item, id: prefix + '-tab-' + item.value, panelId: prefix + '-panel-' + item.value,
        }));
        const tabPanel = (prefix, value) => ({
          role: 'tabpanel', id: prefix + '-panel-' + value, 'aria-labelledby': prefix + '-tab-' + value,
        });
        const dictionary = i => Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, v[i]]));
        Object.assign(messages, {
          swLocal: ['本地', 'Local'], swManage: ['管理 SSH 主机', 'Manage SSH hosts'], swAuth: ['配置登录密码', 'Login credentials'],
          swEdit: ['编辑主机配置', 'Edit host'], swSaved: ['已保存密码', 'Password saved'], swNone: ['未保存密码', 'No saved password'],
          swUnavailable: ['密码存储不可用', 'Credential storage unavailable'], swReconnect: ['重新连接', 'Reconnect'],
          swMore: ['主机详情', 'Host details'], swBack: ['返回主机列表', 'Back to hosts'], swRefresh: ['刷新指标', 'Refresh metrics'],
          swInterrupt: ['继续操作会中断这些通道，是否继续？', 'Continuing will interrupt these channels. Proceed?'],
        });
        const switchOps = snapshot(new Map());
        const metricCache = new Map();
        function cacheMetric(map, key, value) {
          map.delete(key);
          map.set(key, value);
          if (map.size > 128) map.delete(map.keys().next().value);
        }
        let remoteDesktopFilesApi = null, remoteSessionApi = null, uiWorkspaceApi = null, sidebarRightApi = null, webTerminalsApi = null;
        if (typeof ctx.inject === 'function') {
          ctx.inject(['remote', 'remote:desktopFiles'], sub => {
            remoteDesktopFilesApi = sub.remote?.desktopFiles || null;
            sub.effect(() => () => { remoteDesktopFilesApi = null; });
          });
          ctx.inject(['remote', 'remote:session'], sub => {
            remoteSessionApi = sub.remote?.session || null;
            sub.effect(() => () => { remoteSessionApi = null; });
          });
          ctx.inject(['uiWorkspace'], sub => {
            uiWorkspaceApi = sub.uiWorkspace || null;
            sub.effect(() => () => { uiWorkspaceApi = null; });
          });
          ctx.inject(['sidebarRight'], sub => {
            sidebarRightApi = sub.sidebarRight || null;
            sub.effect(() => () => { sidebarRightApi = null; });
          });
          ctx.inject(['webTerminals'], sub => {
            webTerminalsApi = sub.webTerminals || null;
            sub.effect(() => () => { webTerminalsApi = null; });
          });
        }
        const getDesktopFiles = () => remoteDesktopFilesApi || (typeof ctx.get === 'function' ? ctx.get('remote')?.desktopFiles : null);
        const getRemoteSession = () => remoteSessionApi || (typeof ctx.get === 'function' ? ctx.get('remote')?.session : null);
        const getWebTerminals = () => webTerminalsApi || (typeof ctx.get === 'function' ? ctx.get('webTerminals') : null);
        const hasNativeOpenFile = () => typeof getDesktopFiles()?.open === 'function' || typeof getRemoteSession()?.openWorkspacePath === 'function';
        async function openNativeFile(request) {
          const df = getDesktopFiles();
          if (typeof df?.open === 'function') return df.open(request);
          const rs = getRemoteSession();
          if (typeof rs?.openWorkspacePath === 'function') return rs.openWorkspacePath(request);
          return null;
        }
        function sshCommand(alias, configPath) {
          // Use a literal path in the two common DSH shells (PowerShell and POSIX sh).
          if (!/^[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u.test(alias)) return '';
          const windows = /^[A-Za-z]:[\\/]|^\\\\/.test(configPath || '');
          const arg = configPath ? "'" + configPath.replaceAll("'", windows ? "''" : "'\"'\"'") + "'" : '';
          return 'ssh ' + (arg ? '-F ' + arg + ' ' : '') + alias;
        }
        function canOpenSshTerminal(sessionId) {
          const sr = getSidebarRight();
          return !!(sessionId && typeof sr?.openTabIn === 'function' && typeof sr?.tabsIn === 'function' && typeof getWebTerminals()?.view === 'function');
        }
        function openSshTerminal(sessionId, alias, configPath) {
          const sr = getSidebarRight();
          const wt = getWebTerminals();
          if (!sessionId || !alias || typeof sr?.openTabIn !== 'function' || typeof sr?.tabsIn !== 'function' || typeof wt?.view !== 'function') {
            return false;
          }
          if (!sshCommand(alias, configPath)) return false;
          const before = new Set(sr.tabsIn(sessionId).map(tab => tab.id));
          sr.openTabIn(sessionId, 'terminal');
          const opened = sr.tabsIn(sessionId).find(tab => tab.kind === 'terminal' && !before.has(tab.id));
          if (!opened) return false;
          const view = wt.view(sessionId, opened.id, opened.contentId);
          const cmd = sshCommand(alias, configPath) + '\r';
          let sent = false;
          let unsub = null;
          const trySend = () => {
            if (sent) return true;
            const st = view.state?.getSnapshot?.() || view.state?.read?.();
            if (st?.phase === 'connected' && st?.writable) {
              sent = true;
              if (unsub) { unsub(); unsub = null; }
              clearTimeout(timer);
              try { void view.rename?.(`SSH · ${alias}`); } catch {}
              setTimeout(() => { try { view.write?.(cmd, true); } catch {} }, 180);
              return true;
            }
            return false;
          };
          const timer = setTimeout(() => {
            if (unsub) { unsub(); unsub = null; }
          }, 12000);
          if (!trySend() && typeof view.state?.subscribe === 'function') {
            unsub = view.state.subscribe(() => { trySend(); });
          }
          return true;
        }
        const getUiWorkspace = () => uiWorkspaceApi || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null);
        const getSidebarRight = () => sidebarRightApi || (typeof ctx.get === 'function' ? ctx.get('sidebarRight') : null);
        const sessionConnectors = new Map();

        function Switcher({ id, t, status }) {
          const root = useRef(null), trigger = useRef(null), panel = useRef(null), list = useRef(null), detail = useRef(null);
          const hover = useRef(), origin = useRef(), enterDetail = useRef(false), sampleSeq = useRef(0);
          const [opened, open] = useState(false), [layout, place] = useState({}), [detailTop, setDetailTop] = useState(0), [query, filter] = useState('');
          const [hosts, load] = useState(null), [loadError, fail] = useState(''), [revision, reload] = useState(0);
          const [preview, peek] = useState(''), [vault, credential] = useState(null), [stats, sample] = useState(null);
          const [askConfirm, confirmDialog] = useConfirm(t);
          const op = useSyncExternalStore(switchOps.subscribe, switchOps.read).get(id);
          const current = status?.host || '', state = status?.hosts?.find(x => x.alias === current);
          const live = state?.status === 'connected', pending = !!op?.busy;
          const all = [...(hosts || [])];
          if (current && !all.some(x => x.alias === current)) all.unshift({ alias: current, fields: {}, missing: true });
          all.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.lastUsed || 0) - (a.lastUsed || 0));
          const groupFor = item => item.pinned ? 'pinnedHosts' : item.lastUsed ? 'recentHosts' : 'moreHosts';
          const matches = all.filter(x => [x.alias, x.fields?.HostName, x.fields?.User, x.note].some(v => String(v || '').toLowerCase().includes(query.trim().toLowerCase())));
          const item = all.find(x => x.alias === preview), selected = !!item && preview === current, connected = selected && live;

          const rowBtn = (children, fn, props = {}) => h('button', { type: 'button', className: 'dss-row', onClick: fn, ...props }, children);
          const info = (...children) => h('div', { className: 'dss-info' }, ...children);
          const line = (...children) => h('div', { className: 'dss-line' }, ...children);
          const cut = name => h('span', { className: 'dss-cut', title: name }, name);
          const divider = () => h('div', { className: 'dss-split' });
          const dotFor = (alias, compact = false) => {
            const hostStatus = alias === current ? (state?.lastError && !live ? 'error' : state?.status) : undefined;
            const kind = dotState(hostStatus || (all.find(x => x.alias === alias)?.connected ? 'connected' : undefined), op, alias);
            return h(StateDot, { state: kind, size: kind === 'ongoing' ? (compact ? 11 : 12) : (compact ? 7 : 8) });
          };

          const clearHover = useCallback(() => { clearTimeout(hover.current); }, []);
          const close = useCallback((restore = true) => {
            clearHover(); open(false); peek(''); filter('');
            if (restore) trigger.current?.focus({ preventScroll: true });
          }, [clearHover]);
          const dismiss = useCallback(next => { if (!next) close(false); }, [close]);
          useDismissOnOutsidePointer(root, opened, dismiss, panel);

          function manage(alias, page) { close(false); openDesk(alias, page, id); }
          function back() { clearHover(); peek(''); requestAnimationFrame(() => origin.current?.focus()); }
          function alignDetail(targetAlias) {
            if (!panel.current || !list.current || !detail.current || !layout.side) return;
            const rows = list.current.querySelectorAll('[data-alias]');
            let rowEl = null;
            for (const el of rows) { if (el.dataset.alias === targetAlias) { rowEl = el; break; } }
            const pRect = panel.current.getBoundingClientRect();
            const dHeight = detail.current.offsetHeight || 220;
            const vp = window.visualViewport;
            const vpTop = vp?.offsetTop || 0, vpHeight = vp?.height || innerHeight;
            const desired = rowEl ? rowEl.getBoundingClientRect().top - pRect.top - 4 : 0;
            const minTop = (vpTop + 12) - pRect.top;
            const maxTop = (vpTop + vpHeight - 12 - dHeight) - pRect.top;
            setDetailTop(Math.round(Math.max(minTop, Math.min(desired, maxTop))));
          }
          function reveal(alias, row, focus) {
            clearHover(); origin.current = row.querySelector('button:enabled'); enterDetail.current = focus;
            if (preview === alias && focus) detail.current?.querySelector('button:enabled')?.focus();
            peek(alias);
          }

          useLayoutEffect(() => {
            if (!opened) return;
            function position() {
              const box = trigger.current.getBoundingClientRect(), viewport = window.visualViewport;
              const w = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
              const x = viewport?.offsetLeft || 0, y = viewport?.offsetTop || 0;
              const width = Math.min(256, w - 16), left = Math.max(8, Math.min(w - width - 8, box.left - x));
              const above = box.top - y - 14, below = y + height - box.bottom - 14, up = above >= Math.min(380, below);
              const side = w - left - width >= 296 ? 'right' : left >= 296 ? 'left' : '';
              const max = Math.min(430, height - 24, Math.max(160, up ? above : below));
              const edge = up ? { bottom: innerHeight - Math.max(y + max + 12, box.top - 6) } : { top: Math.min(box.bottom + 6, y + height - max - 12) };
              place({ side, up, style: { left: x + left, width, ...edge, '--ds-height': max + 'px' } });
            }
            function outsideFocus(e) {
              if (!root.current?.contains(e.target) && !panel.current?.contains(e.target)) close(false);
            }
            position();
            (list.current?.querySelector('[aria-pressed=true]:enabled') || panel.current)?.focus({ preventScroll: true });
            document.addEventListener('focusin', outsideFocus, true);
            const sources = [window, window.visualViewport].filter(Boolean);
            for (const source of sources) { source.addEventListener('resize', position); source.addEventListener('scroll', position, true); }
            return () => {
              clearHover();
              document.removeEventListener('focusin', outsideFocus, true);
              for (const source of sources) { source.removeEventListener('resize', position); source.removeEventListener('scroll', position, true); }
            };
          }, [opened, close, clearHover]);

          useLayoutEffect(() => {
            if (!item) return;
            alignDetail(preview);
            if (enterDetail.current || !layout.side) { enterDetail.current = false; detail.current?.querySelector('button:enabled')?.focus(); }
          }, [preview, layout.side, layout.style, stats, vault]);

          useEffect(() => {
            if (!opened) return;
            let valid = true;
            load(null); fail('');
            rpc(id, 'switcher').then(cfg => { if (valid) load(cfg.hosts.map(x => ({ ...x, revision: cfg.revision }))); }, () => { if (valid) fail(t('unavailable')); });
            return () => { valid = false; };
          }, [opened, revision, id]);

          useEffect(() => {
            if (!opened || !preview) return;
            let valid = true;
            credential(null);
            rpc(null, 'credential', { alias: preview }).then(v => { if (valid) credential({ alias: preview, saved: v.saved, available: v.available }); }, () => { if (valid) credential({ alias: preview, error: true }); });
            return () => { valid = false; };
          }, [opened, preview]);

          useEffect(() => { sampleSeq.current++; sample(null); }, [id, current, live, status?.connectionId]);

          const refresh = useCallback(async (targetAlias, forceFetch = false) => {
            if (!targetAlias || pending) return;
            const cacheKey = `${id}:${targetAlias}:${status?.connectionId}`;
            const cached = metricCache.get(cacheKey);
            if (!forceFetch && cached && Date.now() - cached.at < 5000) {
              sample({ alias: targetAlias, data: cached.data, time: cached.time });
              return;
            }
            const seq = ++sampleSeq.current;
            sample(prev => prev?.alias === targetAlias ? { ...prev, busy: true } : { alias: targetAlias, busy: true });
            try {
              const data = await rpc(id, 'metrics', { alias: targetAlias, connectionId: status?.connectionId, refresh: forceFetch });
              const time = new Date().toLocaleTimeString();
              cacheMetric(metricCache, cacheKey, { data, time, at: Date.now() });
              if (seq === sampleSeq.current) sample({ alias: targetAlias, data, time });
            } catch (err) {
              if (seq === sampleSeq.current) sample({ alias: targetAlias, error: err?.message || t('error') });
            }
          }, [id, pending, t, status?.connectionId]);

          // Auto-sample lean metrics for the already-connected host when opening its detail card.
          useEffect(() => {
            if (opened && connected && preview && !pending) void refresh(preview, false);
          }, [opened, connected, preview, pending, refresh]);

          function writeOp(next) {
            const ops = new Map(switchOps.read());
            if (next) ops.set(id, next); else ops.delete(id);
            switchOps.set(ops);
          }

          async function change(alias, force = false) {
            if (switchOps.read().get(id)?.busy) return;
            if (opened) close(); showAuth(id, null);
            const token = {}, operation = { busy: true, alias, token };
            const valid = () => switchOps.read().get(id)?.token === token && !lifetime.signal.aborted;
            writeOp(operation);
            let timer, question, stopping = false;
            function finish(message = '', failed = false) {
              if (!valid()) return;
              clearTimeout(timer); question = null;
              writeOp(message ? { token, failed: failed ? alias : null, message } : null);
              showAuth(id, message ? h('div', { className: 'row', role: failed ? 'alert' : 'status' },
                h('span', { className: failed ? 'fail grow' : 'grow' }, [alias, message].filter(Boolean).join(' · ')),
                h(Button, { variant: 'outline', size: 'sm', onClick: () => { if (valid()) { writeOp(null); showAuth(id, null); } } }, t('close'))) : null);
            }
            async function recover(message, failed) {
              const latest = await rpc(id, 'status', { alias: '' }).catch(() => null);
              if (valid() && latest) publish(id, latest);
              finish(message, failed);
            }
            async function cancel(expired = false) {
              if (!valid() || stopping) return;
              stopping = true; clearTimeout(timer); question = null;
              showAuth(id, null);
              try { await rpc(id, 'cancel', { alias }); }
              catch { return recover(t('authError'), true); }
              await recover(expired ? t('expired') : '', expired);
            }
            function answer(key, value, remember, save) {
              if (!valid() || stopping || !question || key !== question.id) return;
              if (question.kind !== 'host-key' && value !== null && !secureOrigin()) return;
              question = null; clearTimeout(timer); writeOp(operation);
              void step('answer', { id: key, value, remember, save });
            }
            async function step(kind, payload) {
              if (kind !== 'disconnect') {
                showAuth(id, h('div', { className: 'row', role: 'status' },
                  h(StateDot, { state: 'ongoing', size: 13 }),
                  h('span', { className: 'grow' }, alias + ' · ' + t(payload.save ? 'committing' : 'connecting')),
                  !payload.save && h(Button, { variant: 'outline', size: 'sm', onClick: () => cancel() }, t('cancel'))));
              }
              try {
                const result = await rpc(id, kind, payload);
                if (!valid() || stopping) return;
                if (result.challenge) {
                  const c = result.challenge;
                  if (!c.id || !['host-key', 'password', 'passphrase', 'keyboard-interactive'].includes(c.kind)) throw Error(t('authError'));
                  question = c; writeOp({ ...operation, waiting: true });
                  timer = setTimeout(() => { if (question === c) void cancel(true); }, 120000);
                  showAuth(id, h('div', { key: c.id, onKeyDown: e => { if (e.key === 'Escape') { e.stopPropagation(); void cancel(); } } },
                    h(Authentication, { t, challenge: c, answer, onCancel: () => cancel() })));
                  return;
                }
                sampleSeq.current++; sample(null); publish(id, result); finish(result.warning);
              } catch (err) {
                if (valid() && !stopping) await recover(kind === 'answer' ? t('authError') : err?.message || t('error'), true);
              }
            }
            try {
              const latest = await rpc(id, 'status', { alias: '' });
              if (!valid()) return;
              publish(id, latest);
              const old = latest.host, prior = latest.hosts.find(x => x.alias === old);
              if (latest.configChanged && old === alias) force = true;
              if (!force && !latest.switching && old === alias && (!alias || prior?.status === 'connected')) return finish();
              if (!alias && !old && !latest.switching) return finish();
              if (prior?.activeChannels > 0) {
                const confirmed = await askConfirm({
                  title: t('interruptTitle'),
                  description: `${old} · ${t('channels')} ${prior.activeChannels}\n${t('swInterrupt')}`,
                  confirmLabel: t('next'),
                });
                if (!confirmed || !valid()) return finish();
              }
              await step(alias ? 'connect' : 'disconnect', { alias: alias || old, revision: opened ? all.find(x => x.alias === alias)?.revision : undefined, ...(force ? { force: true } : {}) });
            } catch (err) { finish(err?.message || t('error'), true); }
          }

          const changeRef = useRef(change);
          changeRef.current = change;
          useEffect(() => {
            sessionConnectors.set(id, (alias, force = false) => void changeRef.current(alias, force));
            return () => { sessionConnectors.delete(id); };
          }, [id]);

          function keys(e) {
            e.stopPropagation();
            if (e.nativeEvent.isComposing) return;
            const inside = detail.current?.contains(e.target), input = e.target.tagName === 'INPUT';
            const scope = inside ? detail.current : list.current;
            if (e.key === 'Escape' || (e.key === 'ArrowLeft' && item && !input)) {
              e.preventDefault(); if (item) back(); else close(); return;
            }
            if (input && e.key === 'Enter') {
              e.preventDefault(); if (matches.length && !matches[0].missing) void change(matches[0].alias); return;
            }
            if (e.key === 'ArrowRight' && !input && !inside) {
              const row = e.target.closest('[data-alias]');
              if (row) { e.preventDefault(); reveal(row.dataset.alias, row, true); }
              return;
            }
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || (input && ['Home', 'End'].includes(e.key))) return;
            e.preventDefault(); clearHover();
            if (!inside) peek('');
            const options = [...scope.querySelectorAll('input,button:enabled:not(.dss-arrow)')];
            const i = options.indexOf(e.target), n = options.length;
            const idx = e.key === 'Home' ? 0 : e.key === 'End' || (e.key === 'ArrowUp' && i < 0) ? n - 1 : (i + (e.key === 'ArrowUp' ? -1 : 1) + n) % n;
            options[idx]?.focus();
          }

          function hostRow(x) {
            const alias = x.alias, active = alias === current, authenticating = pending && op.alias === alias;
            const title = alias + ' · ' + t(authenticating ? (op.waiting ? 'waiting' : 'connecting') : active && live ? 'connected' : x.connected ? 'stateStandby' : 'disconnected');
            return h('div', {
              key: alias, 'data-alias': alias,
              className: 'dss-pair' + (preview === alias ? ' picked' : '') + (authenticating ? ' auth-active' : ''),
              onPointerEnter: e => {
                clearHover();
                if (!layout.side || e.pointerType !== 'mouse' || detail.current?.contains(document.activeElement)) return;
                const row = e.currentTarget;
                hover.current = setTimeout(() => reveal(alias, row, false), 220);
              },
              onPointerLeave: clearHover,
            },
            rowBtn([
              h('span', { key: 'dot', className: 'dss-lead' }, dotFor(alias)),
              h('span', { key: 'name', className: 'dss-host-text' },
                h('span', { className: 'dss-cut' }, alias),
                x.note && h('small', { className: 'dss-cut' }, x.note)),
              x.connected && !active && h('small', { key: 'online' }, t(x.poolState === 'standby' ? 'stateStandby' : 'connected')),
              x.autoConnect && h('small', { key: 'auto', title: t('autoConnectDesc') }, t('autoTag')),
              x.configChanged && h('span', { key: 'warn', title: t('staleConfig') }, '⚠'),
              active && h('span', { key: 'chk', className: 'dss-check' }, h(IconCheckOutlineRegular, { size: 14 })),
            ], () => change(alias), {
              className: 'dss-row dss-host-main',
              disabled: pending || x.missing,
              'aria-pressed': active,
              'aria-label': title,
            }),
            !x.missing && h('button', {
              type: 'button', className: 'dss-arrow', title: t(x.pinned ? 'unpin' : 'pin'),
              'aria-label': t(x.pinned ? 'unpin' : 'pin') + ' ' + alias, 'aria-pressed': !!x.pinned,
              onClick: async () => {
                try { await rpc(null, 'policy', { alias, pinned: !x.pinned }); reload(n => n + 1); }
                catch (err) { fail(err.message); }
              },
            }, x.pinned ? '★' : '☆'),
            h('button', {
              type: 'button', className: 'dss-arrow',
              'aria-label': t('swMore') + ' ' + alias, 'aria-expanded': preview === alias,
              onClick: e => reveal(alias, e.currentTarget.parentElement, true),
            }, h(IconChevronRightOutlineRegular, { size: 14 })));
          }

          function usage(key, data) {
            const raw = data[key] || '—', percent = raw.match(/(\d+)%/)?.[1];
            return h('div', { key, className: 'dss-line', title: raw },
              h('span', { style: { width: '4.5em' } }, t(key)),
              h('div', { className: 'dss-meter' }, h('i', { style: { width: (percent || 0) + '%' } })),
              h('span', { className: 'dss-percent' }, percent ? percent + '%' : '—'));
          }

          function details() {
            if (!item) return null;
            const { User, HostName, Port } = item.fields || {};
            const address = [User, HostName || preview].filter(Boolean).join('@') + (Port ? ':' + Port : '');
            const s = stats?.alias === preview ? stats : null, data = s?.data;
            const message = op?.failed === preview ? op.message : selected && !live ? state?.lastError : '';
            const side = layout.side, authenticating = pending && op.alias === preview;
            const statusText = t(authenticating ? (op.waiting ? 'waiting' : 'connecting') : connected ? 'current' : item.connected ? item.poolState === 'standby' ? 'stateStandby' : 'connected' : 'disconnected');
            const tone = connected ? 'success' : authenticating ? 'warning' : message ? 'danger' : 'neutral';
            return h(MenuSurface, {
              ref: detail, compact: true,
              className: 'dss-pane' + (side ? ' dss-detail' : ''),
              role: 'group', 'aria-label': t('swMore'),
              style: side ? { [side === 'left' ? 'right' : 'left']: 'calc(100% + 6px)', top: detailTop } : undefined,
            },
            h('div', { className: 'dss-detail-scroll' },
            !side && rowBtn([h('span', { key: 'i', className: 'dss-lead' }, h(IconChevronLeftOutlineRegular, { size: 14 })), t('swBack')], back),
            info(
              line(h('strong', { className: 'dss-cut', title: preview }, preview),
                h(Tag, { tone }, h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5 } }, dotFor(preview, true), statusText))),
              item.configChanged && h('div', { className: 'dss-error' }, t('staleConfig')),
              item.configChanged && h('bdi', { className: 'dss-addr' }, t('activeTarget') + ' · ' + endpointText(item)),
              !item.missing && h('bdi', { className: 'dss-addr', title: address }, address),
              !item.missing && h('div', null, vault?.alias !== preview ? '…' : t(vault.error || !vault.available ? 'swUnavailable' : vault.saved ? 'swSaved' : 'swNone')),
              message && h('div', { className: 'dss-error' }, message)),
            connected && h('div', {
              className: 'dss-info' + (!item.missing ? ' clickable' : ''),
              title: !item.missing ? `${t('metrics')} ↗` : undefined,
              onClick: !item.missing ? () => manage(preview, 'metrics') : undefined,
            },
            line(
              h('span', { className: 'dss-cut' }, `${t('channels')} ${state.activeChannels || 0}${data?.latency ? ' · ' + data.latency : ''}`),
              h('button', {
                type: 'button', className: 'dss-mini-btn', disabled: pending || s?.busy,
                title: t('swRefresh'), 'aria-label': t('swRefresh'),
                onClick: e => { e.stopPropagation(); void refresh(preview, true); },
              }, s?.busy ? h(StateDot, { state: 'ongoing', size: 11 }) : h(IconRefreshOutlineRegular, { size: 13 }))),
            data && h('div', null, cut(data.os), ['cpu', 'memory', 'disk'].map(k => usage(k, data)),
              Array.isArray(data.extras) && data.extras.length > 0 && h('div', { className: 'dss-extras' },
                data.extras.map(ex => h('div', { key: ex.key, className: 'dss-extra-row', title: `${ex.label}: ${ex.value}` },
                  h('span', null, ex.label),
                  h('b', null, ex.value)))),
              line(h('span', { className: 'dss-cut' }, data.uptime), h('span', null, s.time))),
            !data && s?.busy && h('div', null, t('busy')),
            s?.error && h('div', { role: 'alert', className: 'dss-error' }, s.error)),
            divider(),
            pending && !authenticating && info(t('swAuthBusy')),
            !item.missing && rowBtn([h('span', { key: 'i', className: 'dss-lead' }, h(IconWifiOutlineRegular, { size: 14 })), t(selected ? 'swReconnect' : 'connect')], () => change(preview, true), { disabled: pending }),
            !item.missing && !selected && h('div', { className: 'dss-hint' }, t('intent')),
            selected && rowBtn([h('span', { key: 'i', className: 'dss-lead' }, h(IconWifiOffOutlineRegular, { size: 14 })), t('disconnect')], () => change(''), { disabled: pending }),
            !item.missing && divider(),
            !item.missing && rowBtn([
              h('span', { key: 'i', className: 'dss-lead' }, h(IconSettingsOutlineRegular, { size: 14 })),
              h('span', { key: 'l', className: 'dss-cut' }, t(connected ? 'hostDetails' : 'hostSettingsJump')),
              h('span', { key: 'e', className: 'dss-ext' }, h(IconRightUpOutlineRegular, { size: 13 })),
            ], () => manage(preview, 'config'))));
          }

          const label = pending && op.alias ? op.alias : current || 'SSH';
          const title = [t('title'), current || t('swLocal'), pending ? t(op.waiting ? 'waiting' : 'connecting') : live ? t('connected') : current ? t('disconnected') : '', op?.message].filter(Boolean).join(' · ');
          const popup = opened && createPortal(
            h('div', {
              className: 'dss-portal', ref: panel, tabIndex: -1, role: 'dialog', 'aria-label': t('title'),
              style: layout.style, onKeyDown: keys, onClick: e => e.stopPropagation(), onPointerDown: e => e.stopPropagation(),
            },
            h(MenuSurface, { ref: list, className: 'dss-pane dss-main', hidden: !!item && !layout.side },
              h('div', { className: 'dss-head' },
                (all.length > 5 || query) && h(Input, {
                  type: 'search', value: query, placeholder: t('search'), 'aria-label': t('search'),
                  autoComplete: 'off', className: 'dss-search',
                  icon: h(IconSearchOutlineRegular, { size: 14 }),
                  onChange: e => { clearHover(); peek(''); filter(e.target.value); },
                }),
                rowBtn([
                  h('span', { key: 'i', className: 'dss-lead' }, h(IconWindowOutlineRegular, { size: 14 })),
                  cut(t('swLocal')),
                  status != null && !current && h('span', { key: 'chk', className: 'dss-check' }, h(IconCheckOutlineRegular, { size: 14 })),
                ], () => change(''), {
                  disabled: pending, 'aria-pressed': status != null && !current, onPointerEnter: () => peek(''),
                })),
              h('div', { className: 'dss-body', onScroll: () => { if (preview) alignDetail(preview); } },
                matches.map((item, i) => h(Fragment, { key: item.alias },
                  (i === 0 || groupFor(item) !== groupFor(matches[i-1])) && h('div', { className: 'dss-group' }, t(groupFor(item))),
                  hostRow(item))),
                loadError ? rowBtn([h('span', { key: 'i', className: 'dss-lead' }, h(IconRefreshOutlineRegular, { size: 14 })), loadError], () => reload(n => n + 1), { className: 'dss-row dss-error', title: t('reload') })
                  : !hosts ? info(t('busy')) : !matches.length && info(t('empty'))),
              h('div', { className: 'dss-foot' },
                rowBtn([h('span', { key: 'i', className: 'dss-lead' }, h(IconPlusOutlineRegular, { size: 14 })), t('add')], () => manage('', 'config')),
                rowBtn([h('span', { key: 'i', className: 'dss-lead' }, h(IconSettingsOutlineRegular, { size: 14 })), h('span', { key: 'l', className: 'dss-cut' }, t('swManage')), h('span', { key: 'e', className: 'dss-ext' }, h(IconRightUpOutlineRegular, { size: 13 }))], () => manage(undefined, undefined)))),
            details()),
            document.body);

          return h(Fragment, null,
            h('span', { className: 'dss-trigger-wrap', ref: root },
              h('button', {
                ref: trigger, type: 'button',
                className: 'dss-trigger' + (live || pending ? ' active' : ''),
                title, 'aria-label': title, 'aria-expanded': opened, 'aria-haspopup': 'dialog',
                onClick: () => opened ? close() : open(true),
                onKeyDown: e => { if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); open(true); } },
              },
              h(IconTerminalOutlineRegular, { size: 15 }),
              (current || pending) ? dotFor(pending ? op.alias : current, true) : null,
              h('span', { className: 'cut' }, label),
              h('span', { className: 'chev', 'aria-hidden': true }, h(IconChevronDownOutlineRegular, { size: 14 })))),
            popup,
            confirmDialog);
        }

        ctx.locale.register(ns, { zh: dictionary(0), en: dictionary(1) });
        const heroes = snapshot(new Set()), authNodes = snapshot(new Map());
        const panel = 'ssh-hosts';
        let destination;
        function openDesk(alias, page = 'config', agentId) {
          destination = { alias, page, agentId };
          ctx.layout.selectPanel(panel);
        }
        function showAuth(id, node) {
          const next = new Map(authNodes.read());
          if (node) next.set(id, node); else next.delete(id);
          authNodes.set(next);
        }
        function Dock({ sessionId }) {
          const node = useSyncExternalStore(authNodes.subscribe, authNodes.read).get(sessionId);
          return node ? h('div', { className: 'sshDesk sshDock', onKeyDown: e => e.stopPropagation() }, node) : null;
        }
        const targets = snapshot(new Map());
        const lifetime = new AbortController();
        ctx.effect(() => () => lifetime.abort());
        function uuid() {
          if (crypto.randomUUID) return crypto.randomUUID();
          return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (Number(c) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(c) / 4).toString(16));
        }
        const lookupScope = uuid();
        async function rpc(agentId, action, payload = {}, scope = lookupScope) {
          const args = agentId ? { agentId, action, payload } : { scope, action, payload };
          const result = await ctx.connection.rpc.call('/api', agentId ? 'sshDesk/call' : 'sshDesk/manage', { args }, lifetime.signal);
          if (!result.ok) throw new Error(result.error?.message || String(result.error));
          return result.value;
        }
        const publish = (id, status) => targets.set(new Map(targets.read()).set(id, status));

        function Trigger({ deskId, hero, t }) {
          const visible = useSyncExternalStore(heroes.subscribe, heroes.read);
          const status = useSyncExternalStore(targets.subscribe, targets.read).get(deskId);
          const hide = !hero && visible.has(deskId);
          useLayoutEffect(() => {
            if (!hero) return;
            heroes.set(new Set(heroes.read()).add(deskId));
            return () => { const copy = new Set(heroes.read()); copy.delete(deskId); heroes.set(copy); };
          }, [deskId, hero]);
          useEffect(() => {
            if (hide || !deskId) return;
            let alive = true;
            let querying = false;
            async function refresh() {
              if (querying || document.hidden) return;
              const prev = targets.read().get(deskId);
              querying = true;
              try {
                const s = await rpc(deskId, 'status', { alias: '' });
                if (alive && prev === targets.read().get(deskId)) publish(deskId, s);
              } catch {
                if (alive && prev?.host && prev === targets.read().get(deskId)) publish(deskId, {
                  ...prev, hosts: prev.hosts.map(x => x.alias === prev.host ? { ...x, status: 'error', lastError: t('statusError') } : x),
                });
              } finally { querying = false; }
            }
            refresh();
            let ticks = 0;
            const timer = setInterval(() => {
              ticks++;
              const cur = targets.read().get(deskId);
              if (cur?.host || cur?.dropped || ticks % 2 === 0) refresh();
            }, 6000);
            document.addEventListener('visibilitychange', refresh);
            window.addEventListener('focus', refresh);
            return () => {
              alive = false;
              clearInterval(timer);
              document.removeEventListener('visibilitychange', refresh);
              window.removeEventListener('focus', refresh);
            };
          }, [deskId, hide]);
          if (hide || !deskId) return null;
          return h(Switcher, { key: deskId, id: deskId, t, status });
        }

        function PasswordPanel({ alias, t, changed, start, forget, busy, vault, dirty, askConfirm, savedState }) {
          const [visible, setVisible] = useState(false), [replacing, setReplacing] = useState(false);
          const secret = useRef(null), [persist, setPersist] = useState(!!vault);
          useEffect(() => {
            setReplacing(false);
            const input = secret.current;
            return () => { if (input) input.value = ''; };
          }, [alias, changed]);
          function submit(e) {
            e.preventDefault();
            if (busy || !secureOrigin() || !secret.current?.value) return;
            const password = secret.current.value;
            secret.current.value = '';
            start(password, persist && !!vault);
          }
          async function requestForget() {
            if (await askConfirm({ title: t('forget'), description: t('confirmForget'), confirmLabel: t('forget') })) forget();
          }
          if (!secureOrigin()) return h('div', { className: 'fail' }, t('insecure'));
          if (dirty) return h('small', null, t('needSave'));
          return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
            savedState === true && !replacing
              ? h('div', { className: 'pwd-bar' },
                h('div', null,
                  h('div', { className: 'card-title', style: { fontSize: 13 } }, t('authPassword')),
                  h('small', null, t('pwdSavedDesc'))),
                h('div', { className: 'row' },
                  h(Button, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => setReplacing(true) }, t('replace')),
                  h('button', { type: 'button', className: 'danger-btn', disabled: busy, onClick: requestForget },
                    h(IconTrashOutlineRegular, { size: 14 }), t('forgetShort'))))
              : h('form', { className: 'auth', autoComplete: 'off', onSubmit: submit },
                h('div', { className: 'cred-row' },
                  h('div', { className: 'secret-box' },
                    h('input', {
                      ref: secret, type: visible ? 'text' : 'password', required: true, maxLength: 8192,
                      autoComplete: 'new-password', spellCheck: false, disabled: busy,
                      placeholder: t(savedState === true ? 'replace' : 'password'), 'aria-label': t('password'),
                    }),
                    h(Button, {
                      variant: 'ghost', size: 'sm', className: 'icon-only',
                      'aria-pressed': visible, 'aria-label': t(visible ? 'hide' : 'show'), title: t(visible ? 'hide' : 'show'),
                      onClick: () => setVisible(v => !v),
                      icon: h(visible ? IconEyeOffOutlineRegular : IconEyeOutlineRegular, { size: 15 }),
                    })),
                  replacing && h(Button, { variant: 'ghost', size: 'sm', disabled: busy, onClick: () => setReplacing(false) }, t('cancelAction')),
                  h(Button, { type: 'submit', variant: 'primary', size: 'sm', disabled: busy }, t(persist && vault ? 'verifySave' : 'test'))),
                vault && h('div', { className: 'auth-opts' },
                  h(Checkbox, { checked: persist, onChange: setPersist, label: t('persist') })),
                vault && h('small', null, savedState === true ? t('binding') : t('pwdNoneDesc'))));
        }

        function SelectMenu({ value, options, disabled, onChange, compact = false, fullWidth = false, ariaLabel }) {
          const [open, setOpen] = useState(false);
          const current = options.find(o => o.id === value) || options[0];
          return h(Menu, {
            open,
            portal: true,
            compact,
            minWidthFromAnchor: true,
            selectedId: value,
            items: options,
            onClose: () => setOpen(false),
            onSelect: id => { setOpen(false); if (id !== value) onChange(id); },
            className: fullWidth ? 'select-menu-full' : undefined,
            anchor: h('button', {
              type: 'button',
              className: 'dsh-select-trigger' + (compact ? ' compact' : '') + (fullWidth ? ' full' : ''),
              disabled,
              'aria-haspopup': 'menu',
              'aria-expanded': open,
              'aria-label': ariaLabel,
              onClick: () => { if (!disabled) setOpen(v => !v); },
            },
            h('span', { className: 'cut' }, current?.label || ''),
            h('span', { className: 'chev', 'aria-hidden': true }, h(IconChevronDownOutlineRegular, { size: compact ? 13 : 14 }))),
          });
        }

        function OverviewMap({ overview, filter, setFilter, sourceAgentId, busy, t, onOpenHost, onOpenSession, onConnectHost, onDisconnectHost, onDisconnectSession, onChangeGlobalPolicy }) {
          const stageRef = useRef(null), hubRef = useRef(null);
          const sessRefs = useRef(new Map()), hostRefs = useRef(new Map());
          const [edges, setEdges] = useState([]), [hoverKey, setHoverKey] = useState(null);
          const [layout, setLayout] = useState('graph');
          const [onlyOnline, setOnlyOnline] = useState(false);

          const hosts = (overview?.hosts || []).filter(x =>
            (!onlyOnline || x.connected || x.poolState === 'connecting') &&
            [x.alias, x.fields?.HostName, x.fields?.User, x.note].some(v => String(v || '').toLowerCase().includes(filter.trim().toLowerCase())));
          const sessions = overview?.sessions || [];
          const visibleSessionNodes = sessions.length
            ? sessions
            : [{ agentId: '__local__', alias: '', status: 'idle', activeChannels: 0, placeholder: true }];
          const anyPooledLive = (overview?.hosts || []).some(x => x.connected && (x.standby || x.sessions.some(s => !s.isolated)));
          const connectedCount = (overview?.hosts || []).filter(x => x.connected).length;
          const globalMode = overview?.connectionMode || 'shared';
          const idleMin = overview?.standbyIdleMin ?? 15;

          const recompute = useCallback(() => {
            const stage = stageRef.current, hub = hubRef.current;
            if (!stage || !hub) return;
            const sr = stage.getBoundingClientRect();
            const hr = hub.getBoundingClientRect();
            const hxL = hr.left - sr.left, hxR = hr.right - sr.left, hy = hr.top - sr.top + hr.height / 2;
            const next = [];
            for (const s of visibleSessionNodes) {
              const el = sessRefs.current.get(s.agentId);
              if (!el) continue;
              const r = el.getBoundingClientRect();
              const x1 = r.right - sr.left, y1 = r.top - sr.top + r.height / 2;
              const flowing = s.status === 'connected' && (s.activeChannels || 0) > 0;
              if (!s.placeholder && s.isolated) {
                const targetEl = hostRefs.current.get(s.alias);
                if (targetEl) {
                  const tr = targetEl.getBoundingClientRect();
                  const x2 = tr.left - sr.left, y2 = tr.top - sr.top + tr.height / 2;
                  const midX = (x1 + x2) / 2;
                  // Arch slightly above or below the hub so isolated direct routes read distinctly.
                  const archY = Math.min(y1, y2) <= hy ? Math.min(y1, y2) - 44 : Math.max(y1, y2) + 44;
                  const cls = s.status === 'connected' ? 'isolated' : s.status === 'connecting' ? 'connecting' : s.status === 'error' ? 'error' : 'offline';
                  next.push({ id: 'iso:' + s.agentId, host: s.alias, session: s.agentId, cls, isolated: true, flowing, d: `M ${x1} ${y1} Q ${midX} ${archY}, ${x2} ${y2}` });
                  continue;
                }
              }
              const cx = (x1 + hxL) / 2;
              const cls = s.placeholder ? 'offline' : s.status === 'connected' ? 'active' : s.status === 'connecting' ? 'connecting' : s.status === 'error' ? 'error' : 'offline';
              next.push({ id: 's:' + s.agentId, host: s.alias, session: s.agentId, cls, isolated: false, flowing, d: `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${hy}, ${hxL} ${hy}` });
            }
            for (const host of hosts) {
              const el = hostRefs.current.get(host.alias);
              if (!el) continue;
              const r = el.getBoundingClientRect();
              const x2 = r.left - sr.left, y2 = r.top - sr.top + r.height / 2;
              const cx = (hxR + x2) / 2;
              const hasPooledSession = host.sessions.some(s => !s.isolated && s.status === 'connected');
              const pooledActive = hasPooledSession || host.standby;
              const cls = host.poolState === 'active' && !pooledActive ? 'offline' : host.poolState;
              const flowing = hasPooledSession && host.sessions.some(s => !s.isolated && (s.activeChannels || 0) > 0);
              next.push({ id: 'h:' + host.alias, host: host.alias, cls, isolated: false, flowing, d: `M ${hxR} ${hy} C ${cx} ${hy}, ${cx} ${y2}, ${x2} ${y2}` });
            }
            setEdges(next);
          }, [
            hosts.map(x => `${x.alias}:${x.poolState}:${x.activeChannels}:${x.isolatedCount}`).join(','),
            visibleSessionNodes.map(x => `${x.agentId}:${x.status}:${x.isolated ? 1 : 0}:${x.activeChannels}`).join(','),
          ]);

          useLayoutEffect(() => {
            recompute();
            if (typeof ResizeObserver === 'undefined' || !stageRef.current) return;
            const ro = new ResizeObserver(recompute);
            ro.observe(stageRef.current);
            window.addEventListener('resize', recompute);
            return () => { ro.disconnect(); window.removeEventListener('resize', recompute); };
          }, [recompute, layout]);

          const poolDot = poolState => poolState === 'standby'
            ? h('span', { className: 'dot-standby', 'aria-hidden': true })
            : h(StateDot, { state: dotState(poolState, null, ''), size: poolState === 'connecting' ? 12 : 8 });

          return h('div', { className: 'overview-wrap' },
            h('div', { className: 'overview-bar' },
              h('div', { className: 'overview-left' },
                h(SegmentedTabs, { size: 'sm', label: t('title'), value: layout, onChange: setLayout,
                  items: tabIds('sshOverview', [{ value: 'graph', label: t('graphView') }, { value: 'table', label: t('tableView') }]) }),
                h(Input, {
                  type: 'search', value: filter, placeholder: t('search'), 'aria-label': t('search'),
                  className: 'overview-search', icon: h(IconSearchOutlineRegular, { size: 14 }),
                  onChange: e => setFilter(e.target.value),
                })),
              h('div', { className: 'overview-center' },
                h('div', { className: 'overview-ctrl', title: t('modeDesc') },
                  h('span', null, t('connModeLabel')),
                  h('div', { className: 'mode-pill-group', role: 'group', 'aria-label': t('connModeLabel') },
                    h('button', {
                      type: 'button', disabled: !!busy,
                      className: 'mode-pill' + (globalMode === 'shared' ? ' on' : ''),
                      onClick: () => globalMode !== 'shared' && onChangeGlobalPolicy({ connectionMode: 'shared' }),
                    }, t('modeShared')),
                    h('button', {
                      type: 'button', disabled: !!busy,
                      className: 'mode-pill' + (globalMode === 'isolated' ? ' on' : ''),
                      onClick: () => globalMode !== 'isolated' && onChangeGlobalPolicy({ connectionMode: 'isolated' }),
                    }, t('modeIsolated')))),
                h('div', { className: 'overview-ctrl' },
                  h('span', null, t('standbyIdleLabel')),
                  h(SelectMenu, {
                    compact: true,
                    disabled: !!busy,
                    value: String(idleMin),
                    ariaLabel: t('standbyIdleLabel'),
                    options: [
                      { id: '0', label: t('standbyNever') },
                      { id: '5', label: `5 ${t('standbyMin')}` },
                      { id: '15', label: `15 ${t('standbyMin')}` },
                      { id: '30', label: `30 ${t('standbyMin')}` },
                      { id: '60', label: `60 ${t('standbyMin')}` },
                    ],
                    onChange: v => onChangeGlobalPolicy({ standbyIdleMin: Number(v) }),
                  }))),
              h('div', { className: 'overview-right' },
                h('button', {
                  type: 'button',
                  className: 'filter-chip' + (onlyOnline ? ' on' : ''),
                  'aria-pressed': onlyOnline,
                  onClick: () => setOnlyOnline(v => !v),
                }, t('onlyOnline')),
                h('span', { className: 'overview-stat' },
                  `${connectedCount}/${overview?.hosts?.length || 0} ${t('connected')} · ${sessions.length} ${t('sessionBadge')}`))),
            layout === 'table' ? h('div', { className: 'host-table-wrap', ...tabPanel('sshOverview', layout) },
              h('table', { className: 'host-table' },
                h('thead', null, h('tr', null, ['title', 'connectionTab', 'sessionBadge', 'connModeLabel', 'cpu', 'memory', 'latency'].map(key =>
                  h('th', { key, scope: 'col' }, t(key))))),
                h('tbody', null, hosts.map(host => {
                  const stateKey = { active: 'stateActive', connecting: 'connecting', standby: 'stateStandby', error: 'error' }[host.poolState] || 'stateOffline';
                  const sample = Date.now() - host.lastSample?.at < 90000 ? host.lastSample : null;
                  const detail = endpointText(host) || host.fields?.HostName || host.note;
                  return h('tr', { key: host.alias },
                    h('td', null, h('button', { type: 'button', onClick: () => onOpenHost(host.alias) },
                      h('strong', null, (host.pinned ? '★ ' : '') + host.alias), detail && h('small', null, detail))),
                    h('td', null, poolDot(host.poolState), ' ', t(stateKey),
                      host.configChanged && h('span', { title: t('staleConfig') }, ' ⚠')),
                    h('td', null, host.sessions.length),
                    h('td', null, t(host.effectiveConnectionMode === 'isolated' ? 'modeIsolated' : 'modeShared')),
                    h('td', null, sample?.cpu || '—'),
                    h('td', null, sample?.memory?.match(/[0-9.]+%/)?.[0] || '—'),
                    h('td', null, sample?.latency || '—'));
                }))), !hosts.length && h('div', { className: 'empty-card' }, t('empty')))
              : h('div', { className: 'topo-scroll', ...tabPanel('sshOverview', layout) },
              h('div', { className: 'topo-stage', ref: stageRef },
                h('svg', { className: 'topo-svg', 'aria-hidden': true },
                  edges.map(edge => {
                    const lit = hoverKey && (edge.host === hoverKey.host || (hoverKey.session && edge.session === hoverKey.session));
                    const dim = hoverKey && !lit;
                    return h(Fragment, { key: edge.id },
                      h('path', {
                        d: edge.d,
                        className: `topo-edge ${edge.cls}${lit ? ' lit' : ''}${dim ? ' dim' : ''}`,
                      }),
                      edge.flowing && !dim && h('path', {
                        d: edge.d,
                        className: 'topo-flow' + (edge.isolated ? ' isolated' : ''),
                      }),
                      edge.flowing && !dim && h('circle', {
                        r: 3.2,
                        className: 'topo-pulse' + (edge.isolated ? ' isolated' : ''),
                      }, h('animateMotion', { dur: '1.35s', repeatCount: 'indefinite', path: edge.d })));
                  })),
                h('div', { className: 'topo-col' },
                  h('div', { className: 'topo-col-label' }, t('topoApp')),
                  visibleSessionNodes.map(s => {
                    const label = s.placeholder ? t('thisDevice') : sessionDisplayName(s, sourceAgentId, t);
                    const canJump = !s.placeholder && !!s.sessionId && typeof getUiWorkspace()?.openSession === 'function';
                    const nodeCls = 'topo-node'
                      + (canJump ? ' clickable' : '')
                      + (s.placeholder ? ' offline' : s.status === 'connected' ? (s.isolated ? ' isolated' : ' active') : s.status === 'error' ? ' error' : '');
                    return h('div', {
                      key: s.agentId,
                      ref: el => { if (el) sessRefs.current.set(s.agentId, el); else sessRefs.current.delete(s.agentId); },
                      className: nodeCls,
                      title: canJump ? `${label} · ${t('jumpSession')}` : label,
                      onPointerEnter: () => !s.placeholder && setHoverKey({ session: s.agentId, host: s.alias }),
                      onPointerLeave: () => setHoverKey(null),
                      onClick: () => { if (canJump) onOpenSession(s); },
                    },
                    h('span', { className: 'lead' }, s.placeholder ? h(IconWindowOutlineRegular, { size: 15 }) : h(StateDot, { state: dotState(s.status, null, ''), size: 8 })),
                    h('div', { className: 'grow cut' },
                      h('div', { className: 'row', style: { gap: 6 } },
                        h('strong', { className: 'cut', style: { fontSize: 13 } }, label),
                        !s.placeholder && s.isolated && h(Tag, { tone: 'info' }, t('isolatedTag'))),
                      !s.placeholder && h('span', { className: 'topo-node-sub cut' }, `→ ${s.alias}${s.activeChannels ? ' · ' + t('channels') + ' ' + s.activeChannels : ''}`)),
                    !s.placeholder && h(Button, {
                      variant: 'ghost', size: 'sm', className: 'icon-only', disabled: !!busy,
                      title: t('disconnect'), 'aria-label': t('disconnect'),
                      icon: h(IconCloseOutlineRegular, { size: 13 }),
                      onClick: e => { e.stopPropagation(); onDisconnectSession(s); },
                    }));
                  })),
                h('div', { className: 'topo-hub-col' },
                  h('div', { ref: hubRef, className: 'topo-hub' + (anyPooledLive ? ' live' : '') },
                    h(IconTerminalOutlineRegular, { size: 22 })),
                  h('small', null, t('topoHub')),
                  h('span', { className: 'hub-sub' }, t(globalMode === 'isolated' ? 'hubIsoSub' : 'hubPoolSub'))),
                h('div', { className: 'topo-col' },
                  h('div', { className: 'topo-col-label' }, t('topoHosts')),
                  !hosts.length && h('div', { className: 'topo-node' }, h('small', null, t('empty'))),
                  hosts.map(host => {
                    const sub = [host.fields?.User, host.fields?.HostName || host.alias].filter(Boolean).join('@') +
                      (host.fields?.Port && host.fields.Port !== '22' ? ':' + host.fields.Port : '');
                    const stateTag = host.poolState === 'active'
                      ? h(Tag, { tone: 'success' }, `${host.sessions.length} ${t('sessionBadge')}`)
                      : host.poolState === 'standby'
                        ? h(Tag, { tone: 'info' }, t('stateStandby'))
                        : host.poolState === 'error'
                          ? h(Tag, { tone: 'danger' }, t('error'))
                          : null;
                    return h('div', {
                      key: host.alias,
                      ref: el => { if (el) hostRefs.current.set(host.alias, el); else hostRefs.current.delete(host.alias); },
                      className: `topo-node clickable ${host.poolState}`,
                      title: host.note ? `${host.alias} — ${host.note}` : host.alias,
                      onPointerEnter: () => setHoverKey({ host: host.alias }),
                      onPointerLeave: () => setHoverKey(null),
                      onClick: () => onOpenHost(host.alias),
                    },
                    h('span', { className: 'lead' }, poolDot(host.poolState)),
                    h('div', { className: 'grow cut' },
                      h('div', { className: 'row', style: { gap: 6 } },
                        h('strong', { className: 'cut', style: { fontSize: 13 } }, host.alias),
                        stateTag, host.configChanged && h('span', { title: t('staleConfig') }, '⚠'),
                        host.effectiveConnectionMode === 'isolated' && h(Tag, { tone: 'info' }, t('isolatedTag')),
                        host.autoConnect && h(Tag, { tone: 'outline' }, t('autoTag'))),
                      h('span', { className: 'topo-node-sub cut' }, host.note ? `${sub} · ${host.note}` : sub)),
                    host.connected
                      ? h(Button, {
                        variant: 'ghost', size: 'sm', className: 'icon-only', disabled: !!busy,
                        title: t('disconnectHost'), 'aria-label': t('disconnectHost'),
                        icon: h(IconWifiOffOutlineRegular, { size: 14 }),
                        onClick: e => { e.stopPropagation(); onDisconnectHost(host); },
                      })
                      : !host.missing && h(Button, {
                        variant: 'ghost', size: 'sm', className: 'icon-only', disabled: !!busy,
                        title: t('test'), 'aria-label': t('test'),
                        icon: h(IconWifiOutlineRegular, { size: 14 }),
                        onClick: e => { e.stopPropagation(); onConnectHost(host.alias); },
                      }));
                  })))),
            layout === 'graph' && h('div', { className: 'topo-legend' },
              h('span', { className: 'legend-item' }, h('span', { className: 'legend-line active' }), t('stateActive')),
              h('span', { className: 'legend-item' }, h('span', { className: 'legend-line isolated' }), t('legendIsolated')),
              h('span', { className: 'legend-item' }, h('span', { className: 'legend-line standby' }), t('stateStandby')),
              h('span', { className: 'legend-item' }, h('span', { className: 'legend-line offline' }), t('stateOffline')),
              h('span', { className: 'grow' }),
              h('span', null, `${overview?.hosts?.length || 0} ${t('hostCount')}`)));
        }

        function endpointText(entry) {
          const { username, hostname, port } = entry?.endpoint || {};
          return [username, hostname].filter(Boolean).join('@') + (port ? ':' + port : '');
        }

        class PreviewBoundary extends Component {
          state = { failed: false };
          static getDerivedStateFromError() { return { failed: true }; }
          render() {
            return this.state.failed ? h('pre', { className: 'sftp-plain' }, this.props.text) : this.props.children;
          }
        }

        function FilePreview({ text, name, wrap = false, t }) {
          if (!text) return h('small', { className: 'sftp-plain' }, t('emptyFile'));
          // Avoid tokenizing oversized or minified files.
          if (!CodeBlock || text.length > 65536 || (text.match(/\n/g)?.length || 0) > 1000) {
            return h('pre', { className: 'sftp-plain' }, text);
          }
          const raw = text.split(/\r?\n/);
          if (raw.some(line => line.length > 4096)) return h('pre', { className: 'sftp-plain' }, text);
          const lang = typeof languageForPath === 'function' ? languageForPath(name || '') : undefined;
          return h(CodeBlock, {
            code: text, lang, lineNumbers: true, showHeader: false, wrap: !!wrap,
            copyLabel: t('toolCopy'), copiedLabel: t('copied'),
          });
        }

        function FileBrowser({ entry, agentId, scope, t, compact = false }) {
          const { alias, connectionId } = entry;
          const [dir, setDir] = useState({ path: '', input: '', entries: [], offset: 0 });
          const [sftpPreview, setPreview] = useState(null);
          const [editingPath, setEditingPath] = useState(false);
          const [wrap, setWrap] = useState(false);
          const [copiedPreview, setCopiedPreview] = useState(false);
          const [busy, setBusy] = useState('list'), [error, setError] = useState(''), [notice, setNotice] = useState('');
          const [menu, setMenu] = useState(null), [filter, setFilter] = useState('');
          const [over, setOver] = useState(false);
          const fileInput = useRef(null), ticket = useRef(0);
          const [confirm, dialog] = useConfirm(t);
          const destination = [alias, endpointText(entry)].filter(Boolean).join(' · ');
          const pathOf = name => (dir.path === '/' ? '' : dir.path) + '/' + name;
          const call = (action, args) => rpc(null, action, { alias, connectionId, agentId, sessionOnly: compact, ...args }, scope);

          // Each instance belongs to one connection. Invalidate late results and queued uploads on unmount.
          async function run(kind, fn) {
            const id = ++ticket.current;
            const valid = () => ticket.current === id;
            setBusy(kind); setError(''); setNotice(''); setMenu(null);
            try { await fn(valid); }
            catch (err) { if (valid()) setError(err?.message || String(err)); }
            finally { if (valid()) setBusy(''); }
          }
          async function list(valid, path, offset = 0) {
            const data = await call('listDir', { path, offset });
            if (!valid() || data.connectionId !== connectionId) return;
            if (!data.entries.length && offset) return list(valid, path, 0);
            setDir({ ...data, input: data.path });
            setEditingPath(false); setPreview(null); setFilter('');
          }
          const navigate = (path, offset) => run('list', valid => list(valid, path, offset));
          useEffect(() => {
            void navigate(entry.defaultCwd || '.');
            return () => { ticket.current++; };
          }, [connectionId]);
          useEffect(() => {
            if (!sftpPreview) return;
            const onKey = e => {
              if (e.key === 'Escape' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
                setPreview(null);
              }
            };
            window.addEventListener('keydown', onKey);
            return () => window.removeEventListener('keydown', onKey);
          }, [sftpPreview]);
          useEffect(() => { setCopiedPreview(false); }, [sftpPreview?.path]);

          function downloadRemote(item) {
            return run('download', async valid => {
              const res = await call('downloadFile', { path: pathOf(item.name) });
              if (!valid()) return;
              const raw = atob(res.base64);
              const bytes = new Uint8Array(raw.length);
              for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
              const url = URL.createObjectURL(new Blob([bytes]));
              const a = document.createElement('a');
              a.href = url; a.download = res.name || item.name;
              document.body.appendChild(a); a.click(); a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 5000);
              setNotice(t('downloadedOk') + ' · ' + item.name);
            });
          }
          function openItem(item) {
            const path = pathOf(item.name);
            if (item.kind === 'dir') return navigate(path);
            return run('read', async valid => {
              const res = await call('readFile', { path });
              if (!valid()) return;
              setPreview({ ...res, item });
            });
          }
          async function copyPreviewText() {
            if (!sftpPreview) return;
            try {
              await navigator.clipboard.writeText(sftpPreview.text || '');
              setCopiedPreview(true);
              setTimeout(() => setCopiedPreview(false), 1800);
            } catch { setError(t('clipboardError')); }
          }
          function upload(files) {
            if (!files.length || busy || !dir.path) return;
            const large = files.find(file => file.size > 8 * 1024 * 1024);
            if (large) { setError(large.name + ' · ' + t('fileTooLarge')); return; }
            return run('upload', async valid => {
              let done = 0;
              for (const [index, file] of files.entries()) {
                if (!valid()) return;
                setNotice(t('uploadProgress') + ' · ' + file.name + ' (' + (index + 1) + '/' + files.length + ')');
                const bytes = new Uint8Array(await file.arrayBuffer());
                if (!valid()) return;
                let bin = '';
                for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                const args = { dir: dir.path, name: file.name, base64: btoa(bin) };
                const result = await call('uploadFile', args);
                if (!valid()) return;
                if (result.exists) {
                  const ok = await confirm({ title: t('overwriteTitle'),
                    description: [destination, pathOf(file.name), t('overwriteConfirm')].join('\n'),
                    confirmLabel: t('confirmAction') });
                  if (!valid()) return;
                  if (!ok) continue;
                  await call('uploadFile', { ...args, overwrite: true });
                }
                done++;
              }
              if (!valid()) return;
              await list(valid, dir.path, dir.offset);
              if (valid()) setNotice(t('uploadedOk') + ' · ' + done + '/' + files.length);
            });
          }
          function modify(action, item) {
            return run(action, async valid => {
              const path = item && pathOf(item.name);
              if (action === 'removeFile') {
                const ok = await confirm({ title: t('deleteItem'), description: [destination, path, t('deleteItemConfirm')].join('\n'),
                  confirmLabel: t('deleteItem') });
                if (!valid() || !ok) return;
                await call(action, { path, kind: item.kind });
              } else {
                const name = window.prompt([destination, path || dir.path, t(item ? 'renamePrompt' : 'folderNamePrompt')].join('\n'), item?.name || '')?.trim();
                if (!name || name === item?.name || !valid()) return;
                await call(action, item ? { path, newName: name } : { dir: dir.path, name });
              }
              if (!valid()) return;
              await list(valid, dir.path, dir.offset);
              if (valid()) setNotice(t(action === 'mkdir' ? 'folderCreated' : action === 'renameFile' ? 'renamedOk' : 'deletedOk'));
            });
          }
          function formatBytes(n) {
            if (!Number.isFinite(n) || n < 0) return '—';
            if (n < 1024) return `${n} B`;
            if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
            return `${(n / (1024 * 1024)).toFixed(1)} MB`;
          }
          function pathCrumbs(rawPath) {
            if (!rawPath) return [];
            const parts = rawPath.split('/').filter(Boolean);
            const crumbs = [{ label: '/', path: '/' }];
            let acc = '';
            for (const part of parts) {
              acc += '/' + part;
              crumbs.push({ label: part, path: acc });
            }
            return crumbs;
          }

          function row(item) {
            const isDir = item.kind === 'dir', link = item.kind === 'link';
            const isActive = sftpPreview?.path === pathOf(item.name);
            const actions = [
              { id: 'copy', label: t('copyPath') },
              ...(!isDir ? [{ id: 'download', label: t('downloadFile') }] : []),
              { id: 'renameFile', label: t('renameItem') },
              { id: 'removeFile', label: t('deleteItem') },
            ];
            return h('div', { className: 'sftp-row file-clickable' + (isActive ? ' is-active' : ''), key: item.name,
              onContextMenu: e => { e.preventDefault(); if (!busy) setMenu(item.name); } },
              fileGlyph(item, 16),
              h('button', { className: 'sftp-name', type: 'button', disabled: !!busy,
                title: pathOf(item.name) + (link ? ' · ' + t('linkTarget') : ''), onClick: () => openItem(item) },
                item.name + (isDir ? '/' : link ? ' @' : '')),
              h('span', { className: 'sftp-meta' }, isDir ? '—' : formatBytes(item.size)),
              h('span', { className: 'sftp-meta file-date' }, item.mtime ? new Date(item.mtime).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''),
              h(Menu, { portal: true, compact: true, open: menu === item.name, items: actions,
                onClose: () => setMenu(null),
                onSelect: action => {
                  setMenu(null);
                  if (action === 'copy') return run('copy', async valid => {
                    await navigator.clipboard.writeText(pathOf(item.name));
                    if (valid()) setNotice(t('pathCopied'));
                  });
                  if (action === 'download') return downloadRemote(item);
                  return modify(action, item);
                },
                anchor: h('button', { type: 'button', className: 'file-more', disabled: !!busy,
                  'aria-label': t('fileActions') + ' ' + item.name, 'aria-haspopup': 'menu',
                  'aria-expanded': menu === item.name, onClick: () => setMenu(menu === item.name ? null : item.name) }, '•••'),
              }));
          }
          const rows = dir.entries.filter(x => x.name.toLowerCase().includes(filter.toLowerCase()));
          const crumbs = pathCrumbs(dir.path);
          const previewLines = sftpPreview?.text ? sftpPreview.text.replace(/\r?\n$/, '').split(/\r?\n/).length : 0;
          const button = (label, fn, disabled, icon, cls = '') => h(Button, { size: 'sm', variant: 'ghost', onClick: fn,
            disabled: !!busy || disabled, title: label, 'aria-label': label,
            ...(icon ? { icon: h(icon, { size: 14 }), className: ('icon-only ' + cls).trim() } : { className: cls || undefined }) }, icon ? null : label);
          const showChrome = !(compact && sftpPreview);
          return h('div', {
            className: 'desk-card sftp-drop' + (compact ? ' is-compact' : '') + (sftpPreview ? ' has-preview' : '') + (over ? ' over' : ''),
            onDragOver: e => { e.preventDefault(); if (!busy && !sftpPreview) setOver(true); },
            onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); },
            onDrop: e => { e.preventDefault(); setOver(false); if (!sftpPreview) void upload(Array.from(e.dataTransfer.files)); },
          },
            dialog,
            h('input', { type: 'file', multiple: true, hidden: true, ref: fileInput,
              onChange: e => { const files = Array.from(e.target.files); e.target.value = ''; void upload(files); } }),
            over && h('div', { className: 'sftp-drop-overlay', role: 'status' },
              h(IconUploadOutlineRegular, { size: 22 }),
              h('span', null, t('dropUploadHint'))),
            !compact && h('div', { className: 'card-head' },
              h('strong', { className: 'cut' }, t('filesTab')), h(Tag, { tone: 'neutral' }, String(dir.total || 0)), space,
              button(t('newFolder'), () => modify('mkdir'), !dir.path),
              button(t('uploadFile'), () => fileInput.current?.click(), !dir.path),
              button(t('reload'), () => navigate(dir.path || entry.defaultCwd || '.', dir.offset), false, IconRefreshOutlineRegular)),
            showChrome && h('div', { className: 'card-body' },
              h('div', { className: 'sftp-bar' },
                button(t('parentDir'), () => navigate(dir.parent), !dir.parent, IconChevronLeftOutlineRegular),
                editingPath
                  ? h(Input, { className: 'sftp-path', value: dir.input, 'aria-label': t('currentDir'), disabled: !!busy, autoFocus: true,
                    onChange: e => setDir({ ...dir, input: e.target.value }),
                    onBlur: () => { setEditingPath(false); setDir(prev => ({ ...prev, input: prev.path })); },
                    onKeyDown: e => {
                      if (e.key === 'Enter') { e.preventDefault(); setEditingPath(false); void navigate(dir.input || '.'); }
                      else if (e.key === 'Escape') { e.preventDefault(); setEditingPath(false); setDir(prev => ({ ...prev, input: prev.path })); }
                    } })
                  : h('div', { className: 'sftp-crumbs', title: dir.path, onDoubleClick: () => { if (!busy) setEditingPath(true); } },
                    crumbs.length
                      ? crumbs.map((c, idx) => h(Fragment, { key: c.path },
                        idx > 1 && h('span', { className: 'sftp-crumb-sep', 'aria-hidden': true }, '/'),
                        h('button', { type: 'button', className: 'sftp-crumb' + (idx === crumbs.length - 1 ? ' is-cur' : ''),
                          disabled: !!busy, onClick: () => { if (c.path !== dir.path) void navigate(c.path); } }, c.label)))
                      : h('span', { className: 'sftp-crumb' }, dir.path || '…')),
                !editingPath && button(t('editPath'), () => setEditingPath(true), !dir.path, IconEditOutlineRegular),
                compact && h(Fragment, null,
                  button(t('newFolder'), () => modify('mkdir'), !dir.path, IconPlusOutlineRegular),
                  button(t('uploadFile'), () => fileInput.current?.click(), !dir.path, IconUploadOutlineRegular),
                  button(t('reload'), () => navigate(dir.path || entry.defaultCwd || '.', dir.offset), false, IconRefreshOutlineRegular))),
              h('div', { className: 'sftp-filter-row' },
                h(Input, { type: 'search', value: filter, placeholder: t('searchFiles'), 'aria-label': t('searchFiles'),
                  onChange: e => setFilter(e.target.value), icon: h(IconSearchOutlineRegular, { size: 13 }) }),
                compact && h(Tag, { tone: 'neutral' }, filter ? `${rows.length}/${dir.total || 0}` : String(dir.total || 0))),
              error ? h('div', { className: 'banner is-err', role: 'alert' }, error)
                : (notice || (busy && busy !== 'list')) && h('small', { role: 'status' }, notice || t('busy'))),
            h('div', { className: 'sftp-split' },
              h('div', { className: 'sftp-list-pane' },
                h('div', { className: 'sftp-list' + (busy ? ' is-loading' : '') }, rows.length ? rows.map(row)
                  : !error && h('div', { className: 'empty-card' }, t(busy ? 'busy' : filter ? 'empty' : 'emptyDir'))),
                (dir.offset > 0 || dir.truncated) && h('div', { className: 'card-foot' },
                  button(t('previousPage'), () => navigate(dir.path, Math.max(0, dir.offset - 500)), !dir.offset),
                  (dir.offset + 1) + '–' + (dir.offset + dir.entries.length),
                  button(t('nextPage'), () => navigate(dir.path, dir.offset + dir.entries.length), !dir.truncated))),
              sftpPreview && h('div', { className: 'sftp-viewer' },
                h('div', { className: 'sftp-viewer-head' },
                  button(t('backToFiles'), () => setPreview(null), false, IconChevronLeftOutlineRegular, 'sftp-viewer-back'),
                  h('div', { className: 'sftp-viewer-title', title: sftpPreview.path },
                    fileGlyph(sftpPreview.item, 15),
                    h('span', { className: 'sftp-viewer-name' }, sftpPreview.name),
                    h('span', { className: 'sftp-viewer-meta' }, [formatBytes(sftpPreview.size), previewLines ? `${previewLines} ${t('linesCount')}` : ''].filter(Boolean).join(' · ')),
                    sftpPreview.truncated && h(Tag, { tone: 'warn' }, t('previewTruncated'))),
                  h('div', { className: 'sftp-viewer-actions' },
                    h(Button, {
                      variant: 'ghost', size: 'sm', className: wrap ? 'is-on' : undefined,
                      'aria-pressed': wrap, title: t(wrap ? 'noLineWrap' : 'lineWrap'),
                      onClick: () => setWrap(v => !v),
                    }, t('lineWrap')),
                    h(Button, {
                      variant: 'ghost', size: 'sm', className: 'icon-only',
                      title: t(copiedPreview ? 'copied' : 'toolCopy'), 'aria-label': t(copiedPreview ? 'copied' : 'toolCopy'),
                      icon: h(copiedPreview ? IconCheckOutlineRegular : IconCopyOutlineRegular, { size: 13 }),
                      onClick: () => void copyPreviewText(),
                    }),
                    h(Button, {
                      variant: 'ghost', size: 'sm', className: 'icon-only',
                      title: t('downloadFile'), 'aria-label': t('downloadFile'),
                      icon: h(IconDownloadOutlineRegular, { size: 13 }),
                      disabled: !!busy, onClick: () => void downloadRemote(sftpPreview.item),
                    }),
                    button(t('close'), () => setPreview(null), false, IconCloseOutlineRegular, 'sftp-viewer-close'))),
                error && compact && h('div', { className: 'banner is-err', role: 'alert', style: { margin: '8px 10px 0' } }, error),
                h('div', { className: 'sftp-viewer-body' + (wrap ? ' is-wrap' : '') },
                  h(PreviewBoundary, { key: sftpPreview.path, text: sftpPreview.text },
                    h(FilePreview, { name: sftpPreview.name, text: sftpPreview.text, wrap, t }))))));
        }

        function Desk({ t }) {
          const [scope] = useState(uuid), [route] = useState(() => destination);
          const sourceAgentId = route?.agentId;
          const manage = useCallback((action, payload) => rpc(null, action, { agentId: sourceAgentId, ...payload }, scope), [scope, sourceAgentId]);
          const [view, setView] = useState(() => route?.page === 'source' ? 'source' : route?.alias !== undefined ? 'list' : 'overview');
          const [sourceTarget, setSourceTarget] = useState(null), [copiedSource, setCopiedSource] = useState(false);
          const [configPathDraft, setConfigPathDraft] = useState('');
          const [openApps, setOpenApps] = useState([]);
          const [editorMenuOpen, setEditorMenuOpen] = useState(false);
          const sourceLineRef = useRef(null);
          const [overview, setOverview] = useState(null), [changed, setChanged] = useState(0);
          const pending = useRef(0), credCardRef = useRef(null), autoSampleKey = useRef(''), railSampleKey = useRef(''), aliasRef = useRef('');
          const [config, setConfig] = useState(null), [filter, setFilter] = useState('');
          const [alias, setAlias] = useState(''), [draft, setDraft] = useState({}), [preview, setPreview] = useState(null);
          const [page, setPage] = useState('config'), [focusAuth, setFocusAuth] = useState(false), [sample, setSample] = useState(null);
          const [busy, setBusy] = useState(''), [failure, setFailure] = useState(''), [notice, setNotice] = useState('');
          const [connectSec, setConnectSec] = useState(0);
          const [showCustomJson, setShowCustomJson] = useState(false), [jsonDraft, setJsonDraft] = useState(null);
          const [globalMetrics, setGlobalMetrics] = useState(false);
          const overrides = overview?.metricsConfig?.byHost;
          const override = overrides && Object.hasOwn(overrides, alias) ? overrides[alias] : undefined;
          const metricsList = (!globalMetrics && override) || overview?.metricsConfig?.custom || [];
          const jsonSaved = JSON.stringify(metricsList, null, 2);
          const jsonDirty = jsonDraft !== null && jsonDraft !== jsonSaved;
          const [policyDraft, setPolicyDraft] = useState({ connectionMode: 'inherit', note: '', defaultCwd: '' });
          const [authMethod, setAuthMethod] = useState('auto'), [connModeType, setConnModeType] = useState('direct');
          const [credSaved, setCredSaved] = useState(null);
          const [copiedCmd, setCopiedCmd] = useState(false);
          const [metricsBusy, setMetricsBusy] = useState(false), [metricsError, setMetricsError] = useState('');
          const metricsReqRef = useRef(0);
          const [askConfirm, confirmDialog] = useConfirm(t);

          const hosts = overview?.hosts || (config?.hosts || []).map(x => ({ ...x, poolState: 'offline', connected: false, autoConnect: false, connectionMode: 'inherit', effectiveConnectionMode: 'shared', note: '', defaultCwd: '', sessions: [] }));
          const entry = hosts.find(x => x.alias === alias);
          const connected = !!entry?.connected;
          useEffect(() => {
            metricsReqRef.current++; setMetricsBusy(false); setSample(null); setMetricsError('');
            autoSampleKey.current = ''; railSampleKey.current = '';
          }, [entry?.connectionId, entry?.configChanged]);
          const [challenge, setChallenge] = useState(null);
          const attempt = useRef(null);
          const dirty = Object.keys(draft).some(k => draft[k].trim() !== String(k === 'Host' ? alias : entry?.fields?.[k] ?? '').trim());
          const policyDirty = !!alias && !!entry && (
            policyDraft.connectionMode !== (entry.connectionMode || 'inherit') ||
            policyDraft.note.trim() !== (entry.note || '') ||
            policyDraft.defaultCwd.trim() !== (entry.defaultCwd || '')
          );
          const editable = !!config && !config.unavailable && (!alias || entry?.editable === true);
          const match = [...hosts].sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned)).filter(x => [x.alias, x.fields?.HostName, x.fields?.User, x.note].some(v => String(v || '').toLowerCase().includes(filter.trim().toLowerCase())));

          useEffect(() => {
            if (!entry) {
              setConnModeType('direct');
              setAuthMethod('auto');
              setCredSaved(null);
              return;
            }
            setPolicyDraft({
              connectionMode: entry.connectionMode || 'inherit',
              note: entry.note || '',
              defaultCwd: entry.defaultCwd || '',
            });
          }, [alias, entry?.connectionMode, entry?.note, entry?.defaultCwd]);
          useEffect(() => {
            if (!entry) return;
            setConnModeType(entry.fields?.ProxyJump ? 'jump' : 'direct');
            setAuthMethod(focusAuth ? 'password' : entry.fields?.IdentityFile ? 'key' : 'auto');
          }, [alias, entry?.fields?.ProxyJump, entry?.fields?.IdentityFile, focusAuth]);

          useEffect(() => {
            if (!alias || !overview?.vault || entry?.missing) { setCredSaved(null); return; }
            let live = true;
            rpc(null, 'credential', { alias }).then(r => {
              if (!live) return;
              const sv = r.available ? r.saved : 'error';
              setCredSaved(sv);
              if (sv === true && !entry?.fields?.IdentityFile) setAuthMethod(prev => prev === 'auto' ? 'password' : prev);
            }, () => { if (live) setCredSaved('error'); });
            return () => { live = false; };
          }, [alias, changed, overview?.vault, entry?.missing]);

          function choose(name, targetPage = 'config') {
            metricsReqRef.current++;
            setGlobalMetrics(false); setJsonDraft(null); setShowCustomJson(false);
            setAlias(name); setDraft({}); setPreview(null); setSample(null); autoSampleKey.current = ''; railSampleKey.current = '';
            setMetricsBusy(false); setMetricsError('');
            setPage(targetPage); setFocusAuth(false); setFailure(''); setNotice('');
          }
          async function guardDiscard(fn, keepConfig = false) {
            if ((!keepConfig && dirty) || policyDirty || jsonDirty) {
              if (!await askConfirm({ title: t('discardTitle'), description: t('discard'), confirmLabel: t('confirmAction') })) return;
              if (!keepConfig) { setDraft({}); setPreview(null); }
              setJsonDraft(null);
              setPolicyDraft({ connectionMode: entry?.connectionMode || 'inherit', note: entry?.note || '', defaultCwd: entry?.defaultCwd || '' });
            }
            fn();
          }
          function close() { void guardDiscard(() => ctx.layout.selectPanel(null)); }
          async function run(action, fn) {
            const ticket = ++pending.current;
            setBusy(action); setFailure(''); setNotice('');
            try {
              const commit = await fn();
              if (pending.current === ticket) commit();
            } catch (err) {
              if (pending.current === ticket) setFailure(err?.message || String(err));
            } finally { if (pending.current === ticket) setBusy(''); }
          }
          const refreshOverview = useCallback(async () => {
            const ov = await manage('overview', {});
            setOverview(ov);
            return ov;
          }, [manage]);

          function load() {
            run('reload', async () => {
              const ov = await manage('overview', {});
              const cfg = await manage('config', {}).catch(err => {
                if (!ov.hosts.length) throw err;
                return { unavailable: true, hosts: [], text: '' };
              });
              return () => {
                setOverview(ov); setConfig(cfg);
                setJsonDraft(null);
                const next = config ? alias : route?.alias ?? alias;
                const picked = route?.alias === '' && !config ? '' : ov.hosts.some(x => x.alias === next) ? next : ov.hosts.find(x => x.connected)?.alias || ov.hosts[0]?.alias || '';
                choose(picked, (!config && ['metrics', 'files'].includes(route?.page)) ? route.page : 'config');
                if (!config && route?.alias && route.page === 'auth') setFocusAuth(true);
                if (cfg.unavailable) setFailure(t('unavailable'));
              };
            });
          }

          useLayoutEffect(() => {
            destination = undefined;
            load();
            return () => {
              pending.current++; attempt.current = null;
              void manage('dispose', {}).catch(() => {});
            };
          }, []);

          useEffect(() => {
            if (!focusAuth || page !== 'config' || view !== 'list') return;
            credCardRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
            const timer = setTimeout(() => setFocusAuth(false), 2000);
            return () => clearTimeout(timer);
          }, [focusAuth, page, view, alias]);

          // Keep Overview and List synced with live chat sessions (faster cadence while channels/handshakes are active).
          const hasTraffic = !!(overview?.hosts || []).some(h => h.poolState === 'connecting' || (h.activeChannels || 0) > 0);
          useEffect(() => {
            if (busy) return;
            let live = true;
            const intervalMs = hasTraffic ? 2500 : 7000;
            const timer = setInterval(() => {
              if (!document.hidden) manage('overview', {}).then(ov => { if (live) setOverview(ov); }, () => {});
            }, intervalMs);
            return () => { live = false; clearInterval(timer); };
          }, [busy, manage, hasTraffic]);

          // Auto-sample when opening Metrics tab for any already-connected host (active session or standby pool).
          useEffect(() => {
            if (view !== 'list' || page !== 'metrics' || !alias || !connected || busy) return;
            const key = `${alias}:${entry?.poolState}`;
            if (autoSampleKey.current === key) return;
            autoSampleKey.current = key;
            stats();
          }, [view, page, alias, connected, busy, entry?.poolState, entry?.connectionId, entry?.configChanged]);

          useEffect(() => {
            if (!notice) return;
            const timer = setTimeout(() => setNotice(''), 3200);
            return () => clearTimeout(timer);
          }, [notice]);

          useEffect(() => {
            if (busy !== 'connect' || challenge) { setConnectSec(0); return; }
            const started = Date.now();
            setConnectSec(0.1);
            const timer = setInterval(() => {
              setConnectSec(Math.max(0.1, (Date.now() - started) / 1000));
            }, 150);
            return () => clearInterval(timer);
          }, [busy, challenge]);
          // Quiet background sample for the summary rail: never sets `busy`, so forms stay editable.
          aliasRef.current = alias;
          function quietSample() {
            const target = alias;
            if (!target || entry?.configChanged) return;
            const req = ++metricsReqRef.current;
            setMetricsBusy(true);
            manage('metrics', { alias: target, connectionId: entry?.connectionId, ...(sourceAgentId ? { agentId: sourceAgentId } : {}) })
              .then(data => {
                if (aliasRef.current !== target || req !== metricsReqRef.current) return;
                autoSampleKey.current = `${target}:${entry?.poolState}`;
                setSample({ data, time: new Date().toLocaleTimeString() });
              }, () => {}).finally(() => { if (req === metricsReqRef.current) setMetricsBusy(false); });
          }
          useEffect(() => {
            if (view !== 'list' || page === 'metrics' || !alias || !connected || busy) return;
            const key = `${alias}:${entry?.poolState}`;
            if (railSampleKey.current === key || autoSampleKey.current === key) return;
            railSampleKey.current = key;
            quietSample();
          }, [view, page, alias, connected, busy, entry?.poolState, entry?.connectionId, entry?.configChanged]);

          function connection(action, targetAlias, password, save = false, extra = {}) {
            if (busy || attempt.current) return;
            const hostAlias = targetAlias ?? alias;
            if (action === 'connect') {
              if (alias !== hostAlias) choose(hostAlias);
              setView('list');
              setBusy('connect'); setFailure(''); setNotice(''); setSample(null);
              autoSampleKey.current = ''; railSampleKey.current = '';
              const active = attempt.current = { alias: hostAlias, store: save, saving: save };
              void advance(active, 'connect', {
                alias: hostAlias, revision: overview?.revision || config?.revision, standby: true, ...extra,
                ...(password !== undefined && { password, save }),
              });
              return;
            }
            run(action, async () => {
              const result = await manage(action, { alias: hostAlias, ...extra });
              const ov = action === 'forget' ? await manage('overview', {}) : result.hosts ? result : await manage('overview', {});
              return () => {
                setOverview(ov);
                if (action === 'forget') { setChanged(v => v + 1); setNotice(t(result.removed ? 'forgotten' : 'absent') + (connected ? ' · ' + t('clearSession') : '')); }
                else { setSample(null); autoSampleKey.current = ''; railSampleKey.current = ''; }
              };
            });
          }

          async function confirmDisconnectHost(hostObj) {
            const sessionsCount = hostObj.sessions?.length || 0;
            const subject = [hostObj.alias, endpointText(hostObj)].filter(Boolean).join(' · ');
            const desc = sessionsCount > 0 || hostObj.activeChannels > 0
              ? `${subject} · ${sessionsCount} ${t('sessionBadge')} · ${t('channels')} ${hostObj.activeChannels || 0}\n${t('disconnectHostConfirm')}`
              : `${subject}\n${t('disconnectHostConfirm')}`;
            if (await askConfirm({ title: t('disconnectHost'), description: desc, confirmLabel: t('disconnect') })) {
              connection('disconnectHost', hostObj.alias);
            }
          }

          async function confirmDisconnectSession(sessObj) {
            const desc = `${[sessObj.alias, endpointText(sessObj)].filter(Boolean).join(' · ')}${sessObj.activeChannels ? ' · ' + t('channels') + ' ' + sessObj.activeChannels : ''}\n${t('disconnectSessionConfirm')}`;
            if (await askConfirm({ title: t('disconnect'), description: desc, confirmLabel: t('disconnect') })) {
              run('disconnectSession', async () => {
                const ov = await manage('disconnectSession', { agentId: sessObj.agentId, alias: sessObj.alias });
                return () => {
                  setOverview(ov);
                  publish(sessObj.agentId, { host: '', hosts: [], vault: ov.vault });
                };
              });
            }
          }

          async function advance(active, action, payload) {
            try {
              const result = await manage(action, payload);
              if (active !== attempt.current) return;
              if (result.challenge) {
                const c = result.challenge;
                if (!c.id || !['password', 'passphrase', 'keyboard-interactive', 'host-key'].includes(c.kind)) throw Error(t('authError'));
                active.challenge = c;
                setChallenge(c);
                return;
              }
              const ov = await manage('overview', {}).catch(() => null);
              if (ov) setOverview(ov);
              setChanged(v => v + 1);
              setNotice(result.warning || t(active.store ? 'savedLogin' : 'verified'));
            } catch (error) {
              if (active !== attempt.current) return;
              const ov = await manage('overview', {}).catch(() => null);
              if (active !== attempt.current) return;
              if (ov) setOverview(ov);
              setFailure(action === 'answer' ? t('authError') : error.message || t('error'));
            }
            attempt.current = null; setChallenge(null); setBusy('');
          }

          function answer(challengeId, value, remember, save) {
            const active = attempt.current, c = active?.challenge;
            if (!c || c.id !== challengeId || (c.kind !== 'host-key' && value !== null && !secureOrigin())) return;
            active.challenge = null;
            active.store ||= save; active.saving = active.store;
            setChallenge(null);
            void advance(active, 'answer', { id: c.id, value, remember, save });
          }

          useEffect(() => {
            if (!challenge) return;
            const timer = setTimeout(() => {
              if (attempt.current?.challenge === challenge) cancelConnection(true);
            }, 120000);
            return () => clearTimeout(timer);
          }, [challenge]);

          function cancelConnection(expired = false) {
            if (!attempt.current || (!expired && !attempt.current.challenge && attempt.current.saving)) return;
            attempt.current = null; setChallenge(null);
            run('cancel', async () => {
              try { await manage('cancel', { alias }); }
              finally { await refreshOverview().catch(() => {}); }
              return () => setNotice(t(expired === true ? 'expired' : 'cancelled'));
            });
          }

          function value(key) { return draft[key] ?? (key === 'Host' ? alias : entry?.fields?.[key] ?? ''); }
          function review(e) {
            e.preventDefault();
            if (busy || !editable || !dirty) return;
            const payload = Object.fromEntries(fields.map(k => [k, String(value(k)).trim()]));
            run('preview', async () => {
              const result = await manage('preview', { alias, revision: config.revision, fields: payload });
              return () => result.text === config.text ? setNotice(t('unchanged')) : setPreview(result.text);
            });
          }
          function save() {
            if (typeof preview !== 'string' || !editable || busy) return;
            run('save', async () => {
              const cfg = await manage('save', { revision: config.revision, text: preview });
              const ov = await manage('overview', {});
              return () => { setConfig(cfg); setOverview(ov); choose(value('Host').trim()); setFilter(''); setNotice(t('saved')); };
            });
          }
          function toggleAutoConnect(next) {
            if (!alias || busy) return;
            run('policy', async () => {
              const ov = await manage('policy', { alias, autoConnect: next });
              return () => setOverview(ov);
            });
          }
          function saveHostMetaPolicy() {
            if (!alias || busy) return;
            run('policy', async () => {
              const ov = await manage('policy', {
                alias,
                connectionMode: policyDraft.connectionMode,
                note: policyDraft.note.trim(),
                defaultCwd: policyDraft.defaultCwd.trim(),
              });
              return () => { setOverview(ov); setNotice(t('policySaved')); };
            });
          }
          function changeGlobalPolicy(patch) {
            if (busy) return;
            run('globalPolicy', async () => {
              const ov = await manage('globalPolicy', patch);
              return () => setOverview(ov);
            });
          }
          function openSession(sessObj) {
            const ws = getUiWorkspace();
            if (!sessObj?.sessionId || typeof ws?.openSession !== 'function') return;
            void guardDiscard(() => ws.openSession(sessObj.sessionId));
          }
          function copySshCommand() {
            if (!alias || !navigator.clipboard?.writeText) return;
            void navigator.clipboard.writeText(sshCommand(alias, overview?.isCustomConfig && overview.configPath)).then(() => {
              setCopiedCmd(true);
              setTimeout(() => setCopiedCmd(false), 1800);
            }).catch(() => {});
          }
          async function saveCustomMetrics(inherit = false) {
            if (inherit && !await askConfirm({ title: t('metricInherit'), description: alias + ' · ' + t('metricInheritHint') })) return;
            let parsed;
            try { parsed = inherit ? [] : JSON.parse(jsonDraft ?? jsonSaved); }
            catch { setFailure(t('invalidJson')); return; }
            if (!Array.isArray(parsed)) { setFailure(t('invalidJson')); return; }
            run('metricsConfig', async () => {
              const ov = await manage('metricsConfig', { custom: parsed, inherit, ...(globalMetrics ? {} : { alias }) });
              return () => {
                setOverview(ov);
                setJsonDraft(null);
                setNotice(t('jsonSaved'));
                autoSampleKey.current = '';
                railSampleKey.current = '';
                sessionMetrics.set(new Map());
                metricCache.clear(); setSample(null);
              };
            });
          }
          async function stats() {
            const target = alias;
            if (!target || entry?.configChanged) return;
            const req = ++metricsReqRef.current;
            setMetricsBusy(true); setMetricsError('');
            try {
              const data = await manage('metrics', { alias: target, refresh: true, connectionId: entry?.connectionId, ...(sourceAgentId ? { agentId: sourceAgentId } : {}) });
              if (metricsReqRef.current === req && aliasRef.current === target) {
                setSample({ data, time: new Date().toLocaleTimeString() });
              }
            } catch (err) {
              if (metricsReqRef.current === req && aliasRef.current === target) setMetricsError(err?.message || String(err));
            } finally {
              if (metricsReqRef.current === req) setMetricsBusy(false);
              const ov = await manage('overview', {}).catch(() => undefined);
              if (metricsReqRef.current === req && ov) setOverview(ov);
            }
          }

          useEffect(() => {
            if (view !== 'source' || !sourceTarget?.line) return;
            sourceLineRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
          }, [view, sourceTarget]);

          useEffect(() => {
            if (overview?.configPath) setConfigPathDraft(overview.configPath);
          }, [overview?.configPath]);

          useEffect(() => {
            let live = true;
            fetch('open-in-app/apps', { credentials: 'same-origin' })
              .then(r => (r.ok ? r.json() : null))
              .then(d => { if (live && Array.isArray(d?.apps)) setOpenApps(d.apps); })
              .catch(() => {});
            return () => { live = false; };
          }, []);

          function openAppLabel(appId) {
            try {
              const bound = ctx.locale?.bind?.('open-in-app');
              const label = bound?.(`app.${appId}`);
              if (label && label !== `app.${appId}`) return label;
            } catch {}
            return APP_FALLBACK_NAMES[appId] || appId;
          }

          async function launchOpenInApp(appId, dirPath) {
            const res = await fetch('open-in-app/open', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ app: appId, path: dirPath }),
            });
            if (!res.ok) throw new Error(t('openFailed'));
          }

          async function openConfigFolder() {
            const cfgFile = overview?.configPath || config?.configPath;
            const cfgDir = overview?.configDir || config?.configDir;
            if (!cfgFile && !cfgDir) return;
            setFailure('');
            try {
              if (cfgFile && hasNativeOpenFile()) {
                const res = await openNativeFile({ path: cfgFile, action: 'reveal' });
                if (res?.ok) return;
              }
              const fm = openApps.find(a => FILE_MANAGER_APPS.has(a));
              if (fm && cfgDir) {
                await launchOpenInApp(fm, cfgDir);
                return;
              }
              setFailure(t('openFailed'));
            } catch (err) {
              setFailure(err?.message || t('openFailed'));
            }
          }

          async function openConfigInEditor(appId) {
            const cfgFile = overview?.configPath || config?.configPath;
            const cfgDir = overview?.configDir || config?.configDir;
            setEditorMenuOpen(false);
            setFailure('');
            try {
              if (appId === '__default__') {
                if (cfgFile && hasNativeOpenFile()) {
                  const res = await openNativeFile({ path: cfgFile, action: 'open' });
                  if (res?.ok) return;
                }
                setFailure(t('openFailed'));
                return;
              }
              if (cfgDir) {
                await launchOpenInApp(appId, cfgDir);
                return;
              }
              setFailure(t('openFailed'));
            } catch (err) {
              setFailure(err?.message || t('openFailed'));
            }
          }

          function applyConfigPath(nextPath) {
            run('configPath', async () => {
              const res = await manage('setConfigPath', { path: nextPath });
              return () => {
                if (res.overview) {
                  setOverview(res.overview);
                  choose(res.overview.hosts.find(host => host.alias === alias)?.alias || res.overview.hosts[0]?.alias || '');
                }
                if (res.config) setConfig(res.config);
                else setConfig({ unavailable: true, hosts: [], text: '' });
                setConfigPathDraft(res.overview?.configPath || '');
                setNotice(t('configPathSaved'));
              };
            });
          }

          async function pickConfigFolder() {
            if (busy) return;
            setFailure('');
            try {
              const res = await manage('pickConfigDir', {});
              if (res?.path) applyConfigPath(res.path);
            } catch (err) {
              setFailure(err?.message || String(err));
            }
          }

          function openSourceAt(line, hostAlias) {
            setSourceTarget(line ? { line, alias: hostAlias } : null);
            setView('source');
          }

          function copySource() {
            if (!config?.text || !navigator.clipboard?.writeText) return;
            void navigator.clipboard.writeText(config.text).then(() => {
              setCopiedSource(true);
              setTimeout(() => setCopiedSource(false), 1800);
            }).catch(() => {});
          }

          const note = text => h('small', null, text);
          const viewTabs = [
            { value: 'overview', label: t('viewOverview'), id: 'sshView-overview', panelId: 'sshViewPanel-overview' },
            { value: 'list', label: t('viewList'), id: 'sshView-list', panelId: 'sshViewPanel-list' },
          ];
          const tabKeys = alias ? ['config', 'agent', 'metrics', 'files'] : [];
          const activePage = tabKeys.includes(page) ? page : 'config';
          const tabItems = tabKeys.map(k => ({
            value: k,
            label: t(k === 'config' ? 'tabGeneral' : k === 'agent' ? 'tabAgent' : k === 'files' ? 'filesTab' : k),
            id: 'sshDeskTab-' + k,
            panelId: 'sshDeskPanel-' + k,
          }));

          function fieldInput(key, idx) {
            const readOnly = !editable;
            return h('label', { key, className: 'field' },
              h('span', { className: 'field-head' }, h('span', null, t(key)), h('span', { className: 'field-code' }, key)),
              h(Input, {
                className: 'full-input', readOnly, disabled: !!busy, required: idx === 0,
                type: key === 'Port' ? 'number' : 'text', min: key === 'Port' ? 1 : undefined, max: key === 'Port' ? 65535 : undefined,
                placeholder: readOnly ? '' : hints[idx], autoComplete: 'off', spellCheck: false, value: value(key),
                onChange: e => { const v = e.target.value; setDraft(old => ({ ...old, [key]: v })); setNotice(''); setFailure(''); },
              }));
          }

          function parsePct(raw) {
            const m = String(raw || '').match(/([0-9.]+)%/);
            return m ? Math.min(100, Math.max(0, Number(m[1]))) : null;
          }

          function parseCapacity(raw, freeWord) {
            const m = String(raw || '').match(/([0-9.]+)\s*\/\s*([0-9.]+)\s*(MiB|GiB)/i);
            if (!m) return String(raw || '—').replace(/\s*\([0-9.]+%\)\s*$/, '');
            const used = Number(m[1]), total = Number(m[2]), unit = m[3];
            const free = Math.max(0, total - used).toFixed(1);
            return `${t('usedLabel')} ${m[1]} / ${m[2]} ${unit} · ${freeWord} ${free} ${unit}`;
          }

          function renderGauge(key, titleText, raw, subText) {
            const pct = parsePct(raw);
            const level = pct == null ? '' : pct >= 85 ? 'high' : pct >= 65 ? 'mid' : '';
            const lvlText = pct == null ? '' : pct >= 85 ? t('lvlFull') : pct >= 65 ? t('lvlBusy') : pct < 20 ? t('lvlIdle') : t('lvlNormal');
            return h('div', { key, className: 'gauge-card' },
              h('div', { className: 'gauge-top' },
                h('span', { className: 'gauge-title' }, titleText, lvlText && h('span', { className: 'gauge-lvl ' + level }, lvlText)),
                h('span', { className: 'gauge-pct' }, pct != null ? `${Math.round(pct)}%` : '—')),
              h('div', { className: 'gauge-bar' }, h('i', { className: level, style: { width: (pct || 0) + '%' } })),
              h('div', { className: 'gauge-sub cut', title: subText || '' }, subText || '—'));
          }

          function renderGeneral() {
            const hostSessions = entry?.sessions || [];
            const jumpOpen = connModeType === 'jump' || !!String(value('ProxyJump')).trim();
            return h(Fragment, null,
              h('div', { className: 'desk-card' },
                h('div', { className: 'card-head' },
                  h(IconEditOutlineRegular, { size: 15 }),
                  h('span', { className: 'card-title' }, preview !== null ? t('review') : t('connConfig')),
                  entry && !editable && h(Tag, { tone: 'neutral' }, t('readonlyTag')),
                  dirty && preview === null && h(Tag, { tone: 'warning' }, t('unsaved')),
                  space,
                  entry && (entry.editable && entry.line
                    ? h('button', {
                      type: 'button', className: 'source-link cut', title: t('locateSource'),
                      onClick: () => void guardDiscard(() => openSourceAt(entry.line, entry.alias)),
                    }, [entry.source || '~/.ssh/config', entry.line].filter(Boolean).join(':'), h(IconRightUpOutlineRegular, { size: 12 }))
                    : h('small', { className: 'cut' }, [entry.source || '~/.ssh/config', entry.line].filter(Boolean).join(':')))),
                h('div', { className: 'card-body' },
                  preview !== null
                    ? h('pre', { tabIndex: 0, className: 'diff-box' },
                      difference(config.text, preview).map((l, i) => h('div', { key: i, className: l[0] === '+' ? 'plus' : l[0] === '-' ? 'minus' : '' }, l)))
                    : h(Fragment, null,
                      h('form', { id: 'sshDeskForm', onSubmit: review, style: { display: 'flex', flexDirection: 'column', gap: 14 } },
                        h('div', { className: 'tabby-row1' },
                          h('div', { className: 'field' },
                            h('span', { className: 'field-head' }, h('span', null, t('connType'))),
                            h(SelectMenu, {
                              fullWidth: true,
                              disabled: !editable || !!busy,
                              value: jumpOpen ? 'jump' : 'direct',
                              ariaLabel: t('connType'),
                              options: [
                                { id: 'direct', label: t('connDirect') },
                                { id: 'jump', label: t('connJump') },
                              ],
                              onChange: next => {
                                setConnModeType(next);
                                if (next === 'direct') setDraft(old => ({ ...old, ProxyJump: '' }));
                              },
                            })),
                          fieldInput('HostName', 1),
                          fieldInput('Port', 2)),
                        h('div', { className: 'grid-secondary' }, fieldInput('Host', 0), fieldInput('User', 3)),
                        jumpOpen && fieldInput('ProxyJump', 5),
                        !alias && fieldInput('IdentityFile', 4)),
                      alias && !entry?.missing && h(Fragment, null,
                        h('div', { className: 'policy-divider' }),
                        h('div', { className: 'field', ref: credCardRef },
                          h('span', { className: 'field-head' },
                            h('span', null, t('authMethod')),
                            credSaved === true && h(Tag, { tone: 'success' }, t('swSaved'))),
                          h('div', { className: 'auth-seg', role: 'group', 'aria-label': t('authMethod') },
                            h('button', {
                              type: 'button', className: 'auth-seg-btn', 'aria-pressed': authMethod === 'auto',
                              onClick: () => setAuthMethod('auto'),
                            }, h(IconShieldOutlineRegular, { size: 16 }), t('authAuto')),
                            h('button', {
                              type: 'button', className: 'auth-seg-btn', 'aria-pressed': authMethod === 'password',
                              onClick: () => setAuthMethod('password'),
                            }, h(IconCodeOutlineRegular, { size: 16 }), t('authPassword')),
                            h('button', {
                              type: 'button', className: 'auth-seg-btn', 'aria-pressed': authMethod === 'key',
                              onClick: () => setAuthMethod('key'),
                            }, h(IconLinkOutlineRegular, { size: 16 }), t('authKey')))),
                        authMethod === 'auto' && h('small', null, t('authAutoHint')),
                        authMethod === 'key' && fieldInput('IdentityFile', 4),
                        authMethod === 'password' && h(PasswordPanel, {
                          key: alias + changed, alias, t, changed, vault: overview?.vault, busy: !!busy, dirty, askConfirm, savedState: credSaved,
                          start: (p, s) => connection('connect', alias, p, s), forget: () => connection('forget', alias),
                        })))),
                (preview !== null || dirty || !alias || (entry && !editable)) && h('div', { className: 'card-foot' },
                  h('small', null, entry && !editable ? t('readonly') : alias ? t('isolated') : t('saved')),
                  editable && h('div', { className: 'row' },
                    preview !== null
                      ? h(Button, { variant: 'outline', size: 'sm', disabled: !!busy, onClick: () => setPreview(null) }, t('back'))
                      : dirty && h(Button, { variant: 'outline', size: 'sm', disabled: !!busy, onClick: () => { setDraft({}); setPreview(null); } }, t('undo')),
                    preview !== null
                      ? h(Button, { variant: 'primary', size: 'sm', disabled: !!busy, onClick: () => void guardDiscard(save, true) }, t('save'))
                      : h(Button, { type: 'submit', form: 'sshDeskForm', variant: 'primary', size: 'sm', disabled: !!busy || !dirty }, t('preview'))))));
          }

          function renderAgentTab() {
            const hostSessions = entry?.sessions || [];
            return h(Fragment, null,
              alias && !entry?.missing && h('div', { className: 'desk-card' },
                h('div', { className: 'card-head' },
                  h(IconSettingsOutlineRegular, { size: 15 }),
                  h('span', { className: 'card-title' }, t('hostMetaTitle')),
                  entry?.autoConnect && h(Tag, { tone: 'success' }, t('autoTag')),
                  h(Tag, { tone: entry?.effectiveConnectionMode === 'isolated' ? 'info' : 'neutral' },
                    t(entry?.effectiveConnectionMode === 'isolated' ? 'modeIsolatedLong' : 'modeSharedLong'))),
                h('div', { className: 'card-body' },
                  h('div', { className: 'policy-row' },
                    h('div', { className: 'grow' },
                      h('div', { className: 'card-title', style: { fontSize: 13 } }, t('autoConnectTitle')),
                      h('small', { style: { marginTop: 3 } }, t('autoConnectDesc'))),
                    h(Switch, {
                      checked: !!entry?.autoConnect,
                      disabled: !!busy,
                      label: t('autoConnectTitle'),
                      onChange: toggleAutoConnect,
                    })),
                  h('div', { className: 'policy-divider' }),
                  h('div', { className: 'policy-row' },
                    h('div', { className: 'grow' },
                      h('div', { className: 'card-title', style: { fontSize: 13 } }, t('connModeLabel')),
                      h('small', { style: { marginTop: 3 } }, t('modeDesc'))),
                    h('div', { className: 'mode-pill-group', role: 'group', 'aria-label': t('connModeLabel') },
                      ['inherit', 'shared', 'isolated'].map(modeVal => h('button', {
                        key: modeVal, type: 'button', disabled: !!busy,
                        className: 'mode-pill' + (policyDraft.connectionMode === modeVal ? ' on' : ''),
                        onClick: () => setPolicyDraft(d => ({ ...d, connectionMode: modeVal })),
                      }, modeVal === 'inherit'
                        ? `${t('modeInherit')} (${t(overview?.connectionMode === 'isolated' ? 'modeIsolated' : 'modeShared')})`
                        : t(modeVal === 'isolated' ? 'modeIsolated' : 'modeShared'))))),
                  h('div', { className: 'grid-secondary' },
                    h('label', { className: 'field' },
                      h('span', { className: 'field-head' }, h('span', null, t('hostNoteLabel'))),
                      h(Input, {
                        className: 'full-input', disabled: !!busy, value: policyDraft.note,
                        placeholder: t('hostNotePlaceholder'), maxLength: 160,
                        onChange: e => setPolicyDraft(d => ({ ...d, note: e.target.value })),
                      })),
                    h('label', { className: 'field' },
                      h('span', { className: 'field-head' }, h('span', null, t('defaultCwdLabel'))),
                      h(Input, {
                        className: 'full-input', disabled: !!busy, value: policyDraft.defaultCwd,
                        placeholder: t('defaultCwdPlaceholder'), maxLength: 512, spellCheck: false,
                        onChange: e => setPolicyDraft(d => ({ ...d, defaultCwd: e.target.value })),
                      })))),
                policyDirty && h('div', { className: 'card-foot' },
                  h('small', null, t('unsaved')),
                  h('div', { className: 'row' },
                    h(Button, {
                      variant: 'outline', size: 'sm', disabled: !!busy,
                      onClick: () => setPolicyDraft({
                        connectionMode: entry?.connectionMode || 'inherit',
                        note: entry?.note || '',
                        defaultCwd: entry?.defaultCwd || '',
                      }),
                    }, t('undo')),
                    h(Button, { variant: 'primary', size: 'sm', disabled: !!busy, onClick: saveHostMetaPolicy }, t('savePolicy'))))),
              alias && h('div', { className: 'desk-card' },
                h('div', { className: 'card-head' },
                  h(IconLinkOutlineRegular, { size: 15 }),
                  h('span', { className: 'card-title' }, t('activeSessionsTitle')),
                  h(Tag, { tone: hostSessions.length ? 'success' : entry?.poolState === 'standby' ? 'info' : 'neutral' },
                    hostSessions.length ? `${hostSessions.length} ${t('sessionBadge')}` : entry?.poolState === 'standby' ? t('stateStandby') : t('stateOffline')),
                  space,
                  connected && h(Button, {
                    variant: 'outline', size: 'sm', disabled: !!busy,
                    icon: h(IconWifiOffOutlineRegular, { size: 13 }),
                    onClick: () => void confirmDisconnectHost(entry),
                  }, t('disconnectHost'))),
                h('div', { className: 'card-body' },
                  !hostSessions.length
                    ? h('small', null, entry?.poolState === 'standby' ? t('standbyHint') : t('thisDevice'))
                    : hostSessions.map(s => {
                      const label = sessionDisplayName(s, sourceAgentId, t);
                      const canJump = !!s.sessionId && typeof getUiWorkspace()?.openSession === 'function';
                      return h('div', { key: s.agentId, className: 'sess-item' },
                        h(StateDot, { state: dotState(s.status, null, ''), size: 8 }),
                        canJump
                          ? h('button', { type: 'button', className: 'sess-link sess-id grow cut', title: `${label} · ${t('jumpSession')}`, onClick: () => openSession(s) }, label)
                          : h('span', { className: 'sess-id grow cut', title: label }, label),
                        h(Tag, { tone: s.isolated ? 'info' : 'neutral' }, t(s.isolated ? 'isolatedTag' : 'sharedTag')),
                        h(Tag, { tone: 'neutral' }, `${t('channels')} ${s.activeChannels || 0}`),
                        h(Button, {
                          variant: 'outline', size: 'sm', disabled: !!busy,
                          onClick: () => void confirmDisconnectSession(s),
                        }, t('disconnect')));
                    }))));
          }

          function renderRail() {
            const hostSessions = entry?.sessions || [];
            const d = sample?.data;
            const ps = entry?.poolState || 'offline';
            const bar = (key, raw) => {
              const pct = parsePct(raw);
              return h('div', { key, className: 'rail-g', title: raw || '' },
                h('div', { className: 'rail-g-top' }, h('span', null, t(key)), h('b', null, pct == null ? '—' : Math.round(pct) + '%')),
                h('div', { className: 'rail-bar' }, h('i', { className: pct >= 85 ? 'high' : pct >= 65 ? 'mid' : '', style: { width: (pct || 0) + '%' } })));
            };
            const kv = (k, v, cls = '') => h('div', { className: 'rail-kv-row' },
              h('dt', null, k), h('dd', { className: cls + ' cut', title: typeof v === 'string' ? v : undefined }, v));
            const inherit = !entry?.connectionMode || entry.connectionMode === 'inherit';
            const railSkeleton = () => h(Fragment, null,
              h('div', { className: 'rail-gauges', style: { cursor: 'default' }, 'aria-busy': true },
                [0, 1, 2].map(i => h('div', { key: i, className: 'rail-g' },
                  h('div', { className: 'rail-g-top' },
                    h('div', { className: 'sk sk-line', style: { width: 42 } }),
                    h('div', { className: 'sk sk-line', style: { width: 28 } })),
                  h('div', { className: 'sk sk-bar' })))),
              h('div', { className: 'rail-meta' },
                h('div', { className: 'sk sk-line', style: { width: 88 } }),
                h('div', { className: 'sk sk-line', style: { width: 64 } })),
              h('div', { className: 'rail-extras' },
                [0, 1, 2].map(i => h('div', { key: i, className: 'rail-extra-row' },
                  h('div', { className: 'sk sk-line', style: { width: '54%' } }),
                  h('div', { className: 'sk sk-line', style: { width: '26%' } })))));
            return h('aside', { className: 'desk-rail', 'aria-label': t('railStatus') },
              h('div', { className: 'desk-card rail-card' },
                h('div', { className: 'card-head' },
                  h(IconGaugeOutlineRegular, { size: 14 }),
                  h('span', { className: 'card-title' }, t('railStatus')),
                  busy === 'connect' && !challenge && h(Tag, { tone: 'warning' }, t('connecting')),
                  space,
                  connected && busy !== 'connect' && activePage !== 'metrics' && h(Button, {
                    variant: 'ghost', size: 'sm', className: 'icon-only', disabled: !!busy || metricsBusy,
                    title: t('swRefresh'), 'aria-label': t('swRefresh'),
                    icon: metricsBusy ? h(StateDot, { state: 'ongoing', size: 11 }) : h(IconRefreshOutlineRegular, { size: 13 }),
                    onClick: quietSample,
                  })),
                h('div', { className: 'rail-body' },
                  busy === 'connect' && !challenge
                    ? railSkeleton()
                    : !connected
                    ? h('div', { className: 'rail-empty' },
                      h('small', null, t('railOffline')),
                      h(Button, {
                        variant: 'outline', size: 'sm', disabled: !!busy || dirty || preview !== null,
                        icon: h(IconWifiOutlineRegular, { size: 13 }),
                        onClick: () => connection('connect', alias),
                      }, t('connectNow')))
                    : activePage !== 'metrics' && (d
                      ? h(Fragment, null,
                        h('button', { type: 'button', className: 'rail-gauges', title: `${t('metrics')} ↗`, onClick: () => setPage('metrics') },
                          bar('cpu', d.cpu), bar('memory', d.memory), bar('disk', d.disk)),
                        h('div', { className: 'rail-meta' },
                          h('span', null, t('uptime'), h('b', null, d.uptime || '—')),
                          h('span', null, t('latency'), h('b', null, d.latency || '—'))),
                        Array.isArray(d.extras) && d.extras.length > 0 && h('div', { className: 'rail-extras' },
                          d.extras.map(ex => h('div', { key: ex.key, className: 'rail-extra-row', title: `${ex.label}: ${ex.value}` },
                            h('span', null, ex.label),
                            h('b', null, ex.value)))))
                      : metricsBusy ? railSkeleton() : h('small', { className: 'rail-muted' }, t('help'))),
                  h('div', { className: 'rail-label' },
                    h('span', null, t('railSessions')),
                    h('span', { className: 'rail-count' }, String(hostSessions.length))),
                  !hostSessions.length
                    ? h('small', { className: 'rail-muted' }, ps === 'standby' ? t('standbyHint') : t('railNoSession'))
                    : h('div', { className: 'rail-sessions' },
                      hostSessions.map(s => {
                        const label = sessionDisplayName(s, sourceAgentId, t);
                        const canJump = !!s.sessionId && typeof getUiWorkspace()?.openSession === 'function';
                        return h('button', {
                          key: s.agentId, type: 'button', className: 'rail-sess', disabled: !canJump,
                          title: canJump ? `${label} · ${t('jumpSession')}` : label,
                          onClick: () => openSession(s),
                        },
                        h(StateDot, { state: dotState(s.status, null, ''), size: 7 }),
                        h('span', { className: 'grow cut' }, label),
                        s.isolated && h(Tag, { tone: 'info' }, t('isolatedTag')),
                        canJump && h('span', { className: 'rail-ext' }, h(IconRightUpOutlineRegular, { size: 12 })));
                      })))),
              activePage !== 'agent' && h('div', { className: 'desk-card rail-card' },
                h('div', { className: 'card-head' },
                  h(IconSettingsOutlineRegular, { size: 14 }),
                  h('span', { className: 'card-title' }, t('railPolicy')),
                  space,
                  h(Button, { variant: 'ghost', size: 'sm', disabled: !!busy, onClick: () => setPage('agent') }, t('railEdit'))),
                h('dl', { className: 'rail-kv' },
                  kv(t('railAuto'), entry?.autoConnect ? t('railOn') : t('railOff'), entry?.autoConnect ? 'is-ok' : 'is-muted'),
                  kv(t('connModeLabel'), t(entry?.effectiveConnectionMode === 'isolated' ? 'modeIsolated' : 'modeShared') + (inherit ? ` · ${t('modeInherit')}` : '')),
                  kv(t('hostNoteLabel'), entry?.note || t('railNone'), entry?.note ? '' : 'is-muted'),
                  kv(t('defaultCwdLabel'), entry?.defaultCwd || t('railNone'), entry?.defaultCwd ? 'is-mono' : 'is-muted'))));
          }

          function renderMetricsSkeleton() {
            const extraCount = Math.min(6, Math.max(3, metricsList.length || 3));
            return h(Fragment, null,
              h('div', { className: 'metrics-meta', 'aria-busy': true },
                h('div', { className: 'sk sk-line', style: { width: 175 } }),
                h('div', { className: 'sk sk-line', style: { width: 52 } }),
                h('div', { className: 'sk sk-line', style: { width: 108 } }),
                h('div', { className: 'sk sk-line', style: { width: 92 } })),
              h('div', { className: 'gauge-grid' },
                [0, 1, 2].map(i => h('div', { key: i, className: 'gauge-card' },
                  h('div', { className: 'gauge-top' },
                    h('div', { className: 'sk sk-line', style: { width: 72 } }),
                    h('div', { className: 'sk sk-big' })),
                  h('div', { className: 'sk sk-bar' }),
                  h('div', { className: 'sk sk-line', style: { width: '74%' } })))),
              h('div', { className: 'extra-grid' },
                Array.from({ length: extraCount }, (_, i) => h('div', { key: i, className: 'stat-tile' },
                  h('div', { className: 'sk sk-line', style: { width: '58%' } }),
                  h('div', { className: 'sk sk-line', style: { width: '42%', height: 15, marginTop: 4 } })))));
          }

          function renderMetrics() {
            const d = sample?.data;
            const cpuPct = parsePct(d?.cpu), memPct = parsePct(d?.memory), diskPct = parsePct(d?.disk);
            const maxPct = Math.max(cpuPct || 0, memPct || 0, diskPct || 0);
            const healthTone = !d ? null : maxPct >= 85 ? 'danger' : maxPct >= 65 ? 'warning' : 'success';
            const healthKey = !d ? null : maxPct >= 85 ? 'healthHigh' : maxPct >= 65 ? 'healthWarn' : 'healthOk';
            const latMs = Number(String(d?.latency || '').match(/(\d+)/)?.[1]);
            const latCls = Number.isFinite(latMs) ? (latMs >= 350 ? 'lat-slow' : latMs >= 150 ? 'lat-fair' : 'lat-good') : '';
            const latWord = Number.isFinite(latMs) ? t(latMs < 50 ? 'latFast' : latMs < 150 ? 'latGood' : latMs < 350 ? 'latFair' : 'latSlow') : '';
            const osParts = String(d?.os || '').trim().split(/\s+/);
            const kernelLabel = osParts.length >= 2 ? `${osParts[0]} ${osParts[1]}` : (d?.os || '');
            const archLabel = osParts.length >= 3 ? osParts[2] : '';
            const loadLine = d?.load ? `${t('loadShort')}: ${d.load.split(/\s+/).join(' · ')}` : '—';
            return h(Fragment, null,
              h('div', { className: 'desk-card' },
                h('div', { className: 'card-head' },
                  h(IconGaugeOutlineRegular, { size: 15 }),
                  h('span', { className: 'card-title' }, t('metrics')),
                  healthTone && h(Tag, { tone: healthTone }, t(healthKey)),
                  !d && connected && metricsBusy && h(Tag, { tone: 'warning' }, t('samplingMetrics')),
                  sample && h(Tag, { tone: 'neutral' }, t('updated') + ' ' + sample.time),
                  space,
                  connected && !entry?.configChanged && h(Button, {
                    variant: d ? 'outline' : 'primary', size: 'sm', disabled: !!busy || metricsBusy, onClick: stats,
                    icon: metricsBusy ? h(StateDot, { state: 'ongoing', size: 12 }) : h(IconRefreshOutlineRegular, { size: 14 }),
                  }, d ? t('swRefresh') : t('sample'))),
                h('div', { className: 'card-body' },
                  metricsError && h('div', { className: 'banner is-err', role: 'alert' }, metricsError),
                  !connected
                    ? h('div', { className: 'empty-card' },
                      h(IconGaugeOutlineRegular, { size: 22 }),
                      h('div', null, t('offline')),
                      h(Button, { variant: 'primary', size: 'sm', disabled: !!busy || dirty, onClick: () => connection('connect', alias) }, t('connectNow')))
                    : entry?.configChanged ? h('small', null, t('staleConfig'))
                    : !d
                      ? (metricsError && !metricsBusy
                        ? h('div', { className: 'empty-card' },
                          h('div', null, t('help')),
                          h(Button, { variant: 'primary', size: 'sm', disabled: !!busy, onClick: stats, icon: h(IconRefreshOutlineRegular, { size: 14 }) }, t('sample')))
                        : renderMetricsSkeleton())
                      : h('div', { className: 'metrics-fade', style: { display: 'flex', flexDirection: 'column', gap: 12 } },
                        h('div', { className: 'metrics-meta' },
                          h('span', { className: 'metrics-meta-item', title: d.os },
                            h('span', { className: 'metrics-kernel' }, kernelLabel),
                            archLabel && h(Tag, { tone: 'neutral' }, archLabel)),
                          h('span', { className: 'metrics-meta-sep', 'aria-hidden': true }),
                          h('span', { className: 'metrics-meta-item' }, t('uptime'), h('b', null, d.uptime || '—')),
                          h('span', { className: 'metrics-meta-sep', 'aria-hidden': true }),
                          h('span', { className: 'metrics-meta-item' },
                            t('latency'),
                            h('b', null, d.latency || '—'),
                            latWord && h('span', { className: latCls }, `· ${latWord}`))),
                        h('div', { className: 'gauge-grid' },
                          renderGauge('cpu', t('cpu'), d.cpu, loadLine),
                          renderGauge('memory', t('memory'), d.memory, parseCapacity(d.memory, t('availLabel'))),
                          renderGauge('disk', t('diskRoot'), d.disk, parseCapacity(d.disk, t('leftLabel')))),
                        Array.isArray(d.extras) && d.extras.length > 0 && h('div', { className: 'extra-grid' },
                          d.extras.map(ex => h('div', { key: ex.key, className: 'stat-tile' },
                            h('div', { className: 'stat-label' }, ex.label),
                            h('div', { className: 'stat-val cut', title: ex.value }, ex.value))))))),
              h('div', { className: 'desk-card' },
                h('div', { className: 'card-head' },
                  h(IconSettingsOutlineRegular, { size: 14 }),
                  h('span', { className: 'card-title' }, t('customMetricsTitle')),
                  h(Tag, { tone: 'neutral' }, String(metricsList.length || 0)),
                  space,
                  h(Button, { variant: 'ghost', size: 'sm', onClick: () => setShowCustomJson(v => !v) }, showCustomJson ? t('hide') : t('show'))),
                showCustomJson && h('div', { className: 'card-body' },
                  h(SegmentedTabs, { size: 'sm', label: t('customMetricsTitle'), value: globalMetrics ? 'global' : 'host',
                    items: tabIds('sshMetrics', [{ value: 'host', label: t('metricScope') }, { value: 'global', label: t('metricGlobal') }]),
                    onChange: async v => {
                      if (busy || (jsonDirty && !await askConfirm({ title: t('discardTitle'), description: t('discard') }))) return;
                      setGlobalMetrics(v === 'global'); setJsonDraft(null);
                    } }),
                  h('strong', null, globalMetrics ? t('metricGlobal') : alias + ' · ' + t(override ? 'metricOverride' : 'metricScope')),
                  h('small', null, t('metricWarning')),
                  h('small', null, t('customMetricsHint')),
                  h('textarea', {
                    className: 'json-area', 'aria-labelledby': 'sshMetrics-tab-' + (globalMetrics ? 'global' : 'host'), id: 'sshMetrics-panel-' + (globalMetrics ? 'global' : 'host'), value: jsonDraft ?? jsonSaved, disabled: !!busy, spellCheck: false,
                    onChange: e => setJsonDraft(e.target.value),
                  }),
                  h('div', { className: 'row' },
                    space,
                    !globalMetrics && override && h(Button, { variant: 'ghost', size: 'sm', disabled: !!busy,
                      onClick: () => saveCustomMetrics(true) }, t('metricInherit')),
                    h(Button, { variant: 'primary', size: 'sm', disabled: !!busy, onClick: () => saveCustomMetrics() }, t('saveJson'))))));
          }

          function renderFiles() {
            if (entry?.configChanged) return null;
            if (!connected) return h('div', { className: 'empty-card' },
              h('div', null, t('filesOffline')),
              h(Button, { variant: 'primary', size: 'sm', disabled: !!busy || dirty,
                onClick: () => connection('connect', alias) }, t('connectNow')));
            return h(FileBrowser, { key: entry.connectionId, entry, t, scope, agentId: sourceAgentId });
          }

          function renderSourceView() {
            const lines = config?.text ? config.text.split(/\r?\n/) : [];
            let hlStart = 0, hlEnd = 0;
            if (sourceTarget?.line && sourceTarget.line <= lines.length) {
              hlStart = sourceTarget.line;
              hlEnd = hlStart;
              for (let idx = hlStart; idx < lines.length; idx++) {
                if (/^\s*(?:Host|Match|Include)[\s=]/i.test(lines[idx])) break;
                hlEnd = idx + 1;
              }
              while (hlEnd > hlStart && !lines[hlEnd - 1].trim()) hlEnd--;
            }
            const activePath = overview?.configPath || config?.configPath || '~/.ssh/config';
            const isCustom = !!(overview?.isCustomConfig ?? config?.isCustomConfig);
            const canPick = !!(overview?.canPickDir ?? config?.canPickDir);
            const pathDirty = configPathDraft.trim() !== activePath;
            const editorApps = openApps.filter(a => !FILE_MANAGER_APPS.has(a) && !TERMINAL_APPS.has(a));
            const hasNativeOpen = hasNativeOpenFile();
            const canReveal = hasNativeOpen || openApps.some(a => FILE_MANAGER_APPS.has(a));
            const canOpenEditor = hasNativeOpen || editorApps.length > 0;
            const isZh = (ctx.locale?.current?.() || navigator.language || '').toLowerCase().startsWith('zh');
            const editableAliases = new Set(hosts.filter(x => x.editable).map(x => x.alias));
            const editorItems = [
              ...editorApps.map(appId => ({
                id: appId,
                label: openAppLabel(appId),
                icon: h('img', { className: 'app-icon-img', src: `open-in-app/icon/${appId}`, alt: '' }),
                onSelect: () => { void openConfigInEditor(appId); },
              })),
              ...(hasNativeOpen ? [{
                id: '__default__',
                label: t('openSystemDefault'),
                icon: h(IconEditOutlineRegular, { size: 13 }),
                onSelect: () => { void openConfigInEditor('__default__'); },
              }] : []),
            ];

            function renderCodeLine(lineText, idx) {
              const ln = idx + 1;
              const hl = hlStart > 0 && ln >= hlStart && ln <= hlEnd;
              const trimmed = lineText.trim();
              let isHost = false, content, trailing = null;
              if (!trimmed) {
                content = ' ';
              } else if (trimmed.startsWith('#')) {
                content = h('span', { className: 'code-comment' }, lineText);
              } else {
                const m = lineText.match(/^(\s*)([A-Za-z][A-Za-z0-9]*)(\s*=?\s*)(.*)$/);
                if (m) {
                  const [, lead, kw, sep, rest] = m;
                  const low = kw.toLowerCase();
                  if (low === 'host') {
                    isHost = true;
                    const firstAlias = rest.trim().split(/\s+/)[0];
                    content = h(Fragment, null, lead, h('span', { className: 'code-kw' }, kw), sep, h('span', { className: 'code-host-alias' }, rest));
                    if (firstAlias && editableAliases.has(firstAlias)) {
                      trailing = h('button', {
                        type: 'button', className: 'code-jump',
                        onClick: () => { choose(firstAlias, 'config'); setView('list'); },
                      }, t('editThisHost'), h(IconRightUpOutlineRegular, { size: 11 }));
                    }
                  } else {
                    const hintPair = SSH_DIRECTIVE_HINTS[low];
                    content = h(Fragment, null, lead, h('span', { className: 'code-kw' }, kw), sep, rest);
                    if (hintPair) {
                      trailing = h('span', { className: 'code-hint' }, isZh ? hintPair[0] : hintPair[1]);
                    }
                  }
                } else {
                  content = lineText;
                }
              }
              return h('div', {
                key: ln,
                ref: ln === hlStart ? sourceLineRef : undefined,
                className: 'code-line' + (isHost ? ' is-host' : '') + (hl ? ' hl' : ''),
              },
              h('span', { className: 'code-ln' }, String(ln)),
              h('span', { className: 'code-txt' }, content),
              trailing);
            }

            return h('div', { className: 'detail-pane' },
              h('div', { className: 'desk-col', style: { maxWidth: 920 } },
                (failure || notice) && h('div', { className: 'banner ' + (failure ? 'is-err' : 'is-ok'), role: failure ? 'alert' : 'status' }, failure || notice),
                h('div', { className: 'desk-card' },
                  h('div', { className: 'card-head' },
                    h(IconTerminalOutlineRegular, { size: 15 }),
                    h('span', { className: 'card-title' }, isCustom ? activePath.split(/[\\/]/).pop() : '~/.ssh/config'),
                    h(Tag, { tone: 'neutral' }, `${lines.length} ${t('linesCount')}`),
                    h(Tag, { tone: 'outline' }, t('readonlyTag')),
                    isCustom && h(Tag, { tone: 'info' }, t('customTag')),
                    sourceTarget?.alias && h(Tag, { tone: 'info' }, `${t('locatedAt')}: ${sourceTarget.alias} (L${hlStart}${hlEnd > hlStart ? '-' + hlEnd : ''})`),
                    space,
                    sourceTarget?.alias && h(Button, {
                      variant: 'outline', size: 'sm',
                      icon: h(IconChevronLeftOutlineRegular, { size: 13 }),
                      onClick: () => setView('list'),
                    }, t('backList')),
                    canReveal && h(Button, {
                      variant: 'outline', size: 'sm',
                      icon: h(IconFolderFallback, { size: 13 }),
                      onClick: () => void openConfigFolder(),
                    }, t('openFolder')),
                    canOpenEditor && editorItems.length > 0 && h(Menu, {
                      open: editorMenuOpen,
                      onOpenChange: setEditorMenuOpen,
                      items: editorItems,
                      align: 'end',
                      placement: 'bottom',
                      trigger: h(Button, {
                        variant: 'outline', size: 'sm',
                        icon: h(IconEditOutlineRegular, { size: 13 }),
                      }, t('openInEditor')),
                    }),
                    config?.text && h(Button, {
                      variant: 'ghost', size: 'sm',
                      icon: h(copiedSource ? IconCheckOutlineRegular : IconCopyOutlineRegular, { size: 13 }),
                      onClick: copySource,
                    }, t(copiedSource ? 'copied' : 'copyAll'))),
                  h('div', { className: 'cfg-loc' },
                    h('form', {
                      className: 'cfg-loc-row',
                      onSubmit: e => { e.preventDefault(); if (pathDirty && !busy) applyConfigPath(configPathDraft.trim()); },
                    },
                    h('span', { style: { fontSize: 12, color: 'var(--sub)', fontWeight: 500, whiteSpace: 'nowrap' } }, t('configPathLabel')),
                    h(Input, {
                      className: 'cfg-loc-input',
                      value: configPathDraft,
                      disabled: !!busy,
                      spellCheck: false,
                      placeholder: overview?.defaultConfigPath || '~/.ssh/config',
                      onChange: e => setConfigPathDraft(e.target.value),
                    }),
                    canPick && h(Button, {
                      variant: 'outline', size: 'sm', disabled: !!busy,
                      icon: h(IconFolderFallback, { size: 13 }),
                      onClick: () => void pickConfigFolder(),
                    }, t('pickFolder')),
                    pathDirty && h(Button, {
                      type: 'submit', variant: 'primary', size: 'sm', disabled: !!busy,
                    }, t('applyPath')),
                    isCustom && h(Button, {
                      variant: 'ghost', size: 'sm', disabled: !!busy,
                      onClick: () => applyConfigPath(''),
                    }, t('resetDefaultPath'))),
                    h('small', null, t('configPathHint'))),
                  !config?.text
                    ? h('div', { className: 'empty-card' }, t('unavailable'))
                    : h('div', { className: 'code-view', tabIndex: 0 }, lines.map(renderCodeLine)))));
          }

          const hostStatusTag = () => {
            const ps = entry?.poolState || 'offline';
            const ch = entry?.activeChannels || 0;
            const chSuffix = ch > 0 ? ` · ${ch} ${t('channels')}` : '';
            const tone = ps === 'active' ? 'success' : ps === 'standby' ? 'info' : ps === 'connecting' ? 'warning' : ps === 'error' ? 'danger' : 'neutral';
            const label = ps === 'active' ? `${t('stateActive')} · ${entry.sessions.length} ${t('sessionBadge')}${chSuffix}`
              : ps === 'standby' ? `${t('stateStandby')}${chSuffix}`
              : ps === 'connecting' ? t('connecting')
              : ps === 'error' ? t('error')
              : t('stateOffline');
            return h(Tag, { tone }, h('span', {
              title: connected ? `${t('channels')}: ${ch}` : undefined,
              style: { display: 'inline-flex', alignItems: 'center', gap: 5 },
            },
              ps === 'standby' ? h('span', { className: 'dot-standby' }) : h(StateDot, { state: dotState(ps, null, ''), size: ps === 'connecting' ? 11 : 7 }),
              label));
          };

          const endpointLabel = entry
            ? [entry.fields?.User, entry.fields?.HostName || alias].filter(Boolean).join('@') + (entry.fields?.Port ? ':' + entry.fields.Port : '')
            : '';
          const showRail = !!(config && alias && entry && !entry.missing);

          return h('section', { className: 'sshDesk sshPage', 'aria-labelledby': 'sshDeskTitle' },
            h('div', { className: 'bar' },
              h('div', { className: 'bar-left' },
                h(IconTerminalOutlineRegular, { size: 15 }),
                h('strong', { id: 'sshDeskTitle' }, t('title')),
                overview?.version && h('span', { className: 'ver-tag', title: `dsh-ssh v${overview.version.replace(/^v/i, '')}` }, `v${overview.version.replace(/^v/i, '')}`)),
              h('div', { className: 'bar-center' },
                h(SegmentedTabs, {
                  items: viewTabs, value: view === 'source' ? 'list' : view,
                  onChange: v => { if (!busy) void guardDiscard(() => { setSourceTarget(null); setView(v); }); },
                  label: t('title'), size: 'sm', className: 'mode-tabs',
                })),
              h('div', { className: 'bar-right' },
                h(Button, {
                  variant: view === 'source' ? 'outline' : 'ghost', size: 'sm', disabled: !config || !!busy,
                  icon: h(IconCodeOutlineRegular, { size: 14 }),
                  onClick: () => void guardDiscard(() => {
                    if (view === 'source') { setSourceTarget(null); setView('list'); }
                    else openSourceAt(null, null);
                  }),
                }, t('viewSource')),
                h(Button, {
                  variant: 'ghost', size: 'sm', disabled: !config || !!busy,
                  icon: h(IconPlusOutlineRegular, { size: 13 }),
                  onClick: () => void guardDiscard(() => { setView('list'); choose(''); setFilter(''); }),
                }, t('add')),
                h(Button, {
                  variant: 'ghost', size: 'sm', className: 'icon-only', disabled: !!busy,
                  title: t('reload'), 'aria-label': t('reload'),
                  icon: h(IconRefreshOutlineRegular, { size: 14 }),
                  onClick: () => void guardDiscard(load),
                }),
                h(Button, {
                  variant: 'ghost', size: 'sm', className: 'icon-only',
                  title: t('backChat'), 'aria-label': t('backChat'),
                  icon: h(IconCloseOutlineRegular, { size: 14 }),
                  onClick: close,
                }))),
            view === 'overview' && busy !== 'connect'
              ? h(OverviewMap, {
                overview, filter, setFilter, sourceAgentId, busy, t,
                onOpenHost: a => { choose(a, 'config'); setView('list'); },
                onOpenSession: openSession,
                onConnectHost: a => connection('connect', a),
                onDisconnectHost: hostObj => void confirmDisconnectHost(hostObj),
                onDisconnectSession: sessObj => void confirmDisconnectSession(sessObj),
                onChangeGlobalPolicy: changeGlobalPolicy,
              })
              : view === 'source' && busy !== 'connect'
                ? renderSourceView()
                : h('div', { className: 'cols' },
                h('div', { className: 'hosts' },
                  h('div', { className: 'hosts-head' },
                    h('span', { className: 'hosts-title' }, t('hostList')),
                    h(Tag, { tone: 'neutral' }, String(hosts.length)),
                    space),
                  h(Input, {
                    type: 'search', value: filter, placeholder: t('search'), 'aria-label': t('search'),
                    className: 'full-input', icon: h(IconSearchOutlineRegular, { size: 14 }),
                    onChange: e => setFilter(e.target.value),
                    onKeyDown: e => {
                      if (!busy && match.length && !e.nativeEvent.isComposing && e.key === 'Enter') {
                        void guardDiscard(() => choose(match[0].alias));
                      }
                    },
                  }),
                  h('div', { className: 'scroll' },
                    !match.length && !busy && note(t('empty')),
                    match.map((x, i) => {
                      const ps = x.poolState || 'offline';
                      const sub = [x.fields?.User, x.fields?.HostName || x.alias].filter(Boolean).join('@') + (x.fields?.Port && x.fields.Port !== '22' ? ':' + x.fields.Port : '');
                      return h('button', {
                        key: i, type: 'button', className: 'host-btn', disabled: !!busy,
                        'aria-pressed': alias === x.alias,
                        title: x.alias + ' · ' + t(ps === 'active' ? 'stateActive' : ps === 'standby' ? 'stateStandby' : ps === 'error' ? 'error' : 'stateOffline'),
                        onClick: () => { if (x.alias !== alias) void guardDiscard(() => choose(x.alias)); },
                      },
                      h('span', { className: 'lead' }, ps === 'standby' ? h('span', { className: 'dot-standby' }) : h(StateDot, { state: dotState(ps, null, ''), size: ps === 'connecting' ? 12 : 8 })),
                      h('span', { className: 'grow cut' }, (x.pinned ? '★ ' : '') + x.alias, h('span', { className: 'host-sub cut' }, sub)),
                      ps === 'active' && h(Tag, { tone: 'success' }, String(x.sessions.length)),
                      ps === 'standby' && h(Tag, { tone: 'info' }, t('stateStandby')));
                    }))),
                h('div', { className: 'detail-pane' },
                  h('div', { className: 'desk-col' + (showRail ? ' wide' : '') },
                    config && h('div', { className: 'hero-head' },
                      h('div', null,
                        h('div', { className: 'row' },
                          h('h2', { className: 'hero-title cut', title: alias }, alias || t('add')),
                          busy === 'connect'
                            ? h(Tag, { tone: 'warning' }, t(challenge ? 'waiting' : 'connecting'))
                            : alias && hostStatusTag()),
                        entry && h('div', { className: 'hero-meta' },
                          h('span', null, endpointLabel))),
                      alias && h('div', { className: 'hero-actions' },
                        !entry?.missing && h(Button, { variant: 'ghost', size: 'sm', disabled: !!busy,
                          title: t(entry?.pinned ? 'unpin' : 'pin'), 'aria-label': t(entry?.pinned ? 'unpin' : 'pin'),
                          onClick: () => run('pin', async () => {
                            const ov = await manage('policy', { alias, pinned: !entry?.pinned });
                            return () => setOverview(ov);
                          }) }, entry?.pinned ? '★' : '☆'),
                        !entry?.missing && h(Button, {
                          variant: 'ghost', size: 'sm', disabled: busy === 'connect',
                          title: sshCommand(alias, overview?.isCustomConfig && overview.configPath),
                          icon: h(copiedCmd ? IconCheckOutlineRegular : IconCopyOutlineRegular, { size: 13 }),
                          onClick: copySshCommand,
                        }, t(copiedCmd ? 'copied' : 'copySshCmd')),
                        connected && h(Button, { variant: 'outline', size: 'sm', disabled: !!busy, onClick: () => void confirmDisconnectHost(entry), icon: h(IconWifiOffOutlineRegular, { size: 14 }) }, t('disconnect')),
                        !entry?.missing && h(Button, {
                          variant: 'primary', size: 'sm', disabled: !!busy || dirty || preview !== null,
                          title: t('isolated'), icon: h(IconWifiOutlineRegular, { size: 14 }),
                          onClick: () => connection('connect', alias, undefined, false, connected ? { force: true } : {}),
                        }, connected ? t('swReconnect') : t('test')))),
                    entry?.configChanged && h('div', { className: 'banner is-err', role: 'alert' },
                      h('strong', null, t('staleConfig')),
                      h('div', null, t('activeTarget') + ' · ' + (endpointText(entry) || alias)),
                      h('div', null, t('configuredTarget') + ' · ' + endpointLabel)),
                    h('div', { className: 'desk-grid' + (showRail ? ' has-rail' : '') },
                      h('div', { className: 'desk-main' },
                        config && preview === null && tabItems.length > 0 && h('div', { className: 'tabby-tabs', role: 'tablist', 'aria-label': t('title') },
                          tabItems.map(tab => h('button', {
                            key: tab.value, type: 'button', role: 'tab', id: tab.id,
                            'aria-controls': tab.panelId, 'aria-selected': activePage === tab.value,
                            className: 'tabby-tab', disabled: !!busy,
                            onClick: () => setPage(tab.value),
                          }, tab.label))),
                        busy === 'connect'
                          ? (challenge
                            ? h('div', { className: 'desk-card' },
                              h('div', { className: 'card-head' },
                                h(StateDot, { state: 'warning', size: 12 }),
                                h('span', { className: 'card-title cut' }, alias),
                                h(Tag, { tone: 'warning' }, t('waiting')),
                                space,
                                h(Button, { variant: 'outline', size: 'sm', onClick: () => cancelConnection() }, t('cancel'))),
                              h('div', { className: 'card-body', key: challenge.id },
                                h(Authentication, { t, challenge, answer })))
                            : h('div', { className: 'desk-card' },
                              h('div', { className: 'card-head' },
                                h(StateDot, { state: 'ongoing', size: 12 }),
                                h('span', { className: 'card-title' }, t('metrics')),
                                h(Tag, { tone: 'warning' }, attempt.current?.saving ? t('committing') : t('connecting')),
                                space,
                                h(Button, { variant: 'outline', size: 'sm', disabled: !!attempt.current?.saving, onClick: () => cancelConnection() }, t('cancel'))),
                              h('div', { className: 'card-body', role: 'status' },
                                h('div', { className: 'link-strip' },
                                  h('span', { className: 'link-node' }, t('localNode')),
                                  h('span', { className: 'mini-track', 'aria-hidden': true },
                                    h('span', { className: 'link-packet' }),
                                    h('span', { className: 'link-packet p2' })),
                                  h('span', { className: 'link-node cut' }, alias),
                                  h('span', { className: 'link-status' }, '· ' + (attempt.current?.saving ? t('committing') : t('connecting') + '…')),
                                  space,
                                  connectSec > 0 && h('span', { className: 'link-timer' }, `${connectSec.toFixed(1)}s`)),
                                renderMetricsSkeleton())))
                          : h(Fragment, null,
                            (failure || entry?.lastError) && h('div', { className: 'banner is-err', role: 'alert' }, failure || entry.lastError),
                            !failure && notice && h('div', { className: 'banner is-ok', role: 'status' }, notice),
                            !config
                              ? (!busy && h('div', { className: 'desk-card' }, h('div', { className: 'empty-card' }, t('unavailable'))))
                              : h('div', { id: 'sshDeskPanel-' + activePage, style: { display: 'flex', flexDirection: 'column', gap: 14 }, key: JSON.stringify([alias, activePage, preview !== null]) },
                                activePage === 'metrics' ? renderMetrics() : activePage === 'files' ? renderFiles() : activePage === 'agent' ? renderAgentTab() : renderGeneral()))),
                      showRail && renderRail())))),
            confirmDialog);
        }

        function parseToolArgs(block) {
          if (!block) return {};
          const raw = block.kind === 'tool-result' ? block.call?.argsRaw : block.argsRaw;
          if (typeof raw === 'string' && raw) {
            try {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
            } catch {}
          }
          const out = {};
          if (block.args && typeof block.args.field === 'function') {
            for (const k of ['host', 'command', 'cwd', 'localPath', 'remotePath', 'outputId', 'metrics']) {
              try {
                const f = block.args.field(k);
                if (f && f.value !== undefined) out[k] = f.value;
              } catch {}
            }
          }
          return out;
        }

        function SshToolView({ toolName, phase, block, useDisclosure, t }) {
          const { expanded, toggle } = useDisclosure();
          const args = parseToolArgs(block);
          const isResult = phase === 'result' || block?.kind === 'tool-result';
          const running = !isResult;
          const resultText = isResult && Array.isArray(block?.content)
            ? block.content.filter(c => c && c.type === 'text' && typeof c.text === 'string').map(c => c.text).join('\n')
            : '';
          const metaExit = typeof block?.meta?.exitCode === 'number' ? block.meta.exitCode : undefined;
          const exitCode = isResult ? (metaExit !== undefined ? metaExit : block?.isError ? 1 : 0) : undefined;
          const failed = isResult && (!!block?.isError || (exitCode !== undefined && exitCode !== 0));
          const ms = isResult && typeof block?.callTime === 'number' && typeof block?.time === 'number'
            ? Math.max(0, block.time - block.callTime) : null;
          const dur = ms == null ? '' : ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
          const hostName = typeof args.host === 'string' ? args.host : '';

          const titleKey = toolName === 'ssh_exec' ? 'toolExecTitle'
            : toolName === 'ssh_upload' ? 'toolUploadTitle'
            : toolName === 'ssh_download' ? 'toolDownloadTitle'
            : toolName === 'ssh_connect' ? 'toolConnectTitle'
            : toolName === 'ssh_status' ? 'toolStatusTitle'
            : 'toolOutputTitle';

          const icon = toolName === 'ssh_upload' ? h(IconUploadOutlineRegular, { size: 14 })
            : toolName === 'ssh_download' ? h(IconDownloadOutlineRegular, { size: 14 })
            : toolName === 'ssh_connect' ? h(IconLinkOutlineRegular, { size: 14 })
            : toolName === 'ssh_status' ? h(IconGaugeOutlineRegular, { size: 14 })
            : h(IconTerminalOutlineRegular, { size: 14 });

          let statusSummary = t('toolRunning');
          if (isResult && toolName === 'ssh_status') {
            try {
              const info = JSON.parse(resultText);
              statusSummary = t(info.connected === false || !info.host || !info.hosts?.some(h => h.alias === info.host && h.status === 'connected') ? 'disconnected' : 'connected');
            } catch { statusSummary = t(failed ? 'toolFailed' : 'toolDone'); }
          }
          const summaryText = toolName === 'ssh_exec' ? (args.command || (running ? t('toolRunning') : ''))
            : toolName === 'ssh_upload' ? [args.localPath, args.remotePath].filter(Boolean).join(' → ')
            : toolName === 'ssh_download' ? [args.remotePath, args.localPath].filter(Boolean).join(' → ')
            : toolName === 'ssh_connect' ? (hostName || t('connecting'))
            : toolName === 'ssh_output' ? (args.outputId || '')
            : (args.metrics ? t('metrics') : statusSummary);

          const expandable = isResult || (toolName === 'ssh_exec' && !!args.command);
          const open = expanded && expandable;

          const termLabels = {
            commandLine: n => `Command line ${n}`,
            signal: sig => `SIG${sig}`,
            exitCode: code => `exit ${code}`,
            noExitCode: 'no exit code',
            running: t('toolRunning'),
            failed: t('toolFailed'),
            done: t('toolDone'),
            copy: t('toolCopy'),
            copied: t('copied'),
            noOutput: t('toolNoOutput'),
            collapseAria: t('toolCollapse'),
            collapse: t('toolCollapse'),
            expandAria: n => `${t('toolExpandRest')} (${n})`,
            expand: n => `${t('toolExpandRest')} (${n})`,
          };

          const collapsedContent = h(Fragment, null,
            h('span', { className: 'sshTool-sep', 'aria-hidden': true }),
            hostName && h('span', { className: 'sshTool-host' }, hostName),
            summaryText && h('span', { className: 'sshTool-summary' + (failed ? ' is-err' : ''), title: summaryText },
              running ? h(TextShimmer, null, summaryText) : summaryText),
            failed && exitCode !== undefined && exitCode !== 0 && h('span', { className: 'sshTool-exit' }, `exit ${exitCode}`),
            dur && h('span', { className: 'sshTool-meta' }, dur));

          return h(DisclosureRow, {
            icon,
            title: t(titleKey),
            open,
            expandable,
            onToggle: toggle,
            running,
            expandOnRowClick: true,
            keepContentWhenOpen: true,
            collapsedContent,
          }, open && h('div', { className: 'sshTool-body' },
            toolName === 'ssh_exec'
              ? h(TerminalBlock, {
                command: String(args.command || ''),
                cwd: typeof args.cwd === 'string' && args.cwd ? args.cwd : undefined,
                output: resultText || undefined,
                exitCode: isResult ? exitCode : undefined,
                running,
                maxLines: 20,
                labels: termLabels,
              })
              : h('pre', { className: 'sshTool-pre' }, resultText || (running ? t('toolRunning') : t('toolNoOutput')))));
        }

        const SSH_RIGHT_KIND = 'ssh-remote';
        const SSH_RIGHT_ID = 'sshDesk.remote';
        const sessionMetrics = snapshot(new Map());

        function openRightOrDesk(alias, deskId) {
          const sr = getSidebarRight();
          if (typeof sr?.openTabIn === 'function') {
            try { sr.openTabIn(deskId, SSH_RIGHT_KIND); return; } catch {}
          }
          if (typeof sr?.openTab === 'function') {
            try {
              sr.openTab(SSH_RIGHT_KIND);
              return;
            } catch {}
          }
          openDesk(alias, 'files', deskId);
        }

        function HeaderSshPill({ deskId, sessionId, t }) {
          const sid = deskId || sessionId;
          const status = useSyncExternalStore(targets.subscribe, targets.read).get(sid);
          const metricsMap = useSyncExternalStore(sessionMetrics.subscribe, sessionMetrics.read);
          const op = useSyncExternalStore(switchOps.subscribe, switchOps.read).get(sid);
          const alias = status?.host || '';
          const switching = status?.switching || (op?.busy ? op.alias : '') || '';
          const hostInfo = alias ? status?.hosts?.find(x => x.alias === alias) : null;
          const live = hostInfo?.status === 'connected';
          const dropped = !live && !switching && !!status?.dropped && !!(status?.lastAlias || alias);
          const restoreAlias = !live && !switching && !dropped ? (status?.lastAlias || '') : '';
          const targetAlias = switching || alias || status?.lastAlias || '';
          const showCard = !!(alias || switching || dropped || restoreAlias);
          const metricKey = `${sid}:${alias}:${status?.connectionId}`;
          const cached = alias ? metricsMap.get(metricKey) : null;

          const [collapsed, setCollapsed] = useState(false);
          const [busy, setBusy] = useState('');
          const [err, setErr] = useState('');

          const triggerConnect = useCallback(async (hostAlias, force = false) => {
            if (!sid || !hostAlias) return;
            setErr('');
            const connector = sessionConnectors.get(sid);
            if (connector) {
              connector(hostAlias, force);
              return;
            }
            setBusy('connect');
            try {
              const next = await rpc(sid, 'connect', { alias: hostAlias, ...(force ? { force: true } : {}) });
              if (next?.challenge) {
                await rpc(sid, 'cancel', { alias: hostAlias });
                setErr(t('swManage'));
                openDesk(hostAlias, 'auth', sid);
              } else publish(sid, next);
            } catch (e) { setErr(e?.message || String(e)); }
            finally { setBusy(''); }
          }, [sid]);

          const dismissRestore = useCallback(async () => {
            if (!sid) return;
            setBusy('dismiss');
            setErr('');
            try {
              const next = await rpc(sid, 'dismissRestore', {});
              publish(sid, next);
            } catch (e) { setErr(e?.message || String(e)); }
            finally { setBusy(''); }
          }, [sid]);

          const sampleNow = useCallback(async (force = false) => {
            if (!sid || !alias || !live || status?.configChanged || switching) return;
            const prev = sessionMetrics.read().get(metricKey);
            if (!force && prev && Date.now() - prev.at < 25000) return;
            if (force) { setBusy('metrics'); setErr(''); }
            try {
              const data = await rpc(sid, 'metrics', { alias, connectionId: status.connectionId, refresh: force });
              const next = new Map(sessionMetrics.read());
              cacheMetric(next, metricKey, { data, at: Date.now(), time: new Date().toLocaleTimeString() });
              sessionMetrics.set(next);
            } catch (e) { if (force) setErr(e?.message || String(e)); }
            finally { if (force) setBusy(''); }
          }, [sid, alias, live, metricKey, status?.configChanged, switching]);

          useEffect(() => {
            if (!sid || !alias || !live) return;
            void sampleNow(false);
            const timer = setInterval(() => { if (!document.hidden) void sampleNow(false); }, collapsed ? 60000 : 30000);
            return () => clearInterval(timer);
          }, [sid, alias, live, sampleNow, collapsed]);

          if (!showCard) return null;
          const label = targetAlias;
          const d = switching || status?.configChanged ? null : cached?.data;
          const cpuPct = d?.cpu?.match(/([0-9.]+)%/)?.[1];
          const memPct = d?.memory?.match(/([0-9.]+)%/)?.[1];
          const diskPct = d?.disk?.match(/([0-9.]+)%/)?.[1];
          const lat = d?.latency || '';
          const miniTip = [
            cpuPct ? `${t('cpu')} ${Math.round(Number(cpuPct))}%` : '',
            memPct ? `${t('memory')} ${Math.round(Number(memPct))}%` : '',
            diskPct ? `${t('disk')} ${Math.round(Number(diskPct))}%` : '',
            lat ? `${t('latency')} ${lat}` : '',
          ].filter(Boolean).join(' · ');
          const miniLvl = v => { const n = Number(v); return !Number.isFinite(n) ? '' : n >= 85 ? ' high' : n >= 65 ? ' mid' : ''; };
          const osParts = String(d?.os || '').trim().split(/\s+/);
          const shortOs = osParts.length >= 3 ? `${osParts[0]} ${osParts[1]} · ${osParts[2]}` : (d?.os || '');

          const popGauge = (key, raw) => {
            const pct = Number(String(raw || '').match(/([0-9.]+)%/)?.[1]);
            const valid = Number.isFinite(pct);
            const lvl = !valid ? '' : pct >= 85 ? 'high' : pct >= 65 ? 'mid' : '';
            const detail = String(raw || '').replace(/\s*\([0-9.]+%\)\s*$/, '').trim();
            return h('div', { key, className: 'dss-tri-g', title: `${t(key)}${detail && detail !== raw ? ': ' + detail : ''}${valid ? ' (' + Math.round(pct) + '%)' : ''}` },
              h('div', { className: 'dss-tri-top' },
                h('span', null, t(key)),
                h('b', null, valid ? `${Math.round(pct)}%` : '—')),
              h('div', { className: 'dss-tri-bar' }, h('i', { className: lvl, style: { width: (valid ? pct : 0) + '%' } })));
          };

          const showTermBtn = live && !switching && !status?.configChanged && canOpenSshTerminal(sid);
          const arch = osParts.length >= 3 ? osParts[2] : '';
          const headSub = [arch, lat ? lat.replace(/\s+/g, '') : ''].filter(Boolean).join(' · ');

          return h('div', { className: 'dss-panel-section', 'aria-label': label },
            dropped
              ? h('div', { className: 'dss-panel-card is-dropped', role: 'alert' },
                  h('div', { className: 'dss-pop-head' },
                    h(StateDot, { state: 'error', size: 8 }),
                    h('strong', { className: 'cut', style: { fontSize: 13, fontWeight: 600 } }, label),
                    h('span', { style: { flex: 1 } }),
                    h(Tag, { tone: 'danger' }, t('droppedTitle'))),
                  h('div', { className: 'dss-pop-hint' }, status?.dropReason || t('droppedHint')),
                  err && h('div', { className: 'dss-error', role: 'alert' }, err),
                  h('div', { className: 'dss-pop-actions is-split' },
                    h(Button, {
                      variant: 'primary', size: 'sm', disabled: !!busy || !!op?.busy,
                      icon: h(IconRefreshOutlineRegular, { size: 13 }),
                      onClick: () => void triggerConnect(label, true),
                    }, t('swReconnect')),
                    h(Button, {
                      variant: 'ghost', size: 'sm', disabled: !!busy,
                      onClick: () => void dismissRestore(),
                    }, t('dismissBtn'))))
              : restoreAlias
              ? h('div', { className: 'dss-panel-card is-restore', role: 'status' },
                  h('div', { className: 'dss-pop-head' },
                    h(StateDot, { state: status?.poolOnline ? 'done' : 'idle', size: 8 }),
                    h('span', { style: { color: 'var(--dsw-alias-label-secondary)', flexShrink: 0 } }, t('restoreTitle')),
                    h('strong', { className: 'cut', style: { fontSize: 13, fontWeight: 600 } }, restoreAlias),
                    h('span', { style: { flex: 1 } }),
                    status?.poolOnline && h(Tag, { tone: 'success' }, t('restoreInstant'))),
                  err && h('div', { className: 'dss-error', role: 'alert' }, err),
                  h('div', { className: 'dss-pop-actions is-split' },
                    h(Button, {
                      variant: 'primary', size: 'sm', disabled: !!busy || !!op?.busy,
                      onClick: () => void triggerConnect(restoreAlias, false),
                    }, t('restoreBtn')),
                    h(Button, {
                      variant: 'ghost', size: 'sm', disabled: !!busy,
                      onClick: () => void dismissRestore(),
                    }, t('dismissBtn'))))
              : h('div', { className: 'dss-panel-card' + (collapsed ? ' is-collapsed' : '') },
              h('div', {
                className: 'dss-pop-head' + (collapsed ? ' is-clickable' : ''),
                onClick: collapsed ? () => setCollapsed(false) : undefined,
              },
                h(StateDot, { state: switching ? 'ongoing' : live ? 'done' : 'error', size: 8 }),
                h('strong', { className: 'cut', style: { fontSize: 13, fontWeight: 600 } }, label),
                live && !switching && h(Tag, { tone: 'info' }, t(status?.isolated ? 'modeIsolated' : 'modeShared')),
                !collapsed && headSub && h('span', { className: 'dss-panel-sub', title: d?.os || '' }, headSub),
                (!headSub || collapsed) && h('span', { style: { flex: 1 } }),
                collapsed && live && (cpuPct || memPct || lat) && h('span', { className: 'dss-pop-mini', title: miniTip },
                  cpuPct && h('span', { className: 'dss-pop-chip' + miniLvl(cpuPct) }, h('i', null, t('cpu')), h('b', null, `${Math.round(Number(cpuPct))}%`)),
                  cpuPct && memPct && h('span', { className: 'dss-pop-sep', 'aria-hidden': true }),
                  memPct && h('span', { className: 'dss-pop-chip' + miniLvl(memPct) }, h('i', null, t('memory')), h('b', null, `${Math.round(Number(memPct))}%`)),
                  (cpuPct || memPct) && lat && h('span', { className: 'dss-pop-sep', 'aria-hidden': true }),
                  lat && h('span', { className: 'dss-pop-chip' }, h('b', null, lat.replace(/\s+/g, '')))),
                live && !collapsed && h(Button, {
                  variant: 'ghost', size: 'sm', className: 'icon-only', disabled: !!busy,
                  title: t('swRefresh'), 'aria-label': t('swRefresh'),
                  icon: busy === 'metrics' ? h(StateDot, { state: 'ongoing', size: 11 }) : h(IconRefreshOutlineRegular, { size: 13 }),
                  onClick: () => void sampleNow(true),
                }),
                h(Button, {
                  variant: 'ghost', size: 'sm', className: 'icon-only',
                  title: t(collapsed ? 'show' : 'hide'), 'aria-label': t(collapsed ? 'show' : 'hide'),
                  icon: h('span', { style: { display: 'inline-flex', transform: collapsed ? 'rotate(0deg)' : 'rotate(180deg)', transition: 'transform 120ms ease' } },
                    h(IconChevronDownOutlineRegular, { size: 13 })),
                  onClick: e => { e.stopPropagation(); setCollapsed(v => !v); },
                })),
              live && !switching && h('div', { className: 'dss-target' },
                h('div', { title: endpointText(status) }, endpointText(status)),
                h('div', { title: t('currentDir') }, status.defaultCwd || '~')),
              status?.configChanged && !switching && h('div', { className: 'dss-error', role: 'alert' },
                t('staleConfig'), h(Button, { size: 'sm', variant: 'outline', onClick: () => triggerConnect(label, true) }, t('swReconnect'))),
              err && h('div', { className: 'dss-error', role: 'alert' }, err),
              cached && !switching && !status?.configChanged && (!collapsed || Date.now() - cached.at > 90000) &&
                h('small', null, t(Date.now() - cached.at > 90000 ? 'staleData' : 'updated') + ' · ' + cached.time),
              !collapsed && !switching && !status?.configChanged && h(Fragment, null,
                live && h('div', { className: 'dss-tri-gauges' },
                  popGauge('cpu', d?.cpu),
                  popGauge('memory', d?.memory),
                  popGauge('disk', d?.disk)),
                live && Array.isArray(d?.extras) && d.extras.length > 0 && h(Fragment, null,
                  h('div', { className: 'dss-panel-sep' }),
                  h('div', { className: 'dss-flat-extras' },
                    d.extras.map(ex => h('div', { key: ex.key, className: 'dss-pop-extra-row', title: `${ex.label}: ${ex.value}` },
                      h('span', null, ex.label),
                      h('b', null, ex.value))))),
                live && h(Fragment, null,
                  h('div', { className: 'dss-panel-sep' }),
                  h('div', { className: 'dss-pop-meta', title: shortOs || '' },
                    h('span', null, `${t('uptime')} ${d?.uptime || '—'}`),
                    d?.load
                      ? h('span', null, `${t('loadShort')} ${d.load.split(/\s+/).join(' · ')}`)
                      : h('span', null, `${t('channels')} ${hostInfo?.activeChannels || 0}`)))),
              !switching && h('div', { className: 'dss-flat-actions' },
                  live && !status?.configChanged && h(Button, { variant: 'ghost', size: 'sm',
                    onClick: () => openRightOrDesk(label, sid) }, t('filesTab')),
                  showTermBtn && h(Button, {
                    variant: 'ghost', size: 'sm',
                    icon: h(IconTerminalOutlineRegular, { size: 13 }),
                    onClick: () => { if (!openSshTerminal(sid, label, status?.configPath)) setErr(t('terminalUnavailable')); },
                  }, t('openTerminal')),
                  h(Button, {
                    variant: 'ghost', size: 'sm',
                    icon: h(IconRightUpOutlineRegular, { size: 13 }),
                    onClick: () => openDesk(label, 'config', sid),
                  }, t('hostDetails')))));
        }

        function SampleAge({ at, t }) {
          const [, tick] = useState(0);
          useEffect(() => {
            const timer = setInterval(() => tick(n => n + 1), 5000);
            return () => clearInterval(timer);
          }, []);
          const seconds = Math.floor((Date.now() - at) / 1000);
          return h('small', { title: new Date(at).toLocaleString() },
            seconds >= 90 ? t('staleData') : seconds < 5 ? t('justUpdated') : seconds + t('secondsAgo'));
        }

        function HostOverview({ status, hostInfo, cached, busy, refresh, copy, copied, sid, t }) {
          const alias = status.host, d = cached?.data;
          const [os, version, arch] = (d?.os || '').split(/\s+/);
          const endpoint = status.endpoint || {};
          const [expanded, setExpanded] = useState(true);
          const tile = (key, label, value, cls = '') => h('div', { key, className: 'rp-tile ' + cls },
            h('small', null, label), h('b', null, value ?? '—'));
          function resource(key) {
            const raw = d?.[key] || '';
            const pct = Number(raw.match(/([\d.]+)%/)?.[1]);
            const valid = Number.isFinite(pct);
            const capacity = key !== 'cpu' && raw.replace(/\s*\([\d.]+%\)\s*$/, '');
            return h('div', { key, className: 'rp-tile' },
              h('small', null, t(key)), h('b', null, valid ? Math.round(pct) + '%' : '—'),
              h('div', { className: 'gauge-bar' }, h('i', {
                className: pct >= 85 ? 'high' : pct >= 65 ? 'mid' : '',
                style: { width: (valid ? Math.min(pct, 100) : 0) + '%' },
              })),
              capacity && h('small', null, capacity));
          }
          function custom({ key, label, value }) {
            const str = String(value ?? '—');
            const state = str.trim().toLowerCase();
            const tone = ['active','running','healthy'].includes(state) ? 'rp-good'
              : ['failed','error','unhealthy'].includes(state) ? 'rp-bad'
              : ['warning','degraded'].includes(state) ? 'rp-warn'
              : ['inactive','stopped','—'].includes(state) ? 'rp-quiet' : '';
            return tile(key, label, str, tone + (str.length > 28 || str.includes('\n') ? ' rp-wide' : ''));
          }
          return h('div', { className: 'rp-overview' },
            h('section', { className: 'rp-section' },
              h('div', { className: 'rp-heading' },
                h('strong', null, t('runtimeStats')), space,
                cached && h(SampleAge, { at: cached.at, t }),
                h(Button, { variant: 'ghost', size: 'sm', className: 'icon-only', disabled: !!busy,
                  title: t('swRefresh'), 'aria-label': t('swRefresh'), onClick: refresh,
                  icon: busy ? h(StateDot, { state: 'ongoing', size: 14 }) : h(IconRefreshOutlineRegular, { size: 14 }) })),
              h('div', { className: 'rp-grid rp-resources' }, ['cpu','memory','disk'].map(resource)),
              h('div', { className: 'rp-grid rp-facts' },
                tile('uptime', t('uptime'), d?.uptime),
                tile('latency', t('commandTime'), d?.latency),
                tile('channels', t('channels'), hostInfo.activeChannels ?? 0),
                tile('load', t('loadShort'), d?.load?.split(/\s+/).join(' / ')),
                tile('arch', t('architecture'), arch),
                tile('kernel', t('kernelVersion'), version && os + ' ' + version))),
            !!d?.extras?.length && h('section', { className: 'rp-section' },
              h('div', { className: 'rp-heading' },
                h('strong', null, t('extraStats')), h(Tag, { tone: 'neutral' }, String(d.extras.length)), space,
                h(Button, { variant: 'ghost', size: 'sm', icon: h(IconRightUpOutlineRegular, { size: 13 }),
                  onClick: () => openDesk(alias, 'metrics', sid) }, t('config'))),
              h('div', { className: 'rp-grid rp-extras' }, d.extras.map(custom))),
            h('details', { open: expanded, onToggle: e => setExpanded(e.currentTarget.open) },
              h('summary', null, t('connectionInfo')),
              h('div', { className: 'rp-grid rp-connection' },
                tile('alias', t('Host'), alias),
                tile('mode', t('connModeLabel'), t(status.isolated ? 'modeIsolatedLong' : 'modeSharedLong')),
                tile('address', t('HostName'), endpoint.hostname),
                tile('port', t('Port'), endpoint.port),
                tile('user', t('User'), endpoint.username),
                tile('cwd', t('currentDir'), status.defaultCwd || '~'),
                status.configPath && tile('path', t('configPathLabel'), status.configPath, 'rp-wide'),
                h('div', { className: 'rp-command rp-wide' },
                  h('code', null, sshCommand(alias, status.configPath)),
                  h(Button, { variant: 'ghost', size: 'sm', onClick: () => copy('command') },
                    t(copied === 'command' ? 'copied' : 'copySshCmd'))))));
        }

        function SshRightPane({ deskId, sessionId, t }) {
          const sid = deskId || sessionId;
          const [scope] = useState(uuid);
          const status = useSyncExternalStore(targets.subscribe, targets.read).get(sid);
          const metricsMap = useSyncExternalStore(sessionMetrics.subscribe, sessionMetrics.read);
          const alias = status?.host || '';
          const hostInfo = alias ? status?.hosts?.find(x => x.alias === alias) : null;
          const live = hostInfo?.status === 'connected';
          const metricKey = `${sid}:${alias}:${status?.connectionId}`;
          const cached = alias ? metricsMap.get(metricKey) : null;

          const [copied, setCopied] = useState(false);
          const [busy, setBusy] = useState('');
          const [err, setErr] = useState('');
          const [tab, setTab] = useState('files');
          useEffect(() => { setErr(''); setCopied(false); }, [metricKey, tab]);
          const operation = useSyncExternalStore(switchOps.subscribe, switchOps.read).get(sid);
          const switching = status?.switching || operation?.busy;
          useEffect(() => () => { void rpc(null, 'dispose', {}, scope).catch(() => {}); }, [scope]);

          const refreshMetrics = useCallback(async () => {
            if (!sid || !alias || !live) return;
            setBusy('metrics'); setErr('');
            try {
              const data = await rpc(sid, 'metrics', { alias, connectionId: status.connectionId, refresh: true });
              const next = new Map(sessionMetrics.read());
              cacheMetric(next, metricKey, { data, at: Date.now(), time: new Date().toLocaleTimeString() });
              sessionMetrics.set(next);
            } catch (e) { setErr(e?.message || String(e)); }
            finally { setBusy(''); }
          }, [sid, alias, live, metricKey]);

          useEffect(() => {
            if (tab !== 'metrics' || !live || switching || status?.configChanged) return;
            if (!cached || Date.now() - cached.at > 25000) void refreshMetrics();
            const timer = setInterval(() => { if (!document.hidden) void refreshMetrics(); }, 30000);
            return () => clearInterval(timer);
          }, [tab, live, switching, status?.configChanged, refreshMetrics]);

          async function copy(kind) {
            try {
              await navigator.clipboard.writeText(kind === 'address' ? endpointText(status) : sshCommand(alias, status.configPath));
              setCopied(kind);
              setTimeout(() => setCopied(false), 1800);
            } catch { setErr(t('clipboardError')); }
          }

          if (!alias || !live || switching) {
            return h('div', { className: 'sshDesk sshRightPane' },
              h('div', { className: 'empty-card' }, h(IconTerminalOutlineRegular, { size: 22 }),
                h('div', null, t(switching ? 'connecting' : 'rightPaneEmpty')),
                h(Button, { variant: 'outline', size: 'sm', onClick: () => openDesk(undefined, undefined, sid) }, t('openDesk'))));
          }

          const tabItems = [
            { value: 'files', label: t('filesTab') },
            { value: 'metrics', label: t('hostSummary') },
          ];
          return h('div', { className: 'sshDesk sshRightPane' },
            h('div', { className: 'rp-head' },
              h(StateDot, { state: status.configChanged ? 'warning' : 'done', size: 8 }),
              h('strong', { className: 'cut' }, alias),
              h('button', { type: 'button', className: 'rp-address cut', title: endpointText(status),
                onClick: () => copy('address') }, copied === 'address' ? t('copied') : endpointText(status)),
              h(Tag, { tone: 'info' }, t(status.isolated ? 'modeIsolated' : 'modeShared')), space,
              canOpenSshTerminal(sid) && !status.configChanged && h(Button, { variant: 'ghost', size: 'sm',
                icon: h(IconTerminalOutlineRegular, { size: 14 }), onClick: () => {
                  if (!openSshTerminal(sid, alias, status.configPath)) setErr(t('terminalUnavailable'));
                } }, t('openTerminal')),
              h(Button, { variant: 'ghost', size: 'sm', className: 'icon-only',
                title: t('hostDetails'), 'aria-label': t('hostDetails'),
                icon: h(IconSettingsOutlineRegular, { size: 15 }), onClick: () => openDesk(alias, 'config', sid) })),
            h('div', { className: 'rp-body' },
              err && h('div', { className: 'banner is-err', role: 'alert' }, err),
              h(SegmentedTabs, { items: tabIds(scope, tabItems), value: tab, onChange: setTab, label: t('title'), size: 'sm' }),
              h('div', { className: 'rp-tab', ...tabPanel(scope, tab) }, status.configChanged
                ? h('div', { className: 'banner is-err', role: 'alert' }, t('staleConfig'),
                  h(Button, { size: 'sm', variant: 'outline', onClick: () => {
                    const reconnect = sessionConnectors.get(sid);
                    if (reconnect) reconnect(alias, true);
                    else openDesk(alias, 'config', sid);
                  } }, t('swReconnect')))
                : tab === 'files'
                  ? h(FileBrowser, { key: status.connectionId, entry: { ...status, alias }, agentId: sid, scope, t, compact: true })
                  : h(HostOverview, { key: metricKey, status, hostInfo, cached, busy, refresh: refreshMetrics, copy, copied, sid, t }))));
        }

        const tr = ctx.locale.bind(ns);
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: panel, locale: ns }, Desk));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: panel, locale: ns, order: 20, label: () => tr('title') }, SidebarIcon));
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({ name: 'conversation.input.dock', id: 'sshDesk.challenge', order: 30, locale: ns }, Dock));
        ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({ name: 'conversation.session.panel.section', id: 'sshDesk.sessionPanel', order: 20, label: () => tr('title'), locale: ns, inject: deskId => ({ deskId }) }, HeaderSshPill));
        if (typeof ctx.inject === 'function') {
          ctx.inject(['sidebarRightTabs'], sub => {
            sub.effect(() => sub.sidebarRightTabs.register({
              id: SSH_RIGHT_ID,
              kind: SSH_RIGHT_KIND,
              priority: 'extension',
              title: () => tr('rightTabTitle'),
              guide: [{
                id: 'ssh-remote',
                order: 35,
                title: () => tr('rightTabTitle'),
                description: () => tr('rightTabDesc'),
                icon: IconTerminalOutlineRegular,
              }],
            }));
          });
        }
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: SSH_RIGHT_ID, locale: ns, inject: deskId => ({ deskId }) }, SshRightPane));
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'sshDesk.styles', locale: ns }, () => h('style', null, css)));
        for (const name of ['conversation.input.left', 'conversation.hero.options']) {
          ctx.slots.inject(name, () => ctx.slots.register({ name, id: 'sshDesk.switcher', locale: ns, order: 12, inject: deskId => ({ deskId, hero: name === 'conversation.hero.options' }) }, Trigger));
        }
        for (const key of ['ssh_exec', 'ssh_upload', 'ssh_download', 'ssh_connect', 'ssh_status', 'ssh_output']) {
          ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({ name: 'tool.call.toolview', key, locale: ns }, SshToolView));
        }
      },
    };
  },
});
