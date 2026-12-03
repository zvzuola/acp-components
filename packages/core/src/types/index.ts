import type {
  ContentBlock,
  SessionId,
  SessionInfo,
  StopReason,
  ToolCall,
  ToolCallUpdate,
  ToolCallContent,
  Implementation,
  AgentCapabilities,
  SessionUpdate,
  PermissionOption,
  ClientCapabilities,
  PlanEntry,
  AvailableCommand,
  PromptResponse,
  UsageUpdate,
  SessionConfigOption,
  PromptCapabilities,
  SessionConfigSelectOptions,
  SessionConfigSelectGroup,
  ToolCallLocation,
  ToolKind,
} from '@agentclientprotocol/sdk/unstable';
import type { AuthMethod as SdkAuthMethod } from '@agentclientprotocol/sdk/unstable';
export { RequestError } from '@agentclientprotocol/sdk/unstable';
import type { AcpTransport } from '../transport/types';
import type { AcpProtocolVersion, V2ClientOptions } from '../protocol/types';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type ForegroundState = 'idle' | 'running' | 'requires_action' | 'unknown' | 'unconfirmed';
export type PromptReceipt = import('@agentclientprotocol/sdk/experimental/v2/unstable').PromptResponse;
export type PromptResult = PromptResponse | PromptReceipt;
export type SubmissionState =
  | { status: 'pending' }
  | { status: 'accepted'; receipt: PromptReceipt; echoed: boolean }
  | { status: 'disconnected'; receipt?: PromptReceipt }
  | { status: 'completed'; response: PromptResponse }
  | { status: 'failed'; error: string }
  | { status: 'cancelled' };

export interface PromptSubmission {
  id: string;
  content: ContentBlock[];
  state: SubmissionState;
}

export type MessagePart =
  | { type: 'content'; content: ContentBlock[] }
  | { type: 'thought'; thought: ContentBlock[]; expanded?: boolean }
  | { type: 'tool_calls'; toolCalls: ToolCallState[] }
  | { type: 'plan'; plan: PlanEntry[]; planId?: string; markdown?: string; path?: string | null }
  | { type: 'notice'; title: string; description?: string | null };

export interface Message {
  id: string;
  role: 'user' | 'agent' | 'system';
  parts: MessagePart[];
  timestamp: number;
  stopReason?: StopReason;
  /** Original agent-owned v2 ID; `id` is namespaced by entity type. */
  protocolMessageId?: string;
  _meta?: Record<string, unknown> | null;
}

/**
 * A prompt the user submitted while the agent was still streaming. Held in a
 * per-session FIFO and sent (in order) once the current turn ends. Queued
 * messages are NOT part of `messages` — they become user messages only when
 * actually sent.
 */
export interface QueuedMessage {
  id: string;
  content: ContentBlock[];
  queuedAt: number;
}

export interface ToolCallState extends ToolCall {
  /** UI-only expanded state — not sent over the wire */
  expanded?: boolean;
}

export interface Session extends SessionInfo {
  messages: Message[];
  isStreaming: boolean;
}

export interface AcpClientConfig {
  transport: TransportConfig;
  clientInfo?: Implementation;
}

export type TransportConfig =
  | { type: 'stdio'; command: string; args?: string[]; env?: Record<string, string> }
  | { type: 'http'; url: string; headers?: Record<string, string> }
  | { type: 'websocket'; url: string }
  | { type: 'custom'; transport: AcpTransport };

export interface SessionMeta {
  id: SessionId;
  title?: string;
  cwd: string;
  updatedAt?: string;
  agentId: string;
  loaded: boolean;
}

export interface AgentConfig {
  id: string;
  name: string;
  transport: TransportConfig;
  clientInfo?: Implementation;
  clientCapabilities?: ClientCapabilities;
  v2?: V2ClientOptions;
}

export interface AgentConnection {
  id: string;
  name: string;
  status: ConnectionStatus;
  agentInfo: Implementation | null;
  capabilities: AgentCapabilities | null;
  authMethods: AuthMethod[];
  /** Protocol version selected during initialization, when connected. */
  protocolVersion?: AcpProtocolVersion;
  hasSession?: boolean;
  /**
   * Agent-level cache of the most recently observed `configOptions`
   * (from NewSessionResponse / LoadSessionResponse / set_config_option).
   * Lets UI surfaces that don't yet have a sessionId (e.g. NewSessionView)
   * render model/mode selectors for this agent. May be empty before any
   * session has ever been created.
   */
  configOptions?: SessionConfigOption[];
}

/** Compatibility shape retained for hosts that expose environment-variable login. */
export interface AuthMethodEnvVar {
  type: 'env_var';
  id: string;
  name: string;
  description?: string;
  vars: Array<{
    name: string;
    label?: string;
    optional?: boolean;
    secret?: boolean;
  }>;
}

/** A forward-compatible v2 auth method that the legacy SDK type does not know. */
export interface AuthMethodExtension {
  type: string;
  id: string;
  name: string;
  description?: string;
  [key: string]: unknown;
}

export interface WorkspaceState {
  cwd: string;
  label?: string;
  sessions: Map<SessionId, SessionMeta>;
  sessionListCursors: Map<string, string>;
}

export interface PermissionRequest {
  id: string;
  sessionId: SessionId;
  toolCall: ToolCallUpdate;
  title?: string;
  description?: string;
  subject?: {
    type: string;
    command?: string;
    cwd?: string;
    toolCallId?: string | null;
    terminalId?: string | null;
  };
  options: Array<PermissionOption>;
  resolve: (optionId: string) => void;
  reject: () => void;
}

/** Agent-owned display terminal state from ACP v2. */
export interface AgentTerminalState {
  terminalId: string;
  command?: string | null;
  cwd?: string | null;
  outputBase64?: string | null;
  /** Metadata attached to the current replacement snapshot, when supplied. */
  outputMeta?: Record<string, unknown> | null;
  /** Decoded bytes for hosts that render a terminal transcript or emulator. */
  outputBytes?: Uint8Array;
  exitStatus?: Record<string, unknown> | null;
  outputChunks?: string[];
  _meta?: Record<string, unknown> | null;
}

export interface FileTreeNode {
  name: string;
  path: string;
  kind: 'file' | 'directory';
  children?: FileTreeNode[];
  /** Managed by fileTreeStore: whether this directory is expanded */
  expanded?: boolean;
  /** Managed by fileTreeStore: whether children have been loaded */
  loaded?: boolean;
  /** Platform-specific metadata (size, modified time, git status, etc.) */
  meta?: Record<string, unknown>;
}

/** Signature for a host-provided directory reader */
export type DirectoryReadHandler = (path: string) => Promise<FileTreeNode[]>;

/** Callbacks provided to the file watcher for reporting changes */
export interface FileTreeWatchCallbacks {
  /** Notify that a specific directory's contents changed */
  onDirectoryChanged: (cwd: string, dirPath: string) => void;
  /** Notify that an entire workspace needs refresh */
  onWorkspaceChanged: (cwd: string) => void;
}

/**
 * Handle returned by `Platform.watchFileTree` for per-workspace subscriptions.
 *
 * File-tree watching is per-workspace: a host typically opens one native watch
 * (e.g. an SSE stream / `fs.watch` / a Tauri event listener) per cwd. The host
 * creates the watcher once via `watchFileTree(callbacks)`, then the caller
 * subscribes each workspace as it appears and unsubscribes as it is removed,
 * finally calling `dispose()` to tear everything down.
 *
 * Each callback (`onDirectoryChanged` / `onWorkspaceChanged`) carries the cwd in
 * its payload, so the caller does not need to correlate subscriptions to events.
 */
export interface FileTreeWatcher {
  /** Begin watching a workspace cwd. Idempotent for the same cwd. */
  subscribe(cwd: string): void;
  /** Stop watching a workspace cwd. Idempotent / no-op if not subscribed. */
  unsubscribe(cwd: string): void;
  /** Stop all subscriptions and release resources. */
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Platform abstraction — atomic types consumed by the react-layer `Platform`
// interface (defined in `@acp-components/react`). core itself does not depend
// on React nor implement `Platform`; it only owns the shared primitive types
// so the interface and each host factory can compose them.
// ---------------------------------------------------------------------------

/** Host runtime kind */
export type PlatformKind = 'desktop' | 'web';

/** Operating system hint; `undefined` when the host cannot determine it */
export type PlatformOS = 'macos' | 'windows' | 'linux' | undefined;

/**
 * Async key-value storage. web wraps `localStorage`; tauri can back it with a
 * shell command or a settings file. `getItemSync` is optional and only used by
 * callers that need a synchronous read during React initialization (e.g.
 * locale detection); hosts that cannot provide it leave it undefined and
 * callers fall back to their own synchronous path.
 */
export interface PlatformStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  /** Optional synchronous read for init-time lookups; may be omitted. */
  getItemSync?(key: string): string | null;
}

/** Lifecycle status of an auto-updater */
export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'ready'
  | 'error';

/** Snapshot of the auto-updater's current state */
export interface UpdaterState {
  status: UpdaterStatus;
  /** Version available/installed, when known */
  version?: string;
  /** Error message when `status === 'error'` */
  error?: string;
  /** Download/install progress in the range 0..1, when applicable */
  progress?: number;
}

export type { ContentBlock, SessionId, SessionInfo, SessionUpdate, StopReason, ToolCall, ToolCallUpdate, ToolCallContent, Implementation, AgentCapabilities, PermissionOption, ClientCapabilities, PlanEntry, AvailableCommand, PromptResponse, UsageUpdate, SessionConfigOption, PromptCapabilities, SessionConfigSelectOptions, SessionConfigSelectGroup, ToolCallLocation, ToolKind };
export type AuthMethod = SdkAuthMethod | AuthMethodEnvVar | AuthMethodExtension;
