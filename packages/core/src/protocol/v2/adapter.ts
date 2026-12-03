import * as acp from '@agentclientprotocol/sdk/experimental/v2/unstable';
import type { AuthMethod, ClientCapabilities, ContentBlock, Implementation, SessionSetup, SessionCreated } from '../../types';
import type {
  NormalizedInitializeResult,
  NormalizedPermissionRequest,
  PermissionHandler,
  ProtocolAdapter,
  SessionEventHandler,
  SessionUpdateHandler,
  V2ClientOptions,
} from '../types';
import { normalizeCapabilities, normalizeCommands, normalizeConfigOptions, normalizeToolCall, normalizeUpdate } from './normalize';

export interface V2AdapterOptions {
  stream: acp.Stream;
  onSessionUpdate: SessionUpdateHandler;
  onSessionEvent?: SessionEventHandler;
  onPermission: PermissionHandler;
  clientOptions?: V2ClientOptions;
}

type V2Connection = acp.ClientConnection;
type V2Context = V2Connection['agent'];

function normalizeAuthMethods(methods: acp.AuthMethod[] | undefined): AuthMethod[] {
  return (methods ?? []).map((method) => {
    const common = {
      id: method.methodId,
      name: method.name,
      description: typeof method.description === 'string' ? method.description : undefined,
      _meta: method._meta && typeof method._meta === 'object' && !Array.isArray(method._meta) ? Object.fromEntries(Object.entries(method._meta)) : undefined,
    };
    if (acp.AuthMethod.isTerminal(method)) {
      return {
        type: 'terminal' as const,
        ...common,
        args: method.args,
        env: method.env && Object.fromEntries(method.env.map(({ name, value }) => [name, value])),
      };
    }
    if (acp.AuthMethod.isAgent(method)) {
      return { type: 'agent' as const, ...common };
    }
    return { ...method, ...common, type: method.type };
  });
}

function toV2Capabilities(value: ClientCapabilities | undefined): acp.ClientCapabilities {
  if (!value) {
    return {};
  }
  return {
    auth: value.auth ? { terminal: value.auth.terminal ? {} : undefined } : undefined,
    _meta: value._meta,
  };
}

export function toV2McpServers(value: unknown[] | undefined): acp.McpServer[] {
  return (value ?? []).map((item) => {
    if (!item || typeof item !== 'object') throw new TypeError('Invalid MCP server configuration');
    const source = item as Record<string, unknown>;
    const type = source.type;
    if (type === 'sse') {
      throw new TypeError('MCP SSE servers are not supported by ACP v2');
    }

    // The public core API still accepts the v1 MCP shape, which had no
    // discriminator. Only an omitted discriminator is eligible for that
    // compatibility conversion; an explicit null is malformed v2 input.
    if (type === 'stdio' || (type === undefined && typeof source.command === 'string')) {
      if (typeof source.name !== 'string' || typeof source.command !== 'string') {
        throw new TypeError('ACP v2 stdio MCP server requires name and command');
      }
      const env = source.env;
      if (source.args !== undefined && !Array.isArray(source.args)) {
        throw new TypeError('ACP v2 stdio MCP server args must be an array');
      }
      if (Array.isArray(source.args) && source.args.some((arg) => typeof arg !== 'string')) {
        throw new TypeError('ACP v2 stdio MCP server args must contain only strings');
      }
      if (Array.isArray(env) && env.some((entry) => !entry || typeof entry !== 'object'
        || typeof (entry as Record<string, unknown>).name !== 'string'
        || typeof (entry as Record<string, unknown>).value !== 'string')) {
        throw new TypeError('ACP v2 stdio MCP server env must contain name/value strings');
      }
      return {
        ...source,
        type: 'stdio',
        args: Array.isArray(source.args) ? source.args : undefined,
        env: Array.isArray(env)
          ? env
          : env && typeof env === 'object'
            ? Object.entries(env as Record<string, unknown>).map(([name, raw]) => {
              if (typeof raw !== 'string') {
                throw new TypeError(`ACP v2 stdio MCP environment value must be a string: ${name}`);
              }
              return { name, value: raw };
            })
            : undefined,
      } as acp.McpServer;
    }

    if (type === 'http') {
      if (typeof source.name !== 'string' || typeof source.url !== 'string') {
        throw new TypeError('ACP v2 HTTP MCP server requires name and url');
      }
      if (source.headers !== undefined && !Array.isArray(source.headers)) {
        throw new TypeError('ACP v2 HTTP MCP server headers must be an array');
      }
      if (Array.isArray(source.headers) && source.headers.some((entry) => !entry || typeof entry !== 'object'
        || typeof (entry as Record<string, unknown>).name !== 'string'
        || typeof (entry as Record<string, unknown>).value !== 'string')) {
        throw new TypeError('ACP v2 HTTP MCP server headers must contain name/value strings');
      }
      return { ...source, type: 'http', headers: source.headers } as acp.McpServer;
    }

    if (type === 'acp') {
      if (typeof source.name !== 'string' || typeof source.serverId !== 'string') {
        throw new TypeError('ACP v2 ACP MCP server requires name and serverId');
      }
      return source as acp.McpServer;
    }

    if (typeof type === 'string') {
      // Unknown discriminators are valid extension/future variants. Preserve
      // their payload instead of demoting them to a known variant.
      return source as acp.McpServer;
    }
    throw new TypeError('ACP v2 MCP server requires a type discriminator');
  });
}

export function toV2Content(value: ContentBlock[]): acp.ContentBlock[] {
  return value.map((block): acp.ContentBlock => {
    if (block.type === 'unknown') throw new TypeError('Use the native protocol API to send unknown content');
    return block;
  });
}

function normalizeSessionResponse(value: acp.NewSessionResponse | acp.ResumeSessionResponse | acp.SetSessionConfigOptionResponse): SessionSetup {
  return {
    _meta: value._meta,
    configOptions: normalizeConfigOptions(value.configOptions ?? []),
    availableCommands: normalizeCommands('availableCommands' in value ? value.availableCommands ?? [] : []),
    raw: { protocolVersion: 2, value },
  };
}

function asExtensionMethod(method: string): `_${string}` {
  if (!method.startsWith('_')) {
    throw new Error(`ACP v2 extension methods must start with _: ${method}`);
  }
  return method as `_${string}`;
}

export class V2Adapter implements ProtocolAdapter {
  readonly version = 2 as const;
  private readonly connection: V2Connection;
  private readonly context: V2Context;
  private readonly clientOptions?: V2ClientOptions;
  private readonly sessionStates = new Map<string, string>();
  private initializeResponse: acp.InitializeResponse | null = null;
  private readonly pendingPrompts = new Map<string, number>();
  private readonly idleWaiters = new Map<string, Set<{ resolve: () => void; reject: (error: Error) => void }>>();
  private terminalAuthMethodIds = new Set<string>();
  private agentAuthMethodIds = new Set<string>();
  private hasAuthMethods = false;

  constructor(options: V2AdapterOptions) {
    const publish = (params: acp.UpdateSessionNotification) => {
      const notification = { ...params, protocolVersion: 2 as const };
      options.onSessionEvent?.({ sessionId: notification.sessionId, update: normalizeUpdate(notification.update), raw: { protocolVersion: 2, value: notification } });
      options.onSessionUpdate(notification);
    };
    const app = acp
      .client({ name: 'acp-components-client' })
      .onNotification(acp.methods.client.session.update, (ctx) => {
        const notification = ctx.params;
        if (acp.SessionUpdate.isStateUpdate(notification.update)) {
          this.sessionStates.set(notification.sessionId, notification.update.state);
          if (acp.StateUpdate.isIdle(notification.update)) {
            const waiters = this.idleWaiters.get(notification.sessionId);
            this.idleWaiters.delete(notification.sessionId);
            for (const waiter of waiters ?? []) waiter.resolve();
          }
        }
        publish(notification);
      })
      .onRequest(acp.methods.client.session.requestPermission, (ctx) => {
        const request = ctx.params;
        const subject = request.subject ?? undefined;
        const subjectToolCall = subject && acp.RequestPermissionSubject.isToolCall(subject) ? subject.toolCall : undefined;
        const command = subject && acp.RequestPermissionSubject.isCommand(subject) ? subject : undefined;
        if (subjectToolCall) {
          publish({
            sessionId: request.sessionId,
            update: { ...subjectToolCall, sessionUpdate: 'tool_call_update' },
          });
        }
        const toolCall = subjectToolCall
          ? {
            ...subjectToolCall,
            title: subjectToolCall.title ?? request.title,
            kind: subjectToolCall.kind ?? 'other',
            status: subjectToolCall.status ?? 'pending',
            content: subjectToolCall.content ?? [],
            locations: subjectToolCall.locations ?? [],
          }
          : {
            toolCallId: command?.toolCallId ?? `permission-${ctx.requestId}`,
            title: command?.command ?? request.title,
            kind: command ? 'execute' : 'other',
            rawInput: command ? { command: command.command, cwd: command.cwd } : undefined,
          };
        const normalized: NormalizedPermissionRequest = {
          sessionId: request.sessionId,
          title: request.title,
          description: request.description ?? undefined,
          subject: subject ? {
            type: subject.type,
            command: command?.command,
            cwd: command?.cwd,
            toolCallId: command?.toolCallId ?? subjectToolCall?.toolCallId,
            terminalId: command?.terminalId,
          } : undefined,
          toolCall: normalizeToolCall(toolCall),
          options: request.options,
          _meta: request._meta,
        };
        return options.onPermission(normalized, ctx.signal);
      });
    this.clientOptions = options.clientOptions;
    this.clientOptions?.configureApp?.(app);
    this.connection = app.connect(options.stream);
    this.context = this.connection.agent;
    this.signal.addEventListener('abort', () => {
      this.sessionStates.clear();
      for (const sessionId of this.idleWaiters.keys()) this.rejectIdleWaiters(sessionId);
    }, { once: true });
  }

  get signal(): AbortSignal {
    return this.connection.signal;
  }

  get v2(): acp.ClientContext {
    return this.context;
  }

  get v2Capabilities(): acp.AgentCapabilities | null {
    return this.initializeResponse?.capabilities ?? null;
  }

  async initialize(clientInfo?: Implementation, clientCapabilities?: ClientCapabilities): Promise<NormalizedInitializeResult> {
    const hostCapabilities = this.clientOptions?.capabilities;
    const auth = { ...toV2Capabilities(clientCapabilities).auth, ...hostCapabilities?.auth };
    const response = await this.context.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      info: clientInfo ?? { name: 'acp-components-client', version: '0.1.0' },
      capabilities: { ...hostCapabilities, auth },
    });
    if (response.protocolVersion !== acp.PROTOCOL_VERSION || !response.info) {
      throw new Error(`Unsupported ACP protocol version in v2 initialize response: ${String(response.protocolVersion)}`);
    }
    this.initializeResponse = response;
    this.terminalAuthMethodIds = new Set(
      (response.authMethods ?? [])
        .filter((method) => method.type === 'terminal')
        .map((method) => method.methodId),
    );
    this.agentAuthMethodIds = new Set(
      (response.authMethods ?? [])
        .filter((method) => method.type === 'agent')
        .map((method) => method.methodId),
    );
    this.hasAuthMethods = (response.authMethods?.length ?? 0) > 0;
    return {
      protocolVersion: 2,
      agentInfo: response.info,
      capabilities: normalizeCapabilities(response.capabilities, this.hasAuthMethods),
      authMethods: normalizeAuthMethods(response.authMethods),
      _meta: response._meta,
      hasSession: response.capabilities?.session != null,
      raw: { protocolVersion: 2, value: response },
    };
  }

  newSession(cwd: string, mcpServers: unknown[] = []): Promise<SessionCreated> {
    return this.context.request(acp.methods.agent.session.new, { cwd, mcpServers: this.prepareMcpServers(mcpServers) })
      .then((value) => ({ ...normalizeSessionResponse(value), sessionId: value.sessionId }));
  }

  forkSession(sessionId: string, cwd: string, mcpServers: unknown[] = []): Promise<SessionCreated> {
    return this.context.request(acp.methods.agent.session.fork, { sessionId, cwd, mcpServers: this.prepareMcpServers(mcpServers) })
      .then((value) => ({ ...normalizeSessionResponse(value), sessionId: value.sessionId }));
  }

  hasPendingPrompt(sessionId: string): boolean {
    return this.pendingPrompts.has(sessionId);
  }

  isSessionRunning(sessionId: string): boolean {
    const state = this.sessionStates.get(sessionId);
    return state === 'running' || state === 'requires_action';
  }

  waitUntilIdle(sessionId: string): Promise<void> {
    if (this.signal.aborted) return Promise.reject(new Error('ACP connection closed before idle was confirmed'));
    const state = this.sessionStates.get(sessionId);
    if (state === 'idle' || state === undefined) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const waiters = this.idleWaiters.get(sessionId) ?? new Set();
      waiters.add({ resolve, reject });
      this.idleWaiters.set(sessionId, waiters);
    });
  }

  async prompt(sessionId: string, prompt: ContentBlock[]): Promise<acp.PromptResponse> {
    this.pendingPrompts.set(sessionId, (this.pendingPrompts.get(sessionId) ?? 0) + 1);
    try {
      return await this.context.request(acp.methods.agent.session.prompt, { sessionId, prompt: toV2Content(prompt) });
    } finally {
      const count = (this.pendingPrompts.get(sessionId) ?? 1) - 1;
      if (count) this.pendingPrompts.set(sessionId, count);
      else this.pendingPrompts.delete(sessionId);
    }
  }

  async cancel(sessionId: string): Promise<void> {
    await this.context.notify(acp.methods.agent.session.cancel, { sessionId });
  }

  listSessions(cursor?: string, cwd?: string): Promise<acp.ListSessionsResponse> {
    return this.context.request(acp.methods.agent.session.list, { cursor: cursor ?? null, cwd: cwd ?? null });
  }

  resumeSession(sessionId: string, cwd: string, mcpServers: unknown[] = [], replayFromStart = false): Promise<SessionSetup> {
    this.sessionStates.set(sessionId, 'unconfirmed');
    return this.context.request(acp.methods.agent.session.resume, {
      sessionId,
      cwd,
      mcpServers: this.prepareMcpServers(mcpServers),
      ...(replayFromStart ? { replayFrom: { type: 'start' } } : {}),
    }).then(normalizeSessionResponse);
  }

  setSessionConfigOption(sessionId: string, configId: string, value: string | boolean): Promise<SessionSetup> {
    if (typeof value === 'boolean') {
      return this.context.request(acp.methods.agent.session.setConfigOption, {
        sessionId, configId, type: 'boolean', value,
      }).then(normalizeSessionResponse);
    }
    return this.context.request(acp.methods.agent.session.setConfigOption, {
      sessionId, configId, type: 'id', value,
    }).then(normalizeSessionResponse);
  }

  async closeSession(sessionId: string): Promise<acp.CloseSessionResponse> {
    const response = await this.context.request(acp.methods.agent.session.close, { sessionId });
    this.rejectIdleWaiters(sessionId);
    this.sessionStates.delete(sessionId);
    return response;
  }

  async deleteSession(sessionId: string): Promise<acp.DeleteSessionResponse> {
    const response = await this.context.request(acp.methods.agent.session.delete, { sessionId });
    this.rejectIdleWaiters(sessionId);
    this.sessionStates.delete(sessionId);
    return response;
  }

  login(methodId: string): Promise<acp.LoginAuthResponse> {
    if (this.terminalAuthMethodIds.has(methodId)) {
      return Promise.reject(new Error('ACP v2 terminal authentication must be run by the host process, not auth/login'));
    }
    if (!this.agentAuthMethodIds.has(methodId)) {
      return Promise.reject(new Error(`ACP v2 auth method is not an agent login method: ${methodId}`));
    }
    return this.context.request(acp.methods.agent.auth.login, { methodId });
  }

  logout(): Promise<unknown> {
    if (!this.hasAuthMethods) {
      return Promise.reject(new Error('ACP v2 auth/logout is unavailable without advertised auth methods'));
    }
    return this.context.request(acp.methods.agent.auth.logout, {});
  }

  extMethod(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.context.request<Record<string, unknown>, Record<string, unknown>>(asExtensionMethod(method), params);
  }

  async extNotification(method: string, params: Record<string, unknown>): Promise<void> {
    await this.context.notify(asExtensionMethod(method), params);
  }

  close(): void {
    this.connection.close();
  }

  private prepareMcpServers(servers: unknown[]): acp.McpServer[] {
    const normalized = toV2McpServers(servers);
    acp.assertSupportedMcpServers(normalized, this.v2Capabilities?.session?.mcp);
    return normalized;
  }

  private rejectIdleWaiters(sessionId: string): void {
    const waiters = this.idleWaiters.get(sessionId);
    this.idleWaiters.delete(sessionId);
    for (const waiter of waiters ?? []) waiter.reject(new Error('ACP session closed before idle was confirmed'));
  }
}
