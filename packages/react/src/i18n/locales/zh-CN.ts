export const zhCN = {
  // CommandPalette
  'commandPalette.open': '打开命令面板',
  'commandPalette.commands': '命令',
  'commandPalette.searchPlaceholder': '搜索命令...',
  'commandPalette.filterCommands': '过滤命令',
  'commandPalette.noMatching': '无匹配命令',

  // ChatComposer
  'composer.placeholder': '输入消息...（Enter 发送，Shift+Enter 换行，/ 触发命令）',
  'composer.ariaLabel': '消息输入',
  'composer.cancelAriaLabel': '取消生成',
  'composer.cancel': '取消',
  'composer.sendAriaLabel': '发送消息',
  'composer.send': '发送（Enter）',

  'composer.attachFile': '添加文件',
  'composer.attachFileAriaLabel': '添加文件',
  'composer.removeFileAriaLabel': '移除文件',
  'composer.dropFiles': '拖放文件以添加',

  // ChatView
  'chat.emptyState': '选择或创建一个会话以开始',
  'chat.title': '对话',
  'chat.submissions': '消息提交',
  'chat.activityUnconfirmed': '尚无法确认 Agent 的活动状态',
  'submission.pending': '正在提交',
  'submission.accepted': '已接受，等待消息回显',
  'submission.disconnected': '连接已断开，重发前请确认',
  'submission.disconnectedAccepted': '断线前已接受',
  'submission.dismiss': '关闭提交状态',
  'submission.failed': '提交未被接受',
  'submission.cancelled': '接受前已取消',
  'chat.scrollToBottom': '滚动到底部',
  'chat.queueAriaLabel': '排队消息',
  'chat.dequeueMessage': '移出队列',
  'chat.dequeueMessageAriaLabel': '移除排队消息',
  'chat.queueImage': '[图片]',
  'chat.queueFile': '[文件]',

  // Workbench
  'workbench.ariaLabel': 'ACP 工作台',
  'workbench.resizeSidebar': '调整侧边栏宽度',

  // WorkbenchShell
  'workbenchShell.mainAriaLabel': '主视图',

  // SessionView
  'sessionView.ariaLabel': '会话视图',
  'sessionView.resizePanel': '调整侧栏宽度',
  'sessionView.collapse': '收起侧栏',
  'sessionView.expand': '展开侧栏',
  'sessionView.tabFiles': '文件',
  'sessionView.tabOpenedFiles': '已打开',
  'sessionView.closeTab': '关闭标签',
  'sessionView.resizeFilesSplit': '调整已打开文件与文件树',

  // SessionView — split pane
  'splitView.ariaLabel': '分屏对话视图',
  'splitView.split': '分屏',
  'splitView.closePane': '关闭面板',
  'splitView.resize': '调整面板宽度',
  'splitView.dropToAdd': '拖放以添加分屏',
  'splitView.dropToReplace': '拖放以在当前面板打开',
  'splitView.maxPanes': '已达分屏上限',

  // PermissionPrompt
  'permission.ariaLabel': '需要授权',
  'permission.title': '需要授权',
  'permission.description': '智能体想要执行一个需要您批准的工具操作。',
  'permission.deny': '拒绝',
  'permission.allow': '允许',

  // SessionList
  'sessionList.title': '工作区',
  'sessionList.newSession': '新建会话',
  'sessionList.deleteSession': '删除会话',
  'sessionList.forkSession': '复刻会话',
  'sessionList.defaultSessionTitle': '新会话',
  'sessionList.loadMore': '加载更多',
  'sessionList.statusRunning': '运行中',
  'sessionList.statusNeedsAction': '待操作',
  'sessionList.workspaceEmpty': '此工作区暂无会话',
  'sessionList.addWorkspace': '添加工作区',
  'sessionList.workspaceActions': '工作区操作',
  'sessionList.removeWorkspace': '移除工作区',
  'sessionList.addWorkspacePlaceholder': '请输入工作区路径',
  'sessionList.addWorkspaceAriaLabel': '工作区目录路径',

  // Time
  'time.justNow': '刚刚',
  'time.minutesAgo': '{minutes}分钟前',
  'time.hoursAgo': '{hours}小时前',
  'time.daysAgo': '{days}天前',

  // ThoughtView
  'thought.thinking': '思考中...',
  'thought.title': '思考过程',
  'thought.reasoning': '推理中...',

  // PlanView
  'plan.planning': '规划中...',
  'plan.title': '计划',

  // StreamingIndicator
  'streaming.ariaLabel': '智能体正在思考',
  'streaming.generating': '生成中',

  // DiffView
  'diff.title': '差异',
  'diff.emptyState': '无差异可显示',

  // AcpProvider
  'loading.connecting': '正在连接智能体...',

  // UsageBar
  'usageBar.ariaLabel': '上下文窗口：{used} / {total} tokens',

  // Workspace
  'workspace.switchWorkspace': '切换工作区',
  'workspace.addWorkspace': '添加工作区',
  'workspace.removeWorkspace': '移除工作区',
  'workspace.noWorkspaces': '暂无工作区',
  'workspace.selectWorkspace': '选择工作区',

  // UserMessage
  'userMessage.copy': '复制',
  'userMessage.copied': '已复制',
  'userMessage.edit': '编辑',

  // Markdown
  'markdown.copyCode': '复制代码',

  // AgentMessage
  'agentMessage.copy': '复制',

  // StopReason
  'stopReason.end_turn': '回复完毕',
  'stopReason.max_tokens': '已达到 Token 上限',
  'stopReason.max_turn_requests': '已达到最大轮次',
  'stopReason.refusal': '请求被拒绝',
  'stopReason.cancelled': '已取消',
  'stopReason.error': 'Agent 执行失败',

  // LoginDialog
  'login.ariaLabel': '需要登录',
  'login.title': '需要登录',
  'login.description': '创建会话前需要先登录，请选择认证方式：',
  'login.authenticating': '认证中...',
  'login.cancel': '取消',
  'login.error': '认证失败，请重试。',
  'login.authenticate': '认证',
  'login.envVarOptional': '（可选）',
  'login.envVarSecretPlaceholder': '请输入{label}',
  'login.methodTerminal': '终端认证',

  // FileTree
  'fileTree.title': '文件',
  'fileTree.search': '搜索文件',
  'fileTree.searchPlaceholder': '搜索文件...',
  'fileTree.searchAriaLabel': '搜索文件',
  'fileTree.empty': '无文件',

  // FileViewer
  'fileViewer.title': '文件查看器',
  'fileViewer.loading': '加载中...',
  'fileViewer.loadingMonaco': '编辑器加载中...',
  'fileViewer.error': '加载文件失败',
  'fileViewer.close': '关闭',
  'fileViewer.closeAll': '全部关闭',
  'fileViewer.noFile': '未打开文件',
  'fileViewer.monacoRequired': '文件查看需要 monaco-editor',

  // Settings
  'settings.title': '设置',
  'settings.openSettings': '设置',
  'settings.theme': '主题',
  'settings.themeDark': '深色',
  'settings.themeLight': '浅色',
  'settings.language': '语言',

  // SettingsView
  'settingsView.title': '设置',
  'settingsView.back': '返回会话',
  'settingsView.sectionAppearance': '外观',
  'settingsView.sectionAgents': '智能体',
  'settingsView.theme': '主题',
  'settingsView.themeDark': '深色',
  'settingsView.themeLight': '浅色',
  'settingsView.language': '语言',
  'settingsView.langEnglish': 'English',
  'settingsView.langChinese': '中文',

  // KeyboardShortcutsView（SettingsView 内的快捷键管理分节）
  'settingsView.sectionShortcuts': '快捷键',
  'settingsView.shortcutsSearch': '搜索快捷键',
  'settingsView.shortcutsSearchAriaLabel': '搜索快捷键',
  'settingsView.shortcutsRecording': '按下快捷键组合…',
  'settingsView.shortcutsRecordingHint': '按 Esc 取消',
  'settingsView.shortcutsConflict': '与「{{name}}」冲突',
  'settingsView.shortcutsReset': '恢复默认',
  'settingsView.shortcutsResetAriaLabel': '恢复默认快捷键',
  'settingsView.shortcutsResetAll': '恢复全部默认',
  'settingsView.shortcutsEmpty': '没有匹配的快捷键',
  'settingsView.shortcutsUncategorized': '其他',

  // AgentsView（SettingsView 内的智能体管理分节）
  'agentsView.title': '智能体',
  'agentsView.empty': '暂无智能体',
  'agentsView.name': '名称',
  'agentsView.namePlaceholder': '智能体名称',
  'agentsView.transport': '传输方式',
  'agentsView.protocol': 'ACP 版本',
  'agentsView.transportUrl': '地址',
  'agentsView.transportUrlPlaceholder': 'ws://127.0.0.1:3100',
  'agentsView.transportCommand': '命令',
  'agentsView.transportCommandPlaceholder': 'opencode',
  'agentsView.args': '参数',
  'agentsView.argsPlaceholder': 'acp',
  'agentsView.add': '添加智能体',
  'agentsView.adding': '添加中…',
  'agentsView.remove': '删除',
  'agentsView.removeAriaLabel': '删除智能体',
  'agentsView.builtin': '内置',
  'agentsView.statusConnected': '已连接',
  'agentsView.statusConnecting': '连接中…',
  'agentsView.statusDisconnected': '未连接',
  'agentsView.statusError': '错误',
  'agentsView.addError': '添加智能体失败',

  // Sidebar
  'sidebar.noWorkspace': '请选择工作区',
  'sidebar.navAriaLabel': '侧边栏导航',
  'sidebar.navSessions': '会话',
  'sidebar.navSkills': '技能',
  'sidebar.navNewSession': '新建会话',

  // NewSessionView
  'newSession.ariaLabel': '新建会话',
  'newSession.title': '今天能帮你做什么？',
  'newSession.subtitle': '开始一段新对话',
  'newSession.placeholder': '输入问题…（Enter 发送，Shift+Enter 换行）',
  'newSession.send': '发送',
  'newSession.sendAriaLabel': '发送消息',
  'newSession.creating': '创建中…',
  'newSession.selectWorkspace': '工作区',
  'newSession.selectWorkspacePlaceholder': '选择工作区',
  'newSession.selectAgent': '智能体',
  'newSession.noWorkspaces': '请先添加工作区',
  'newSession.noAgents': '尚未添加智能体。请前往“设置 > 智能体”添加后开始对话。',
  'newSession.addAgent': '添加智能体',
  'newSession.pickFolder': '选择文件夹…',
  'newSession.selectModel': '模型',
  'newSession.selectMode': '模式',

  // SkillView
  'skillView.ariaLabel': '技能',
  'skillView.title': '技能',
  'skillView.searchPlaceholder': '搜索技能...',
  'skillView.searchAriaLabel': '搜索技能',
  'skillView.empty': '暂无可用技能',
  'skillView.noMatch': '无匹配技能',
  'skillView.loading': '正在加载技能…',
  'skillView.loadError': '加载技能失败',
  'skillView.userScope': '用户级',
  'skillView.userScopeAriaLabel': '用户级技能',
  'skillView.projectScopeAriaLabel': '{{cwd}} 的技能',
  // Shortcuts (menu labels)
  'shortcuts.newSession': '新建会话',
  'shortcuts.skills': '技能',
  'shortcuts.settings': '设置',
  'shortcuts.file': '文件',
};
