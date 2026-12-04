import { afterEach, describe, expect, it, vi } from 'vitest';
import * as v1 from '@agentclientprotocol/sdk/unstable';
import * as v2 from '@agentclientprotocol/sdk/experimental/v2/unstable';
import type { AcpHost, HostRequestContext, HostTerminal } from '../types';
import type { AcpProtocolPreference } from './types';
import { AcpClient } from '../client/AcpClient';

const cleanup: Array<() => void> = [];
afterEach(() => { cleanup.splice(0).forEach((fn) => fn()); });

async function connect(protocol: AcpProtocolPreference, host: AcpHost = {}) {
  const outgoing = new TransformStream();
  const incoming = new TransformStream();
  const stream = { readable: outgoing.readable, writable: incoming.writable };
  let capabilities: unknown;
  const peer = protocol === 'v1'
    ? v1.agent().onRequest(v1.methods.agent.initialize, ({ params }) => {
      capabilities = params.clientCapabilities;
      return { protocolVersion: 1, agentInfo: { name: 'test', version: '1' } };
    }).connect(stream)
    : v2.agent().onRequest(v2.methods.agent.initialize, ({ params }) => {
      capabilities = params.capabilities;
      return { protocolVersion: 2, info: { name: 'test', version: '1' } };
    }).connect(stream);
  const client = new AcpClient(host, 'test-agent');
  cleanup.push(() => { client.disconnect(); peer.close(); });
  await client.connect({ type: 'custom', transport: {
    connect: async () => ({ readable: incoming.readable, writable: outgoing.writable }), disconnect: () => peer.close(),
  } }, protocol);
  await client.initialize();
  // The tests below intentionally exercise both version-specific wire surfaces.
  return { client, peer: peer as any, capabilities };
}

describe('automatic ACP host services', () => {
  it('routes v1 filesystem operations to the host with agent, session and cancellation context', async () => {
    const readFileContent = vi.fn(async () => 'first\r\nsecond\r\nthird');
    const writeFileContent = vi.fn(async () => {});
    const { peer, capabilities } = await connect('v1', { fs: { readFileContent, writeFileContent } });
    expect(capabilities).toMatchObject({ fs: { readTextFile: true, writeTextFile: true } });
    const response = await peer.client.request(v1.methods.client.fs.readTextFile, { sessionId: 's', path: '/file', line: 2, limit: 1 });
    expect(response).toEqual({ content: 'second' });
    expect(readFileContent).toHaveBeenCalledWith('/file', expect.objectContaining({ agentId: 'test-agent', sessionId: 's', signal: expect.any(AbortSignal) }));
    await peer.client.request(v1.methods.client.fs.writeTextFile, { sessionId: 's', path: '/file', content: 'new' });
    expect(writeFileContent).toHaveBeenCalledWith('/file', 'new', expect.objectContaining({ sessionId: 's' }));
  });

  it('does not advertise or register writes for a read-only platform', async () => {
    const { peer, capabilities } = await connect('v1', { fs: { readFileContent: async () => 'read only' } });
    expect(capabilities).toMatchObject({ fs: { readTextFile: true, writeTextFile: false } });
    await expect(peer.client.request(v1.methods.client.fs.writeTextFile, { sessionId: 's', path: '/file', content: 'new' })).rejects.toMatchObject({ code: -32601 });
  });

  it.each(['v1', 'v2'] as const)('does not advertise unavailable host services on %s', async (protocol) => {
    const { capabilities } = await connect(protocol);
    if (protocol === 'v1') {
      expect(capabilities).toMatchObject({ fs: { readTextFile: false, writeTextFile: false }, terminal: false });
    } else {
      expect(capabilities).not.toHaveProperty('fs');
      expect(capabilities).not.toHaveProperty('terminal');
    }
    expect(capabilities).not.toHaveProperty('elicitation');
  });

  it('does not expose v1 filesystem or terminal capabilities on a v2 connection', async () => {
    const create = vi.fn();
    const { capabilities } = await connect('v2', { fs: { readFileContent: async () => '' }, terminal: { create } });
    expect(capabilities).not.toHaveProperty('fs');
    expect(capabilities).not.toHaveProperty('terminal');
    expect(create).not.toHaveBeenCalled();
  });

  it.each(['v1', 'v2'] as const)('routes form and URL interactions through the %s host dialogs', async (protocol) => {
    const elicitForm = vi.fn(async () => ({ action: 'accept' as const, content: { answer: 'yes' } }));
    const elicitUrl = vi.fn(async () => ({ action: 'decline' as const }));
    const completeElicitation = vi.fn(async () => {});
    const { peer, capabilities } = await connect(protocol, { dialogs: { elicitForm, elicitUrl, completeElicitation } });
    expect(capabilities).toMatchObject({ elicitation: { form: {}, url: {} } });
    const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] };
    await expect(peer.client.request('elicitation/create', { sessionId: 's', toolCallId: 't', mode: 'form', message: 'Question', requestedSchema: schema }))
      .resolves.toMatchObject({ action: 'accept', content: { answer: 'yes' } });
    expect(elicitForm).toHaveBeenCalledWith(expect.objectContaining({ schema, message: 'Question', toolCallId: 't' }),
      expect.objectContaining({ agentId: 'test-agent', sessionId: 's', signal: expect.any(AbortSignal) }));
    await expect(peer.client.request('elicitation/create', { requestId: 42, mode: 'url', message: 'Login', url: 'https://example.com', elicitationId: 'login' }))
      .resolves.toEqual({ action: 'decline' });
    expect(elicitUrl).toHaveBeenCalledWith(expect.objectContaining({ elicitationId: 'login' }), expect.objectContaining({ requestId: 42 }));
    await peer.client.notify('elicitation/complete', { elicitationId: 'login' });
    await vi.waitFor(() => expect(completeElicitation).toHaveBeenCalledWith('login', expect.objectContaining({ agentId: 'test-agent' })));
  });

  it.each(['v1', 'v2'] as const)('cancels an open %s host dialog when its agent request is cancelled', async (protocol) => {
    let context!: HostRequestContext;
    const elicitForm = vi.fn((_request, scope: HostRequestContext) => { context = scope; return new Promise<any>(() => {}); });
    const { peer } = await connect(protocol, { dialogs: { elicitForm } });
    const cancel = new AbortController();
    const result = peer.client.request('elicitation/create', { sessionId: 's', mode: 'form', message: 'Question', requestedSchema: { type: 'object', properties: {} } },
      { cancellationSignal: cancel.signal });
    await vi.waitFor(() => expect(elicitForm).toHaveBeenCalledOnce());
    cancel.abort();
    await expect(result).resolves.toEqual({ action: 'cancel' });
    expect(context.signal.aborted).toBe(true);
  });

  it('owns v1 terminal handles by connection and session and disposes them on release or disconnect', async () => {
    const handles: HostTerminal[] = [];
    const create = vi.fn(async () => {
      const handle = { output: vi.fn(async () => ({ output: 'hello', truncated: false })),
        waitForExit: vi.fn(async () => ({ exitCode: 0 })), kill: vi.fn(async () => {}), release: vi.fn(async () => {}) };
      handles.push(handle);
      return handle;
    });
    const { peer, client, capabilities } = await connect('v1', { terminal: { create } });
    expect(capabilities).toMatchObject({ terminal: true });
    const params = { sessionId: 's', command: 'test', cwd: '/workspace', args: ['a'], outputByteLimit: 100 };
    const { terminalId } = await peer.client.request(v1.methods.client.terminal.create, params);
    expect(create).toHaveBeenCalledWith(expect.objectContaining(params), expect.objectContaining({ agentId: 'test-agent', sessionId: 's' }));
    await expect(peer.client.request(v1.methods.client.terminal.output, { sessionId: 'other', terminalId })).rejects.toMatchObject({ code: -32602 });
    await expect(peer.client.request(v1.methods.client.terminal.output, { sessionId: 's', terminalId })).resolves.toMatchObject({ output: 'hello' });
    await expect(peer.client.request(v1.methods.client.terminal.waitForExit, { sessionId: 's', terminalId })).resolves.toMatchObject({ exitCode: 0 });
    await peer.client.request(v1.methods.client.terminal.kill, { sessionId: 's', terminalId });
    await peer.client.request(v1.methods.client.terminal.release, { sessionId: 's', terminalId });
    expect(handles[0].release).toHaveBeenCalledOnce();
    await peer.client.request(v1.methods.client.terminal.create, params);
    client.disconnect();
    await vi.waitFor(() => expect(handles[1].release).toHaveBeenCalledOnce());
    expect(handles[0].release).toHaveBeenCalledOnce();
  });
});
