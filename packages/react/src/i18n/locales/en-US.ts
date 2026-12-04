export const enUS = {
  // CommandPalette
  'commandPalette.open': 'Open command palette',
  'commandPalette.commands': 'Commands',
  'commandPalette.searchPlaceholder': 'Search commands...',
  'commandPalette.filterCommands': 'Filter commands',
  'commandPalette.noMatching': 'No matching commands',

  // ChatComposer
  'composer.placeholder': 'Type a message... (Enter to send, Shift+Enter for newline, / for commands)',
  'composer.ariaLabel': 'Message input',
  'composer.cancelAriaLabel': 'Cancel generation',
  'composer.cancel': 'Cancel',
  'composer.sendAriaLabel': 'Send message',
  'composer.send': 'Send (Enter)',

  'composer.attachFile': 'Attach file',
  'composer.attachFileAriaLabel': 'Attach a file',
  'composer.removeFileAriaLabel': 'Remove file',
  'composer.dropFiles': 'Drop files to attach',

  // ChatView
  'chat.emptyState': 'Select or create a session to begin',
  'chat.title': 'Chat',
  'chat.submissions': 'Message submissions',
  'chat.activityUnconfirmed': 'Agent activity is not confirmed',
  'submission.pending': 'Sending',
  'submission.accepted': 'Accepted, awaiting message',
  'submission.disconnected': 'Disconnected, check before resending',
  'submission.disconnectedAccepted': 'Accepted before disconnect',
  'submission.dismiss': 'Dismiss submission status',
  'submission.failed': 'Not accepted',
  'submission.cancelled': 'Cancelled before acceptance',
  'chat.scrollToBottom': 'Scroll to bottom',
  'chat.queueAriaLabel': 'Queued messages',
  'chat.dequeueMessage': 'Remove from queue',
  'chat.dequeueMessageAriaLabel': 'Remove queued message',
  'chat.queueImage': '[image]',
  'chat.queueFile': '[file]',

  // Workbench
  'workbench.ariaLabel': 'ACP Workbench',
  'workbench.resizeSidebar': 'Resize sidebar',

  // WorkbenchShell
  'workbenchShell.mainAriaLabel': 'Main view',

  // SessionView
  'sessionView.ariaLabel': 'Session view',
  'sessionView.resizePanel': 'Resize side panel',
  'sessionView.collapse': 'Collapse panel',
  'sessionView.expand': 'Expand panel',
  'sessionView.tabFiles': 'Files',
  'sessionView.tabOpenedFiles': 'Opened',
  'sessionView.closeTab': 'Close tab',
  'sessionView.resizeFilesSplit': 'Resize opened files and file tree',

  // SessionView — split pane
  'splitView.ariaLabel': 'Split conversation view',
  'splitView.split': 'Split pane',
  'splitView.closePane': 'Close pane',
  'splitView.resize': 'Resize panes',
  'splitView.dropToAdd': 'Drop to add pane',
  'splitView.dropToReplace': 'Drop to open in active pane',
  'splitView.maxPanes': 'Max panes reached',

  // PermissionPrompt
  'permission.ariaLabel': 'Permission required',
  'permission.title': 'Permission Required',
  'permission.description': 'The agent wants to execute a tool that requires your approval.',
  'permission.deny': 'Deny',
  'permission.allow': 'Allow',

  // SessionList
  'sessionList.title': 'Workspaces',
  'sessionList.newSession': 'New session',
  'sessionList.deleteSession': 'Delete session',
  'sessionList.forkSession': 'Fork session',
  'sessionList.defaultSessionTitle': 'New Session',
  'sessionList.loadMore': 'Load more',
  'sessionList.statusRunning': 'Running',
  'sessionList.statusNeedsAction': 'Needs action',
  'sessionList.workspaceEmpty': 'No sessions in this workspace',
  'sessionList.addWorkspace': 'Add workspace',
  'sessionList.workspaceActions': 'Workspace actions',
  'sessionList.removeWorkspace': 'Remove workspace',
  'sessionList.addWorkspacePlaceholder': 'Enter workspace path',
  'sessionList.addWorkspaceAriaLabel': 'Workspace directory path',

  // Time
  'time.justNow': 'Just now',
  'time.minutesAgo': '{minutes}m ago',
  'time.hoursAgo': '{hours}h ago',
  'time.daysAgo': '{days}d ago',

  // ThoughtView
  'thought.thinking': 'Thinking...',
  'thought.title': 'Thought',
  'thought.reasoning': 'Reasoning...',

  // PlanView
  'plan.planning': 'Planning...',
  'plan.title': 'Plan',

  // StreamingIndicator
  'streaming.ariaLabel': 'Agent is thinking',
  'streaming.generating': 'Generating',

  // DiffView
  'diff.title': 'Diff',
  'diff.emptyState': 'No diffs to display',

  // AcpProvider
  'loading.connecting': 'Connecting to agents...',

  // UsageBar
  'usageBar.ariaLabel': 'Context window: {used} of {total} tokens',

  // Workspace
  'workspace.switchWorkspace': 'Switch workspace',
  'workspace.addWorkspace': 'Add workspace',
  'workspace.removeWorkspace': 'Remove workspace',
  'workspace.noWorkspaces': 'No workspaces',
  'workspace.selectWorkspace': 'Select a workspace',

  // UserMessage
  'userMessage.copy': 'Copy',
  'userMessage.copied': 'Copied',
  'userMessage.edit': 'Edit',

  // Markdown
  'markdown.copyCode': 'Copy code',

  // AgentMessage
  'agentMessage.copy': 'Copy',

  // StopReason
  'stopReason.end_turn': 'Reply complete',
  'stopReason.max_tokens': 'Reached token limit',
  'stopReason.max_turn_requests': 'Reached max turns',
  'stopReason.refusal': 'Request refused',
  'stopReason.cancelled': 'Cancelled',
  'stopReason.error': 'Agent work failed',

  // LoginDialog
  'login.ariaLabel': 'Login required',
  'login.title': 'Login Required',
  'login.description': 'You need to log in before creating a session. Please select an authentication method:',
  'login.authenticating': 'Authenticating...',
  'login.cancel': 'Cancel',
  'login.error': 'Authentication failed. Please try again.',
  'login.authenticate': 'Authenticate',
  'login.envVarOptional': '(optional)',
  'login.envVarSecretPlaceholder': 'Enter {label}',
  'login.methodTerminal': 'Terminal authentication',

  // FileTree
  'fileTree.title': 'Files',
  'fileTree.search': 'Search files',
  'fileTree.searchPlaceholder': 'Search files...',
  'fileTree.searchAriaLabel': 'Search files',
  'fileTree.empty': 'No files',

  // FileViewer
  'fileViewer.title': 'File Viewer',
  'fileViewer.loading': 'Loading...',
  'fileViewer.loadingMonaco': 'Loading editor...',
  'fileViewer.error': 'Failed to load file',
  'fileViewer.close': 'Close',
  'fileViewer.closeAll': 'Close all',
  'fileViewer.noFile': 'No file open',
  'fileViewer.monacoRequired': 'monaco-editor is required for file viewing',

  // Settings
  'settings.title': 'Settings',
  'settings.openSettings': 'Settings',
  'settings.theme': 'Theme',
  'settings.themeDark': 'Dark',
  'settings.themeLight': 'Light',
  'settings.language': 'Language',

  // SettingsView
  'settingsView.title': 'Settings',
  'settingsView.back': 'Back to Session',
  'settingsView.sectionAppearance': 'Appearance',
  'settingsView.sectionAgents': 'Agents',
  'settingsView.theme': 'Theme',
  'settingsView.themeDark': 'Dark',
  'settingsView.themeLight': 'Light',
  'settingsView.language': 'Language',
  'settingsView.langEnglish': 'English',
  'settingsView.langChinese': '中文',

  // KeyboardShortcutsView (the keyboard shortcuts section inside SettingsView)
  'settingsView.sectionShortcuts': 'Keyboard Shortcuts',
  'settingsView.shortcutsSearch': 'Search shortcuts',
  'settingsView.shortcutsSearchAriaLabel': 'Search shortcuts',
  'settingsView.shortcutsRecording': 'Press a key combination…',
  'settingsView.shortcutsRecordingHint': 'Esc to cancel',
  'settingsView.shortcutsConflict': 'Conflicts with "{{name}}"',
  'settingsView.shortcutsReset': 'Reset to default',
  'settingsView.shortcutsResetAriaLabel': 'Reset shortcut to default',
  'settingsView.shortcutsResetAll': 'Reset all to defaults',
  'settingsView.shortcutsEmpty': 'No matching shortcuts',
  'settingsView.shortcutsUncategorized': 'Other',

  'agentsView.title': 'Agents',
  'agentsView.empty': 'No agents configured',
  'agentsView.name': 'Name',
  'agentsView.namePlaceholder': 'Agent name',
  'agentsView.transport': 'Transport',
  'agentsView.protocol': 'ACP version',
  'agentsView.transportUrl': 'URL',
  'agentsView.transportUrlPlaceholder': 'ws://127.0.0.1:3100',
  'agentsView.transportCommand': 'Command',
  'agentsView.transportCommandPlaceholder': 'opencode',
  'agentsView.args': 'Arguments',
  'agentsView.argsPlaceholder': 'acp',
  'agentsView.add': 'Add agent',
  'agentsView.adding': 'Adding…',
  'agentsView.remove': 'Remove',
  'agentsView.removeAriaLabel': 'Remove agent',
  'agentsView.builtin': 'Built-in',
  'agentsView.statusConnected': 'Connected',
  'agentsView.statusConnecting': 'Connecting…',
  'agentsView.statusDisconnected': 'Disconnected',
  'agentsView.statusError': 'Error',
  'agentsView.addError': 'Failed to add agent',

  // Sidebar
  'sidebar.noWorkspace': 'Select a workspace',
  'sidebar.navAriaLabel': 'Sidebar navigation',
  'sidebar.navSessions': 'Sessions',
  'sidebar.navSkills': 'Skills',
  'sidebar.navNewSession': 'New session',

  // NewSessionView
  'newSession.ariaLabel': 'New session',
  'newSession.title': 'How can I help today?',
  'newSession.subtitle': 'Start a new conversation',
  'newSession.placeholder': 'Ask anything… (Enter to send, Shift+Enter for a new line)',
  'newSession.send': 'Send',
  'newSession.sendAriaLabel': 'Send message',
  'newSession.creating': 'Creating…',
  'newSession.selectWorkspace': 'Workspace',
  'newSession.selectWorkspacePlaceholder': 'Select workspace',
  'newSession.selectAgent': 'Agent',
  'newSession.noWorkspaces': 'Add a workspace to get started',
  'newSession.noAgents': 'No agents configured. Add an agent in Settings to start a conversation.',
  'newSession.addAgent': 'Add agent',
  'newSession.pickFolder': 'Choose a folder…',
  'newSession.selectModel': 'Model',
  'newSession.selectMode': 'Mode',

  // SkillView
  'skillView.ariaLabel': 'Skills',
  'skillView.title': 'Skills',
  'skillView.searchPlaceholder': 'Search skills...',
  'skillView.searchAriaLabel': 'Search skills',
  'skillView.empty': 'No skills available',
  'skillView.noMatch': 'No matching skills',
  'skillView.loading': 'Loading skills…',
  'skillView.loadError': 'Failed to load skills',
  'skillView.userScope': 'User Skills',
  'skillView.userScopeAriaLabel': 'User skills',
  'skillView.projectScopeAriaLabel': '{{cwd}} skills',
  // Shortcuts (menu labels)
  'shortcuts.newSession': 'New Session',
  'shortcuts.skills': 'Skills',
  'shortcuts.settings': 'Settings',
  'shortcuts.file': 'File',
};
