import { describe, expect, it } from 'vitest';
import type * as v1 from '@agentclientprotocol/sdk/unstable';
import * as v2 from '@agentclientprotocol/sdk/experimental/v2/unstable';
import { normalizeCapabilities as normalizeV1Capabilities, normalizeUpdate as normalizeV1Update, toContent, toMcpServers } from './v1/normalize';
import { normalizeCapabilities as normalizeV2Capabilities, normalizeContent, normalizeToolCall, normalizeUpdate as normalizeV2Update } from './v2/normalize';

describe('protocol-independent domain mapping', () => {
  it('preserves v1 child outcomes, errors, usage and snapshot metadata', () => {
    const state: v1.StateUpdate = { state: 'idle', stopReason: 'error',
      error: { code: -32603, message: 'Worker failed', data: { retryable: true } },
      usage: { totalTokens: 5, inputTokens: 3, outputTokens: 2, thoughtTokens: 1 }, _meta: { source: 'worker', nullable: null } };
    expect(normalizeV1Update({ sessionUpdate: 'subagent_update', sessionId: 'child', state }))
      .toMatchObject({ type: 'subagent', subagent: { sessionId: 'child', state } });
    const missing = normalizeV1Update({ sessionUpdate: 'subagent_update', sessionId: 'child' });
    expect(missing.type === 'subagent' && missing.subagent).not.toHaveProperty('state');
    expect(normalizeV1Update({ sessionUpdate: 'subagent_update', sessionId: 'child', state: null }))
      .toMatchObject({ subagent: { state: null } });
    expect(normalizeV1Update({ sessionUpdate: 'subagent_update', sessionId: 'child', state: { state: 'requires_action', _meta: { waiting: true } } }))
      .toMatchObject({ subagent: { state: { state: 'requires_action', _meta: { waiting: true } } } });
    expect(normalizeV1Update({ sessionUpdate: 'subagent_update', sessionId: 'child', state: { state: 'unknown', _meta: null } }))
      .toMatchObject({ subagent: { state: { state: 'unknown', _meta: null } } });
  });
  it('produces the same capability booleans from version-specific shapes', () => {
    const v1 = normalizeV1Capabilities({ sessionCapabilities: { fork: {}, delete: {}, archive: {} }, promptCapabilities: { image: true }, providers: {} });
    const v2 = normalizeV2Capabilities({ session: { fork: {}, delete: {}, archive: {}, prompt: { image: {} } }, providers: {} }, false);
    for (const value of [v1, v2]) {
      expect(value).toMatchObject({ sessionCapabilities: { fork: true, delete: true, archive: true, status: false }, promptCapabilities: { image: true }, providers: true });
    }
  });

  it('keeps optional v2 capabilities that never had a v1 equivalent', () => {
    const capabilities = normalizeV2Capabilities({ session: { title: {}, options: {}, status: {}, additionalDirectories: {},
      mcp: { stdio: {} }, prompt: { skill: { inline: {} } }, systemPrompt: { mode: { override: {} } } }, auth: { status: {} } }, true);
    expect(capabilities).toMatchObject({ sessionCapabilities: { title: true, status: true, options: true },
      promptCapabilities: { skill: true, inlineSkills: true }, mcpCapabilities: { stdio: true }, auth: { logout: true, status: true } });
  });

  it('normalizes tool calls without dropping paused status, cancellation or structured diffs', () => {
    const toolCall = normalizeToolCall({ toolCallId: 'tool', status: 'paused', capabilities: { cancel: {} }, content: [{ type: 'diff',
      changes: [{ operation: 'move', oldPath: '/old', path: '/new', fileType: 'binary' }], patch: { format: 'unified', text: 'patch' } }] });
    expect(toolCall).toMatchObject({ status: 'paused', canCancel: true, content: [{ changes: [{ operation: 'move', oldPath: '/old', path: '/new', fileType: 'binary' }], patch: { text: 'patch' } }] });
    expect(normalizeToolCall({ toolCallId: 'tool', status: 'cancelled', capabilities: null })).toMatchObject({ status: 'cancelled', canCancel: false });
    expect(normalizeToolCall({ toolCallId: 'tool' })).not.toHaveProperty('canCancel');
  });

  it('wraps unknown content rather than pretending it is a known v1 variant', () => {
    const content: v2.ContentBlock = { type: '_custom', payload: { secret: 3 } };
    expect(normalizeContent(content)).toEqual({ type: 'unknown', originalType: '_custom', data: content });
    expect(normalizeContent({ type: 'skill', name: 'review' })).toEqual({ type: 'skill', name: 'review' });
    expect(() => toContent({ type: 'skill', name: 'review' })).toThrow(/v1/);
    expect(() => toContent({ type: 'text', text: 'private', annotations: { audience: ['_private'] } })).toThrow(/audience/);
  });

  it('preserves terminal dimensions, cancellation and explicit clearing', () => {
    expect(normalizeV2Update({ sessionUpdate: 'terminal_update', terminalId: 't', output: null, size: { cols: 120, rows: 40 }, capabilities: { cancel: {} } }))
      .toMatchObject({ type: 'terminal', terminal: { terminalId: 't', outputBase64: null, size: { cols: 120 }, canCancel: true } });
  });

  it('gives both versions the same typed plan event', () => {
    const plan = { type: 'markdown' as const, planId: 'p', content: '# Plan', path: '/plan.md' };
    expect(normalizeV1Update({ sessionUpdate: 'plan_update', plan })).toEqual(normalizeV2Update({ sessionUpdate: 'plan_update', plan }));
  });

  it('keeps v1 message IDs for distinguishing sequential messages', () => {
    expect(normalizeV1Update({ sessionUpdate: 'agent_message_chunk', messageId: 'a', content: { type: 'text', text: 'a' } }))
      .toMatchObject({ type: 'message_chunk', messageId: 'a' });
  });

  it('retains unknown update payloads for a host to interpret', () => {
    const update: v2.SessionUpdate = { sessionUpdate: '_progress', progress: 5 };
    expect(normalizeV2Update(update)).toEqual({ type: 'unhandled', name: '_progress', data: update });
  });

  it('converts domain stdio MCP declarations back to the v1 wire shape', () => {
    expect(toMcpServers([{ type: 'stdio', name: 'local', command: '/bin/mcp', env: { TOKEN: 'value' } }])).toEqual([
      { name: 'local', command: '/bin/mcp', args: [], env: [{ name: 'TOKEN', value: 'value' }] },
    ]);
  });
});
