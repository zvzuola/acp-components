import { afterEach, describe, expect, it, vi } from 'vitest';
import * as v1 from '@agentclientprotocol/sdk/unstable';
import * as v2 from '@agentclientprotocol/sdk/experimental/v2/unstable';
import { ProtocolConnection } from './connection';

const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach((cleanup) => cleanup()); });
const callbacks = () => ({ onSessionUpdate: vi.fn(), onPermission: async () => ({ outcome: { outcome: 'cancelled' as const } }) });

describe('explicit protocol connection', () => {
  it.each(['v1', 'v2'] as const)('creates only the configured %s adapter and connection', async (protocol) => {
    const configureV1 = vi.fn();
    const configureV2 = vi.fn();
    const onClose = vi.fn();
    const createStream = vi.fn(async () => {
      const outgoing = new TransformStream();
      const incoming = new TransformStream();
      const stream = { readable: outgoing.readable, writable: incoming.writable };
      const peer = protocol === 'v1'
        ? v1.agent().onRequest(v1.methods.agent.initialize, () => ({ protocolVersion: 1, agentInfo: { name: 'test', version: '1' } })).connect(stream)
        : v2.agent().onRequest(v2.methods.agent.initialize, () => ({ protocolVersion: 2, info: { name: 'test', version: '1' } })).connect(stream);
      cleanups.push(() => peer.close());
      return { readable: incoming.readable, writable: outgoing.writable };
    });
    const connection = new ProtocolConnection({ protocol, createStream, ...callbacks(), onClose,
      v1: { configureApp: configureV1 }, v2: { configureApp: configureV2 } });
    cleanups.push(() => connection.close());
    await connection.connect();
    expect((await connection.initialize()).protocolVersion).toBe(protocol === 'v1' ? 1 : 2);
    expect(createStream).toHaveBeenCalledOnce();
    expect(protocol === 'v1' ? configureV1 : configureV2).toHaveBeenCalledOnce();
    expect(protocol === 'v1' ? configureV2 : configureV1).not.toHaveBeenCalled();
    connection.close();
    connection.close();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each(['v1', 'v2'] as const)('does not retry another protocol after %s initialization errors', async (protocol) => {
    const createStream = vi.fn(async () => {
      let controller!: ReadableStreamDefaultController;
      return {
        readable: new ReadableStream({ start(value) { controller = value; } }),
        writable: new WritableStream({ write(message: { id: number }) {
          controller.enqueue({ jsonrpc: '2.0', id: message.id, error: {
            code: -32022, message: 'Unsupported protocol version', data: { requested: 2, supported: [1] },
          } });
        } }),
      };
    });
    const connection = new ProtocolConnection({ protocol, createStream, ...callbacks() });
    cleanups.push(() => connection.close());
    await connection.connect();
    await expect(connection.initialize()).rejects.toMatchObject({ code: -32022 });
    expect(connection.version).toBe(protocol === 'v1' ? 1 : 2);
    expect(createStream).toHaveBeenCalledOnce();
  });

  it('rejects invalid or absent configuration before opening a transport', () => {
    for (const protocol of [undefined, null, 'auto', 'v3']) {
      const createStream = vi.fn();
      // @ts-expect-error Exercise untyped host configuration.
      expect(() => new ProtocolConnection({ protocol, createStream, ...callbacks() })).toThrow(/explicitly/);
      expect(createStream).not.toHaveBeenCalled();
    }
  });

  it('does not downgrade when a v2 connection receives a v1 result', async () => {
    const createStream = vi.fn(async () => {
      let controller!: ReadableStreamDefaultController;
      return {
        readable: new ReadableStream({ start(value) { controller = value; } }),
        writable: new WritableStream({ write(message: { id: number }) {
          controller.enqueue({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: 1, agentInfo: { name: 'old', version: '1' } } });
        } }),
      };
    });
    const connection = new ProtocolConnection({ protocol: 'v2', createStream, ...callbacks() });
    cleanups.push(() => connection.close());
    await connection.connect();
    await expect(connection.initialize()).rejects.toBeDefined();
    expect(createStream).toHaveBeenCalledOnce();
    expect(connection.version).toBe(2);
  });
});
