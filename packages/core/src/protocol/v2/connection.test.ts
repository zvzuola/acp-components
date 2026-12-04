import { afterEach, describe, expect, it, vi } from 'vitest';
import * as acp from '@agentclientprotocol/sdk/experimental/v2/unstable';
import { V2Adapter } from './adapter';

const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach((cleanup) => cleanup()); });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

async function connect(promptHandler: acp.AgentRequestHandlersByMethod['session/prompt'], capabilities: acp.AgentCapabilities = { session: {} }, setup?: (app: acp.AgentApp) => void) {
  const outgoing = new TransformStream();
  const incoming = new TransformStream();
  const app = acp.agent()
    .onRequest(acp.methods.agent.initialize, () => ({ protocolVersion: 2, info: { name: 'test', version: '1.0.0' }, capabilities }))
    .onRequest(acp.methods.agent.session.prompt, promptHandler);
  setup?.(app);
  const peer = app.connect({ readable: outgoing.readable, writable: incoming.writable });
  const updates = vi.fn();
  const events = vi.fn();
  const permission = vi.fn(async () => ({ outcome: { outcome: 'cancelled' as const } }));
  const adapter = new V2Adapter({ stream: { readable: incoming.readable, writable: outgoing.writable }, onSessionUpdate: updates, onSessionEvent: events, onPermission: permission });
  cleanups.push(() => { adapter.close(); peer.close(); });
  const initialized = await adapter.initialize();
  const notify = (update: acp.SessionUpdate) => peer.client.notify(acp.methods.client.session.update, { sessionId: 's1', update });
  return { adapter, peer, app, updates, events, permission, initialized, notify, endIncoming: () => incoming.writable.close() };
}

describe('v2 SDK integration', () => {
  it('publishes domain events without narrowing v2 data to v1 and retains the native notification', async () => {
    const { events, updates, notify } = await connect(() => ({ messageId: 'm1' }));
    const update: acp.SessionUpdate = {
      sessionUpdate: 'state_update', state: 'idle', stopReason: 'error',
      error: { code: -32603, message: 'model failed', data: { retryable: true } },
      usage: { totalTokens: 7, inputTokens: 5, outputTokens: 2 },
      background: [{ type: 'subagent', sessionId: 'child' }],
    };
    await notify(update);
    await vi.waitFor(() => expect(events).toHaveBeenCalledTimes(1));
    expect(events.mock.calls[0][0]).toMatchObject({
      update: { type: 'foreground', activity: { state: 'idle', stopReason: 'error',
        error: { code: -32603, data: { retryable: true } }, usage: { totalTokens: 7 },
        background: [{ type: 'subagent', sessionId: 'child' }] } },
      raw: { protocolVersion: 2, value: { update } },
    });
    expect(updates.mock.calls[0][0].update).toEqual(update);
  });
  it('retains unstable session features and normalizes object capabilities to booleans', async () => {
    const { adapter, initialized } = await connect(() => ({ messageId: 'm1' }), {
      session: { fork: {}, prompt: { image: {}, audio: {} }, mcp: { http: {} } },
    });
    expect(initialized.capabilities?.sessionCapabilities?.fork).toBe(true);
    expect(initialized.capabilities?.promptCapabilities).toMatchObject({ image: true, audio: true, embeddedContext: false });
    expect(adapter.v2Capabilities?.session?.fork).toEqual({});
  });

  it('resolves insertion while foreground work is still running', async () => {
    const { adapter, notify } = await connect(() => ({ messageId: 'm1' }));
    await notify({ sessionUpdate: 'state_update', state: 'running' });
    await vi.waitFor(() => expect(adapter.isSessionRunning('s1')).toBe(true));
    await expect(adapter.prompt('s1', [{ type: 'text', text: 'hi' }])).resolves.toEqual({ messageId: 'm1' });
    expect(adapter.hasPendingPrompt('s1')).toBe(false);
    expect(adapter.isSessionRunning('s1')).toBe(true);
    const idle = adapter.waitUntilIdle('s1');
    await notify({ sessionUpdate: 'state_update', state: 'idle', stopReason: 'error', error: { code: -32603, message: 'model failed' } });
    await idle;
    expect(adapter.isSessionRunning('s1')).toBe(false);
  });

  it('rejects an idle observation on disconnect after a successful receipt', async () => {
    const { adapter, endIncoming, notify } = await connect(() => ({ messageId: 'm1' }));
    await notify({ sessionUpdate: 'state_update', state: 'requires_action' });
    await vi.waitFor(() => expect(adapter.isSessionRunning('s1')).toBe(true));
    await expect(adapter.prompt('s1', [{ type: 'text', text: 'hi' }])).resolves.toEqual({ messageId: 'm1' });
    const assertion = expect(adapter.waitUntilIdle('s1')).rejects.toThrow(/closed/);
    await endIncoming();
    await assertion;
  });

  it('keeps concurrent receipts associated with their requests even if idle arrives first', async () => {
    const first = deferred<acp.PromptResponse>();
    const started = deferred<void>();
    const { adapter, notify } = await connect(({ params }) => {
      if (params.prompt[0] && acp.ContentBlock.isText(params.prompt[0]) && params.prompt[0].text === 'first') {
        started.resolve();
        return first.promise;
      }
      return { messageId: 'm2' };
    });
    await notify({ sessionUpdate: 'state_update', state: 'running' });
    const firstResult = adapter.prompt('s1', [{ type: 'text', text: 'first' }]);
    await started.promise;
    await expect(adapter.prompt('s1', [{ type: 'text', text: 'second' }])).resolves.toEqual({ messageId: 'm2' });
    const idle = adapter.waitUntilIdle('s1');
    await notify({ sessionUpdate: 'state_update', state: 'idle', stopReason: 'end_turn' });
    await idle;
    expect(adapter.hasPendingPrompt('s1')).toBe(true);
    first.resolve({ messageId: 'm1' });
    await expect(firstResult).resolves.toEqual({ messageId: 'm1' });
  });

  it('rejects prompt errors without leaking an unhandled completion rejection', async () => {
    const { adapter } = await connect(() => { throw new acp.RequestError(-32602, 'bad prompt'); });
    await expect(adapter.prompt('s1', [{ type: 'text', text: 'hi' }])).rejects.toThrow('bad prompt');
    expect(adapter.hasPendingPrompt('s1')).toBe(false);
  });

  it('normalizes initial commands and config options without stable parsers stripping them', async () => {
    const { adapter } = await connect(() => ({ messageId: 'm1' }), { session: {} }, (app) => {
      app.onRequest(acp.methods.agent.session.new, () => ({
        sessionId: 's1', configOptions: [{ configId: 'mode', type: 'boolean', name: 'Mode', currentValue: true }],
        availableCommands: [{ type: 'command', name: 'help', description: 'Help' }],
      }));
    });
    await expect(adapter.newSession('/tmp')).resolves.toMatchObject({
      configOptions: [{ id: 'mode', currentValue: true }], availableCommands: [{ name: 'help' }],
    });
  });

  it('returns from cancel when the notification is sent while foreground work is still running', async () => {
    const { adapter, notify } = await connect(() => ({ messageId: 'next' }), { session: {} }, (app) => {
      app.onNotification(acp.methods.agent.session.cancel, () => {});
    });
    await notify({ sessionUpdate: 'state_update', state: 'running' });
    await vi.waitFor(() => expect(adapter.isSessionRunning('s1')).toBe(true));
    await adapter.cancel('s1');
    expect(adapter.isSessionRunning('s1')).toBe(true);
  });

  it('tracks mirrored child state and resolves child idle observations', async () => {
    const { adapter, peer, events } = await connect(() => ({ messageId: 'm1' }));
    await peer.client.notify(acp.methods.client.session.update, {
      sessionId: 'parent',
      update: { sessionUpdate: 'subagent_update', sessionId: 'child', state: { state: 'running' } },
    });
    await vi.waitFor(() => expect(adapter.isSessionRunning('child')).toBe(true));

    const resolved = vi.fn();
    const idle = adapter.waitUntilIdle('child').then(resolved);
    await peer.client.notify(acp.methods.client.session.update, {
      sessionId: 'parent',
      update: { sessionUpdate: 'subagent_update', sessionId: 'child', title: 'Worker' },
    });
    await vi.waitFor(() => expect(events).toHaveBeenCalledTimes(2));
    expect(adapter.isSessionRunning('child')).toBe(true);
    expect(resolved).not.toHaveBeenCalled();
    await peer.client.notify(acp.methods.client.session.update, {
      sessionId: 'parent',
      update: { sessionUpdate: 'subagent_update', sessionId: 'child', state: { state: 'idle', stopReason: 'end_turn' } },
    });
    await idle;
    expect(adapter.isSessionRunning('child')).toBe(false);
    expect(resolved).toHaveBeenCalledOnce();
  });

  it('clears mirrored child state without treating it as idle and rejects waiters on disconnect', async () => {
    const { adapter, notify, events, endIncoming } = await connect(() => ({ messageId: 'm1' }));
    await notify({ sessionUpdate: 'subagent_update', sessionId: 'child', state: { state: 'requires_action' } });
    await vi.waitFor(() => expect(adapter.isSessionRunning('child')).toBe(true));
    const resolved = vi.fn();
    const idle = adapter.waitUntilIdle('child').then(resolved);
    const assertion = expect(idle).rejects.toThrow(/closed/);
    await notify({ sessionUpdate: 'subagent_update', sessionId: 'child', state: null });
    await vi.waitFor(() => expect(events).toHaveBeenCalledTimes(2));
    expect(adapter.isSessionRunning('child')).toBe(false);
    expect(resolved).not.toHaveBeenCalled();
    await endIncoming();
    await assertion;
  });

  it('resolves a child idle observation from a direct report after a mirrored running state', async () => {
    const { adapter, notify, peer } = await connect(() => ({ messageId: 'm1' }));
    await notify({ sessionUpdate: 'subagent_update', sessionId: 'child', state: { state: 'running' } });
    await vi.waitFor(() => expect(adapter.isSessionRunning('child')).toBe(true));
    const idle = adapter.waitUntilIdle('child');
    await peer.client.notify(acp.methods.client.session.update, {
      sessionId: 'child', update: { sessionUpdate: 'state_update', state: 'idle', stopReason: 'end_turn' },
    });
    await idle;
    expect(adapter.isSessionRunning('child')).toBe(false);
  });

  it('validates MCP capability, duplicate names and absolute stdio paths before sending', async () => {
    const { adapter } = await connect(() => ({ messageId: 'm1' }), { session: { mcp: { stdio: {} } } });
    expect(() => adapter.newSession('/tmp', [{ type: 'http', name: 'h', url: 'https://example.com' }])).toThrow(/Unsupported MCP/);
    expect(() => adapter.newSession('/tmp', [{ name: 's', command: 'npx' }])).toThrow(/absolute path/);
    expect(() => adapter.newSession('/tmp', [{ name: 's', command: '/bin/a' }, { name: 's', command: '/bin/b' }])).toThrow(/Duplicate MCP/);
  });

  it('applies the permission tool-call patch before displaying the permission and passes cancellation', async () => {
    const { adapter: _adapter, peer, permission, updates } = await connect(() => ({ messageId: 'm1' }));
    permission.mockImplementation(async () => {
      expect(updates).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ sessionUpdate: 'tool_call_update', toolCallId: 'tc1' }) }));
      return { outcome: { outcome: 'cancelled' } };
    });
    await peer.client.request(acp.methods.client.session.requestPermission, {
      sessionId: 's1', title: 'Run?', options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
      subject: { type: 'tool_call', toolCall: { toolCallId: 'tc1', title: 'Run command' } },
    });
    expect(permission).toHaveBeenCalledWith(expect.objectContaining({ toolCall: expect.objectContaining({ toolCallId: 'tc1' }) }), expect.any(AbortSignal));
  });
});
