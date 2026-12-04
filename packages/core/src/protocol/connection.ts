import type { Implementation } from '../types';
import type { HostServices } from './host';
import { V1Adapter } from './v1/adapter';
import { V2Adapter } from './v2/adapter';
import type { AcpProtocolPreference, AcpProtocolVersion, AcpWireStream, NormalizedInitializeResult,
  PermissionHandler, ProtocolAdapter, SessionEventHandler, SessionUpdateHandler } from './types';

export interface ProtocolConnectionOptions {
  protocol: AcpProtocolPreference;
  createStream: () => Promise<AcpWireStream>;
  onSessionUpdate: SessionUpdateHandler;
  onSessionEvent?: SessionEventHandler;
  onPermission: PermissionHandler;
  onClose?: () => void;
  services?: HostServices;
}

/** One connection uses exactly the protocol selected by the host. */
export class ProtocolConnection {
  private adapter: ProtocolAdapter | null = null;

  constructor(private readonly options: ProtocolConnectionOptions) {
    if (options.protocol !== 'v1' && options.protocol !== 'v2') {
      throw new TypeError('Agent protocol must be explicitly set to v1 or v2');
    }
  }

  get version(): AcpProtocolVersion | null {
    return this.adapter?.version ?? null;
  }

  get signal(): AbortSignal | undefined {
    return this.adapter?.signal;
  }

  async connect(): Promise<void> {
    const stream = await this.options.createStream();
    const common = {
      stream: stream as never,
      onSessionUpdate: this.options.onSessionUpdate,
      onSessionEvent: this.options.onSessionEvent,
      onPermission: this.options.onPermission,
      services: this.options.services,
    };
    const adapter = this.options.protocol === 'v1'
      ? new V1Adapter(common)
      : new V2Adapter(common);
    this.adapter = adapter;
    adapter.signal.addEventListener('abort', () => {
      if (this.adapter === adapter) this.options.onClose?.();
    }, { once: true });
  }

  async initialize(clientInfo?: Implementation): Promise<NormalizedInitializeResult> {
    return this.current.initialize(clientInfo);
  }

  get current(): ProtocolAdapter {
    if (!this.adapter) throw new Error('Not connected');
    return this.adapter;
  }

  close(): void {
    this.adapter?.close();
    this.adapter = null;
  }
}
