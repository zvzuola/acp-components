import { describe, expect, it, vi } from 'vitest';
import { loadAgents, saveAgents } from './agentStorage';
import type { AgentConfig } from '@acp-components/core';

function storageWith(configs: unknown[]) {
  let value = JSON.stringify(configs);
  return {
    getItem: vi.fn(async () => value),
    setItem: vi.fn(async (_key: string, next: string) => { value = next; }),
    removeItem: vi.fn(async () => {}),
  };
}

describe('agent protocol persistence', () => {
  it('round-trips an explicitly selected v2 agent', async () => {
    const storage = storageWith([]);
    const config: AgentConfig = { id: 'a', name: 'A', protocol: 'v2', transport: { type: 'http', url: 'http://localhost' } };
    await saveAgents(storage, [config]);
    await expect(loadAgents(storage)).resolves.toEqual([config]);
  });

  it('migrates a legacy entry to explicit v1 once', async () => {
    const config = { id: 'old', name: 'Old', transport: { type: 'websocket', url: 'ws://localhost' } };
    const storage = storageWith([config]);
    await expect(loadAgents(storage)).resolves.toEqual([{ ...config, protocol: 'v1' }]);
    expect(storage.setItem).toHaveBeenCalledOnce();
    await loadAgents(storage);
    expect(storage.setItem).toHaveBeenCalledOnce();
  });

  it('does not guess a protocol for invalid versions', async () => {
    const config = { id: 'a', name: 'A', transport: { type: 'http', url: 'http://localhost' } };
    const storage = storageWith(['auto', 'v3', null, 2].map((protocol) => ({ ...config, protocol })));
    await expect(loadAgents(storage)).resolves.toEqual([]);
  });

  it('still loads migrated agents when storage cannot be written', async () => {
    const config = { id: 'old', name: 'Old', transport: { type: 'websocket', url: 'ws://localhost' } };
    const storage = storageWith([config]);
    storage.setItem.mockRejectedValue(new Error('read only'));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await expect(loadAgents(storage)).resolves.toEqual([{ ...config, protocol: 'v1' }]);
    } finally {
      warning.mockRestore();
    }
  });
});
