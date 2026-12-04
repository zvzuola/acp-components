import type { WithMetadata } from './domain';

/** Host implementations enforce their workspace, permission and sandbox policy. */
export interface HostRequestContext {
  agentId: string;
  sessionId?: string;
  requestId?: string | number | null;
  signal: AbortSignal;
}

export interface HostFileSystem {
  readFileContent(path: string, context?: HostRequestContext): Promise<string>;
  writeFileContent?(path: string, content: string, context?: HostRequestContext): Promise<void>;
}

export interface HostTerminalExit extends WithMetadata {
  exitCode?: number | null;
  signal?: string | null;
}

/** A host-owned v1 terminal. Release must dispose its resources. */
export interface HostTerminal {
  output(context: HostRequestContext): Promise<WithMetadata & { output: string; truncated: boolean; exitStatus?: HostTerminalExit | null }>;
  waitForExit(context: HostRequestContext): Promise<HostTerminalExit>;
  kill(context: HostRequestContext): Promise<void>;
  release(): Promise<void>;
}

export interface HostTerminalOptions extends WithMetadata {
  command: string;
  args?: string[];
  env?: Array<{ name: string; value: string }>;
  cwd?: string | null;
  outputByteLimit?: number | null;
}

export interface HostFormRequest extends WithMetadata {
  message: string;
  /** The protocol-validated form schema, including future property variants. */
  schema: Record<string, unknown>;
  toolCallId?: string | null;
}

export interface HostUrlRequest extends WithMetadata {
  message: string;
  url: string;
  elicitationId: string;
  toolCallId?: string | null;
}

export type HostElicitationResult = WithMetadata & (
  | { action: 'accept'; content?: Record<string, string | number | boolean | string[]> | null }
  | { action: 'decline' }
  | { action: 'cancel' }
);

export interface HostDialogs {
  elicitForm?(request: HostFormRequest, context: HostRequestContext): Promise<HostElicitationResult>;
  elicitUrl?(request: HostUrlRequest, context: HostRequestContext): Promise<HostElicitationResult>;
  completeElicitation?(elicitationId: string, context: HostRequestContext): Promise<void>;
}

/** Runtime services supplied by Platform, never by serializable AgentConfig. */
export interface AcpHost {
  fs?: HostFileSystem;
  terminal?: { create(options: HostTerminalOptions, context: HostRequestContext): Promise<HostTerminal> };
  dialogs?: HostDialogs;
}
