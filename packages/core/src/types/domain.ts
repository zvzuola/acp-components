/** Models shared by the client, stores and UI, independent of wire schemas. */
export type SessionId = string;
export type Metadata = Record<string, unknown>;
export interface WithMetadata { _meta?: Metadata | null }

export interface Implementation extends WithMetadata {
  name: string;
  version: string;
  title?: string | null;
}

export interface PromptCapabilities extends WithMetadata {
  image?: boolean;
  audio?: boolean;
  embeddedContext?: boolean;
  skill?: boolean;
  inlineSkills?: boolean;
}

export interface AgentCapabilities extends WithMetadata {
  sessionCapabilities?: Partial<Record<'list' | 'resume' | 'close' | 'delete' | 'fork' | 'archive' | 'status' | 'options' | 'title' | 'additionalDirectories' | 'systemPrompt', boolean>>;
  loadSession?: boolean;
  promptCapabilities?: PromptCapabilities;
  mcpCapabilities?: { stdio?: boolean; sse?: boolean; http?: boolean; acp?: boolean };
  auth?: { logout?: boolean; status?: boolean };
  providers?: boolean;
}

/** Host capability settings; protocol-specific extensions can use AgentConfig.v1/v2. */
export interface ClientCapabilities extends WithMetadata {
  auth?: { terminal?: boolean } & WithMetadata;
  /** @deprecated Use AgentConfig.v1.capabilities for client-owned v1 filesystem access. */
  fs?: WithMetadata & { readTextFile?: boolean; writeTextFile?: boolean };
  /** @deprecated Use AgentConfig.v1.capabilities for client-owned v1 terminals. */
  terminal?: boolean;
}

interface ContentAttributes extends WithMetadata {
  annotations?: (WithMetadata & { audience?: string[] | null; lastModified?: string | null; priority?: number | null }) | null;
}

export type UnknownVariant = { type: 'unknown'; originalType: string; data: unknown };

export type ContentBlock = ContentAttributes & (
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string; uri?: string | null }
  | { type: 'audio'; data: string; mimeType: string }
  | { type: 'resource_link'; uri: string; name: string; title?: string | null; description?: string | null; mimeType?: string | null; size?: number | null; icons?: Array<WithMetadata & { src: string; mimeType?: string | null; sizes?: string[] | null; theme?: string | null }> | null }
  | { type: 'resource'; resource: WithMetadata & { uri: string; mimeType?: string | null } & ({ text: string } | { blob: string }) }
  | { type: 'skill'; name: string }
  | UnknownVariant
);

export interface ToolCallLocation extends WithMetadata { path: string; line?: number | null }
export type ToolKind = string;
export interface DiffChange extends WithMetadata {
  operation: string;
  path?: string;
  oldPath?: string;
  fileType?: string | null;
  mimeType?: string | null;
}

export type ToolCallContent = WithMetadata & (
  | { type: 'content'; content: ContentBlock }
  | { type: 'diff'; path?: string; oldText?: string | null; newText?: string; changes?: DiffChange[]; patch?: (WithMetadata & { format: string; text: string }) | null }
  | { type: 'terminal'; terminalId: string }
  | { type: 'session'; sessionId: SessionId }
  | UnknownVariant
);

export interface ToolCall extends WithMetadata {
  toolCallId: string;
  title: string;
  name?: string | null;
  kind?: ToolKind;
  status?: string;
  content?: ToolCallContent[];
  locations?: ToolCallLocation[];
  rawInput?: unknown;
  rawOutput?: unknown;
  canCancel?: boolean;
}

export type ToolCallUpdate = { toolCallId: string } & {
  [K in Exclude<keyof ToolCall, 'toolCallId'>]?: ToolCall[K] | null;
};

export interface PermissionOption extends WithMetadata { optionId: string; name: string; kind: string }
export interface PermissionResponse extends WithMetadata {
  outcome: { outcome: 'selected'; optionId: string } | { outcome: 'cancelled' };
}

/** Host-provided environment-variable authentication. */
export interface AuthMethodEnvVar {
  type: 'env_var';
  id: string;
  name: string;
  description?: string;
  vars: Array<{ name: string; label?: string; optional?: boolean; secret?: boolean }>;
}

/** An authentication method, including host and vendor extensions. */
export interface AuthMethodExtension extends WithMetadata {
  type: string;
  id: string;
  name: string;
  description?: string;
  [key: string]: unknown;
}

export type AuthMethod = AuthMethodEnvVar | AuthMethodExtension;

export interface PlanEntry extends WithMetadata { content: string; priority: string; status: string }
export interface AvailableCommand extends WithMetadata {
  name: string;
  description: string;
  type?: string;
  path?: string | null;
  input?: (WithMetadata & { hint: string }) | null;
}

export interface SessionConfigSelectOption extends WithMetadata { value: string; name: string; description?: string | null }
export interface SessionConfigSelectGroup extends WithMetadata { group: string; name: string; options: SessionConfigSelectOption[] }
export type SessionConfigSelectOptions = SessionConfigSelectOption[] | SessionConfigSelectGroup[];
export type SessionConfigOption = WithMetadata & { id: string; name: string; description?: string | null; category?: string | null } & (
  | { type: 'select'; currentValue: string; options: SessionConfigSelectOptions }
  | { type: 'boolean'; currentValue: boolean }
);

export interface SessionInfo extends WithMetadata {
  sessionId: SessionId;
  cwd: string;
  title?: string | null;
  updatedAt?: string | null;
  additionalDirectories?: string[];
  archived?: boolean | null;
}

export interface SessionSetup extends WithMetadata {
  configOptions?: SessionConfigOption[] | null;
  availableCommands?: AvailableCommand[] | null;
  raw?: ProtocolSource;
}
export interface SessionCreated extends SessionSetup { sessionId: SessionId }
export interface SessionPage extends WithMetadata { sessions: SessionInfo[]; nextCursor?: string | null }

export type StopReason = string;
export interface TokenUsage extends WithMetadata {
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens?: number | null;
  cachedReadTokens?: number | null;
  cachedWriteTokens?: number | null;
}
export interface PromptResponse extends WithMetadata { stopReason: StopReason; usage?: TokenUsage | null }
export interface PromptReceipt extends WithMetadata { messageId: string }
export interface UsageUpdate extends WithMetadata { used: number; size: number; cost?: (WithMetadata & { amount: number; currency: string }) | null }

export interface ForegroundError { code?: number; message: string; data?: unknown }
export type BackgroundWork = WithMetadata & (
  | { type: 'terminal'; terminalId: string }
  | { type: 'tool_call'; toolCallId: string }
  | { type: 'subagent'; sessionId: SessionId }
  | UnknownVariant
);
export interface ForegroundActivity extends WithMetadata {
  state: string;
  stopReason?: StopReason | null;
  error?: ForegroundError | null;
  usage?: TokenUsage | null;
  /** null or absent means the agent did not report background work. */
  background?: BackgroundWork[] | null;
}
export interface Subagent extends WithMetadata {
  sessionId: SessionId;
  title?: string | null;
  description?: string | null;
  cwd?: string | null;
  additionalDirectories?: string[] | null;
  state?: ForegroundActivity | null;
  canCancel?: boolean;
}

export interface ProtocolSource { protocolVersion: 1 | 2; value: unknown }
export interface InitializeResult extends WithMetadata {
  protocolVersion: 1 | 2;
  agentInfo: Implementation;
  capabilities: AgentCapabilities | null;
  authMethods: AuthMethod[];
  raw: ProtocolSource;
}

export interface TerminalPatch extends WithMetadata {
  terminalId: string;
  command?: string | null;
  cwd?: string | null;
  outputBase64?: string | null;
  outputMeta?: Metadata | null;
  exitStatus?: (WithMetadata & { exitCode?: number | null; signal?: string | null }) | null;
  size?: (WithMetadata & { cols: number; rows: number }) | null;
  canCancel?: boolean;
}

export type SessionUpdate =
  | { type: 'message'; entity: 'user' | 'agent' | 'thought'; messageId: string; content?: ContentBlock[] | null; _meta?: Metadata | null }
  | { type: 'message_chunk'; entity: 'user' | 'agent' | 'thought'; messageId?: string; content: ContentBlock; replaceable?: boolean }
  | { type: 'tool_call'; toolCall: ToolCallUpdate; create: boolean; patchMetadata?: boolean }
  | { type: 'tool_content'; toolCallId: string; content: ToolCallContent }
  | { type: 'foreground'; activity: ForegroundActivity }
  | { type: 'plan'; planId?: string; entries: PlanEntry[]; markdown?: string; path?: string | null }
  | { type: 'plan_removed'; planId: string }
  | { type: 'terminal'; terminal: TerminalPatch }
  | { type: 'terminal_output'; terminalId: string; data: string }
  | { type: 'config'; options: SessionConfigOption[] }
  | { type: 'commands'; commands: AvailableCommand[] }
  | { type: 'usage'; usage: UsageUpdate; patch?: boolean }
  | { type: 'session_info'; title?: string | null; updatedAt?: string | null; _meta?: Metadata | null }
  | { type: 'notice'; title: string; description?: string | null; severity: string }
  | { type: 'subagent'; subagent: Subagent }
  | { type: 'unhandled'; name: string; data: unknown };

export interface SessionEvent {
  sessionId: SessionId;
  update: SessionUpdate;
  raw: ProtocolSource;
}

type NameValue = { name: string; value: string };
export type McpServer = WithMetadata & { name: string } & (
  | { type?: 'stdio'; command: string; args?: string[]; env?: NameValue[] | Record<string, string> }
  | { type: 'http' | 'sse'; url: string; headers?: NameValue[] }
  | { type: 'acp'; serverId: string }
);
