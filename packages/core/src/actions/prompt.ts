import type { SessionId, ContentBlock, PromptResult } from '../types';
import type { AcpClient } from '../client/AcpClient';
import { sessionStore } from '../store/sessionStore';
import type { Message, QueuedMessage } from '../types';
import { generateId } from '../utils/id';

const observedConnections = new WeakMap<AbortSignal, Map<SessionId, Set<string>>>();

function observeDisconnect(signal: AbortSignal, sessionId: SessionId, submissionId: string): void {
  let sessions = observedConnections.get(signal);
  if (!sessions) {
    const observed = new Map<SessionId, Set<string>>();
    signal.addEventListener('abort', () => {
      const store = sessionStore.getState();
      for (const [id, ids] of observed) {
        store.disconnectSubmissions(id, ids);
      }
    }, { once: true });
    observedConnections.set(signal, observed);
    sessions = observed;
  }
  const submissions = sessionStore.getState().sessions.get(sessionId)?.submissions;
  const ids = new Set([...(sessions.get(sessionId) ?? [])].filter((id) => submissions?.has(id)));
  ids.add(submissionId);
  sessions.set(sessionId, ids);
}

export async function sendPrompt(client: AcpClient, sessionId: SessionId, contentBlocks: ContentBlock[]): Promise<PromptResult> {
  const store = sessionStore.getState();
  store.ensureSession(sessionId);
  const id = generateId('submission');
  const v2 = client.protocolVersion === 2;
  store.addSubmission(sessionId, { id, content: contentBlocks, state: { status: 'pending' } });
  const signal = client.signal;
  if (v2 && signal && !signal.aborted) observeDisconnect(signal, sessionId, id);

  // v2 agents acknowledge the user message through a `user_message` update
  // with the canonical agent-owned messageId. In v1 the request has no such
  // update, so retain the local optimistic message.
  if (!v2) {
    const userMsg: Message = {
      id: generateId('user'),
      role: 'user',
      parts: [{ type: 'content', content: contentBlocks }],
      timestamp: Date.now(),
    };
    store.addMessage(sessionId, userMsg);
  }

  if (!v2) store.setIsStreaming(sessionId, true);

  try {
    const res = await client.prompt(sessionId, contentBlocks);
    if ('messageId' in res) {
      store.settleSubmission(sessionId, id, { status: 'accepted', receipt: res, echoed: false });
    } else {
      store.settleSubmission(sessionId, id, { status: 'completed', response: res });
    }
    if (!v2 && 'stopReason' in res && res.stopReason && res.stopReason !== 'end_turn') {
      store.setStopReason(sessionId, res.stopReason);
    }
    return res;
  } catch (error) {
    if (v2 && signal?.aborted) store.settleSubmission(sessionId, id, { status: 'disconnected' });
    else if (v2 && error && typeof error === 'object' && 'code' in error && error.code === -32800) store.settleSubmission(sessionId, id, { status: 'cancelled' });
    else store.settleSubmission(sessionId, id, { status: 'failed', error: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    if (!v2 && sessionStore.getState().sessions.get(sessionId)?.submissions.has(id)) store.setIsStreaming(sessionId, false);
  }
}

export async function cancelPrompt(client: AcpClient, sessionId: SessionId): Promise<void> {
  await client.cancel(sessionId);
}

// ---------------------------------------------------------------------------
// Prompt queue — FIFO of prompts submitted while the agent is streaming.
// ---------------------------------------------------------------------------

/** Per-session flush subscription so we can tear them down when the session is removed. */
const flushSubscriptions = new Map<SessionId, () => void>();

function ensureFlushSubscription(client: AcpClient, sessionId: SessionId): void {
  if (flushSubscriptions.has(sessionId)) return;

  let wasStreaming = sessionStore.getState().sessions.get(sessionId)?.isStreaming ?? false;

  const unsub = sessionStore.subscribe((state) => {
    const data = state.sessions.get(sessionId);
    if (!data) {
      // Session removed — stop watching.
      flushSubscriptions.delete(sessionId);
      unsub();
      return;
    }

    const isStreaming = data.isStreaming;
    const turnEnded = wasStreaming && !isStreaming;
    // Update BEFORE flushing: both shiftQueuedMessage and sendPrompt re-enter
    // this subscriber synchronously, and a stale `wasStreaming` would satisfy
    // the edge condition again, draining the whole queue recursively.
    wasStreaming = isStreaming;
    if (turnEnded && !client.signal?.aborted && data.queuedMessages.length > 0) {
      const next = sessionStore.getState().shiftQueuedMessage(sessionId);
      if (next) {
        void sendPrompt(client, sessionId, next.content).catch((err) => {
          console.error('[prompt-queue] Failed to send queued prompt:', err);
        });
      }
    }
  });

  flushSubscriptions.set(sessionId, unsub);
}

export async function queuePrompt(client: AcpClient, sessionId: SessionId, contentBlocks: ContentBlock[]): Promise<PromptResult | undefined> {
  // V2 inserts or holds concurrent submissions itself. Its receipt is not a
  // turn boundary and must never drive the legacy local FIFO.
  if (client.protocolVersion === 2) return sendPrompt(client, sessionId, contentBlocks);
  const data = sessionStore.getState().sessions.get(sessionId);
  if (!data || !data.isStreaming) {
    return sendPrompt(client, sessionId, contentBlocks);
  }

  const queued: QueuedMessage = {
    id: generateId('queued'),
    content: contentBlocks,
    queuedAt: Date.now(),
  };
  sessionStore.getState().enqueueMessage(sessionId, queued);
  ensureFlushSubscription(client, sessionId);
  return undefined;
}

export function dequeuePrompt(sessionId: SessionId, queuedId: string): void {
  sessionStore.getState().dequeueMessage(sessionId, queuedId);
}
