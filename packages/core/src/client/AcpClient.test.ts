import { afterEach, describe, expect, it, vi } from 'vitest';
import * as v1 from '@agentclientprotocol/sdk/unstable';
import * as v2 from '@agentclientprotocol/sdk/experimental/v2/unstable';
import { AcpClient } from './AcpClient';

const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach((cleanup) => cleanup()); });

describe('explicit agent protocol', () => {
  it.each(['v1', 'v2'] as const)('preserves an empty pagination cursor on the %s wire', async (protocol) => {
    const outgoing = new TransformStream();
    const incoming = new TransformStream();
    const stream = { readable: outgoing.readable, writable: incoming.writable };
    const list = vi.fn(() => ({ sessions: [] }));
    const peer = protocol === 'v1'
      ? v1.agent().onRequest(v1.methods.agent.initialize, () => ({ protocolVersion: 1 }))
        .onRequest(v1.methods.agent.session.list, list).connect(stream)
      : v2.agent().onRequest(v2.methods.agent.initialize, () => ({ protocolVersion: 2, info: { name: 'test', version: '1' }, capabilities: { session: {} } }))
        .onRequest(v2.methods.agent.session.list, list).connect(stream);
    const client = new AcpClient();
    cleanups.push(() => { client.disconnect(); peer.close(); });
    await client.connect({ type: 'custom', transport: {
      connect: async () => ({ readable: incoming.readable, writable: outgoing.writable }), disconnect: () => peer.close(),
    } }, protocol);
    await client.initialize();
    await client.listSessions('', '/workspace');
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ params: expect.objectContaining({ cursor: '', cwd: '/workspace' }) }));
  });
  it('rejects missing protocol before creating a transport', async () => {
    const connect = vi.fn();
    const client = new AcpClient();
    // @ts-expect-error Untyped callers must also provide a protocol version.
    await expect(client.connect({ type: 'custom', transport: { connect, disconnect: vi.fn() } })).rejects.toThrow(/explicitly/);
    expect(connect).not.toHaveBeenCalled();
  });

  it.each(['v1', 'v2'] as const)('keeps %s and its handlers when reconnecting with environment changes', async (protocol) => {
    const elicitForm = vi.fn(async () => ({ action: 'cancel' as const }));
    const spawn = vi.fn(() => {
      const outgoing = new TransformStream();
      const incoming = new TransformStream();
      const stream = { readable: outgoing.readable, writable: incoming.writable };
      const peer = protocol === 'v1'
        ? v1.agent().onRequest(v1.methods.agent.initialize, () => ({ protocolVersion: 1, agentInfo: { name: 'test', version: '1' } })).connect(stream)
        : v2.agent().onRequest(v2.methods.agent.initialize, () => ({ protocolVersion: 2, info: { name: 'test', version: '1' } })).connect(stream);
      cleanups.push(() => peer.close());
      return { connect: async () => ({ readable: incoming.readable, writable: outgoing.writable }), disconnect: () => peer.close() };
    });
    const client = new AcpClient({ dialogs: { elicitForm } });
    cleanups.push(() => client.disconnect());
    client.setStdioTransportFactory(spawn);
    await client.connect({ type: 'stdio', command: 'agent', env: { KEEP: 'yes' } }, protocol);
    await client.initialize();
    await client.reconnectWithEnv({ TOKEN: 'value' });
    expect(client.protocolVersion).toBe(protocol === 'v1' ? 1 : 2);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawn).toHaveBeenLastCalledWith(expect.objectContaining({ env: { KEEP: 'yes', TOKEN: 'value' } }));
    expect(elicitForm).not.toHaveBeenCalled();
  });

  it.each(['v1', 'v2'] as const)('runs %s terminal authentication through the host process, not an RPC', async (protocol) => {
    const outgoing = new TransformStream();
    const incoming = new TransformStream();
    const stream = { readable: outgoing.readable, writable: incoming.writable };
    const runner = vi.fn(async () => {});
    const authenticate = vi.fn(async () => ({}));
    const initializeV1: v1.AgentRequestHandlersByMethod['initialize'] = (ctx) => {
      expect(ctx.params.clientCapabilities?.auth?.terminal).toBe(true);
      return {
        protocolVersion: 1,
        authMethods: [{ type: 'terminal' as const, id: 'login', name: 'Login', args: ['login'], env: { MODE: 'interactive' } }],
      };
    };
    const peer = protocol === 'v1'
      ? v1.agent().onRequest(v1.methods.agent.initialize, initializeV1)
        .onRequest(v1.methods.agent.authenticate, authenticate).connect(stream)
      : v2.agent().onRequest(v2.methods.agent.initialize, ({ params }) => {
        expect(params.capabilities?.auth?.terminal).toEqual({});
        return {
          protocolVersion: 2, info: { name: 'test', version: '1' },
          authMethods: [{ type: 'terminal', methodId: 'login', name: 'Login', args: ['login'], env: [{ name: 'MODE', value: 'interactive' }] }],
        };
      }).onRequest(v2.methods.agent.auth.login, authenticate).connect(stream);
    const client = new AcpClient();
    cleanups.push(() => { client.disconnect(); peer.close(); });
    client.setStdioTransportFactory(() => ({
      connect: async () => ({ readable: incoming.readable, writable: outgoing.writable }),
      disconnect: () => peer.close(),
    }));
    client.setTerminalAuthFactory(runner);
    await client.connect({ type: 'stdio', command: 'agent', args: ['acp'], env: { BASE: 'yes', MODE: 'base' } }, protocol);
    await client.initialize();
    await client.authenticate('login');

    expect(runner).toHaveBeenCalledWith({
      command: 'agent',
      args: ['acp', 'login'],
      env: { BASE: 'yes', MODE: 'interactive' },
    });
    expect(runner).toHaveBeenCalledOnce();
    expect(authenticate).not.toHaveBeenCalled();
  });
});
