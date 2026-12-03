import type {
  AgentCapabilities,
  ClientCapabilities,
  Implementation,
  InitializeResult,
  ContentBlock,
  SessionCreated,
  SessionPage,
  SessionSetup,
  WithMetadata,
  PermissionResponse,
  McpServer,
} from '../types';
import { HttpTransport, WebSocketTransport } from '../transport';
import type { AcpTransport, StdioTransportOptions } from '../transport';
import type { ConnectionStatus, TransportConfig, PromptResult } from '../types';
import type { Skill } from '../store/skillStore';
import { ProtocolConnection } from '../protocol';
import type { AcpProtocolPreference, AcpProtocolVersion, NormalizedPermissionRequest, ProtocolSessionNotification } from '../protocol';
import type * as V2 from '@agentclientprotocol/sdk/experimental/v2/unstable';
import type { SessionEventHandler, V1ClientOptions, V2ClientOptions } from '../protocol/types';

export type { McpServer } from '../types';

/**
 * Host-injected factory that turns a stdio spawn config into a concrete
 * `AcpTransport`. core does not own a stdio spawn implementation (spawning a
 * child process is a host-native capability a browser cannot back), so a host
 * provides this via `Platform.process.createStdioTransport`; the React
 * `AcpProvider` resolves it and injects it through `createAcpProvider`. When
 * unset, a `{ type: 'stdio' }` config fails fast at connect time.
 */
export type StdioTransportFactory = (options: StdioTransportOptions) => AcpTransport;

/** Host-native runner for ACP v2 terminal authentication. */
export type TerminalAuthFactory = (options: {
  command: string;
  args?: string[];
  env?: Record<string, string>;
}) => Promise<void>;

export type SessionUpdateHandler = (update: ProtocolSessionNotification) => void;
export type PermissionHandler = (request: NormalizedPermissionRequest, signal?: AbortSignal) => Promise<PermissionResponse>;

/**
 * A skill entry already normalized to the core `Skill` shape, paired with the
 * source workspace root it was reported for (when the agent returns a
 * per-cwd grouped response).
 */
interface NormalizedSkillEntry {
  cwd?: string;
  skill: Skill;
}

/**
 * Pull skills out of an arbitrary `_acp/skills/list` response, preserving the
 * source `cwd` when the agent returns a per-workspace grouped result.
 *
 * Supported response shapes (most-specific first):
 *  1. Per-cwd grouped array: `[{ cwd: "/a", skills: [...] }, ...]` — emitted
 *     when `listSkills(cwds)` is called with one or more workspaces. Each
 *     skill is tagged with its entry's `cwd`.
 *  2. Bare flat array: `[skill, skill, ...]` (no `cwd` context).
 *  3. Enveloped: `{ skills: [...] }` or `{ data: [...] }`.
 *
 * Elements that are not skill records are dropped. Unknown fields are
 * tolerated by `normalizeSkill`.
 */
function extractSkillEntries(res: unknown): NormalizedSkillEntry[] {
  const arr = Array.isArray(res)
    ? res
    : Array.isArray((res as Record<string, unknown> | null | undefined)?.skills)
      ? (res as Record<string, unknown>).skills as unknown[]
      : Array.isArray((res as Record<string, unknown> | null | undefined)?.data)
        ? (res as Record<string, unknown>).data as unknown[]
        : [];

  const entries: NormalizedSkillEntry[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    // Per-cwd grouped entry: `{ cwd, skills: [...] }`. Detect by a `skills`
    // array (and a stringish `cwd`); the inner array is the real skill list.
    const inner = Array.isArray(rec.skills) ? rec.skills as unknown[] : null;
    if (inner) {
      const cwd = typeof rec.cwd === 'string' ? rec.cwd : undefined;
      for (const s of inner) {
        if (!s || typeof s !== 'object') continue;
        entries.push({ cwd, skill: normalizeSkill(s as Record<string, unknown>) });
      }
    } else {
      entries.push({ cwd: undefined, skill: normalizeSkill(rec) });
    }
  }
  return entries;
}

/**
 * Map an agent-provided skill record onto the core `Skill` shape. Accepts a few
 * common field aliases (`name`/`title`, `description`/`desc`) and tolerates
 * missing fields — only `id`/`name` are required on the output.
 */
function normalizeSkill(raw: Record<string, unknown>): Skill {
  const id = String(raw.id ?? raw.skillId ?? raw.name ?? '');
  const name = String(raw.name ?? raw.title ?? id);
  const description =
    raw.description != null ? String(raw.description)
      : raw.desc != null ? String(raw.desc)
        : undefined;
  const group = raw.group != null ? String(raw.group) : raw.source != null ? String(raw.source) : undefined;
  const iconName = raw.iconName != null ? String(raw.iconName) : raw.icon != null ? String(raw.icon) : undefined;
  const disabled = typeof raw.disabled === 'boolean' ? raw.disabled : undefined;
  const skill: Skill = { id, name };
  if (description !== undefined) skill.description = description;
  if (group !== undefined) skill.group = group;
  if (iconName !== undefined) skill.iconName = iconName;
  if (disabled !== undefined) skill.disabled = disabled;
  return skill;
}

function createTransport(
  config: TransportConfig,
  stdioFactory: StdioTransportFactory | null,
): AcpTransport {
  switch (config.type) {
    case 'stdio':
      if (!stdioFactory) {
        // No host stdio capability was injected (e.g. a web platform that cannot
        // spawn a process). Fail fast here rather than inside a baked-in spawn
        // — the host must provide `Platform.process.createStdioTransport`.
        throw new Error(
          'stdio transport requires a host-provided factory (Platform.process.createStdioTransport); none was injected.',
        );
      }
      return stdioFactory({ command: config.command, args: config.args, env: config.env });
    case 'http':
      return new HttpTransport({ url: config.url, headers: config.headers });
    case 'websocket':
      return new WebSocketTransport({ url: config.url });
    case 'custom':
      return config.transport;
    default:
      throw new Error(`Unsupported transport type: ${(config as TransportConfig).type}`);
  }
}

export class AcpClient {
  private connection: ProtocolConnection | null = null;
  private transport: AcpTransport | null = null;
  private _transportConfig: TransportConfig | null = null;
  private _status: ConnectionStatus = 'disconnected';
  private _agentInfo: Implementation | null = null;
  private _capabilities: AgentCapabilities | null = null;
  private _initialization: InitializeResult | null = null;
  private _hasSession = false;
  private _clientInfo: Implementation | undefined = undefined;
  private _clientCapabilities: ClientCapabilities | undefined = undefined;
  private v2Options?: V2ClientOptions;
  private v1Options?: V1ClientOptions;
  private protocolPreference: AcpProtocolPreference = 'v1';

  private sessionUpdateHandlers = new Set<SessionUpdateHandler>();
  private sessionEventHandlers = new Set<SessionEventHandler>();
  private permissionHandler: PermissionHandler | null = null;
  private statusHandlers = new Set<(status: ConnectionStatus) => void>();
  private closeHandlers = new Set<() => void>();
  private closeNotified = false;
  /**
   * Host-injected stdio transport factory (`Platform.process.createStdioTransport`).
   * Resolved by the React `AcpProvider` and injected before `connect()`. `null`
   * means the host cannot spawn a process — a `{ type: 'stdio' }` config then
   * throws in `createTransport`.
   */
  private stdioFactory: StdioTransportFactory | null = null;
  private terminalAuthFactory: TerminalAuthFactory | null = null;
  private authMethods: import('../types').AuthMethod[] = [];

  /**
   * Inject the host stdio transport factory. Called once by the provider before
   * connecting each agent; subsequent calls replace the previous factory (used
   * when the host swaps its `Platform` capability set at runtime).
   */
  setStdioTransportFactory(factory: StdioTransportFactory | null): void {
    this.stdioFactory = factory;
  }

  setTerminalAuthFactory(factory: TerminalAuthFactory | null): void {
    this.terminalAuthFactory = factory;
  }

  get status(): ConnectionStatus {
    return this._status;
  }

  get agentInfo(): Implementation | null {
    return this._agentInfo;
  }

  get capabilities(): AgentCapabilities | null {
    return this._capabilities;
  }

  /** Normalized initialization plus its unmodified, version-tagged source. */
  get initialization(): InitializeResult | null {
    return this._initialization;
  }

  get hasSession(): boolean {
    return this._hasSession;
  }

  get protocolVersion(): AcpProtocolVersion | null {
    return this.connection?.version ?? null;
  }

  get signal(): AbortSignal | undefined {
    return this.connection?.signal;
  }

  /** Native draft-v2 API, including typed requests for optional capabilities. */
  get v2(): V2.ClientContext | null {
    return this._status === 'connected' ? this.connection?.current.v2 ?? null : null;
  }

  get v2Capabilities(): V2.AgentCapabilities | null {
    return this._status === 'connected' ? this.connection?.current.v2Capabilities ?? null : null;
  }

  hasPendingPrompt(sessionId: string): boolean {
    return this.connection?.current.hasPendingPrompt?.(sessionId) ?? false;
  }

  isSessionRunning(sessionId: string): boolean {
    return this.connection?.current.isSessionRunning?.(sessionId) ?? false;
  }

  private setStatus(status: ConnectionStatus): void {
    this._status = status;
    for (const h of this.statusHandlers) h(status);
  }

  private notifyClosed(): void {
    if (this.closeNotified) return;
    this.closeNotified = true;
    this.setStatus('disconnected');
    for (const h of this.closeHandlers) h();
  }

  onStatusChange(handler: (status: ConnectionStatus) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  onClose(handler: () => void): () => void {
    this.closeHandlers.add(handler);
    return () => this.closeHandlers.delete(handler);
  }

  onSessionUpdate(handler: SessionUpdateHandler): () => void {
    this.sessionUpdateHandlers.add(handler);
    return () => this.sessionUpdateHandlers.delete(handler);
  }

  /** Version-independent events for stores and host UI. */
  onSessionEvent(handler: SessionEventHandler): () => void {
    this.sessionEventHandlers.add(handler);
    return () => this.sessionEventHandlers.delete(handler);
  }

  setPermissionHandler(handler: PermissionHandler): void {
    this.permissionHandler = handler;
  }

  async connect(config: TransportConfig, protocol: AcpProtocolPreference, v2?: V2ClientOptions, v1?: V1ClientOptions): Promise<void> {
    if (protocol !== 'v1' && protocol !== 'v2') throw new TypeError('Agent protocol must be explicitly set to v1 or v2');
    if (this._status === 'connecting') {
      return;
    }
    if (this.transport || this.connection) {
      this.disconnect();
    }
    this._transportConfig = config;
    this.v2Options = v2;
    this.v1Options = v1;
    this.protocolPreference = protocol;
    this.closeNotified = false;
    this.setStatus('connecting');
    this._agentInfo = null;
    this._capabilities = null;
    this._initialization = null;
    this._hasSession = false;
    this.authMethods = [];

    const openTransport = async (): Promise<import('../protocol').AcpWireStream> => {
      // Each connection owns a fresh transport and host process, when used.
      const previous = this.transport;
      this.transport = null;
      previous?.disconnect();
      const next = createTransport(config, this.stdioFactory);
      this.transport = next;
      // The protocol connection drains queued notifications before signalling
      // close. Do not let a raw transport close race that final drain.
      next.onError?.((_err) => {
        if (this.transport === next) this.setStatus('error');
      });
      return next.connect();
    };

    this.connection = new ProtocolConnection({
      createStream: openTransport,
      onSessionUpdate: (notification) => {
        for (const h of this.sessionUpdateHandlers) h(notification);
      },
      onSessionEvent: (event) => {
        for (const h of this.sessionEventHandlers) h(event);
      },
      onPermission: (request, signal) => this.handlePermission(request, signal),
      onClose: () => this.notifyClosed(),
      v2,
      v1,
      protocol,
    });
    try {
      await this.connection.connect();
    } catch (err) {
      this.connection?.close();
      this.transport?.disconnect();
      this.setStatus('error');
      this.transport = null;
      this.connection = null;
      throw err;
    }
  }

  /**
   * Resolve a `session/request_permission` request. Delegates to the
   * permission handler if set; otherwise decline the request.
   */
  private async handlePermission(params: NormalizedPermissionRequest, signal?: AbortSignal): Promise<PermissionResponse> {
    if (this.permissionHandler) {
      return this.permissionHandler(params, signal);
    }
    return {
      outcome: { outcome: 'cancelled' },
    };
  }

  async initialize(clientInfo?: Implementation, clientCapabilities?: ClientCapabilities): Promise<InitializeResult> {
    if (!this.connection) throw new Error('Not connected');

    this._clientInfo = clientInfo;
    const effectiveClientCapabilities = this.terminalAuthFactory && this._transportConfig?.type === 'stdio'
      ? {
        ...clientCapabilities,
        auth: { ...clientCapabilities?.auth, terminal: true },
      }
      : clientCapabilities;
    this._clientCapabilities = effectiveClientCapabilities;

    const res = await this.connection.initialize(clientInfo, effectiveClientCapabilities);
    this._initialization = res;
    this._agentInfo = res.agentInfo ?? null;
    this._capabilities = res.capabilities ?? null;
    this._hasSession = res.hasSession ?? !!res.capabilities?.sessionCapabilities?.list;
    this.authMethods = res.authMethods ?? [];
    this.setStatus('connected');
    return res;
  }

  async newSession(cwd: string, mcpServers: McpServer[] = []): Promise<SessionCreated> {
    return this.requireAdapter().newSession(cwd, mcpServers);
  }

  async forkSession(sessionId: string, cwd: string, mcpServers: McpServer[] = []): Promise<SessionCreated> {
    return this.requireAdapter().forkSession(sessionId, cwd, mcpServers);
  }

  /** V1 resolves on completion; v2 resolves on insertion, independently of activity. */
  async prompt(sessionId: string, prompt: ContentBlock[]): Promise<PromptResult> {
    return this.requireAdapter().prompt(sessionId, prompt);
  }

  /** Observe session activity, not the outcome of an individual submission. V2 only. */
  async waitUntilIdle(sessionId: string): Promise<void> {
    const adapter = this.requireAdapter();
    if (!adapter.waitUntilIdle) throw new Error('Independent foreground observation requires ACP v2');
    await adapter.waitUntilIdle(sessionId);
  }

  async cancel(sessionId: string): Promise<void> {
    await this.requireAdapter().cancel(sessionId);
  }

  async listSessions(cursor?: string, cwd?: string): Promise<SessionPage> {
    return this.requireAdapter().listSessions(cursor, cwd);
  }

  async loadSession(sessionId: string, cwd: string, mcpServers: McpServer[] = []): Promise<SessionSetup> {
    return this.requireAdapter().resumeSession(sessionId, cwd, mcpServers, true);
  }

  async setSessionConfigOption(sessionId: string, configId: string, value: string | boolean): Promise<SessionSetup> {
    return this.requireAdapter().setSessionConfigOption(sessionId, configId, value);
  }

  async closeSession(sessionId: string): Promise<WithMetadata> {
    return this.requireAdapter().closeSession(sessionId);
  }

  async deleteSession(sessionId: string): Promise<WithMetadata> {
    return this.requireAdapter().deleteSession(sessionId);
  }

  async authenticate(methodId: string): Promise<WithMetadata> {
    const authMethod = this.authMethods.find((method) => method.id === methodId);
    if (this.protocolVersion === 2 && authMethod && 'type' in authMethod && authMethod.type === 'terminal') {
      if (this.protocolVersion !== 2) throw new Error('Terminal authentication is only available in ACP v2');
      if (!this.terminalAuthFactory) throw new Error('Terminal authentication requires a host process capability');
      const transport = this._transportConfig;
      if (!transport || transport.type !== 'stdio') {
        throw new Error('Terminal authentication requires a stdio agent transport');
      }
      const rawEnv = (authMethod as { env?: Record<string, string> | Array<{ name: string; value: string }> }).env;
      const methodEnv = Array.isArray(rawEnv)
        ? rawEnv.reduce<Record<string, string>>((result, item) => {
          result[item.name] = item.value;
          return result;
        }, {})
        : rawEnv ?? {};
      await this.terminalAuthFactory({
        command: transport.command,
        args: [...(transport.args ?? []), ...((authMethod as { args?: string[] }).args ?? [])],
        env: { ...transport.env, ...methodEnv },
      });
      return {};
    }
    return this.requireAdapter().login(methodId);
  }

  async logout(): Promise<void> {
    await this.requireAdapter().logout();
  }

  async extMethod(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.requireAdapter().extMethod(method, params);
  }

  /**
   * Fetch the agent's skill catalog via the `_acp/skills/list` extension method.
   *
   * @param cwds Optional list of every workspace path the user currently has
   *   open. Forwarded to the agent so it can scope/filter the skills it reports
   *   (e.g. only return skills that apply to the open project roots). When
   *   provided, the agent is expected to return a per-cwd grouped array —
   *   `[{ cwd: "/a", skills: [...] }, ...]` — and each returned skill is
   *   stamped with the `cwd` of the entry it came from. Omit when the caller
   *   has no workspace context; the agent then returns a flat global catalog
   *   (no `cwd` on the skills). Unknown/optional fields are stripped before
   *   sending.
   */
  async listSkills(cwds?: string[]): Promise<Skill[]> {
    if (!this.connection) throw new Error('Not connected');
    const params: Record<string, unknown> = {};
    if (cwds && cwds.length > 0) params.cwds = cwds;
    const res = await this.extMethod('_acp/skills/list', params);
    const entries = extractSkillEntries(res);
    return entries.map(({ cwd, skill }) => {
      if (cwd !== undefined) skill.cwd = cwd;
      return skill;
    });
  }

  async extNotification(method: string, params: Record<string, unknown>): Promise<void> {
    await this.requireAdapter().extNotification(method, params);
  }

  disconnect(): void {
    const connection = this.connection;
    connection?.close();
    this.transport?.disconnect();
    this.transport = null;
    this.connection = null;
    if (!connection) this.notifyClosed();
  }

  private requireAdapter() {
    if (!this.connection) throw new Error('Not connected');
    return this.connection.current;
  }

  async reconnectWithEnv(additionalEnv: Record<string, string>): Promise<InitializeResult> {
    if (!this._transportConfig) throw new Error('Not connected');
    this.disconnect();
    // Reset status so connect() allows reconnection
    this._status = 'disconnected';

    // Merge additional env vars into transport config
    const config = { ...this._transportConfig };
    if (config.type === 'stdio') {
      config.env = { ...config.env, ...additionalEnv };
    }
    this._transportConfig = config;

    await this.connect(config, this.protocolPreference, this.v2Options, this.v1Options);
    return this.initialize(this._clientInfo, this._clientCapabilities);
  }
}
