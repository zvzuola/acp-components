import type { ClientCapabilities, Implementation } from '../types';
import { V1Adapter } from './v1/adapter';
import { V2Adapter } from './v2/adapter';
import type { AcpProtocolVersion, NormalizedInitializeResult, PermissionHandler, ProtocolAdapter, SessionEventHandler, SessionUpdateHandler, V1ClientOptions, V2ClientOptions } from './types';
import type { AcpWireStream } from './types';

export interface ProtocolNegotiatorOptions {
  createStream: () => Promise<AcpWireStream>;
  onSessionUpdate: SessionUpdateHandler;
  onSessionEvent?: SessionEventHandler;
  onPermission: PermissionHandler;
  onClose?: () => void;
  v2?: V2ClientOptions;
  v1?: V1ClientOptions;
}

function isProtocolMismatch(error: unknown): boolean {
  const value = error as { code?: unknown; message?: unknown; data?: unknown } | null;
  const code = value?.code;
  const message = String(value?.message ?? error).toLowerCase();
  // The check is only used for the v2 initialize exchange. A v1 peer parses
  // the v2-shaped initialize request as invalid params, so these JSON-RPC
  // errors are the one intentionally broad compatibility signal here.
  if (code === -32022 || code === -32600 || code === -32602) {
    // The v1 SDK rejects the v2-shaped initialize params with the generic
    // JSON-RPC "Invalid params" error, so there is no reliable discriminator
    // in the error payload. This function is called only for the first v2
    // initialize request, whose request shape is generated and valid; an
    // invalid-params response therefore means the peer did not understand v2.
    return true;
  }
  return /(?:protocol\s+version|version\s+\d+.*(?:support|accept)|unsupported\s+protocol|invalid\s+protocol|unknown\s+protocol)/i.test(message);
}

export class ProtocolNegotiator {
  private readonly options: ProtocolNegotiatorOptions;
  private adapter: ProtocolAdapter | null = null;
  private stream: AcpWireStream | null = null;
  private initializing = false;
  private receivedV1Initialize = false;

  constructor(options: ProtocolNegotiatorOptions) {
    this.options = options;
  }

  get version(): AcpProtocolVersion | null {
    return this.adapter?.version ?? null;
  }

  get signal(): AbortSignal | undefined {
    return this.adapter?.signal;
  }

  async connect(): Promise<void> {
    this.stream = await this.options.createStream();
    this.receivedV1Initialize = false;
    let initializeId: unknown;
    const writable = this.stream.writable;
    const stream = {
      writable: new WritableStream<unknown>({
        write: async (message) => {
          const request = message as { method?: string; id?: unknown } | null;
          if (request?.method === 'initialize') initializeId = request.id;
          const writer = writable.getWriter();
          try {
            await writer.write(message);
          } finally {
            writer.releaseLock();
          }
        },
        close: () => writable.close(),
        abort: (reason) => writable.abort(reason),
      }),
      readable: this.stream.readable.pipeThrough(new TransformStream<unknown, unknown>({
        transform: (message, controller) => {
          const response = message as { id?: unknown; result?: { protocolVersion?: number } } | null;
          // A v1 peer can accept unknown initialize fields and reply in v1.
          // The v2 SDK validates `info` before exposing the version mismatch.
          if (initializeId !== undefined && response?.id === initializeId && response.result?.protocolVersion === 1) {
            this.receivedV1Initialize = true;
          }
          controller.enqueue(message);
        },
      })),
    };
    this.setAdapter(new V2Adapter({
      stream: stream as never,
      onSessionUpdate: this.options.onSessionUpdate,
      onSessionEvent: this.options.onSessionEvent,
      onPermission: this.options.onPermission,
      clientOptions: this.options.v2,
    }));
  }

  private setAdapter(adapter: ProtocolAdapter): void {
    this.adapter = adapter;
    adapter.signal.addEventListener('abort', () => {
      if (!this.initializing && this.adapter === adapter) this.options.onClose?.();
    }, { once: true });
  }

  async initialize(clientInfo?: Implementation, clientCapabilities?: ClientCapabilities): Promise<NormalizedInitializeResult> {
    if (!this.adapter) throw new Error('Not connected');
    this.initializing = true;
    try {
      try {
        return await this.adapter.initialize(clientInfo, clientCapabilities);
      } catch (error) {
        if (this.adapter.version !== 2 || (!this.receivedV1Initialize && !isProtocolMismatch(error))) throw error;
        this.adapter.close();
        this.stream = await this.options.createStream();
        this.setAdapter(new V1Adapter({
          stream: this.stream as never,
          onSessionUpdate: this.options.onSessionUpdate,
          onSessionEvent: this.options.onSessionEvent,
          onPermission: this.options.onPermission,
          clientOptions: this.options.v1,
        }));
        return await this.adapter.initialize(clientInfo, clientCapabilities);
      }
    } finally {
      this.initializing = false;
      if (this.adapter?.signal.aborted) this.options.onClose?.();
    }
  }

  get current(): ProtocolAdapter {
    if (!this.adapter) throw new Error('Not connected');
    return this.adapter;
  }

  close(): void {
    const adapter = this.adapter;
    adapter?.close();
    if (adapter && this.initializing) this.options.onClose?.();
    this.adapter = null;
    this.stream = null;
  }
}
