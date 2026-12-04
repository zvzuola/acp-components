import type { AcpHost, HostElicitationResult, HostRequestContext } from '../types';

export interface HostServices {
  agentId: string;
  host?: AcpHost;
  terminalAuth?: boolean;
}

export function requestContext(services: HostServices, signal: AbortSignal, scope: { sessionId?: string; requestId?: string | number | null }): HostRequestContext {
  return { agentId: services.agentId, signal, ...scope };
}

/** Dismiss host interaction immediately on protocol cancellation. */
export async function elicit(signal: AbortSignal, action: () => Promise<HostElicitationResult>): Promise<HostElicitationResult> {
  if (signal.aborted) return { action: 'cancel' };
  let cancel!: () => void;
  const cancelled = new Promise<HostElicitationResult>((resolve) => { cancel = () => resolve({ action: 'cancel' }); });
  signal.addEventListener('abort', cancel, { once: true });
  try {
    return await Promise.race([Promise.resolve().then(() => signal.aborted ? { action: 'cancel' as const } : action()), cancelled]);
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
