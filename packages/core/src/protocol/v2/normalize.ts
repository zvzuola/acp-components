import * as acp from '@agentclientprotocol/sdk/experimental/v2/unstable';
import type { AgentCapabilities, AvailableCommand, BackgroundWork, ContentBlock, ForegroundActivity,
  SessionConfigOption, SessionUpdate, ToolCallContent, ToolCallUpdate } from '../../types';

export function normalizeCapabilities(value: acp.AgentCapabilities | undefined, hasAuthMethods: boolean): AgentCapabilities | null {
  if (!value && !hasAuthMethods) return null;
  const session = value?.session;
  return {
    _meta: value?._meta,
    loadSession: session != null,
    sessionCapabilities: session ? {
      list: true, resume: true, close: true,
      delete: session.delete != null, fork: session.fork != null, archive: session.archive != null,
      status: session.status != null, options: session.options != null, title: session.title != null,
      additionalDirectories: session.additionalDirectories != null, systemPrompt: session.systemPrompt != null,
    } : undefined,
    promptCapabilities: {
      image: session?.prompt?.image != null, audio: session?.prompt?.audio != null,
      embeddedContext: session?.prompt?.embeddedContext != null, skill: session?.prompt?.skill != null,
      inlineSkills: session?.prompt?.skill?.inline != null,
    },
    mcpCapabilities: { stdio: session?.mcp?.stdio != null, http: session?.mcp?.http != null, acp: session?.mcp?.acp != null },
    auth: { logout: hasAuthMethods, status: value?.auth?.status != null },
    providers: value?.providers != null,
  };
}

export function normalizeContent(value: acp.ContentBlock): ContentBlock {
  const guard = acp.ContentBlock;
  if (guard.isText(value) || guard.isImage(value) || guard.isAudio(value) || guard.isResourceLink(value)
    || guard.isResource(value) || guard.isSkill(value)) return value;
  return { type: 'unknown', originalType: value.type, data: value };
}

export function normalizeToolContent(value: acp.ToolCallContent): ToolCallContent {
  const guard = acp.ToolCallContent;
  if (guard.isContent(value)) return { ...value, content: normalizeContent(value.content) };
  if (guard.isTerminal(value) || guard.isSession(value)) return value;
  if (guard.isDiff(value)) return { ...value, changes: value.changes.map((change) => ({
    ...change, path: typeof change.path === 'string' ? change.path : undefined,
    oldPath: 'oldPath' in change && typeof change.oldPath === 'string' ? change.oldPath : undefined,
  })) };
  return { type: 'unknown', originalType: value.type, data: value };
}

export function normalizeToolCall(value: acp.ToolCallUpdate): ToolCallUpdate {
  const { capabilities, content, ...toolCall } = value;
  return {
    ...toolCall,
    ...(content !== undefined && { content: content?.map(normalizeToolContent) ?? null }),
    ...(capabilities !== undefined && { canCancel: capabilities?.cancel != null }),
  };
}

export function normalizeConfigOptions(values: acp.SessionConfigOption[]): SessionConfigOption[] {
  return values.flatMap((value): SessionConfigOption[] => {
    if (acp.SessionConfigOption.isBoolean(value)) {
      const { configId, ...option } = value;
      return [{ ...option, id: configId }];
    }
    if (acp.SessionConfigOption.isSelect(value)) {
      const { configId, options, ...option } = value;
      const normalized = options.every((entry): entry is acp.SessionConfigSelectGroup => 'groupId' in entry)
        ? options.map(({ groupId, ...group }) => ({ ...group, group: groupId }))
        : options.filter((entry): entry is acp.SessionConfigSelectOption => 'value' in entry);
      return [{ ...option, id: configId, options: normalized }];
    }
    return [];
  });
}

export function normalizeCommands(commands: acp.AvailableCommand[]): AvailableCommand[] {
  return commands.map((value) => {
    if (acp.AvailableCommand.isCommand(value)) {
      return { ...value, input: value.input && acp.AvailableCommandInput.isText(value.input) ? value.input : undefined };
    }
    if (acp.AvailableCommand.isSkill(value)) return value;
    return { type: value.type, name: value.name, description: value.description };
  });
}

function normalizeBackground(value: acp.BackgroundWork): BackgroundWork {
  const guard = acp.BackgroundWork;
  if (guard.isToolCall(value) || guard.isTerminal(value) || guard.isSubagent(value)) return value;
  return { type: 'unknown', originalType: value.type, data: value };
}

function normalizeForeground(value: acp.StateUpdate): ForegroundActivity {
  const guard = acp.StateUpdate;
  if (guard.isIdle(value)) {
    return { state: value.state, stopReason: value.stopReason, usage: value.usage, _meta: value._meta,
      error: acp.IdleStateUpdate.isError(value) ? value.error : undefined,
      background: value.background == null ? value.background : value.background.map(normalizeBackground) };
  }
  if (guard.isRunning(value) || guard.isRequiresAction(value) || guard.isUnknown(value)) {
    return { state: value.state, _meta: value._meta, background: value.background == null ? value.background : value.background.map(normalizeBackground) };
  }
  return { state: value.state };
}

export function normalizeUpdate(value: acp.SessionUpdate): SessionUpdate {
  const guard = acp.SessionUpdate;
  if (guard.isUserMessage(value) || guard.isAgentMessage(value) || guard.isAgentThought(value)) {
    return { type: 'message', entity: value.sessionUpdate === 'user_message' ? 'user' : value.sessionUpdate === 'agent_message' ? 'agent' : 'thought',
      messageId: value.messageId, content: value.content == null ? value.content : value.content.map(normalizeContent), _meta: value._meta };
  }
  if (guard.isUserMessageChunk(value) || guard.isAgentMessageChunk(value) || guard.isAgentThoughtChunk(value)) {
    return { type: 'message_chunk', entity: value.sessionUpdate === 'user_message_chunk' ? 'user' : value.sessionUpdate === 'agent_message_chunk' ? 'agent' : 'thought',
      messageId: value.messageId, content: normalizeContent(value.content), replaceable: true };
  }
  if (guard.isStateUpdate(value)) return { type: 'foreground', activity: normalizeForeground(value) };
  if (guard.isToolCallUpdate(value)) return { type: 'tool_call', toolCall: normalizeToolCall(value), create: true, patchMetadata: true };
  if (guard.isToolCallContentChunk(value)) return { type: 'tool_content', toolCallId: value.toolCallId, content: normalizeToolContent(value.content) };
  if (guard.isPlanUpdate(value)) {
    const plan = value.plan;
    if (acp.PlanUpdateContent.isItems(plan)) return { type: 'plan', planId: plan.planId, entries: plan.entries };
    if (acp.PlanUpdateContent.isMarkdown(plan)) return { type: 'plan', planId: plan.planId, entries: [], markdown: plan.content, path: plan.path };
    return { type: 'plan_removed', planId: plan.planId };
  }
  if (guard.isPlanRemoved(value)) return { type: 'plan_removed', planId: value.planId };
  if (guard.isTerminalUpdate(value)) {
    const { sessionUpdate: _tag, output, capabilities, ...terminal } = value;
    return { type: 'terminal', terminal: { ...terminal,
      ...(output !== undefined && { outputBase64: output?.data ?? null, outputMeta: output?._meta ?? null }),
      ...(capabilities !== undefined && { canCancel: capabilities?.cancel != null }),
    } };
  }
  if (guard.isTerminalOutputChunk(value)) return { type: 'terminal_output', terminalId: value.terminalId, data: value.data };
  if (guard.isConfigOptionUpdate(value)) return { type: 'config', options: normalizeConfigOptions(value.configOptions) };
  if (guard.isAvailableCommandsUpdate(value)) return { type: 'commands', commands: normalizeCommands(value.availableCommands) };
  if (guard.isUsageUpdate(value)) {
    const { sessionUpdate: _tag, ...usage } = value;
    return { type: 'usage', usage, patch: true };
  }
  if (guard.isSessionInfoUpdate(value)) return { ...value, type: 'session_info' };
  if (guard.isNotice(value)) return { type: 'notice', title: value.title, description: value.description, severity: value.severity };
  if (guard.isSubagentUpdate(value)) {
    const { sessionUpdate: _tag, capabilities, state, ...subagent } = value;
    return { type: 'subagent', subagent: { ...subagent,
      ...(state !== undefined && { state: state === null ? null : normalizeForeground(state) }),
      ...(capabilities !== undefined && { canCancel: capabilities?.cancel != null }),
    } };
  }
  return { type: 'unhandled', name: value.sessionUpdate, data: value };
}
