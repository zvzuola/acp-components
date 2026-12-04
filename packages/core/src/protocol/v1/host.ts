import * as acp from '@agentclientprotocol/sdk/unstable';
import type { HostTerminal } from '../../types';
import { elicit, requestContext, type HostServices } from '../host';

export function bindHost(app: acp.ClientApp, services: HostServices): acp.ClientCapabilities {
  const { host } = services;
  const capabilities: acp.ClientCapabilities = { auth: { terminal: services.terminalAuth === true } };
  const fs = host?.fs;
  if (fs) {
    capabilities.fs = { readTextFile: true, writeTextFile: typeof fs.writeFileContent === 'function' };
    app.onRequest(acp.methods.client.fs.readTextFile, async ({ params, signal }) => {
      const context = requestContext(services, signal, { sessionId: params.sessionId });
      const content = await fs.readFileContent(params.path, context);
      if (params.line == null && params.limit == null) return { content };
      const start = Math.max(0, (params.line ?? 1) - 1);
      return { content: content.split(/\r?\n/).slice(start, params.limit == null ? undefined : start + params.limit).join('\n') };
    });
    if (fs.writeFileContent) app.onRequest(acp.methods.client.fs.writeTextFile, async ({ params, signal }) => {
      await fs.writeFileContent!(params.path, params.content, requestContext(services, signal, { sessionId: params.sessionId }));
      return {};
    });
  }
  const terminal = host?.terminal;
  if (terminal) {
    capabilities.terminal = true;
    const terminals = new Map<string, { sessionId: string; handle: HostTerminal }>();
    let sequence = 0;
    const lookup = (params: { sessionId: string; terminalId: string }) => {
      const entry = terminals.get(params.terminalId);
      if (!entry || entry.sessionId !== params.sessionId) throw acp.RequestError.invalidParams('Unknown terminal');
      return entry.handle;
    };
    app.onConnect((connection) => {
      connection.signal.addEventListener('abort', () => {
        for (const { handle } of terminals.values()) void handle.release().catch(() => {});
        terminals.clear();
      }, { once: true });
    });
    app.onRequest(acp.methods.client.terminal.create, async ({ params, signal }) => {
      const handle = await terminal.create(params, requestContext(services, signal, { sessionId: params.sessionId }));
      if (signal.aborted) { await handle.release(); throw acp.RequestError.requestCancelled(); }
      const terminalId = `terminal-${++sequence}`;
      terminals.set(terminalId, { sessionId: params.sessionId, handle });
      return { terminalId };
    });
    app.onRequest(acp.methods.client.terminal.output, ({ params, signal }) => lookup(params).output(requestContext(services, signal, { sessionId: params.sessionId })));
    app.onRequest(acp.methods.client.terminal.waitForExit, ({ params, signal }) => lookup(params).waitForExit(requestContext(services, signal, { sessionId: params.sessionId })));
    app.onRequest(acp.methods.client.terminal.kill, async ({ params, signal }) => {
      await lookup(params).kill(requestContext(services, signal, { sessionId: params.sessionId })); return {};
    });
    app.onRequest(acp.methods.client.terminal.release, async ({ params }) => {
      const handle = lookup(params);
      terminals.delete(params.terminalId);
      await handle.release(); return {};
    });
  }
  const dialogs = host?.dialogs;
  if (dialogs?.elicitForm || dialogs?.elicitUrl) {
    capabilities.elicitation = { form: dialogs.elicitForm ? {} : undefined, url: dialogs.elicitUrl ? {} : undefined };
    app.onRequest(acp.methods.client.elicitation.create, ({ params, signal }) => {
      const scope = 'sessionId' in params && typeof params.sessionId === 'string' ? { sessionId: params.sessionId }
        : { requestId: 'requestId' in params && (typeof params.requestId === 'string' || typeof params.requestId === 'number') ? params.requestId : undefined };
      const context = requestContext(services, signal, scope);
      if (acp.CreateElicitationRequest.isForm(params) && dialogs.elicitForm) {
        return elicit(signal, () => dialogs.elicitForm!({ message: params.message, schema: params.requestedSchema, _meta: params._meta,
          toolCallId: 'toolCallId' in params ? params.toolCallId : undefined }, context));
      }
      if (acp.CreateElicitationRequest.isUrl(params) && dialogs.elicitUrl) {
        return elicit(signal, () => dialogs.elicitUrl!({ message: params.message, url: params.url, elicitationId: params.elicitationId, _meta: params._meta,
          toolCallId: 'toolCallId' in params ? params.toolCallId : undefined }, context));
      }
      throw acp.RequestError.invalidParams('Unsupported elicitation mode');
    });
    if (dialogs.completeElicitation) app.onNotification(acp.methods.client.elicitation.complete, ({ params, signal }) =>
      dialogs.completeElicitation!(params.elicitationId, requestContext(services, signal, {})));
  }
  return capabilities;
}
