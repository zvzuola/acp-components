import type { AgentConfig, Implementation, PlatformStorage, TransportConfig } from '@acp-components/core';

/**
 * Persistence for the agent **configuration** list (not runtime connection
 * state). Mirrors the workspace load/save helpers in
 * `PlatformWorkspacesAuto`: host-agnostic by construction (only touches the
 * `storage` slice), and a corrupt / non-array payload yields `[]` so a bad
 * cache never crashes the app — a fresh start is always preferable.
 *
 * What is persisted: the user-managed `AgentConfig` set — `id`, `name`,
 * `transport`, `protocol`, plus optional `clientInfo`. On launch
 * `AcpProvider` replays each cached config through `provider.addAgent()` so
 * the agent reconnects; the live `AgentConnection` (status, advertised info,
 * capabilities) is re-derived from the fresh connection, never stored.
 *
 * Custom transports carry a live host instance and are skipped at save time.
 * Capabilities and protocol handlers belong to the live host configuration and
 * are stripped together, including when reading older cached entries.
 */

const STORAGE_KEY = 'agents';

type StoredTransport = Exclude<TransportConfig, { type: 'custom' }>;
type StoredAgentConfig = Omit<AgentConfig, 'transport'> & { transport: StoredTransport };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string');
}

function parseTransport(value: unknown): StoredTransport | null {
  if (!isRecord(value)) return null;
  if (value.type === 'stdio') {
    if (!isNonEmptyString(value.command)) return null;
    if (value.args !== undefined && (!Array.isArray(value.args) || !value.args.every((arg) => typeof arg === 'string'))) return null;
    if (value.env !== undefined && !isStringRecord(value.env)) return null;
    return {
      type: 'stdio', command: value.command,
      ...(value.args !== undefined && { args: [...value.args as string[]] }),
      ...(value.env !== undefined && { env: { ...value.env as Record<string, string> } }),
    };
  }
  if (value.type !== 'http' && value.type !== 'websocket') return null;
  if (!isNonEmptyString(value.url)) return null;
  try {
    const url = new URL(value.url);
    const schemes = value.type === 'http' ? ['http:', 'https:'] : ['ws:', 'wss:'];
    if (!schemes.includes(url.protocol) || !url.hostname) return null;
  } catch {
    return null;
  }
  if (value.type === 'websocket') return { type: 'websocket', url: value.url };
  if (value.headers !== undefined && !isStringRecord(value.headers)) return null;
  return { type: 'http', url: value.url,
    ...(value.headers !== undefined && { headers: { ...value.headers as Record<string, string> } }),
  };
}

function isJsonValue(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || ancestors.has(value)) return false;
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
  ancestors.add(value);
  const valid = Object.values(value).every((entry) => isJsonValue(entry, ancestors));
  ancestors.delete(value);
  return valid;
}

function parseClientInfo(value: unknown): Implementation | null {
  if (!isRecord(value) || !isNonEmptyString(value.name) || typeof value.version !== 'string') return null;
  if (value.title !== undefined && value.title !== null && typeof value.title !== 'string') return null;
  if (value._meta !== undefined && value._meta !== null && (!isRecord(value._meta) || !isJsonValue(value._meta))) return null;
  return {
    name: value.name, version: value.version,
    ...(value.title !== undefined && { title: value.title as string | null }),
    ...(value._meta !== undefined && { _meta: value._meta as Record<string, unknown> | null }),
  };
}

function parseAgent(value: unknown, allowLegacy: boolean): StoredAgentConfig | null {
  if (!isRecord(value) || !isNonEmptyString(value.id) || !isNonEmptyString(value.name)) return null;
  const protocol = value.protocol === undefined && allowLegacy ? 'v1' : value.protocol;
  if (protocol !== 'v1' && protocol !== 'v2') return null;
  const transport = parseTransport(value.transport);
  if (!transport) return null;
  const clientInfo = value.clientInfo === undefined ? undefined : parseClientInfo(value.clientInfo);
  if (clientInfo === null) return null;
  return { id: value.id, name: value.name, protocol, transport, ...(clientInfo && { clientInfo }) };
}

/**
 * Load the persisted agent configuration list. Returns `[]` when storage is
 * empty or the payload is not a JSON array. Invalid entries are skipped.
 */
export async function loadAgents(storage: PlatformStorage): Promise<AgentConfig[]> {
  const raw = await storage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const configs: StoredAgentConfig[] = [];
    const seenIds = new Set<string>();
    for (const entry of parsed) {
      const config = parseAgent(entry, true);
      // First valid entry wins. Never launch multiple connections for one ID.
      if (!config || seenIds.has(config.id)) continue;
      seenIds.add(config.id);
      configs.push(config);
    }
    const serialized = JSON.stringify(configs);
    if (serialized !== JSON.stringify(parsed)) {
      try {
        await storage.setItem(STORAGE_KEY, serialized);
      } catch (error) {
        console.warn('[agents] Could not persist agent config migration:', error);
      }
    }
    return configs;
  } catch {
    // Corrupt cache — treat as empty so the app starts cleanly.
    return [];
  }
}

/**
 * Persist the agent configuration list. Custom-transport configs are skipped
 * (they cannot round-trip) and logged so the omission is visible — the host is
 * expected to keep providing such agents via the `AcpProvider` `agents` prop.
 */
export async function saveAgents(
  storage: PlatformStorage,
  configs: AgentConfig[],
): Promise<void> {
  const persistable: StoredAgentConfig[] = [];
  const seenIds = new Set<string>();
  for (const c of configs) {
    if (c?.transport?.type === 'custom') {
      console.warn(
        `[agents] Skipping persistence of agent "${c.id}": custom transport cannot be serialized. ` +
          `Provide it via the AcpProvider \`agents\` prop instead.`,
      );
      continue;
    }
    const config = parseAgent(c, false);
    if (!config) throw new TypeError(`Invalid agent configuration: ${c?.id ?? 'unknown'}`);
    if (seenIds.has(config.id)) throw new TypeError(`Duplicate agent ID: ${config.id}`);
    seenIds.add(config.id);
    persistable.push(config);
  }
  await storage.setItem(STORAGE_KEY, JSON.stringify(persistable));
}
