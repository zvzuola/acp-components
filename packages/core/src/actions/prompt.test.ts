import { describe, it, expect, beforeEach, vi } from 'vitest';
import { sendPrompt, cancelPrompt, queuePrompt, dequeuePrompt } from './prompt';
import { sessionStore } from '../store/sessionStore';
import type { PromptResponse } from '@agentclientprotocol/sdk/unstable';
import type { ContentBlock } from '@agentclientprotocol/sdk';

/** Minimal fake AcpClient — only the surface area that `prompt.ts` touches. */
interface FakePromptClient {
  prompt: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
}

function resetSessionStore(): void {
  sessionStore.setState({ sessions: new Map() });
}

const SID = 'sess-1';
const textBlock: ContentBlock = { type: 'text', text: 'hi', _meta: null, annotations: null };

beforeEach(() => {
  resetSessionStore();
});

describe('sendPrompt', () => {
  it('reports matching foreground states at v1 prompt start and completion', async () => {
    let finish!: (result: PromptResponse) => void;
    const client = { prompt: vi.fn(() => new Promise<PromptResponse>((resolve) => { finish = resolve; })), cancel: vi.fn() };
    const result = sendPrompt(client as unknown as Parameters<typeof sendPrompt>[0], SID, [textBlock]);
    expect(sessionStore.getState().sessions.get(SID)).toMatchObject({ isStreaming: true, foregroundState: 'running', foreground: { state: 'running' } });
    finish({ stopReason: 'end_turn' });
    await result;
    expect(sessionStore.getState().sessions.get(SID)).toMatchObject({ isStreaming: false, foregroundState: 'idle', foreground: { state: 'idle' } });
  });
  it('adds a user message, flips streaming on, then off after success', async () => {
    const res: PromptResponse = { stopReason: 'end_turn', usage: null };
    const client: FakePromptClient = { prompt: vi.fn().mockResolvedValue(res), cancel: vi.fn() };

    const streamingSpy = vi.fn();
    const unsub = sessionStore.subscribe((s) => {
      const data = s.sessions.get(SID);
      if (data) streamingSpy(data.isStreaming);
    });

    await sendPrompt(client as unknown as Parameters<typeof sendPrompt>[0], SID, [textBlock]);

    // User message recorded.
    const data = sessionStore.getState().sessions.get(SID)!;
    expect(data.messages).toHaveLength(1);
    expect(data.messages[0].role).toBe('user');
    // prompt was called with the content blocks.
    expect(client.prompt).toHaveBeenCalledWith(SID, [textBlock]);
    // Streaming toggled on then off.
    expect(streamingSpy.mock.calls.map((c) => c[0])).toContain(true);
    expect(data.isStreaming).toBe(false);
    unsub();
  });

  it('sets stopReason on the user message when it is not end_turn', async () => {
    const res: PromptResponse = { stopReason: 'max_tokens', usage: null };
    const client: FakePromptClient = { prompt: vi.fn().mockResolvedValue(res), cancel: vi.fn() };
    await sendPrompt(client as unknown as Parameters<typeof sendPrompt>[0], SID, [textBlock]);
    expect(sessionStore.getState().sessions.get(SID)!.messages[0].stopReason).toBe('max_tokens');
  });

  it('does NOT set stopReason when it is end_turn', async () => {
    const res: PromptResponse = { stopReason: 'end_turn', usage: null };
    const client: FakePromptClient = { prompt: vi.fn().mockResolvedValue(res), cancel: vi.fn() };
    await sendPrompt(client as unknown as Parameters<typeof sendPrompt>[0], SID, [textBlock]);
    expect(sessionStore.getState().sessions.get(SID)!.messages[0].stopReason).toBeUndefined();
  });

  it('restores isStreaming=false and rethrows when client.prompt rejects', async () => {
    const client: FakePromptClient = {
      prompt: vi.fn().mockRejectedValue(new Error('boom')),
      cancel: vi.fn(),
    };
    await expect(
      sendPrompt(client as unknown as Parameters<typeof sendPrompt>[0], SID, [textBlock]),
    ).rejects.toThrow('boom');
    expect(sessionStore.getState().sessions.get(SID)!.isStreaming).toBe(false);
    // User message was still added before the call.
    expect(sessionStore.getState().sessions.get(SID)!.messages).toHaveLength(1);
  });

  it('returns the PromptResponse from the client', async () => {
    const res: PromptResponse = { stopReason: 'end_turn', usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 } };
    const client: FakePromptClient = { prompt: vi.fn().mockResolvedValue(res), cancel: vi.fn() };
    const out = await sendPrompt(client as unknown as Parameters<typeof sendPrompt>[0], SID, [textBlock]);
    expect(out).toBe(res);
  });
});

describe('cancelPrompt', () => {
  it('forwards cancel to the client', async () => {
    const client: FakePromptClient = { prompt: vi.fn(), cancel: vi.fn().mockResolvedValue(undefined) };
    await cancelPrompt(client as unknown as Parameters<typeof cancelPrompt>[0], SID);
    expect(client.cancel).toHaveBeenCalledWith(SID);
  });
});

describe('v2 receipt submissions', () => {
  function makeClient() {
    const abort = new AbortController();
    return { protocolVersion: 2, signal: abort.signal, abort, prompt: vi.fn(), cancel: vi.fn() };
  }

  it('returns acceptance without creating a history entry or changing foreground activity', async () => {
    const client = makeClient();
    client.prompt.mockResolvedValue({ messageId: 'm1' });
    sessionStore.getState().ensureSession(SID);
    sessionStore.getState().setForegroundState(SID, 'running');
    await expect(sendPrompt(client as never, SID, [textBlock])).resolves.toEqual({ messageId: 'm1' });
    const data = sessionStore.getState().sessions.get(SID)!;
    expect(data.messages).toEqual([]);
    expect(data.foregroundState).toBe('running');
    expect([...data.submissions.values()][0].state).toEqual({ status: 'accepted', receipt: { messageId: 'm1' }, echoed: false });
  });

  it('matches an echo received before acceptance by ID, not text', async () => {
    const client = makeClient();
    client.prompt.mockImplementation(async () => {
      sessionStore.getState().addMessage(SID, { id: 'local', protocolMessageId: 'm1', role: 'user', parts: [], timestamp: 0 });
      return { messageId: 'm1' };
    });
    await sendPrompt(client as never, SID, [textBlock]);
    expect([...sessionStore.getState().sessions.get(SID)!.submissions.values()][0].state).toMatchObject({ status: 'accepted', echoed: true });
  });

  it('allows overlapping v2 submissions while running instead of putting them in the local FIFO', async () => {
    const client = makeClient();
    let acceptFirst!: (value: { messageId: string }) => void;
    client.prompt.mockImplementationOnce(() => new Promise((resolve) => { acceptFirst = resolve; })).mockResolvedValueOnce({ messageId: 'm2' });
    sessionStore.getState().ensureSession(SID);
    sessionStore.getState().setForegroundState(SID, 'running');
    const first = queuePrompt(client as never, SID, [textBlock]);
    await expect(queuePrompt(client as never, SID, [textBlock])).resolves.toEqual({ messageId: 'm2' });
    expect(client.prompt).toHaveBeenCalledTimes(2);
    expect(sessionStore.getState().sessions.get(SID)?.queuedMessages).toHaveLength(0);
    acceptFirst({ messageId: 'm1' });
    await first;
    expect([...sessionStore.getState().sessions.get(SID)!.submissions.values()].map(({ state }) => state)).toMatchObject([
      { status: 'accepted', receipt: { messageId: 'm1' } }, { status: 'accepted', receipt: { messageId: 'm2' } },
    ]);
  });

  it('leaves reported activity unchanged on a rejected submission', async () => {
    const client = makeClient();
    client.prompt.mockRejectedValue(new Error('rejected'));
    sessionStore.getState().ensureSession(SID);
    sessionStore.getState().setForegroundState(SID, 'requires_action');
    await expect(sendPrompt(client as never, SID, [textBlock])).rejects.toThrow('rejected');
    const data = sessionStore.getState().sessions.get(SID)!;
    expect(data.foregroundState).toBe('requires_action');
    expect([...data.submissions.values()][0].state).toEqual({ status: 'failed', error: 'rejected' });
  });

  it('does not infer running from a pending submission or success from a lost connection', async () => {
    const client = makeClient();
    client.prompt.mockImplementation(() => new Promise((_resolve, reject) => {
      client.signal.addEventListener('abort', () => reject(new Error('closed')), { once: true });
    }));
    const result = sendPrompt(client as never, SID, [textBlock]);
    expect(sessionStore.getState().sessions.get(SID)?.isStreaming).toBe(false);
    client.abort.abort();
    await expect(result).rejects.toThrow('closed');
    const data = sessionStore.getState().sessions.get(SID)!;
    expect([...data.submissions.values()][0].state).toEqual({ status: 'disconnected' });
    expect(data.foregroundState).toBe('unconfirmed');
  });

  it('retains a confirmed receipt when disconnect happens before the user echo', async () => {
    const client = makeClient();
    client.prompt.mockResolvedValue({ messageId: 'm1' });
    await sendPrompt(client as never, SID, [textBlock]);
    client.abort.abort();
    expect([...sessionStore.getState().sessions.get(SID)!.submissions.values()][0].state).toEqual({ status: 'disconnected', receipt: { messageId: 'm1' } });
    expect(client.prompt).toHaveBeenCalledTimes(1);
  });

  it('still tracks an earlier outstanding receipt after the latest failure is dismissed', async () => {
    const client = makeClient();
    client.prompt.mockResolvedValueOnce({ messageId: 'm1' }).mockRejectedValueOnce(new Error('rejected'));
    await sendPrompt(client as never, SID, [textBlock]);
    await expect(sendPrompt(client as never, SID, [textBlock])).rejects.toThrow('rejected');
    const store = sessionStore.getState();
    const failed = [...store.sessions.get(SID)!.submissions.values()].find(({ state }) => state.status === 'failed')!;
    store.dismissSubmission(SID, failed.id);
    client.abort.abort();
    expect([...sessionStore.getState().sessions.get(SID)!.submissions.values()][0].state).toEqual({ status: 'disconnected', receipt: { messageId: 'm1' } });
  });

  it('does not modify a reset session when an old response arrives', async () => {
    const client = makeClient();
    let accept!: (value: { messageId: string }) => void;
    client.prompt.mockImplementation(() => new Promise((resolve) => { accept = resolve; }));
    const result = sendPrompt(client as never, SID, [textBlock]);
    sessionStore.getState().resetSession(SID);
    accept({ messageId: 'm1' });
    await result;
    expect(sessionStore.getState().sessions.get(SID)?.submissions.size).toBe(0);
    expect(sessionStore.getState().sessions.get(SID)?.foregroundState).toBe('idle');
  });
});

// ---------------------------------------------------------------------------
// queuePrompt
// ---------------------------------------------------------------------------

type QueueClient = Parameters<typeof queuePrompt>[0];

function makeDeferredClient() {
  const res: PromptResponse = { stopReason: 'end_turn', usage: null };
  let resolveCurrent: ((value: PromptResponse) => void) | null = null;
  const prompt = vi.fn(
    () =>
      new Promise<PromptResponse>((resolve) => {
        resolveCurrent = resolve;
      }),
  );
  return {
    prompt,
    cancel: vi.fn(),
    /** Resolve the in-flight prompt call (ending the current turn). */
    finishTurn: () => resolveCurrent?.(res),
  };
}

async function flushMicrotasks(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) {
    await Promise.resolve();
  }
}

describe('queuePrompt', () => {
  const sid = 'queue-sess';

  it('sends immediately when the session is idle', async () => {
    const client = makeDeferredClient();
    const promise = queuePrompt(client as unknown as QueueClient, sid, [textBlock]);
    client.finishTurn();
    await promise;
    expect(client.prompt).toHaveBeenCalledTimes(1);
    expect(sessionStore.getState().sessions.get(sid)!.queuedMessages).toHaveLength(0);
  });

  it('queues while streaming and flushes after the turn ends', async () => {
    const client = makeDeferredClient();
    // Start a turn so isStreaming=true.
    const first = queuePrompt(client as unknown as QueueClient, sid, [textBlock]);
    expect(sessionStore.getState().sessions.get(sid)!.isStreaming).toBe(true);

    // Second prompt lands in the queue instead of being sent.
    const secondBlock: ContentBlock = { type: 'text', text: 'queued', _meta: null, annotations: null };
    await queuePrompt(client as unknown as QueueClient, sid, [secondBlock]);
    expect(client.prompt).toHaveBeenCalledTimes(1);
    expect(sessionStore.getState().sessions.get(sid)!.queuedMessages).toHaveLength(1);

    // End the first turn — the queued prompt is sent automatically.
    client.finishTurn();
    await first;
    await flushMicrotasks();
    expect(client.prompt).toHaveBeenCalledTimes(2);
    expect(client.prompt).toHaveBeenLastCalledWith(sid, [secondBlock]);
    expect(sessionStore.getState().sessions.get(sid)!.queuedMessages).toHaveLength(0);
    client.finishTurn();
    await flushMicrotasks();
  });

  it('flushes multiple queued messages in FIFO order', async () => {
    const client = makeDeferredClient();
    const first = queuePrompt(client as unknown as QueueClient, sid, [textBlock]);
    const block2: ContentBlock = { type: 'text', text: 'q2', _meta: null, annotations: null };
    const block3: ContentBlock = { type: 'text', text: 'q3', _meta: null, annotations: null };
    await queuePrompt(client as unknown as QueueClient, sid, [block2]);
    await queuePrompt(client as unknown as QueueClient, sid, [block3]);
    expect(sessionStore.getState().sessions.get(sid)!.queuedMessages).toHaveLength(2);

    client.finishTurn();
    await first;
    await flushMicrotasks();
    expect(client.prompt).toHaveBeenNthCalledWith(2, sid, [block2]);

    client.finishTurn();
    await flushMicrotasks();
    expect(client.prompt).toHaveBeenNthCalledWith(3, sid, [block3]);
    expect(sessionStore.getState().sessions.get(sid)!.queuedMessages).toHaveLength(0);
    client.finishTurn();
    await flushMicrotasks();
  });

  it('dequeuePrompt removes a queued message so it is never sent', async () => {
    const client = makeDeferredClient();
    const first = queuePrompt(client as unknown as QueueClient, sid, [textBlock]);
    await queuePrompt(client as unknown as QueueClient, sid, [textBlock]);
    const queuedId = sessionStore.getState().sessions.get(sid)!.queuedMessages[0].id;

    dequeuePrompt(sid, queuedId);
    expect(sessionStore.getState().sessions.get(sid)!.queuedMessages).toHaveLength(0);

    client.finishTurn();
    await first;
    await flushMicrotasks();
    expect(client.prompt).toHaveBeenCalledTimes(1);
  });

  it('does not flush after the session is removed', async () => {
    const client = makeDeferredClient();
    const first = queuePrompt(client as unknown as QueueClient, sid, [textBlock]);
    await queuePrompt(client as unknown as QueueClient, sid, [textBlock]);

    sessionStore.getState().removeSession(sid);
    client.finishTurn();
    await first;
    await flushMicrotasks();
    expect(client.prompt).toHaveBeenCalledTimes(1);
  });
});
