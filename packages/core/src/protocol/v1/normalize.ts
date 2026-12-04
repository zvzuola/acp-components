import * as acp from '@agentclientprotocol/sdk/unstable';
import type { AgentCapabilities, AuthMethod, ContentBlock, ForegroundActivity, McpServer, SessionUpdate } from '../../types';

export function normalizeCapabilities(value: acp.AgentCapabilities | undefined): AgentCapabilities | null {
  if (!value) return null;
  const session = value.sessionCapabilities;
  return {
    _meta: value._meta, loadSession: value.loadSession,
    sessionCapabilities: session && {
      list: session.list != null, resume: session.resume != null, close: session.close != null,
      delete: session.delete != null, fork: session.fork != null, archive: session.archive != null,
      status: session.status != null, options: session.options != null, title: session.title != null,
      systemPrompt: session.systemPrompt != null, additionalDirectories: session.additionalDirectories != null,
    },
    promptCapabilities: value.promptCapabilities,
    mcpCapabilities: { ...value.mcpCapabilities, stdio: true },
    auth: { logout: value.auth?.logout != null, status: value.auth?.status != null },
    providers: value.providers != null,
  };
}

export function normalizeAuth(method: acp.AuthMethod): AuthMethod {
  return { ...method, type: 'type' in method ? method.type : 'agent', description: method.description ?? undefined };
}

export function toContent(value: ContentBlock): acp.ContentBlock {
  if (value.annotations?.audience?.some((role) => role !== 'user' && role !== 'assistant')) {
    throw new TypeError('ACP v1 does not support this content audience');
  }
  switch (value.type) {
    case 'text': case 'image': case 'audio': case 'resource_link': case 'resource':
      // Keep audience restrictions intact while crossing v1's closed enum.
      return { ...value, annotations: value.annotations && { ...value.annotations,
        audience: value.annotations.audience == null ? value.annotations.audience
          : value.annotations.audience.filter((role): role is 'user' | 'assistant' => role === 'user' || role === 'assistant'),
      } };
    default:
      throw new TypeError(`Content type ${value.type} is not supported by ACP v1`);
  }
}

export function toMcpServers(servers: McpServer[]): acp.McpServer[] {
  return servers.map((server) => {
    if (server.type === undefined || server.type === 'stdio') {
      const { type: _type, ...stdio } = server;
      return { ...stdio, args: server.args ?? [], env: Array.isArray(server.env) ? server.env : Object.entries(server.env ?? {}).map(([name, value]) => ({ name, value })) };
    }
    if (server.type === 'http' || server.type === 'sse') return { ...server, headers: server.headers ?? [] };
    if (server.type === 'acp') return { type: 'acp', name: server.name, serverId: server.serverId, _meta: server._meta };
    throw new TypeError('Unsupported MCP transport');
  });
}

function normalizeSubagentState(value: acp.StateUpdate): ForegroundActivity {
  if (acp.StateUpdate.isIdle(value)) {
    return {
      state: value.state,
      stopReason: value.stopReason,
      error: acp.IdleStateUpdate.isError(value) ? value.error : undefined,
      usage: value.usage,
      _meta: value._meta,
    };
  }
  if (acp.StateUpdate.isRunning(value) || acp.StateUpdate.isRequiresAction(value) || acp.StateUpdate.isUnknown(value)) {
    return { state: value.state, _meta: value._meta };
  }
  return { state: value.state };
}

export function normalizeUpdate(value: acp.SessionUpdate): SessionUpdate {
  switch (value.sessionUpdate) {
    case 'user_message_chunk': case 'agent_message_chunk': case 'agent_thought_chunk':
      return { type: 'message_chunk', entity: value.sessionUpdate === 'user_message_chunk' ? 'user' : value.sessionUpdate === 'agent_message_chunk' ? 'agent' : 'thought', messageId: value.messageId ?? undefined, content: value.content };
    case 'tool_call': return { type: 'tool_call', toolCall: value, create: true };
    case 'tool_call_update': return { type: 'tool_call', toolCall: value, create: false };
    case 'plan': return { type: 'plan', entries: value.entries };
    case 'plan_update':
      return value.plan.type === 'items'
        ? { type: 'plan', planId: value.plan.planId, entries: value.plan.entries }
        : { type: 'plan', planId: value.plan.planId, entries: [], markdown: value.plan.content, path: value.plan.path };
    case 'plan_removed': return { type: 'plan_removed', planId: value.planId };
    case 'session_info_update': return { ...value, type: 'session_info' };
    case 'usage_update': return { type: 'usage', usage: value };
    case 'config_option_update': return { type: 'config', options: value.configOptions };
    case 'available_commands_update': return { type: 'commands', commands: value.availableCommands };
    case 'notice': return { type: 'notice', title: value.title, description: value.description, severity: value.severity };
    case 'subagent_update': {
      const { sessionUpdate: _tag, state, capabilities, ...subagent } = value;
      return { type: 'subagent', subagent: { ...subagent,
        ...(capabilities !== undefined && { canCancel: capabilities?.cancel != null }),
        ...(state !== undefined && { state: state === null ? null : normalizeSubagentState(state) }),
      } };
    }
    default: return { type: 'unhandled', name: value.sessionUpdate, data: value };
  }
}
