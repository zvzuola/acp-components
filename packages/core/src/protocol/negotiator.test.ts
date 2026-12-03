import { afterEach, describe, expect, it, vi } from 'vitest';
import * as v1 from '@agentclientprotocol/sdk/unstable';
import { ProtocolNegotiator } from './negotiator';
import type { AcpWireStream } from './types';

const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach((cleanup) => cleanup()); });

describe('protocol negotiation', () => {
  it('reconnects to v1 with unstable features intact and reports only the final close', async () => {
    const onClose = vi.fn();
    const createStream = vi.fn(async (): Promise<AcpWireStream> => {
      const outgoing = new TransformStream();
      const incoming = new TransformStream();
      const peer = v1.agent()
        .onRequest(v1.methods.agent.initialize, () => ({ protocolVersion: 1, agentInfo: { name: 'v1', version: '1' }, agentCapabilities: { sessionCapabilities: { fork: {} } } }))
        .onRequest(v1.methods.agent.session.fork, () => ({ sessionId: 'fork', configOptions: [] }))
        .connect({ readable: outgoing.readable, writable: incoming.writable });
      cleanups.push(() => peer.close());
      return { readable: incoming.readable, writable: outgoing.writable };
    });
    const negotiator = new ProtocolNegotiator({ createStream, onSessionUpdate: vi.fn(), onPermission: async () => ({ outcome: { outcome: 'cancelled' } }), onClose });
    cleanups.push(() => negotiator.close());
    await negotiator.connect();
    const result = await negotiator.initialize();
    expect(result.protocolVersion).toBe(1);
    expect(createStream).toHaveBeenCalledTimes(2);
    expect(result.capabilities?.sessionCapabilities?.fork).toEqual({});
    await expect(negotiator.current.forkSession('s', '/tmp')).resolves.toMatchObject({ sessionId: 'fork' });
    expect(onClose).not.toHaveBeenCalled();
    negotiator.close();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it.each([-32022, -32602, -32000])('handles initialize error %i without hiding authentication errors', async (code) => {
    let first = true;
    const onClose = vi.fn();
    const createStream = vi.fn(async (): Promise<AcpWireStream> => {
      let controller!: ReadableStreamDefaultController;
      const readable = new ReadableStream({ start(value) { controller = value; } });
      const writable = new WritableStream({ write(message: { id: number }) {
        if (first) {
          first = false;
          controller.enqueue({ jsonrpc: '2.0', id: message.id, error: { code, message: 'Cannot initialize' } });
        } else controller.enqueue({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: 1, agentInfo: { name: 'v1', version: '1' } } });
      } });
      return { readable, writable };
    });
    const negotiator = new ProtocolNegotiator({ createStream, onSessionUpdate: vi.fn(), onPermission: async () => ({ outcome: { outcome: 'cancelled' } }), onClose });
    cleanups.push(() => negotiator.close());
    await negotiator.connect();
    if (code === -32000) {
      await expect(negotiator.initialize()).rejects.toMatchObject({ code });
      expect(createStream).toHaveBeenCalledTimes(1);
      return;
    }
    expect((await negotiator.initialize()).protocolVersion).toBe(1);
    expect(createStream).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
  });
});
