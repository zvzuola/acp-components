import * as acp from '@agentclientprotocol/sdk/experimental/v2/unstable';
import { elicit, requestContext, type HostServices } from '../host';

export function bindHost(app: acp.ClientApp, services: HostServices): acp.ClientCapabilities {
  const capabilities: acp.ClientCapabilities = { auth: { terminal: services.terminalAuth ? {} : undefined } };
  const dialogs = services.host?.dialogs;
  // V2 files and terminals are agent-owned; there are no client fs/terminal RPCs.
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
