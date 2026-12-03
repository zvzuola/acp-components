import type * as V1 from '@agentclientprotocol/sdk/unstable';
import type * as V2 from '@agentclientprotocol/sdk/experimental/v2/unstable';
import type { ClientCapabilities, ContentBlock, Implementation, InitializeResult, McpServer, PermissionOption,
  PermissionResponse, PromptResult, SessionCreated, SessionEvent, SessionPage, SessionSetup,
  ToolCallUpdate, WithMetadata } from '../types';

export type AcpProtocolVersion = 1 | 2;
/** Explicit wire protocol selection; connections never probe or downgrade. */
export type AcpProtocolPreference = 'v1' | 'v2';

export interface V1ClientOptions {
  capabilities?: V1.ClientCapabilities;
  configureApp?: (app: V1.ClientApp) => void;
}

export interface V2ClientOptions {
  /** Advertise only the features the host handles. */
  capabilities?: V2.ClientCapabilities;
  /** Register host-specific handlers before each v2 connection opens. */
  configureApp?: (app: V2.ClientApp) => void;
}

/** The JSON-RPC stream shared by all transports and protocol adapters. */
export interface AcpWireStream {
  writable: WritableStream<unknown>;
  readable: ReadableStream<unknown>;
}

export interface NormalizedInitializeResult extends InitializeResult {
  hasSession?: boolean;
}

export interface NormalizedPermissionRequest {
  sessionId: string;
  title: string;
  description?: string;
  toolCall: ToolCallUpdate;
  subject?: {
    type: string;
    command?: string;
    cwd?: string;
    toolCallId?: string | null;
    terminalId?: string | null;
  };
  options: PermissionOption[];
  _meta?: Record<string, unknown> | null;
}

export type ProtocolSessionNotification = {
  sessionId: string;
  update: V1.SessionNotification['update'];
  protocolVersion: 1;
  _meta?: Record<string, unknown> | null;
} | {
  sessionId: string;
  update: V2.SessionUpdate;
  protocolVersion: 2;
  _meta?: Record<string, unknown> | null;
};

export interface ProtocolAdapter {
  readonly version: AcpProtocolVersion;
  readonly signal: AbortSignal;
  readonly v2?: V2.ClientContext;
  readonly v2Capabilities?: V2.AgentCapabilities | null;
  hasPendingPrompt?(sessionId: string): boolean;
  isSessionRunning?(sessionId: string): boolean;
  waitUntilIdle?(sessionId: string): Promise<void>;

  initialize(
    clientInfo?: Implementation,
    clientCapabilities?: ClientCapabilities,
  ): Promise<NormalizedInitializeResult>;

  newSession(cwd: string, mcpServers?: McpServer[]): Promise<SessionCreated>;
  forkSession(sessionId: string, cwd: string, mcpServers?: McpServer[]): Promise<SessionCreated>;
  prompt(sessionId: string, prompt: ContentBlock[]): Promise<PromptResult>;
  cancel(sessionId: string): Promise<void>;
  listSessions(cursor?: string, cwd?: string): Promise<SessionPage>;
  resumeSession(sessionId: string, cwd: string, mcpServers?: McpServer[], replayFromStart?: boolean): Promise<SessionSetup>;
  setSessionConfigOption(sessionId: string, configId: string, value: string | boolean): Promise<SessionSetup>;
  closeSession(sessionId: string): Promise<WithMetadata>;
  deleteSession(sessionId: string): Promise<WithMetadata>;
  login(methodId: string): Promise<WithMetadata>;
  logout(): Promise<unknown>;
  extMethod(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>>;
  extNotification(method: string, params: Record<string, unknown>): Promise<void>;
  close(): void;
}

export type SessionUpdateHandler = (notification: ProtocolSessionNotification) => void;
export type SessionEventHandler = (event: SessionEvent) => void;

export type PermissionHandler = (
  request: NormalizedPermissionRequest,
  signal?: AbortSignal,
) => Promise<PermissionResponse>;
