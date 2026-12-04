import { describe, expect, it, vi } from 'vitest';
import type { HostRequestContext } from '@acp-components/core';
import type { Platform } from '../context/PlatformContext';
import { createAcpHost } from './acpHost';

const context: HostRequestContext = { agentId: 'agent', sessionId: 'session', signal: new AbortController().signal };

function platformBase(): Platform {
  return { platform: 'web', os: undefined, storage: () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }) };
}

describe('Platform to ACP services', () => {
  it('omits UI-only slices and does not invent absent ACP capabilities', () => {
    const platform: Platform = { ...platformBase(), dialogs: {
      openLink: vi.fn(), openFilePicker: async () => null, notify: async () => {},
    }, clipboard: { writeText: async () => {} } };
    expect(createAcpHost(platform)).toEqual({});
  });

  it('forwards requests and cancellation context while preserving host method receivers', async () => {
    const reads: unknown[] = [];
    const platform: Platform = { ...platformBase(), fs: {
      readDirectory: async () => [],
      async readFileContent(path, request) { reads.push(this, path, request); return 'file'; },
      async writeFileContent(path, content, request) { reads.push(this, path, content, request); },
    }, terminal: {
      async create(_options, request) {
        expect(this).toBe(platform.terminal);
        expect(request).toBe(context);
        return { output: async () => ({ output: '', truncated: false }), waitForExit: async () => ({ exitCode: 0 }), kill: async () => {}, release: async () => {} };
      },
    }, dialogs: {
      openLink: vi.fn(), openFilePicker: async () => null, notify: async () => {},
      async elicitForm(request, scope) { expect(this).toBe(platform.dialogs); expect(scope).toBe(context); return { action: 'accept', content: { value: request.message } }; },
    } };
    const host = createAcpHost(platform);
    expect(host).not.toBe(platform);
    expect(host.fs).not.toBe(platform.fs);
    expect(host.fs).not.toHaveProperty('readDirectory');
    expect(host.dialogs).not.toHaveProperty('openLink');
    expect(host.dialogs?.elicitUrl).toBeUndefined();
    await expect(host.fs!.readFileContent('/file', context)).resolves.toBe('file');
    await host.fs!.writeFileContent!('/file', 'new', context);
    expect(reads).toEqual([platform.fs, '/file', context, platform.fs, '/file', 'new', context]);
    await host.terminal!.create({ command: 'test' }, context);
    await expect(host.dialogs!.elicitForm!({ message: 'Test', schema: {} }, context)).resolves.toMatchObject({ action: 'accept', content: { value: 'Test' } });
  });
});
